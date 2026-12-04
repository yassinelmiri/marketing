import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

function normalizeE164(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, '')
  const normalized = compact.startsWith('00') ? '+' + compact.slice(2) : compact
  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null
}

function normalizeContactPhone(value: unknown) {
  const compact = String(value ?? '').trim().replace(/[\s().-]/g, '')
  if (!compact) return null
  if (compact.startsWith('+')) return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null
  if (compact.startsWith('00')) return normalizeE164(compact)
  if (/^212[567]\d{8}$/.test(compact)) return '+' + compact
  if (/^0[567]\d{8}$/.test(compact)) return '+212' + compact.slice(1)
  return null
}

async function authorizeAdmin() {
  const user = await getCurrentUser()
  if (!user) return { response: bad('Connexion requise.', 401) } as const
  const full = await hasFullWorkspaceAccess(user.role_id)
  if (!full && !(await hasPermission(user, 'sms.access'))) return { response: bad('Accès SMS refusé.', 403) } as const
  if (!full) return { response: bad('La gestion des autorisations SMS est réservée aux administrateurs.', 403) } as const
  return { user } as const
}

export async function GET(request: NextRequest) {
  const auth = await authorizeAdmin()
  if ('response' in auth) return auth.response

  const listId = Number(request.nextUrl.searchParams.get('listId') ?? 0)
  if (!Number.isSafeInteger(listId) || listId < 1) return bad('Liste invalide.')

  const list = await db.query('SELECT id FROM listes WHERE id=$1', [listId])
  if (!list.rowCount) return bad('Liste introuvable.', 404)

  const contacts = await db.query(
    `SELECT c.id,c.nom,c.prenom,chosen.phone_e164 AS phone,
            coalesce(sp.status,'PENDING') AS consent_status,
            (o.phone_e164 IS NOT NULL OR s.phone_e164 IS NOT NULL) AS suppressed
       FROM contacts c
       JOIN liste_contacts lc ON lc.contact_id=c.id
       LEFT JOIN LATERAL (
         SELECT CASE
           WHEN compact LIKE '+%' THEN compact
           WHEN compact LIKE '00%' THEN '+' || substring(compact FROM 3)
           WHEN compact ~ '^212[567][0-9]{8}$' THEN '+' || compact
           WHEN compact ~ '^0[567][0-9]{8}$' THEN '+212' || substring(compact FROM 2)
           ELSE compact
         END AS phone_e164
         FROM (
           SELECT regexp_replace(trim(coalesce(candidate.phone,'')), '[[:space:]().-]', '', 'g') AS compact
           FROM (VALUES (c.mobile,1),(c.telephone,2)) AS candidate(phone,priority)
           WHERE trim(coalesce(candidate.phone,'')) <> ''
           ORDER BY candidate.priority
           LIMIT 1
         ) normalized
       ) chosen ON true
       LEFT JOIN sms_permissions sp ON sp.phone_e164=chosen.phone_e164
       LEFT JOIN sms_opt_outs o ON o.phone_e164=chosen.phone_e164
       LEFT JOIN sms_suppressions s ON s.phone_e164=chosen.phone_e164
      WHERE lc.liste_id=$1
      ORDER BY c.nom,c.prenom,c.id LIMIT 1000`,
    [listId],
  )
  return NextResponse.json({ contacts: contacts.rows }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorizeAdmin()
  if ('response' in auth) return auth.response

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return bad('Requête invalide.') }
  const action = String(body.action ?? '')
  if (!['grant', 'revoke', 'stop'].includes(action)) return bad('Action invalide.')

  let phones: string[] = []
  if (typeof body.phone === 'string') {
    const phone = normalizeE164(body.phone)
    if (!phone) return bad('Numéro international invalide.')
    phones = [phone]
  } else {
    const contactId = Number(body.contactId)
    if (!Number.isSafeInteger(contactId) || contactId < 1) return bad('Contact invalide.')
    const contact = await db.query('SELECT mobile,telephone FROM contacts WHERE id=$1', [contactId])
    if (!contact.rowCount) return bad('Contact introuvable.', 404)
    phones = [...new Set([
      normalizeContactPhone(contact.rows[0].mobile),
      normalizeContactPhone(contact.rows[0].telephone),
    ].filter((phone): phone is string => Boolean(phone)))]
  }

  if (!phones.length) return bad('Aucun numéro international valide pour ce contact.')

  const client = await db.connect()
  try {
    await client.query('BEGIN')
    for (const phone of phones) {
      if (action === 'grant') {
        // A simple admin toggle must never erase a STOP/unsubscribe record.
        const existingOptOut = await client.query(
          `SELECT 1
             WHERE EXISTS (SELECT 1 FROM sms_opt_outs WHERE phone_e164=$1)
                OR EXISTS (SELECT 1 FROM sms_suppressions WHERE phone_e164=$1)
             LIMIT 1`,
          [phone],
        )
        if (existingOptOut.rowCount) {
          throw new Error('Ce numéro est désinscrit (STOP). Une nouvelle autorisation explicite est nécessaire avant toute réactivation.')
        }
        // An ALLOWED status is created only by this explicit administrator action.
        await client.query(
          `INSERT INTO sms_permissions(phone_e164,status,updated_by,updated_at)
           VALUES($1,'ALLOWED',$2,now())
           ON CONFLICT(phone_e164) DO UPDATE
             SET status='ALLOWED',updated_by=EXCLUDED.updated_by,updated_at=now()`,
          [phone, auth.user.id],
        )
        await client.query(
          `INSERT INTO sms_phone_consent_events(phone_e164,event_type,source,proof,created_by)
           VALUES($1,'consent_granted','admin_action','',$2)`,
          [phone, auth.user.id],
        )
      } else {
        const reason = action === 'stop' ? 'STOP' : 'unsubscribe'
        await client.query(
          `INSERT INTO sms_permissions(phone_e164,status,updated_by,updated_at)
           VALUES($1,'OPTED_OUT',$2,now())
           ON CONFLICT(phone_e164) DO UPDATE
             SET status='OPTED_OUT',updated_by=EXCLUDED.updated_by,updated_at=now()`,
          [phone, auth.user.id],
        )
        await client.query(
          `INSERT INTO sms_opt_outs(phone_e164,reason) VALUES($1,$2)
           ON CONFLICT(phone_e164) DO UPDATE
             SET reason=EXCLUDED.reason,created_at=now()`,
          [phone, reason],
        )
        // Keep the legacy suppression row in sync while older Android clients are in use.
        await client.query(
          `INSERT INTO sms_suppressions(phone_e164,reason,source) VALUES($1,$2,'admin_action')
           ON CONFLICT(phone_e164) DO UPDATE
             SET reason=EXCLUDED.reason,source=EXCLUDED.source,created_at=now()`,
          [phone, reason],
        )
        await client.query(
          `INSERT INTO sms_phone_consent_events(phone_e164,event_type,source,proof,created_by)
           VALUES($1,$2,'admin_action','',$3)`,
          [phone, action === 'stop' ? 'stop_received' : 'consent_revoked', auth.user.id],
        )
        await client.query(
          `UPDATE sms_campaign_recipients
              SET status='rejected',lease_until=NULL,error_message=$2
            WHERE phone_e164=$1 AND status IN ('pending','processing')`,
          [phone, action === 'stop' ? 'Recipient opted out (STOP)' : 'SMS permission revoked'],
        )
        await client.query(
          `UPDATE sms_campaigns c
              SET failed_count=(
                SELECT count(*) FROM sms_campaign_recipients r
                 WHERE r.campaign_id=c.id AND r.status IN ('failed','rejected')
              ),updated_at=now()
            WHERE EXISTS (
              SELECT 1 FROM sms_campaign_recipients r
               WHERE r.campaign_id=c.id AND r.phone_e164=$1
            )`,
          [phone],
        )
      }
    }
    await client.query('COMMIT')
    return NextResponse.json({
      success: true,
      status: action === 'grant' ? 'ALLOWED' : 'OPTED_OUT',
      phones,
    })
  } catch (error) {
    await client.query('ROLLBACK')
    const message = error instanceof Error ? error.message : ''
    if (message.startsWith('Ce numéro est désinscrit')) return bad(message, 409)
    console.error('[sms/permission]', error)
    return bad('Impossible de mettre à jour le statut SMS.', 500)
  } finally {
    client.release()
  }
}
