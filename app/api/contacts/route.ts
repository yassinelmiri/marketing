import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import { getContactDateToExclusive, normalizeContactIds, normalizeContactPagination, normalizeContactSearch, validateContactDateRange } from '@/lib/contacts/query-utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const COLUMNS = 'id,nom,prenom,reseau_social,telephone,mobile,address,code_postal,ville,pays,age,email,profile,date_creation,date_modification,created_by,commentaire'
const FIELDS = ['nom','prenom','reseau_social','telephone','mobile','address','code_postal','ville','pays','age','email','profile','commentaire'] as const

async function authorize() {
  const user = await getCurrentUser()
  if (!user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) } as const
  const canReadAll = await hasPermission(user, 'listes.read')
  let assignedListIds: number[] = []
  if (!canReadAll) {
    const assigned = await db.query(
      `SELECT DISTINCT cl.liste_id
         FROM campagne_listes cl
         JOIN campagne_membres cm ON cm.campagne_id = cl.campagne_id
        WHERE cm.user_id = $1`,
      [user.id],
    )
    assignedListIds = assigned.rows.map((row) => Number(row.liste_id))
  }
  return { user, canReadAll, assignedListIds } as const
}

function clean(value: unknown, max = 2000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}
function validId(value: unknown) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}
function canAccessList(auth: Exclude<Awaited<ReturnType<typeof authorize>>, {response: unknown}>, id: number) {
  return auth.canReadAll || auth.assignedListIds.includes(id)
}
function responseError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

