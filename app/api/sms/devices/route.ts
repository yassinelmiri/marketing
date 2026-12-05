import { randomBytes } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission, hashToken } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

async function authorize() {
  const user = await getCurrentUser()
  if (!user) return { response: bad('Connexion requise.', 401) } as const
  const full = await hasFullWorkspaceAccess(user.role_id)
  if (!full && !(await hasPermission(user, 'sms.access'))) {
    return { response: bad('Accès SMS refusé.', 403) } as const
  }
  return { user, isAdmin: full } as const
}

export async function GET() {
  const auth = await authorize()
  if ('response' in auth) return auth.response
  const rows = await db.query(
    `SELECT id, name, phone_number, app_version, status, capacity_per_minute,
            last_seen_at, created_at,
            (status='active' AND token_expires_at>now()
             AND last_seen_at>now()-interval '2 minutes') AS online
       FROM sms_devices
      WHERE status <> 'revoked' AND ($1::boolean OR user_id = $2)
      ORDER BY created_at DESC
      LIMIT 200`,
    [auth.isAdmin, auth.user.id],
  )
  return NextResponse.json({ devices: rows.rows }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorize()
  if ('response' in auth) return auth.response
  if (!auth.isAdmin) return bad('La gestion des appareils SMS est réservée aux administrateurs.', 403)
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return bad('Requête invalide.') }
  if (body.action !== 'pairing-code') return bad('Action inconnue.')
  const code = randomBytes(24).toString('base64url')
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000)
  await db.query(`DELETE FROM sms_pairing_codes WHERE expires_at < now() OR used_at IS NOT NULL`)
  await db.query(
    `INSERT INTO sms_pairing_codes(user_id, code_hash, expires_at) VALUES ($1,$2,$3)`,
    [auth.user.id, hashToken(code), expiresAt],
  )
  return NextResponse.json({ pairingCode: code, expiresAt }, { status: 201 })
}

export async function PATCH(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorize()
  if ('response' in auth) return auth.response
  if (!auth.isAdmin) return bad('La gestion des appareils SMS est réservée aux administrateurs.', 403)
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return bad('Requête invalide.') }
  const id = String(body.deviceId ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return bad('Identifiant appareil invalide.')
  const result = await db.query(
    `UPDATE sms_devices SET status='revoked', revoked_at=now(), token_hash=NULL
      WHERE id=$1 AND ($2::boolean OR user_id=$3) AND status<>'revoked'
      RETURNING id`,
    [id, auth.isAdmin, auth.user.id],
  )
  if (!result.rowCount) return bad('Appareil introuvable.', 404)
  return NextResponse.json({ success: true })
}