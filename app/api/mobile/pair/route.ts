import { randomBytes } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { hashToken } from '@/lib/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/mobile/pair
 * Body: { code, name, phoneNumber?, appVersion? }
 * Response: { token, deviceId, expiresAt }
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  // Accept both the Android app contract and the legacy dashboard contract.
  const code = String(body.pairingCode ?? body.code ?? '').trim()
  const name = String(body.deviceName ?? body.name ?? '').trim() || 'Android'
  const phoneNumber = body.phoneNumber ? String(body.phoneNumber).trim() : null
  const appVersion = body.appVersion ? String(body.appVersion).trim() : null

  if (!code) return NextResponse.json({ error: 'Code requis.' }, { status: 400 })

  const codeHash = hashToken(code)

  // ابحث عن code صالح
  const found = await db.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM sms_pairing_codes
      WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now()
      LIMIT 1`,
    [codeHash],
  )
  const pairing = found.rows[0]
  if (!pairing) {
    return NextResponse.json({ error: 'Code invalide ou expiré.' }, { status: 400 })
  }

  // أنشئ device token جديد
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const expiresAt = new Date(Date.now() + 365 * 24 * 3600 * 1000) // سنة

  const device = await db.query<{ id: string }>(
    `INSERT INTO sms_devices(user_id, name, phone_number, app_version, token_hash, token_expires_at, last_seen_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())
     RETURNING id`,
    [pairing.user_id, name, phoneNumber, appVersion, tokenHash, expiresAt],
  )
  const deviceId = device.rows[0].id

  // استهلك الـ code
  await db.query(
    `UPDATE sms_pairing_codes SET used_at = now(), device_id = $2 WHERE id = $1`,
    [pairing.id, deviceId],
  )

  // accessToken/deviceId match the Android application's expected response.
  // Keep token as a backwards-compatible alias for older clients.
  return NextResponse.json({ deviceId, accessToken: token, token, expiresAt })
}