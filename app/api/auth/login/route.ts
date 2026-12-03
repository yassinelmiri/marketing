import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { createUserSession, verifyPassword } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'En-tête Origin manquant.', forbidden: 'Origine non autorisée.' })
  if (originError) return originError

  let body: { email?: unknown; password?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!email || !password || email.length > 254 || password.length > 128) {
    return NextResponse.json({ error: 'E-mail ou mot de passe invalide.' }, { status: 400 })
  }

  const result = await db.query<{
    id: number
    password_hash: string
    is_active: boolean
  }>(
    'SELECT id, password_hash, is_active FROM user_profiles WHERE lower(email) = $1 LIMIT 1',
    [email],
  )
  const account = result.rows[0]
  if (!account || !account.is_active || !(await verifyPassword(password, account.password_hash))) {
    return NextResponse.json({ error: 'Identifiants invalides. Vérifiez votre e-mail et votre mot de passe.' }, { status: 401 })
  }

  await createUserSession(Number(account.id), request)
  await db.query('UPDATE user_profiles SET date_dernier_login = now(), ip_address = $2 WHERE id = $1', [
    account.id,
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
  ])

  return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } })
}
