import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin

  const user = await getCurrentUser()
  if (!user) return bad('Connexion requise.', 401)
  const full = await hasFullWorkspaceAccess(user.role_id)
  if (!full && !(await hasPermission(user, 'sms.access'))) {
    return bad('Accès SMS refusé.', 403)
  }

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return bad('Requête invalide.') }

  const text = String(body.body ?? '').trim()
  if (!text) return bad('Message vide.')
  if (text.length > 1000) return bad('Message trop long (1000 caractères max).')

  // Envoi individuel
  if (body.to) {
    const to = String(body.to).trim()
    if (!/^\+?[0-9\s().-]{6,24}$/.test(to)) return bad('Numéro invalide.')
    const result = await db.query<{ id: string }>(
      `INSERT INTO sms_messages(user_id, to_number, body)
       VALUES ($1,$2,$3) RETURNING id`,
      [user.id, to, text],
    )
    return NextResponse.json(
      { queued: 1, messageId: result.rows[0].id },
      { status: 201 },
    )
  }

  // Envoi par liste : les contacts sont liés via liste_contacts,
  // et le numéro peut être renseigné dans mobile ou telephone.
  const listId = Number(body.listId)
  if (!Number.isSafeInteger(listId) || listId <= 0) return bad('Liste ou numéro requis.')

  const canReadAll = await hasPermission(user, 'listes.read')
  if (!canReadAll) {
    const access = await db.query<{ allowed: boolean }>(
      `SELECT EXISTS (
         SELECT 1
           FROM campagne_listes cl
           JOIN campagnes c ON c.id = cl.campagne_id
          WHERE cl.liste_id = $1
            AND (
              c.user_id = $2
              OR EXISTS (
                SELECT 1 FROM campagne_membres cm
                 WHERE cm.campagne_id = c.id AND cm.user_id = $2
              )
            )
       ) AS allowed`,
      [listId, user.id],
    )
    if (!access.rows[0]?.allowed) return bad('Accès à cette liste refusé.', 403)
  }

  const contacts = await db.query<{ phone: string }>(
    `SELECT DISTINCT phone
       FROM (
         SELECT COALESCE(
           NULLIF(regexp_replace(trim(c.mobile), '[[:space:]]', '', 'g'), ''),
           NULLIF(regexp_replace(trim(c.telephone), '[[:space:]]', '', 'g'), '')
         ) AS phone
           FROM liste_contacts lc
           JOIN contacts c ON c.id = lc.contact_id
          WHERE lc.liste_id = $1
            AND COALESCE(NULLIF(trim(c.mobile), ''), NULLIF(trim(c.telephone), '')) IS NOT NULL
       ) contact_numbers
      WHERE phone ~ '^\\+?[0-9().-]{6,24}$'
      ORDER BY phone`,
    [listId],
  )

  if (!contacts.rowCount) {
    return bad('Aucun numéro de téléphone valide dans cette liste.', 404)
  }

  const campaignName = String(body.name ?? `Campagne ${new Date().toISOString()}`).trim().slice(0, 200)
  const phones = contacts.rows.map((contact) => contact.phone)
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const campaign = await client.query<{ id: string }>(
      `INSERT INTO sms_campaigns(user_id, name, body, list_id, status, total)
       VALUES ($1,$2,$3,$4,'queued',$5) RETURNING id`,
      [user.id, campaignName || 'Campagne SMS', text, listId, phones.length],
    )
    const campaignId = campaign.rows[0].id

    await client.query(
      `INSERT INTO sms_messages(user_id, campaign_id, to_number, body)
       SELECT $1, $2, phone, $3
         FROM unnest($4::text[]) AS numbers(phone)`,
      [user.id, campaignId, text, phones],
    )

    await client.query('COMMIT')
    return NextResponse.json({ campaignId, total: phones.length }, { status: 201 })
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('[sms] list campaign enqueue failed:', e)
    return bad('Impossible de créer la campagne SMS.', 500)
  } finally {
    client.release()
  }
}
