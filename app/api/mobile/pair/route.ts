import { randomBytes } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { hashToken } from '@/lib/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** One-time pairing. A device becomes active only after its credentials are created. */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const code = String(body.pairingCode ?? body.code ?? '').trim()
  const name = String(body.deviceName ?? body.name ?? '').trim() || 'Android'
  const phoneNumber = body.phoneNumber ? String(body.phoneNumber).trim() : null
  const appVersion = body.appVersion ? String(body.appVersion).trim() : null
  if (!code) return NextResponse.json({ error: 'Code requis.' }, { status: 400 })

  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const expiresAt = new Date(Date.now() + 365 * 24 * 3600 * 1000)
  const client = await db.connect()

  try {
    await client.query('BEGIN')
    const found = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM sms_pairing_codes
        WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now()
        LIMIT 1 FOR UPDATE`,
      [hashToken(code)],
    )
    const pairing = found.rows[0]
    if (!pairing) {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Code invalide ou expiré.' }, { status: 400 })
    }

    const device = await client.query<{ id: string }>(
      `INSERT INTO sms_devices
        (user_id, name, phone_number, app_version, status, token_hash, token_expires_at, last_seen_at)
       VALUES ($1, $2, $3, $4, 'pending', $5, $6, now())
       RETURNING id`,
      [pairing.user_id, name, phoneNumber, appVersion, tokenHash, expiresAt],
    )
    const deviceId = device.rows[0].id
    const consumed = await client.query(
      `UPDATE sms_pairing_codes SET used_at = now(), device_id = $2
        WHERE id = $1 AND used_at IS NULL AND expires_at > now()`,
      [pairing.id, deviceId],
    )
    if (!consumed.rowCount) throw new Error('Pairing code was already consumed')

    await client.query('COMMIT')
    return NextResponse.json({ deviceId, accessToken: token, token, expiresAt })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
