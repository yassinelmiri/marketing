import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authenticateSmsDevice } from '@/lib/sms/device-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Authenticated presence check; this endpoint never reads or sends SMS. */
export async function POST(request: NextRequest) {
  const auth = await authenticateSmsDevice(request)
  if ('response' in auth) return auth.response

  let body: Record<string, unknown> = {}
  try { body = await request.json() } catch { /* Optional metadata only. */ }

  const appVersion = typeof body.appVersion === 'string' ? body.appVersion.slice(0, 40) : null
  const result = await db.query<{ last_seen_at: string }>(
    `UPDATE sms_devices
        SET last_seen_at = now(),
            app_version = COALESCE($2, app_version)
      WHERE id = $1 AND status = 'active' AND token_expires_at > now()
      RETURNING last_seen_at`,
    [auth.device.id, appVersion],
  )
  if (!result.rowCount) {
    return NextResponse.json({ error: 'Appareil révoqué ou expiré.' }, { status: 401 })
  }
  return NextResponse.json(
    { connected: true, lastSeenAt: result.rows[0].last_seen_at },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
