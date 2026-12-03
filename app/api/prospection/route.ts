import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { createDecipheriv, createHash } from 'node:crypto'
import { searchConfiguredSql } from '@/lib/prospection/sql-search'
import { flattenProspectionRecord, isProspectionFilter } from '@/lib/prospection/records'
import { searchRestApi, type ProspectionApiConfig } from '@/lib/prospection/rest-search'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function authorize() {
  const profile = await getCurrentUser()
  if (!profile) return { response: NextResponse.json({ error: 'Authentification requise.' }, { status: 401 }) }
  return { profile } as const
}

function decryptSecret(value: string) {
  const rawKey = process.env.PROSPECTION_CONFIG_ENCRYPTION_KEY
  if (!rawKey) throw new Error('La variable PROSPECTION_CONFIG_ENCRYPTION_KEY est absente.')
  const key = Buffer.from(rawKey, 'base64')
  if (key.length !== 32) throw new Error('La clé de chiffrement Prospection est invalide.')
  const [iv, tag, encrypted] = value.split('.')
  if (!iv || !tag || !encrypted) throw new Error('La clé API enregistrée est illisible.')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8')
}

async function getConfig(): Promise<ProspectionApiConfig> {
  const result = await db.query('SELECT base_url,auth_type,auth_header,encrypted_secret FROM prospection_api_config WHERE id=true')
  const data = result.rows[0]
  if (!data?.base_url) throw new Error('Configurez une URL API dans Paramètres → Connexion API — Prospection.')
  return data as ProspectionApiConfig
}

function filterValidationError(filters: unknown): string | null {
  if (!Array.isArray(filters) || filters.length > 30 || filters.some(filter => !isProspectionFilter(filter))) {
    return 'Critères de recherche invalides.'
  }
  return null
}

