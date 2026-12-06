import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authenticateSmsDevice } from '@/lib/sms/device-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const auth = await authenticateSmsDevice(request)
  if ('response' in auth) return auth.response

  const result = await db.query<{ id: string; to_number: string; body: string; campaign_id: string | null }>(
    `WITH candidate AS (
       SELECT id
         FROM sms_messages
        WHERE user_id = $1
          AND (
            status = 'pending'
            OR (status = 'claimed' AND claimed_at < now() - interval '2 minutes')
          )
        ORDER BY created_at ASC, id ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
     )
     UPDATE sms_messages AS message
        SET status = 'claimed',
            device_id = $2,
            claimed_at = now(),
            updated_at = now()
       FROM candidate
      WHERE message.id = candidate.id
      RETURNING message.id, message.to_number, message.body, message.campaign_id`,
    [auth.device.user_id, auth.device.id],
  )

  const message = result.rows[0] ?? null
  if (message?.campaign_id) {
    await db.query(
      `UPDATE sms_campaigns SET status = 'sending', updated_at = now()
        WHERE id = $1 AND status = 'queued'`,
      [message.campaign_id],
    )
  }

  return NextResponse.json(
    { message },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
