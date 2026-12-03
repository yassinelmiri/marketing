import 'server-only'

import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { cookies } from 'next/headers'
import { db } from '@/lib/db'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

const scrypt = promisify(scryptCallback)
export const SESSION_COOKIE = 'marketing_session'
const SESSION_TTL_DAYS = 14

export type LocalUser = {
  id: number
  prenom: string
  nom: string
  email: string
  role_id: number
  telephone: string | null
  address: string | null
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function hashPassword(password: string) {
  if (password.length < 12 || password.length > 128) {
    throw new Error('Le mot de passe doit contenir entre 12 et 128 caractères.')
  }
  const salt = randomBytes(16).toString('hex')
  const derived = (await scrypt(password, salt, 64)) as Buffer
  return `scrypt$${salt}$${derived.toString('hex')}`
}

export async function verifyPassword(password: string, encoded: string) {
  const [algorithm, salt, expectedHex] = encoded.split('$')
  if (algorithm !== 'scrypt' || !salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) {
    return false
  }
  const actual = (await scrypt(password, salt, 64)) as Buffer
  const expected = Buffer.from(expectedHex, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export async function createUserSession(userId: number, request?: Request) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
  const forwarded = request?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
  const userAgent = request?.headers.get('user-agent')?.slice(0, 500) ?? null

  await db.query(
    `INSERT INTO user_sessions (user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, expiresAt, forwarded, userAgent],
  )

  const store = await cookies()
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })
}

export async function destroyCurrentSession() {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (token) {
    await db.query('DELETE FROM user_sessions WHERE token_hash = $1', [hashToken(token)])
  }
  store.delete(SESSION_COOKIE)
}

export async function getCurrentUser(): Promise<LocalUser | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (!token) return null

  const result = await db.query<LocalUser>(
    `SELECT p.id, p.prenom, p.nom, p.email, p.role_id, p.telephone, p.address
       FROM user_sessions s
       JOIN user_profiles p ON p.id = s.user_id
      WHERE s.token_hash = $1
        AND s.expires_at > now()
        AND p.is_active = true
      LIMIT 1`,
    [hashToken(token)],
  )
  return result.rows[0] ?? null
}

export async function hasPermission(user: LocalUser, permissionCode: string) {
  if (await hasFullWorkspaceAccess(user.role_id)) return true
  const result = await db.query<{ granted: boolean }>(
    `SELECT COALESCE(up.granted, rp.permission_id IS NOT NULL, false) AS granted
       FROM permissions p
       LEFT JOIN role_permissions rp
         ON rp.permission_id = p.id AND rp.role_id = $2
       LEFT JOIN user_permissions up
         ON up.permission_id = p.id AND up.user_id = $1
      WHERE p.code = $3
      LIMIT 1`,
    [user.id, user.role_id, permissionCode],
  )
  return result.rows[0]?.granted ?? false
}
