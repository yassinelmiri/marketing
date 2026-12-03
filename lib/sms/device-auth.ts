import 'server-only'

import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { hashToken } from '@/lib/auth'

export async function authenticateSmsDevice(request: NextRequest) {
  const authorization = request.headers.get('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (token.length < 32 || token.length > 256) {
    return { response: NextResponse.json({ error: 'Authentification appareil requise.' }, { status: 401 }) } as const
  }
  const result = await db.query(
    `SELECT id,user_id,name,capacity_per_minute
       FROM sms_devices
      WHERE token_hash=$1 AND status='active' AND revoked_at IS NULL
        AND token_expires_at>now()
      LIMIT 1`,
    [hashToken(token)],
  )
  const device = result.rows[0]
  if (!device) return { response: NextResponse.json({ error: 'Jeton invalide, expiré ou appareil révoqué.' }, { status: 401 }) } as const
  await db.query('UPDATE sms_devices SET last_seen_at=now() WHERE id=$1', [device.id])
  return { device, userId: Number(device.user_id) } as const
}

export function smsError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}
