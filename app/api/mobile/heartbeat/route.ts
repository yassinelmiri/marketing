import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { hashToken } from '@/lib/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Authenticated presence check; never reads or sends SMS. A valid first heartbeat activates pending devices. */
export async function POST(request: NextRequest) {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header)
  if (!match) {
    return NextResponse.json({ error: 'Token manquant.' }, { status: 401 })
  }

  const tokenHash = hashToken(match[1].trim())
  let body: Record<string, unknown> = {}
  try { body = await request.json() } catch { /* Optional metadata only. */ }

  const appVersion = typeof body.appVersion === 'string' ? body.appVersion.slice(0, 40) : null
  const result = await db.query<{ id: string; last_seen_at: string }>(
    `UPDATE sms_devices
        SET status = 'active',
            last_seen_at = now(),
            app_version = COALESCE($2, app_version)
      WHERE token_hash = $1
        AND status IN ('pending', 'active')
        AND token_expires_at > now()
        AND revoked_at IS NULL
      RETURNING id, last_seen_at`,
    [tokenHash, appVersion],
  )
  const device = result.rows[0]
  if (!device) {
    return NextResponse.json({ error: 'Appareil révoqué ou expiré.' }, { status: 401 })
  }

  return NextResponse.json(
    { connected: true, deviceId: device.id, lastSeenAt: device.last_seen_at },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
