import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authenticateSmsDevice } from '@/lib/sms/device-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/mobile/messages/:id/status
 * Body: { status: 'sent' | 'failed', error?: string }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateSmsDevice(request)
  if ('response' in auth) return auth.response
  const { device } = auth

  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Identifiant invalide.' }, { status: 400 })
  }

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }
  const status = String(body.status ?? '')
  if (status !== 'sent' && status !== 'failed') {
    return NextResponse.json({ error: 'Statut inconnu.' }, { status: 400 })
  }
  const error = body.error ? String(body.error).slice(0, 500) : null

  const result = await db.query(
    `UPDATE sms_messages
        SET status = $1,
            sent_at   = CASE WHEN $1 = 'sent'   THEN now() ELSE sent_at   END,
            failed_at = CASE WHEN $1 = 'failed' THEN now() ELSE failed_at END,
            error     = $2
      WHERE id = $3
        AND device_id = $4
        AND user_id = $5
        AND status = 'claimed'
      RETURNING campaign_id`,
    [status, error, id, device.id, device.user_id],
  )
  if (!result.rowCount) {
    return NextResponse.json({ error: 'Message introuvable ou déjà traité.' }, { status: 404 })
  }

  const campaignId = result.rows[0].campaign_id as string | null
  if (campaignId) {
    // حدّث عدادات الحملة
    await db.query(
      `UPDATE sms_campaigns c
          SET sent = (SELECT count(*) FROM sms_messages WHERE campaign_id = c.id AND status = 'sent'),
              failed = (SELECT count(*) FROM sms_messages WHERE campaign_id = c.id AND status = 'failed'),
              finished_at = CASE
                WHEN (SELECT count(*) FROM sms_messages WHERE campaign_id = c.id AND status IN ('pending','claimed')) = 0
                THEN now() ELSE finished_at END,
              status = CASE
                WHEN (SELECT count(*) FROM sms_messages WHERE campaign_id = c.id AND status IN ('pending','claimed')) = 0
                THEN 'done' ELSE status END
        WHERE c.id = $1`,
      [campaignId],
    )
  }

  return NextResponse.json({ success: true })
}