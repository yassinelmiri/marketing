import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sameOriginError } from '@/lib/api/request-security'
import { createDecipheriv, createHash } from 'node:crypto'
import { searchConfiguredSql } from '@/lib/prospection/sql-search'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type FieldFilter = { field: string; operator: string; value: string }
type ApiConfig = { base_url: string; auth_type: 'none' | 'bearer' | 'api_key'; auth_header: string; encrypted_secret: string | null }

async function authorize() {
  const supabase = await createClient()
  const { data: auth, error } = await supabase.auth.getUser()
  if (error || !auth.user) return { response: NextResponse.json({ error: 'Authentification requise.' }, { status: 401 }) }
  const { data: profile, error: profileError } = await supabase.from('user_profiles').select('id,prenom,nom').eq('auth_user_id', auth.user.id).maybeSingle()
  if (profileError || !profile) return { response: NextResponse.json({ error: 'Profil utilisateur introuvable.' }, { status: 403 }) }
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

async function getConfig(): Promise<ApiConfig> {
  const admin = createAdminClient()
  const { data, error } = await admin.from('prospection_api_config').select('base_url,auth_type,auth_header,encrypted_secret').eq('id', true).maybeSingle()
  if (error) throw new Error('Configuration API inaccessible. Vérifiez la migration Prospection.')
  if (!data?.base_url) throw new Error('Configurez une URL API dans Paramètres → Connexion API — Prospection.')
  return data as ApiConfig
}

function apiHeaders(config: ApiConfig) {
  const headers = new Headers({ Accept: 'application/json' })
  if (config.encrypted_secret) {
    const secret = decryptSecret(config.encrypted_secret)
    if (config.auth_type === 'bearer') headers.set('Authorization', `Bearer ${secret}`)
    if (config.auth_type === 'api_key') headers.set(config.auth_header || 'x-api-key', secret)
  }
  return headers
}

function extractRecords(payload: any): any[] {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  for (const key of ['data', 'results', 'items', 'records', 'contacts', 'users', 'leads']) {
    if (Array.isArray(payload[key])) return payload[key]
    if (payload[key] && typeof payload[key] === 'object') {
      const nested = extractRecords(payload[key])
      if (nested.length) return nested
    }
  }
  return []
}

function flatten(value: unknown, prefix = '', output: Record<string, string> = {}): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    if (prefix) output[prefix] = value == null ? '' : String(value)
    return output
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (child && typeof child === 'object' && !Array.isArray(child)) flatten(child, path, output)
    else output[path] = child == null ? '' : Array.isArray(child) ? child.join(', ') : String(child)
  }
  return output
}

function compare(
  actual: string,
  operator: string,
  normalizedExpected: string,
  expectedNumber: number,
) {
  const normalizedActual = actual.trim().toLocaleLowerCase()
  if (operator === 'contains') return normalizedActual.includes(normalizedExpected)
  if (operator === 'starts_with') return normalizedActual.startsWith(normalizedExpected)
  if (operator === 'gt' || operator === 'gte' || operator === 'lt' || operator === 'lte') {
    const actualNumber = Number(actual)
    if (!Number.isFinite(actualNumber) || !Number.isFinite(expectedNumber)) return false
    if (operator === 'gt') return actualNumber > expectedNumber
    if (operator === 'gte') return actualNumber >= expectedNumber
    if (operator === 'lt') return actualNumber < expectedNumber
    return actualNumber <= expectedNumber
  }
  return normalizedActual === normalizedExpected
}

