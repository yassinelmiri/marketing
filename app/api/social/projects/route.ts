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
    // Projects must be returned independently from active connections.
    // Otherwise a project with expired/revoked accounts disappears and the whole UI is hidden.
    const projectsResult = await db.query(
      `SELECT p.id, p.name, p.description, p.color, p.is_active,
              COUNT(c.id)::int AS connection_count
         FROM social_projects p
         LEFT JOIN social_connections c ON c.project_id=p.id
        WHERE ($1::boolean OR p.created_by=$2 OR EXISTS (
          SELECT 1 FROM social_connections own
           WHERE own.project_id=p.id AND own.connected_by=$2
        ) OR EXISTS (
          SELECT 1 FROM social_project_members pm
           WHERE pm.project_id=p.id AND pm.user_id=$2
        ))
        GROUP BY p.id
        ORDER BY p.created_at ASC, p.id ASC`,
      [admin, user.id],
    )

    const connectionsResult = await db.query(
      `WITH visible_connections AS (
         SELECT *
           FROM social_connections
          WHERE ($1::boolean OR connected_by=$2)
       ),
       page_owners AS (
         SELECT platform, provider_account_id,
                COUNT(DISTINCT connected_by)::int AS shared_by_count,
                ARRAY_AGG(DISTINCT connected_by ORDER BY connected_by) AS connected_by_user_ids
           FROM visible_connections
          WHERE status='connected'
          GROUP BY platform, provider_account_id
       ),
       unique_connections AS (
         SELECT DISTINCT ON (project_id, platform, provider_account_id)
                id, project_id, platform, provider_account_id, account_name, account_url, status,
                token_expires_at, last_checked_at, metadata, created_at, connected_by
           FROM visible_connections
          ORDER BY project_id, platform, provider_account_id, updated_at DESC NULLS LAST, id DESC
       )
       SELECT c.id, c.project_id, c.platform, c.provider_account_id,
              c.account_name, c.account_url, c.status, c.token_expires_at,
              c.last_checked_at, c.metadata, c.created_at, c.connected_by,
              COALESCE(o.shared_by_count, 1) AS shared_by_count,
              COALESCE(o.connected_by_user_ids, ARRAY[c.connected_by]) AS connected_by_user_ids
         FROM unique_connections c
         LEFT JOIN page_owners o USING (platform, provider_account_id)
        ORDER BY c.platform, c.account_name, c.created_at DESC`,
      [admin, user.id],
    )

    return NextResponse.json(
      { projects: projectsResult.rows.map(row => ({
          id: Number(row.id),
          name: row.name,
          description: row.description ?? '',
          color: row.color ?? '#8b5cf6',
          is_active: row.is_active !== false,
          connection_count: Number(row.connection_count ?? 0),
        })),
        connections: connectionsResult.rows,
        isAdmin: admin },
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
