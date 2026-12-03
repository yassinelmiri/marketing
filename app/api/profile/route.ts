import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hashPassword } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function clean(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export async function PATCH(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'En-tête Origin manquant.', forbidden: 'Origine non autorisée.' })
  if (originError) return originError

  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Session expirée. Reconnectez-vous.' }, { status: 401 })

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const prenom = clean(body.prenom, 80)
  const nom = clean(body.nom, 80)
  const email = clean(body.email, 254).toLowerCase()
  const telephone = clean(body.telephone, 40)
  const address = clean(body.address, 240)
  const password = typeof body.password === 'string' ? body.password : ''

  if (!prenom || !nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Prénom, nom et adresse e-mail valides obligatoires.' }, { status: 400 })
  }
  if (password && (password.length < 12 || password.length > 128)) {
    return NextResponse.json({ error: 'Le mot de passe doit contenir entre 12 et 128 caractères.' }, { status: 400 })
  }
  if (process.env.ROOT_ADMIN_EMAIL?.trim().toLowerCase() === user.email.toLowerCase() && email !== user.email.toLowerCase()) {
    return NextResponse.json({ error: 'L’adresse e-mail de l’administrateur principal est protégée.' }, { status: 403 })
  }

  try {
    if (password) {
      const passwordHash = await hashPassword(password)
      const client = await db.connect()
      try {
        await client.query('BEGIN')
        await client.query(
          `UPDATE user_profiles
              SET prenom=$2, nom=$3, email=$4, telephone=$5, address=$6, password_hash=$7
            WHERE id=$1`,
          [user.id, prenom, nom, email, telephone || null, address || null, passwordHash],
        )
        // A password change revokes every existing session, including this one.
        await client.query('DELETE FROM user_sessions WHERE user_id = $1', [user.id])
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    } else {
      await db.query(
        `UPDATE user_profiles
            SET prenom=$2, nom=$3, email=$4, telephone=$5, address=$6
          WHERE id=$1`,
        [user.id, prenom, nom, email, telephone || null, address || null],
      )
    }
    const response = NextResponse.json({
      success: true,
      message: password ? 'Profil et mot de passe mis à jour. Reconnectez-vous.' : 'Profil mis à jour avec succès.',
      user: { prenom, nom, email, telephone, address },
      requiresLogin: Boolean(password),
    })
    if (password) response.cookies.delete('marketing_session')
    return response
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') return NextResponse.json({ error: 'Cette adresse e-mail est déjà utilisée.' }, { status: 409 })
    console.error('[profile] update failed:', error)
    return NextResponse.json({ error: 'Mise à jour du profil impossible.' }, { status: 500 })
  }
}