export async function GET(request: NextRequest) {
  const auth = await authorize()
  if ('response' in auth) return auth.response

  try {
    if (request.nextUrl.searchParams.get('counts') === '1') {
      const params = auth.canReadAll ? [] : [auth.user.id]
      const filter = auth.canReadAll ? '' : 'WHERE EXISTS (SELECT 1 FROM liste_contacts lc JOIN campagne_listes cl ON cl.liste_id=lc.liste_id JOIN campagne_membres cm ON cm.campagne_id=cl.campagne_id WHERE lc.contact_id=c.id AND cm.user_id=$1)'
      const total = await db.query(`SELECT count(*)::int AS total FROM contacts c ${filter}`, params)
      const counts = await db.query(
        `SELECT lc.liste_id, count(DISTINCT lc.contact_id)::int AS contact_count
           FROM liste_contacts lc
           ${auth.canReadAll ? '' : 'JOIN campagne_listes cl ON cl.liste_id=lc.liste_id JOIN campagne_membres cm ON cm.campagne_id=cl.campagne_id'}
          ${auth.canReadAll ? '' : 'WHERE cm.user_id=$1'}
          GROUP BY lc.liste_id`,
        params,
      )
      return NextResponse.json({
        total: Number(total.rows[0]?.total ?? 0),
        listCounts: Object.fromEntries(counts.rows.map((row) => [Number(row.liste_id), Number(row.contact_count)])),
      }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }

    const { page, pageSize, from } = normalizeContactPagination(request.nextUrl.searchParams.get('page'), request.nextUrl.searchParams.get('pageSize'))
    const listId = Number(request.nextUrl.searchParams.get('listId') || 0)
    const dateFrom = request.nextUrl.searchParams.get('dateFrom') || ''
    const dateTo = request.nextUrl.searchParams.get('dateTo') || ''
    if (!validateContactDateRange(dateFrom, dateTo)) return responseError('Période de dates invalide.')
    const search = normalizeContactSearch(request.nextUrl.searchParams.get('q'))
    const values: unknown[] = []
    const where: string[] = []
    const add = (value: unknown) => { values.push(value); return '$' + values.length }

    if (listId > 0) {
      if (!Number.isSafeInteger(listId) || !canAccessList(auth, listId)) return responseError('Accès à cette liste refusé.', 403)
      where.push(`EXISTS (SELECT 1 FROM liste_contacts lc WHERE lc.contact_id=c.id AND lc.liste_id=${add(listId)})`)
    } else if (!auth.canReadAll) {
      if (!auth.assignedListIds.length) return responseError('Accès aux contacts refusé.', 403)
      where.push(`EXISTS (SELECT 1 FROM liste_contacts lc WHERE lc.contact_id=c.id AND lc.liste_id = ANY(${add(auth.assignedListIds)}::bigint[]))`)
    }
    if (search) {
      const p = add('%' + search + '%')
      where.push(`(c.nom ILIKE ${p} OR c.prenom ILIKE ${p} OR c.email ILIKE ${p} OR c.telephone ILIKE ${p} OR c.ville ILIKE ${p})`)
    }
    if (dateFrom) where.push(`c.date_creation >= ${add(dateFrom + 'T00:00:00.000Z')}`)
    const dateToExclusive = getContactDateToExclusive(dateTo)
    if (dateToExclusive) where.push(`c.date_creation < ${add(dateToExclusive)}`)

    const clause = where.length ? 'WHERE ' + where.join(' AND ') : ''
    const count = await db.query(`SELECT count(*)::int AS total FROM contacts c ${clause}`, values)
    const total = Number(count.rows[0]?.total ?? 0)
    const pageValues = [...values, pageSize, from]
    const rows = await db.query(
      `SELECT ${COLUMNS} FROM contacts c ${clause}
       ORDER BY c.date_creation DESC,c.id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      pageValues,
    )
    const ids = rows.rows.map((row) => Number(row.id))
    const links = ids.length
      ? await db.query(
          `SELECT id,liste_id,contact_id,date_ajout FROM liste_contacts
            WHERE contact_id = ANY($1::bigint[]) ORDER BY id`,
          [ids],
        )
      : { rows: [] }
    return NextResponse.json({
      contacts: rows.rows.map((row) => ({ ...row, id: Number(row.id), created_by: Number(row.created_by ?? 0) })),
      links: links.rows.map((row) => ({ ...row, id: Number(row.id), liste_id: Number(row.liste_id), contact_id: Number(row.contact_id) })),
      total, listCount: listId > 0 ? total : 0, page, pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[contacts] PostgreSQL read failed:', error)
    return responseError('Impossible de charger les contacts.', 500)
  }
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorize()
  if ('response' in auth) return auth.response
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return responseError('Requête invalide.') }

  const action = clean(body.action, 40)
  const id = validId(body.id)
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    if (action === 'set-lists') {
      const contactId = id
      const listeIds = Array.isArray(body.listeIds) ? [...new Set(body.listeIds.map(validId).filter((v): v is number => v !== null))] : []
      if (!contactId || !listeIds.length) throw new Error('Sélectionnez au moins une liste.')
      const existing = await client.query(
        `SELECT c.id FROM contacts c
          WHERE c.id=$1 AND ($2::boolean OR c.created_by=$3 OR EXISTS (
            SELECT 1 FROM liste_contacts lc JOIN campagne_listes cl ON cl.liste_id=lc.liste_id
            JOIN campagne_membres cm ON cm.campagne_id=cl.campagne_id
            WHERE lc.contact_id=c.id AND cm.user_id=$3
          ))`,
        [contactId,auth.canReadAll,auth.user.id],
      )
      if (!existing.rowCount) throw new Error('Contact introuvable ou accès refusé.')
      if (listeIds.some((list) => !canAccessList(auth, list))) throw new Error('Accès à une ou plusieurs listes refusé.')
      await client.query('DELETE FROM liste_contacts WHERE contact_id=$1', [contactId])
      for (const listId of listeIds) await client.query('INSERT INTO liste_contacts (liste_id,contact_id) VALUES ($1,$2)', [listId,contactId])
      await client.query('COMMIT')
      return NextResponse.json({ success: true })
    }

    if (action === 'import') {
      const listId = validId(body.listeId)
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 5000) as Record<string,string>[] : []
      if (!listId || !canAccessList(auth, listId)) throw new Error('Accès à la liste refusé.')
      let created = 0
      const errors: string[] = []
      for (const [index, row] of rows.entries()) {
        const value = (key: string) => clean(row[key] ?? row[key.toUpperCase()], 2000)
        const nom = value('nom') || value('Nom')
        const email = value('email') || value('Email')
        if (!nom && !email) { errors.push(`Ligne ${index + 1}: nom ou e-mail obligatoire.`); continue }
        try {
          const inserted = await client.query(
            `INSERT INTO contacts (nom,prenom,reseau_social,telephone,mobile,address,code_postal,ville,email,profile,commentaire,created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
            [nom || null,value('prenom') || null,value('raison_sociale') || value('reseau_social') || null,value('telephone') || null,value('mobile') || null,value('address') || null,value('code_postal') || null,value('ville') || null,email || null,value('profile') || null,value('commentaire') || null,auth.user.id],
          )
          await client.query('INSERT INTO liste_contacts (liste_id,contact_id) VALUES ($1,$2)', [listId, inserted.rows[0].id])
          created += 1
        } catch { errors.push(`Ligne ${index + 1}: création impossible.`) }
      }
      await client.query('COMMIT')
      return NextResponse.json({ created, errors })
    }

    if (action === 'create') {
      const nom = clean(body.nom, 200)
      const email = clean(body.email, 254)
      const listIds = Array.isArray(body.listeIds) ? [...new Set(body.listeIds.map(validId).filter((v): v is number => v !== null))] : []
      if (!nom && !email) throw new Error('Nom ou e-mail obligatoire.')
      if (listIds.some((list) => !canAccessList(auth, list))) throw new Error('Sélection de listes invalide.')
      const vals = FIELDS.map((field) => field === 'age' ? (body.age == null || body.age === '' ? null : Number(body.age)) : clean(body[field], field === 'commentaire' ? 10000 : 2000) || null)
      const cols = FIELDS.join(',')
      const placeholders = FIELDS.map((_,i) => '$' + (i + 1)).join(',')
      const inserted = await client.query(
        `INSERT INTO contacts (${cols},created_by) VALUES (${placeholders},$${FIELDS.length + 1}) RETURNING ${COLUMNS}`,
        [...vals,auth.user.id],
      )
      for (const listId of listIds) await client.query('INSERT INTO liste_contacts (liste_id,contact_id) VALUES ($1,$2)', [listId,inserted.rows[0].id])
      await client.query('COMMIT')
      return NextResponse.json({ contact: inserted.rows[0] }, { status: 201 })
    }

    if (action === 'update') {
      if (!id) throw new Error('Identifiant de contact invalide.')
      const listIds = Array.isArray(body.listeIds) ? [...new Set(body.listeIds.map(validId).filter((v): v is number => v !== null))] : []
      if (listIds.some((list) => !canAccessList(auth, list))) throw new Error('Accès à une ou plusieurs listes refusé.')
      const current = await client.query(
        `SELECT c.id FROM contacts c
          WHERE c.id=$1 AND ($2::boolean OR c.created_by=$3 OR EXISTS (
            SELECT 1 FROM liste_contacts lc JOIN campagne_listes cl ON cl.liste_id=lc.liste_id
            JOIN campagne_membres cm ON cm.campagne_id=cl.campagne_id
            WHERE lc.contact_id=c.id AND cm.user_id=$3
          ))`,
        [id,auth.canReadAll,auth.user.id],
      )
      if (!current.rowCount) throw new Error('Contact introuvable ou accès refusé.')
      const set = FIELDS.filter((field) => field in body).map((field) => field === 'age'
        ? [field, body.age == null || body.age === '' ? null : Number(body.age)]
        : [field, clean(body[field], field === 'commentaire' ? 10000 : 2000) || null])
      if (set.length) {
        const sql = set.map(([field],i) => `${field}=$${i+2}`).join(',')
        await client.query(`UPDATE contacts SET ${sql},date_modification=now() WHERE id=$1`, [id,...set.map((item) => item[1])])
      }
      if (Array.isArray(body.listeIds)) {
        await client.query('DELETE FROM liste_contacts WHERE contact_id=$1', [id])
        for (const listId of listIds) await client.query('INSERT INTO liste_contacts (liste_id,contact_id) VALUES ($1,$2)', [listId,id])
      }
      await client.query('COMMIT')
      return NextResponse.json({ success: true })
    }
    throw new Error('Action inconnue.')
  } catch (error) {
    await client.query('ROLLBACK')
    const message = error instanceof Error ? error.message : 'Opération impossible.'
    return responseError(message, message.toLowerCase().includes('accès refusé') || message.toLowerCase().includes('droits insuffisants') ? 403 : 400)
  } finally {
    client.release()
  }
}

export async function DELETE(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorize()
  if ('response' in auth) return auth.response
  if (!auth.canReadAll) return responseError('Droits insuffisants pour supprimer des contacts.', 403)
  try {
    const body = await request.json()
    const ids = normalizeContactIds(body?.ids).filter((id) => Number.isSafeInteger(id) && id > 0)
    if (!ids.length || ids.length > 50000) return responseError('Sélection invalide. Choisissez entre 1 et 50 000 contacts.')
    const result = await db.query('DELETE FROM contacts WHERE id = ANY($1::bigint[])', [ids])
    return NextResponse.json({ deleted: result.rowCount ?? 0 }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[contacts] bulk delete failed:', error)
    return responseError('Impossible de supprimer les contacts sélectionnés.', 500)
  }
}