export async function GET(request: NextRequest) {
  const internal = Boolean(process.env.CRON_SECRET) && request.headers.get('x-cron-secret') === process.env.CRON_SECRET
  let userId: number | null = null
  if (!internal) {
    const auth = await authorize()
    if ('response' in auth) return auth.response
    userId = Number(auth.profile.id)
  }

  const params = request.nextUrl.searchParams
  const latestSearch = params.get('latestSearch')
  if (latestSearch === '1' && !internal && userId) {
    const latestResult = await db.query(
      `SELECT id,status,progress,processed_items,total_items,error_message,created_at,result
       FROM background_jobs WHERE created_by=$1 AND job_type='prospection.search'
       AND status IN ('completed','processing','queued') ORDER BY created_at DESC LIMIT 1`,
      [userId],
    )
    const latest = latestResult.rows[0] ?? null
    if (latest && latest.status !== 'completed') delete latest.result
    return NextResponse.json({ job: latest }, { headers: { 'Cache-Control': 'private, no-store' } })
  }

  const jobId = params.get('jobId')
  if (jobId && !internal && userId) {
    const result = await db.query(
      `SELECT id,status,progress,processed_items,total_items,error_message,result
       FROM background_jobs WHERE id=$1 AND created_by=$2 LIMIT 1`,
      [jobId, userId],
    )
    const job = result.rows[0]
    if (!job) return NextResponse.json({ error: 'Tâche introuvable.' }, { status: 404 })
    if (job.status !== 'completed') delete job.result
    return NextResponse.json({ job }, { headers: { 'Cache-Control': 'private, no-store' } })
  }

  try {
    const sqlResult = await searchConfiguredSql(params, decryptSecret)
    if (sqlResult) {
      return NextResponse.json(sqlResult, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }

    const config = await getConfig()
    const result = await searchRestApi({ config, params, decryptSecret })
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[prospection] search failed:', error)
    const status = Number((error as { status?: number })?.status) || 500
    const details = (error as { details?: unknown })?.details
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Impossible de contacter l’API.',
      ...(details === undefined ? {} : { details }),
    }, { status })
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorize()
  if ('response' in auth) return auth.response

  try {
    const body = await request.json()

    if (body?.action === 'search-all') {
      const filters = Array.isArray(body.filters) ? body.filters : []
      const validationError = filterValidationError(filters)
      if (validationError) return NextResponse.json({ error: validationError }, { status: 400 })

      const requestId = typeof body.requestId === 'string' && /^[a-zA-Z0-9-]{16,80}$/.test(body.requestId)
        ? body.requestId
        : null

      if (requestId) {
        const existing = await db.query(
          `SELECT id,status FROM background_jobs WHERE job_type='prospection.search' AND created_by=$1
           AND payload->>'request_id'=$2 AND status IN ('queued','processing','completed')
           ORDER BY created_at DESC LIMIT 1`,
          [Number(auth.profile.id), requestId],
        )
        if (existing.rows[0]) {
          return NextResponse.json({
            success: true,
            jobId: existing.rows[0].id,
            status: existing.rows[0].status,
            reused: true,
          })
        }
      }

      const payload = {
        filters,
        paginationMode: ['page', 'pageSize', 'offset', 'none'].includes(body.paginationMode) ? body.paginationMode : 'page',
        filterMode: ['query', 'filter', 'filters', 'none'].includes(body.filterMode) ? body.filterMode : 'query',
        request_id: requestId,
        created_by: Number(auth.profile.id),
        max_records: 50000,
        max_pages: 500,
      }
      const inserted = await db.query(
        `INSERT INTO background_jobs (module,job_type,title,payload,created_by,priority,total_items)
         VALUES ('prospection','prospection.search',$1,$2::jsonb,$3,0,50000) RETURNING id`,
        ['Recherche Prospection — ' + filters.length + ' filtre(s)', JSON.stringify(payload), Number(auth.profile.id)],
      )
      return NextResponse.json({ success: true, jobId: inserted.rows[0].id, status: 'queued' }, { status: 201 })
    }

    if (body?.action !== 'save-list' || typeof body.name !== 'string' || !body.name.trim()
      || !Array.isArray(body.records) || body.records.length === 0 || body.records.length > 50000) {
      return NextResponse.json({
        error: 'Nom de liste ou résultats invalides (maximum 50 000 contacts par sauvegarde).',
      }, { status: 400 })
    }

    const mapping = body.mapping && typeof body.mapping === 'object' && !Array.isArray(body.mapping)
      ? body.mapping as Record<string, string>
      : {}
    const fieldCandidates: Record<string, string[]> = {
      name: [mapping.name, 'name', 'nom', 'full_name', 'fullname', 'contact_name'],
      firstName: [mapping.firstName, 'first_name', 'firstname', 'prenom', 'given_name'],
      lastName: [mapping.lastName, 'last_name', 'lastname', 'surname', 'family_name'],
      email: [mapping.email, 'email', 'e-mail', 'mail'],
      phone: [mapping.phone, 'phone', 'telephone', 'tel', 'mobile', 'phone_number'],
      city: [mapping.city, 'city', 'ville', 'locality'],
      postalCode: [mapping.postalCode, 'postal_code', 'postcode', 'zip', 'zipcode', 'code_postal'],
      address: [mapping.address, 'address', 'street', 'adresse'],
      country: [mapping.country, 'country', 'pays'],
      age: [mapping.age, 'age'],
    }
    for (const key of Object.keys(fieldCandidates)) {
      fieldCandidates[key] = fieldCandidates[key]
        .filter((name): name is string => Boolean(name))
        .map(name => name.toLowerCase())
    }

    const standardFieldNames = new Set([
      'id', 'name', 'nom', 'full_name', 'fullname', 'first_name', 'firstname', 'prenom',
      'last_name', 'lastname', 'surname', 'family_name', 'email', 'e-mail', 'mail',
      'phone', 'telephone', 'tel', 'mobile', 'phone_number', 'city', 'ville', 'locality',
      'postal_code', 'postcode', 'zip', 'zipcode', 'code_postal', 'address', 'street',
      'adresse', 'country', 'pays', 'age',
    ])

    const rows = body.records.map((record: unknown) => {
      const values = flattenProspectionRecord(record)
      const byKey = new Map<string, string>()
      for (const [key, value] of Object.entries(values)) {
        if (!byKey.has(key.toLowerCase())) byKey.set(key.toLowerCase(), value)
      }
      const get = (field: string) => {
        for (const name of fieldCandidates[field]) {
          const value = byKey.get(name)
          if (value) return value.slice(0, 500)
        }
        return ''
      }

      const fullName = get('name')
      const first = get('firstName')
      const last = get('lastName')
      const email = get('email')
      const phone = get('phone')
      const city = get('city')
      const postal = get('postalCode')
      const address = get('address')
      const country = get('country')
      const age = get('age')
      const extra = Object.entries(values)
        .filter(([key]) => !standardFieldNames.has(key.toLowerCase()))
        .map(([key, value]) => key + ': ' + value)
        .join(' | ')

      return {
        nom: fullName || [first, last].filter(Boolean).join(' ') || email || phone || 'Contact',
        prenom: first || null,
        email: email || null,
        telephone: phone || null,
        mobile: phone || null,
        ville: city || null,
        code_postal: postal || null,
        address: address || null,
        pays: country || null,
        age: age && /^\d+$/.test(age) ? Number(age) : null,
        commentaire: [extra, country ? 'Pays: ' + country : '', age ? 'Âge: ' + age : ''].filter(Boolean).join(' | ') || null,
        created_by: Number(auth.profile.id),
      }
    }).filter((row: { email: string | null; telephone: string | null; nom: string }) => row.email || row.telephone || row.nom)

    if (!rows.length) return NextResponse.json({ error: 'Aucun contact exploitable dans les résultats.' }, { status: 400 })

    const dedupeToken = createHash('sha256')
      .update(JSON.stringify({ user_id: Number(auth.profile.id), name: body.name.trim().slice(0, 120), rows }))
      .digest('hex')
    const active = await db.query(
      `SELECT id,status FROM background_jobs WHERE job_type='prospection.list.import'
       AND payload->>'dedupe_token'=$1 AND status IN ('queued','processing')
       ORDER BY created_at DESC LIMIT 1`,
      [dedupeToken],
    )
    if (active.rows[0]) {
      return NextResponse.json({
        error: 'Cet import est déjà en attente ou en cours.',
        jobId: active.rows[0].id,
        status: active.rows[0].status,
      }, { status: 409 })
    }

    const payload = {
      dedupe_token: dedupeToken,
      name: body.name.trim().slice(0, 120),
      description: typeof body.description === 'string' ? body.description.slice(0, 500) : 'Liste générée depuis Prospection API',
      target: typeof body.target === 'string' ? body.target.slice(0, 240) : 'Prospection API',
      note: typeof body.note === 'string' ? body.note.slice(0, 1000) : null,
      author: [auth.profile.prenom, auth.profile.nom].filter(Boolean).join(' '),
      created_by: Number(auth.profile.id),
      rows,
    }
    const inserted = await db.query(
      `INSERT INTO background_jobs (module,job_type,title,payload,created_by,priority,total_items)
       VALUES ('prospection','prospection.list.import',$1,$2::jsonb,$3,0,$4) RETURNING id`,
      ['Prospection — ' + body.name.trim().slice(0, 120), JSON.stringify(payload), Number(auth.profile.id), rows.length],
    )
    return NextResponse.json({ success: true, jobId: inserted.rows[0].id, status: 'queued', total: rows.length }, { status: 201 })
  } catch (error) {
    console.error('[prospection] queue import failed:', error)
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Impossible de lancer l’import.',
    }, { status: 500 })
  }
}
