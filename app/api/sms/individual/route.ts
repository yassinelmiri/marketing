import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

async function authorize() {
  const user = await getCurrentUser()
  if (!user) return { response: bad('Connexion requise.', 401) } as const
  const full = await hasFullWorkspaceAccess(user.role_id)
  if (!full && !(await hasPermission(user, 'sms.access'))) return { response: bad('Accès SMS refusé.', 403) } as const
  return { user, isAdmin: full } as const
}

function normalizeE164(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, '')
  const normalized = compact.startsWith('00') ? `+${compact.slice(2)}` : compact
  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null
}

export async function GET() {
  const auth = await authorize()
  if ('response' in auth) return auth.response
  const devices = await db.query(
    `SELECT d.id,d.name,d.phone_number,d.app_version,d.status,d.last_seen_at,
            (d.status='active' AND d.token_expires_at>now()
              AND d.last_seen_at>now()-interval '2 minutes') AS online
       FROM sms_devices d
       JOIN user_profiles owner ON owner.id=d.user_id
       LEFT JOIN roles role ON role.id=owner.role_id
      WHERE d.status='active' AND d.token_expires_at>now()
        AND ($1::boolean AND d.user_id=$2
          OR NOT $1::boolean AND (owner.role_id=1 OR lower(trim(coalesce(role.nom,''))) IN ('manager','gestionnaire')))
      ORDER BY d.last_seen_at DESC NULLS LAST,d.created_at DESC
      LIMIT 100`,
    [auth.isAdmin, auth.user.id],
  )
  return NextResponse.json({ devices: devices.rows }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorize()
  if ('response' in auth) return auth.response

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return bad('Requête invalide.') }

  const phone = typeof body.phone === 'string' ? normalizeE164(body.phone) : null
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  const deviceId = String(body.deviceId ?? '')
  const requestKey = String(body.requestKey ?? '')
  if (!phone) return bad('Numéro invalide. Utilise le format international E.164, par exemple +2126XXXXXXXX.')
  if (!message || message.length > 1000) return bad('Le message est obligatoire et limité à 1 000 caractères.')
  if (!/^[0-9a-f-]{36}$/i.test(deviceId)) return bad('Sélectionne un téléphone Android.')
  if (!/^[0-9a-f-]{36}$/i.test(requestKey)) return bad('Identifiant de requête invalide.')

  const client = await db.connect()
  try {
    await client.query('BEGIN')

    const existing = await client.query(
      `SELECT r.id,r.status,r.created_at,r.submitted_at
         FROM sms_campaign_recipients r
         JOIN sms_campaigns c ON c.id=r.campaign_id
        WHERE r.idempotency_key=$1 AND c.user_id=$2
        LIMIT 1`,
      [requestKey, auth.user.id],
    )
    if (existing.rowCount) {
      await client.query('COMMIT')
      return NextResponse.json({ success: true, duplicate: true, recipient: existing.rows[0] }, { status: 200 })
    }

    const device = await client.query(
      `SELECT d.id FROM sms_devices d
        JOIN user_profiles owner ON owner.id=d.user_id
        LEFT JOIN roles role ON role.id=owner.role_id
       WHERE d.id=$1 AND d.status='active' AND d.token_expires_at>now()
         AND d.last_seen_at>now()-interval '2 minutes'
         AND ($2::boolean AND d.user_id=$3
           OR NOT $2::boolean AND (owner.role_id=1 OR lower(trim(coalesce(role.nom,''))) IN ('manager','gestionnaire')))
       FOR UPDATE OF d`,
      [deviceId, auth.isAdmin, auth.user.id],
    )
    if (!device.rowCount) throw new Error('Téléphone indisponible ou non autorisé. Vérifie sa connexion.')

    // Match canonical E.164 values and Moroccan local formats when destination is +212.
    const contact = await client.query(
      `SELECT c.id
         FROM contacts c
         JOIN LATERAL (
           SELECT CASE
             WHEN compact LIKE '+%' THEN compact
             WHEN compact LIKE '00%' THEN '+' || substring(compact FROM 3)
             WHEN compact ~ '^212[567][0-9]{8}$' THEN '+' || compact
             WHEN $1 LIKE '+212%' AND compact ~ '^0[567][0-9]{8}$'
               THEN '+212' || substring(compact FROM 2)
             ELSE compact
           END AS phone_e164
           FROM (
             SELECT regexp_replace(trim(coalesce(candidate.phone,'')), '[[:space:]().-]', '', 'g') AS compact
               FROM (VALUES (c.mobile),(c.telephone)) AS candidate(phone)
           ) normalized
         ) matched ON matched.phone_e164=$1
        ORDER BY c.id
        LIMIT 1
        FOR SHARE OF c`,
      [phone],
    )
    if (!contact.rowCount) throw new Error('Envoi refusé : aucun contact CRM ne correspond à ce numéro. Vérifie le numéro mobile ou téléphone enregistré dans le contact.')

    const consent = await client.query(
      `SELECT 1 FROM sms_contact_consents
        WHERE contact_id=$1 AND status='granted'
          AND consented_at IS NOT NULL
          AND length(trim(source))>0
          AND length(trim(proof))>0
          AND revoked_at IS NULL
        FOR SHARE`,
      [contact.rows[0].id],
    )
    if (!consent.rowCount) throw new Error('Envoi refusé : ce contact existe, mais son consentement SMS explicite est absent, incomplet ou révoqué. Enregistre sa preuve de consentement avant l’envoi.')

    const suppression = await client.query(
      `SELECT 1 FROM sms_suppressions
        WHERE regexp_replace(trim(phone_e164), '[[:space:]().-]', '', 'g')=$1
        LIMIT 1`,
      [phone],
    )
    if (suppression.rowCount) throw new Error('Envoi refusé : ce numéro est inscrit sur la liste STOP.')

    const campaign = await client.query(
      `INSERT INTO sms_campaigns(user_id,device_id,name,message,status,source,total_count,started_at)
       VALUES($1,$2,'Envoi individuel',$3,'sending','individual',1,now())
       RETURNING id`,
      [auth.user.id, deviceId, message],
    )
    const recipient = await client.query(
      `INSERT INTO sms_campaign_recipients(campaign_id,contact_id,phone_e164,idempotency_key)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
       RETURNING id,status,created_at,submitted_at`,
      [campaign.rows[0].id, contact.rows[0].id, phone, requestKey],
    )
    if (!recipient.rowCount) {
      await client.query('ROLLBACK')
      const duplicate = await db.query(
        `SELECT r.id,r.status,r.created_at,r.submitted_at
           FROM sms_campaign_recipients r JOIN sms_campaigns c ON c.id=r.campaign_id
          WHERE r.idempotency_key=$1 AND c.user_id=$2 LIMIT 1`,
        [requestKey, auth.user.id],
      )
      if (!duplicate.rowCount) return bad('Cette demande a déjà été traitée.', 409)
      return NextResponse.json({ success: true, duplicate: true, recipient: duplicate.rows[0] })
    }
    await client.query(
      `INSERT INTO sms_message_events(recipient_id,device_id,event_type,detail)
       VALUES($1,$2,'queued','Envoi individuel ajouté à la file Android')`,
      [recipient.rows[0].id, deviceId],
    )
    await client.query('COMMIT')
    return NextResponse.json({
      success: true,
      recipient: recipient.rows[0],
      message: 'SMS ajouté à la file Android. Le téléphone doit le soumettre avec sa SIM.',
    }, { status: 201 })
  } catch (error) {
    await client.query('ROLLBACK')
    const message = error instanceof Error ? error.message : ''
    const safe = message.startsWith('Téléphone indisponible')
      || message.startsWith('Envoi refusé')
    console.error('[sms/individual] queue failed:', error)
    return bad(safe ? message : 'Impossible de préparer cet envoi SMS.', safe ? 403 : 500)
  } finally {
    client.release()
  }
}
 THEN '+' || compact
             WHEN $1 LIKE '+212%' AND compact ~ '^0[567][0-9]{8}
    const suppression = await client.query(
      `SELECT 1 FROM sms_suppressions
        WHERE regexp_replace(trim(phone_e164), '[[:space:]().-]', '', 'g')=$1
        LIMIT 1`,
      [phone],
    )
    if (suppression.rowCount) throw new Error('Envoi refusé : ce numéro est inscrit sur la liste STOP.')

    const campaign = await client.query(
      `INSERT INTO sms_campaigns(user_id,device_id,name,message,status,source,total_count,started_at)
       VALUES($1,$2,'Envoi individuel',$3,'sending','individual',1,now())
       RETURNING id`,
      [auth.user.id, deviceId, message],
    )
    const recipient = await client.query(
      `INSERT INTO sms_campaign_recipients(campaign_id,contact_id,phone_e164,idempotency_key)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
       RETURNING id,status,created_at,submitted_at`,
      [campaign.rows[0].id, contact.rows[0].id, phone, requestKey],
    )
    if (!recipient.rowCount) {
      await client.query('ROLLBACK')
      const duplicate = await db.query(
        `SELECT r.id,r.status,r.created_at,r.submitted_at
           FROM sms_campaign_recipients r JOIN sms_campaigns c ON c.id=r.campaign_id
          WHERE r.idempotency_key=$1 AND c.user_id=$2 LIMIT 1`,
        [requestKey, auth.user.id],
      )
      if (!duplicate.rowCount) return bad('Cette demande a déjà été traitée.', 409)
      return NextResponse.json({ success: true, duplicate: true, recipient: duplicate.rows[0] })
    }
    await client.query(
      `INSERT INTO sms_message_events(recipient_id,device_id,event_type,detail)
       VALUES($1,$2,'queued','Envoi individuel ajouté à la file Android')`,
      [recipient.rows[0].id, deviceId],
    )
    await client.query('COMMIT')
    return NextResponse.json({
      success: true,
      recipient: recipient.rows[0],
      message: 'SMS ajouté à la file Android. Le téléphone doit le soumettre avec sa SIM.',
    }, { status: 201 })
  } catch (error) {
    await client.query('ROLLBACK')
    const message = error instanceof Error ? error.message : ''
    const safe = message.startsWith('Téléphone indisponible')
      || message.startsWith('Envoi refusé')
    console.error('[sms/individual] queue failed:', error)
    return bad(safe ? message : 'Impossible de préparer cet envoi SMS.', safe ? 403 : 500)
  } finally {
    client.release()
  }
}

               THEN '+212' || substring(compact FROM 2)
             ELSE compact
           END AS phone_e164
           FROM (
             SELECT regexp_replace(trim(coalesce(candidate.phone,'')), '[[:space:]().-]', '', 'g') AS compact
               FROM (VALUES (c.mobile),(c.telephone)) AS candidate(phone)
           ) normalized
         ) matched ON matched.phone_e164=$1
        ORDER BY c.id
        LIMIT 1
        FOR SHARE OF c`,
      [phone],
    )
    if (!contact.rowCount) throw new Error('Envoi refusé : aucun contact CRM ne correspond à ce numéro. Vérifie le numéro mobile ou téléphone enregistré dans le contact.')

    const consent = await client.query(
      `SELECT 1 FROM sms_contact_consents
        WHERE contact_id=$1 AND status='granted'
          AND consented_at IS NOT NULL
          AND length(trim(source))>0
          AND length(trim(proof))>0
          AND revoked_at IS NULL
        FOR SHARE`,
      [contact.rows[0].id],
    )
    if (!consent.rowCount) throw new Error('Envoi refusé : ce contact existe, mais son consentement SMS explicite est absent, incomplet ou révoqué. Enregistre sa preuve de consentement avant l’envoi.')

    const suppression = await client.query(
      `SELECT 1 FROM sms_suppressions
        WHERE regexp_replace(trim(phone_e164), '[[:space:]().-]', '', 'g')=$1
        LIMIT 1`,
      [phone],
    )
    if (suppression.rowCount) throw new Error('Envoi refusé : ce numéro est inscrit sur la liste STOP.')

    const campaign = await client.query(
      `INSERT INTO sms_campaigns(user_id,device_id,name,message,status,source,total_count,started_at)
       VALUES($1,$2,'Envoi individuel',$3,'sending','individual',1,now())
       RETURNING id`,
      [auth.user.id, deviceId, message],
    )
    const recipient = await client.query(
      `INSERT INTO sms_campaign_recipients(campaign_id,contact_id,phone_e164,idempotency_key)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
       RETURNING id,status,created_at,submitted_at`,
      [campaign.rows[0].id, contact.rows[0].id, phone, requestKey],
    )
    if (!recipient.rowCount) {
      await client.query('ROLLBACK')
      const duplicate = await db.query(
        `SELECT r.id,r.status,r.created_at,r.submitted_at
           FROM sms_campaign_recipients r JOIN sms_campaigns c ON c.id=r.campaign_id
          WHERE r.idempotency_key=$1 AND c.user_id=$2 LIMIT 1`,
        [requestKey, auth.user.id],
      )
      if (!duplicate.rowCount) return bad('Cette demande a déjà été traitée.', 409)
      return NextResponse.json({ success: true, duplicate: true, recipient: duplicate.rows[0] })
    }
    await client.query(
      `INSERT INTO sms_message_events(recipient_id,device_id,event_type,detail)
       VALUES($1,$2,'queued','Envoi individuel ajouté à la file Android')`,
      [recipient.rows[0].id, deviceId],
    )
    await client.query('COMMIT')
    return NextResponse.json({
      success: true,
      recipient: recipient.rows[0],
      message: 'SMS ajouté à la file Android. Le téléphone doit le soumettre avec sa SIM.',
    }, { status: 201 })
  } catch (error) {
    await client.query('ROLLBACK')
    const message = error instanceof Error ? error.message : ''
    const safe = message.startsWith('Téléphone indisponible')
      || message.startsWith('Envoi refusé')
    console.error('[sms/individual] queue failed:', error)
    return bad(safe ? message : 'Impossible de préparer cet envoi SMS.', safe ? 403 : 500)
  } finally {
    client.release()
  }
}
