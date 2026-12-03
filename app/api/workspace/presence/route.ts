import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Refresh the current user's presence and return currently active members. */
export async function POST() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })

  try {
    await db.query(
      `INSERT INTO workspace_presence (user_id, last_seen_at)
       VALUES ($1, now())
       ON CONFLICT (user_id) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at`,
      [user.id],
    )

    const roleResult = await db.query('SELECT nom FROM roles WHERE id=$1 LIMIT 1', [user.role_id])
    const roleName = String(roleResult.rows[0]?.nom ?? '').trim().toLocaleLowerCase('fr')
    const canReadTeam = Number(user.role_id) === 1 || roleName === 'manager' || roleName === 'gestionnaire'
    const presence = canReadTeam
      ? await db.query('SELECT user_id FROM workspace_presence WHERE last_seen_at >= now() - interval \'90 seconds\'')
      : { rows: [{ user_id: user.id }] }

    return NextResponse.json({ onlineUserIds: presence.rows.map((row) => Number(row.user_id)) }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    })
  } catch (error) {
    console.error('[workspace/presence] PostgreSQL query failed:', error)
    return NextResponse.json({ error: 'Impossible de mettre à jour la présence.' }, { status: 500 })
  }
}
