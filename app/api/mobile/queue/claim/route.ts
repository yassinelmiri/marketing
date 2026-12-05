import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authenticateSmsDevice } from '@/lib/sms/device-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/mobile/queue/claim
 * Header: Authorization: Bearer <device_token>
 * Body: { capacity?: number }
 * Response 204: لا رسائل
 * Response 200: { message: { id, to, body } }
 */
export async function POST(request: NextRequest) {
  const auth = await authenticateSmsDevice(request)
  if ('response' in auth) return auth.response
  const { device } = auth

  let capacity = device.capacity_per_minute
  try {
    const body = await request.json().catch(() => ({}))
    if (typeof body?.capacity === 'number' && body.capacity > 0) {
      capacity = Math.min(capacity, body.capacity)
    }
  } catch { /* ignore */ }

  // اختيار رسالة واحدة pending لهذا user (أو لهذا device تحديدًا إن وجدت)
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query<{ id: string; to_number: string; body: string }>(
      `SELECT id, to_number, body
         FROM sms_messages
        WHERE status = 'pending'
          AND user_id = $1
          AND (device_id IS NULL OR device_id = $2)
        ORDER BY created_at
        FOR UPDATE SKIP LOCKED
        LIMIT 1`,
      [device.user_id, device.id],
    )
    const msg = result.rows[0]
    if (!msg) {
      await client.query('COMMIT')
      return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
    }
    await client.query(
      `UPDATE sms_messages
          SET status = 'claimed', device_id = $2, claimed_at = now(), attempts = attempts + 1
        WHERE id = $1`,
      [msg.id, device.id],
    )
    await client.query('COMMIT')

    return NextResponse.json(
      { message: { id: msg.id, to: msg.to_number, body: msg.body } },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    client.release()
  }
}