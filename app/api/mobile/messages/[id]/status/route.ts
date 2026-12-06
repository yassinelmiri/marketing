import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authenticateSmsDevice } from '@/lib/sms/device-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, context: Context) {
  const auth = await authenticateSmsDevice(request)
  if ('response' in auth) return auth.response

  const { id } = await context.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Identifiant SMS invalide.' }, { status: 400 })
  }

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const status = body.status === 'sent' ? 'sent' : body.status === 'failed' ? 'failed' : null
  if (!status) {
    return NextResponse.json({ error: 'Statut invalide.' }, { status: 400 })
  }
  const errorMessage = typeof body.error === 'string' ? body.error.slice(0, 500) : null

  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const updated = await client.query<{ campaign_id: string | null }>(
      `UPDATE sms_messages
          SET status = $1,
              sent_at = CASE WHEN $1 = 'sent' THEN now() ELSE sent_at END,
              error_message = CASE WHEN $1 = 'failed' THEN $2 ELSE NULL END,
              updated_at = now()
        WHERE id = $3
          AND user_id = $4
          AND device_id = $5
          AND status = 'claimed'
        RETURNING campaign_id`,
      [status, errorMessage, id, auth.device.user_id, auth.device.id],
    )

    if (!updated.rowCount) {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'SMS introuvable ou déjà traité.' }, { status: 404 })
    }

    const campaignId = updated.rows[0].campaign_id
    if (campaignId) {
      await client.query(
        `UPDATE sms_campaigns
            SET sent = (SELECT count(*)::int FROM sms_messages WHERE campaign_id = $1 AND status = 'sent'),
                failed = (SELECT count(*)::int FROM sms_messages WHERE campaign_id = $1 AND status = 'failed'),
                status = CASE
                  WHEN EXISTS (SELECT 1 FROM sms_messages WHERE campaign_id = $1 AND status IN ('pending','claimed')) THEN 'sending'
                  ELSE 'completed'
                END,
                updated_at = now()
          WHERE id = $1`,
        [campaignId],
      )
    }
    await client.query('COMMIT')
    return NextResponse.json({ success: true, status }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
