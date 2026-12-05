import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { hashToken } from '@/lib/auth'

export type SmsDevice = {
  id: string
  user_id: string
  name: string
  status: string
  token_expires_at: string
  capacity_per_minute: number
}

/**
 * المصادقة عبر Authorization: Bearer <device_token>
 * تعيد { device } أو { response } عند الفشل.
 */
export async function authenticateSmsDevice(request: NextRequest) {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header)
  if (!match) {
    return { response: NextResponse.json({ error: 'Token manquant.' }, { status: 401 }) } as const
  }
  const token = match[1].trim()
  const tokenHash = hashToken(token)

  const result = await db.query<SmsDevice>(
    `SELECT id, user_id, name, status, token_expires_at, capacity_per_minute
       FROM sms_devices
      WHERE token_hash = $1
        AND status = 'active'
        AND token_expires_at > now()
      LIMIT 1`,
    [tokenHash],
  )
  const device = result.rows[0]
  if (!device) {
    return { response: NextResponse.json({ error: 'Appareil non autorisé.' }, { status: 401 }) } as const
  }

  // تحديث presence
  await db.query(`UPDATE sms_devices SET last_seen_at = now() WHERE id = $1`, [device.id])

  return { device } as const
}