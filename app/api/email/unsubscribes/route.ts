import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { sameOriginError } from '@/lib/api/request-security'
import { authorizeEmailAccess } from '@/lib/api/email-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response
  try {
    const result = await db.query('SELECT id,email,reason,unsubscribed_at FROM email_unsubscribes ORDER BY unsubscribed_at DESC,id DESC')
    return NextResponse.json({ unsubscribes: result.rows }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[email/unsubscribes] GET failed:', error)
    return NextResponse.json({ error: 'Chargement des désabonnements impossible.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0,500) : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Adresse e-mail invalide.' }, { status: 400 })
  try {
    const client = await db.connect()
    try {
      await client.query('BEGIN')
      const existing = await client.query('SELECT id FROM email_unsubscribes WHERE lower(email)=lower($1) ORDER BY unsubscribed_at DESC LIMIT 1 FOR UPDATE',[email])
      const result = existing.rows[0]
        ? await client.query(
            'UPDATE email_unsubscribes SET email=$2,reason=$3,unsubscribed_at=now(),source=$4 WHERE id=$1 RETURNING id,email,reason,unsubscribed_at',
            [existing.rows[0].id,email,reason || 'Exclusion manuelle','manual'],
          )
        : await client.query(
            'INSERT INTO email_unsubscribes (email,reason,source) VALUES ($1,$2,$3) RETURNING id,email,reason,unsubscribed_at',
            [email,reason || 'Exclusion manuelle','manual'],
          )
      await client.query('COMMIT')
      return NextResponse.json({ success: true, unsubscribe: result.rows[0] }, { status: 201 })
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally { client.release() }
  } catch (error) {
    console.error('[email/unsubscribes] POST failed:', error)
    return NextResponse.json({ error: 'Ajout à la liste d’exclusion impossible.' }, { status: 500 })
  }
}
