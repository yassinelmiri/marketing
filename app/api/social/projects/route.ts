import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès au module refusé.' }, { status: 403 })
  }

  try {
    const result = await db.query(
      `WITH visible_connections AS (
         SELECT *
           FROM social_connections
          WHERE status='connected' AND ($1::boolean OR connected_by=$2)
       ),
       page_owners AS (
         SELECT platform, provider_account_id,
                COUNT(DISTINCT connected_by)::int AS shared_by_count,
                ARRAY_AGG(DISTINCT connected_by ORDER BY connected_by) AS connected_by_user_ids
           FROM visible_connections
          GROUP BY platform, provider_account_id
       ),
       unique_connections AS (
         SELECT DISTINCT ON (project_id, platform, provider_account_id)
                id, project_id, platform, provider_account_id, account_name, account_url, status,
                token_expires_at, last_checked_at, metadata, created_at, connected_by
           FROM visible_connections
          ORDER BY project_id, platform, provider_account_id, updated_at DESC NULLS LAST, id DESC
       )
       SELECT c.id, c.project_id, p.name AS project_name, p.description AS project_description,
              p.color AS project_color, p.is_active AS project_is_active,
              c.platform, c.provider_account_id, c.account_name, c.account_url, c.status,
              c.token_expires_at, c.last_checked_at, c.metadata, c.created_at, c.connected_by,
              o.shared_by_count, o.connected_by_user_ids
         FROM unique_connections c
         JOIN social_projects p ON p.id=c.project_id
         JOIN page_owners o USING (platform, provider_account_id)
        ORDER BY c.platform, c.account_name, c.created_at DESC`,
      [admin, user.id],
    )
    const projectMap = new Map<number, { id: number; name: string; description: string; color: string; is_active: boolean; connection_count: number }>()
    for (const row of result.rows) {
      const id = Number(row.project_id)
      const existing = projectMap.get(id)
      if (existing) existing.connection_count += 1
      else projectMap.set(id, {
        id,
        name: row.project_name,
        description: row.project_description ?? '',
        color: row.project_color ?? '#8b5cf6',
        is_active: row.project_is_active !== false,
        connection_count: 1,
      })
    }
    return NextResponse.json(
      { projects: [...projectMap.values()], connections: result.rows, isAdmin: admin },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (error) {
    console.error('[social/projects] GET:', error)
    return NextResponse.json({ error: 'Impossible de charger les comptes sociaux.' }, { status: 500 })
  }
}

export async function POST() {
  return NextResponse.json({ error: 'La création de projets Social Media est désactivée.' }, { status: 410 })
}