export async function GET(request: NextRequest) {
  const auth = await authorize()
  if ('response' in auth) return auth.response
  try {
    const sqlResult = await searchConfiguredSql(request.nextUrl.searchParams, decryptSecret)
    if (sqlResult) return NextResponse.json(sqlResult, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    const config = await getConfig()
    const endpoint = new URL(config.base_url)
    if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
      return NextResponse.json({ error: 'L’API doit utiliser HTTPS.' }, { status: 400 })
    }
    const params = request.nextUrl.searchParams
    const page = Math.max(1, Math.min(10000, Number(params.get('page') || 1)))
    const pageSize = Math.max(1, Math.min(100, Number(params.get('pageSize') || 25)))
    const paginationMode = params.get('pagination') || 'page'
    const filterMode = params.get('filterMode') || 'query'
    const filters = JSON.parse(params.get('filters') || '[]') as FieldFilter[]
    if (!Array.isArray(filters) || filters.length > 30 || filters.some(f => !f || typeof f.field !== 'string' || !/^[\w.$-]{1,120}$/.test(f.field) || typeof f.value !== 'string')) {
      return NextResponse.json({ error: 'Critères de recherche invalides.' }, { status: 400 })
    }
    // The external API receives the exact field names selected by the user.
    // Unknown API-specific filter syntax can be configured later through an adapter.
    for (const filter of filters) {
      if (!filter.value.trim() || filter.operator !== 'eq' || filterMode === 'none') continue
      const key = filterMode === 'filter' ? `filter[${filter.field}]` : filterMode === 'filters' ? `filters[${filter.field}]` : filter.field
      endpoint.searchParams.set(key, filter.value.trim().slice(0, 200))
    }
    if (paginationMode === 'page') {
      endpoint.searchParams.set('page', String(page))
      endpoint.searchParams.set('per_page', String(pageSize))
    } else if (paginationMode === 'pageSize') {
      endpoint.searchParams.set('page', String(page))
      endpoint.searchParams.set('pageSize', String(pageSize))
    } else if (paginationMode === 'offset') {
      endpoint.searchParams.set('limit', String(pageSize))
      endpoint.searchParams.set('offset', String((page - 1) * pageSize))
    }
    let upstream = await fetch(endpoint, { headers: apiHeaders(config), cache: 'no-store', signal: AbortSignal.timeout(20000) })
    let payload = await upstream.json().catch(() => null)
    // Some APIs reject unknown filter parameters. Retry without filters and filter
    // the returned records locally rather than making the connector unusable.
    if (!upstream.ok && filters.length) {
      const fallback = new URL(endpoint)
      for (const filter of filters) {
        fallback.searchParams.delete(filter.field)
        fallback.searchParams.delete(`filter[${filter.field}]`)
        fallback.searchParams.delete(`filters[${filter.field}]`)
      }
      upstream = await fetch(fallback, { headers: apiHeaders(config), cache: 'no-store', signal: AbortSignal.timeout(20000) })
      payload = await upstream.json().catch(() => null)
    }
    if (!upstream.ok) {
      return NextResponse.json({ error: upstream.status === 401 ? 'Authentification refusée par l’API. Vérifiez le token.' : `L’API externe a répondu ${upstream.status}.`, details: payload }, { status: 502 })
    }
    const rawRecords = extractRecords(payload)
    const rawCount = rawRecords.length
    const rawFirstId = rawRecords[0] ? String(rawRecords[0].id ?? rawRecords[0].email ?? JSON.stringify(rawRecords[0])) : ''
    // Normalize filter values once instead of repeating string/number parsing per record.
    const localFilters = filters.map((filter) => ({
      ...filter,
      normalizedValue: filter.value.trim().toLocaleLowerCase(),
      numericValue: Number(filter.value),
      operator: filter.operator || 'contains',
    }))
    // Flatten each record once; reuse the normalized fields for local filtering and discovery.
    const filteredRecords = rawRecords
      .map(record => ({ record, fields: flatten(record) }))
      .filter(({ fields: recordFields }) => localFilters.every(filter =>
        !filter.normalizedValue || compare(
          String(recordFields[filter.field] ?? ''),
          filter.operator,
          filter.normalizedValue,
          filter.numericValue,
        ),
      ))
    const records = filteredRecords.map(({ record }) => record)
    const first = filteredRecords[0]?.fields ?? {}
    const fields = Array.from(new Set(filteredRecords.flatMap(({ fields: recordFields }) => Object.keys(recordFields)))).slice(0, 150)
    const totalValue = Number(upstream.headers.get('x-pagination-total') || payload?.meta?.total || payload?.total || 0)
    const pagesValue = Number(upstream.headers.get('x-pagination-pages') || payload?.meta?.last_page || payload?.totalPages || 0)
    return NextResponse.json({
      records,
      rawCount,
      rawFirstId,
      fields,
      page,
      pageSize,
      total: Number.isFinite(totalValue) && totalValue > 0 ? totalValue : null,
      totalPages: Number.isFinite(pagesValue) && pagesValue > 0 ? pagesValue : null,
      sample: first,
      paginationNote: pagesValue ? null : 'Pagination fournie par défaut à l’API si elle la prend en charge.',
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[prospection] search failed:', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Impossible de contacter l’API.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'Origin manquant.', forbidden: 'Origin refusé.' })
  if (originError) return originError
  const auth = await authorize()
  if ('response' in auth) return auth.response
  try {
    const body = await request.json()
    if (body?.action !== 'save-list' || typeof body.name !== 'string' || !body.name.trim() || !Array.isArray(body.records) || body.records.length === 0 || body.records.length > 5000) {
      return NextResponse.json({ error: 'Nom de liste ou résultats invalides (maximum 5 000 contacts par sauvegarde).' }, { status: 400 })
    }
    const admin = createAdminClient()
    const user = auth.profile
    const dedupeToken = createHash('sha256').update(JSON.stringify({ user_id: Number(user.id), name: body.name.trim().slice(0, 120), records: body.records })).digest('hex')
    const { data: activeJob, error: activeJobError } = await admin.from('background_jobs').select('id,status,created_at').eq('job_type', 'prospection.list.save').eq('payload->>dedupe_token', dedupeToken).in('status', ['queued', 'processing']).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (activeJobError) throw activeJobError
    const { data: recentCompletedJob, error: recentCompletedError } = activeJob ? { data: null, error: null } : await admin.from('background_jobs').select('id,status,created_at').eq('job_type', 'prospection.list.save').eq('payload->>dedupe_token', dedupeToken).eq('status', 'completed').gte('created_at', new Date(Date.now() - 15 * 60 * 1000).toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (recentCompletedError) throw recentCompletedError
    const existingJob = activeJob || recentCompletedJob
    if (existingJob) return NextResponse.json({ success: true, duplicate: true, jobId: existingJob.id, status: existingJob.status, total: body.records.length, message: 'Import déjà soumis récemment; aucune nouvelle tâche créée.' }, { status: 200 })
    const payload = {
      name: body.name.trim().slice(0, 120),
      description: typeof body.description === 'string' ? body.description.slice(0, 500) : 'Liste générée depuis Prospection API',
      target: typeof body.target === 'string' ? body.target.slice(0, 240) : 'Prospection API',
      note: typeof body.note === 'string' ? body.note.slice(0, 1000) : null,
      mapping: body.mapping && typeof body.mapping === 'object' && !Array.isArray(body.mapping) ? body.mapping : {},
      records: body.records,
      user_id: Number(user.id),
      dedupe_token: dedupeToken,
      user_name: [user.prenom, user.nom].filter(Boolean).join(' '),
    }
    const { data, error } = await admin.from('background_jobs').insert({
      module: 'prospection', job_type: 'prospection.list.save',
      title: 'Enregistrement de la liste « ' + payload.name + ' »',
      payload, created_by: Number(user.id), priority: 1, total_items: body.records.length,
    }).select('id').single()
    if (error) {
      if (error.code === '23505') {
        const { data: racedJob } = await admin.from('background_jobs').select('id,status').eq('job_type', 'prospection.list.save').eq('payload->>dedupe_token', dedupeToken).in('status', ['queued', 'processing']).limit(1).maybeSingle()
        if (racedJob) return NextResponse.json({ success: true, duplicate: true, jobId: racedJob.id, status: racedJob.status, total: body.records.length, message: 'Import déjà soumis; aucune nouvelle tâche créée.' }, { status: 200 })
      }
      throw error
    }
    return NextResponse.json({ success: true, jobId: data.id, status: 'queued', total: body.records.length, message: 'Liste ajoutée à la file de traitement.' }, { status: 202 })
  } catch (error) {
    console.error('[prospection] enqueue save list failed:', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Impossible de mettre la liste en file.' }, { status: 500 })
  }
}
