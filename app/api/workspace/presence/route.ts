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
    const presence = await db.query(
      `WITH current_role AS (
         SELECT lower(trim(COALESCE(nom, ''))) AS role_name
           FROM roles WHERE id = $2 LIMIT 1
       ),
       refreshed AS (
         INSERT INTO workspace_presence (user_id, last_seen_at)
         VALUES ($1, now())
         ON CONFLICT (user_id) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at
         RETURNING user_id
       )
       SELECT CASE
         WHEN $3::bigint = 1 OR (SELECT role_name FROM current_role) IN ('manager', 'gestionnaire')
         THEN COALESCE(
           (SELECT array_agg(active.user_id ORDER BY active.user_id)
              FROM (
                SELECT user_id FROM workspace_presence
                 WHERE last_seen_at >= now() - interval '90 seconds'
                UNION
                SELECT user_id FROM refreshed
              ) active),
           ARRAY[]::bigint[]
         )
         ELSE ARRAY[$1::bigint]
       END AS online_user_ids`,
      [user.id, user.role_id, user.role_id],
    )

    const onlineUserIds = Array.isArray(presence.rows[0]?.online_user_ids)
      ? presence.rows[0].online_user_ids.map(Number)
      : [Number(user.id)]

    return NextResponse.json({ onlineUserIds }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    })
  } catch (error) {
    console.error('[workspace/presence] PostgreSQL query failed:', error)
    return NextResponse.json({ error: 'Impossible de mettre à jour la présence.' }, { status: 500 })
  }
}
