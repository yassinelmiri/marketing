import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function access() {
  const user = await getCurrentUser()
  if (!user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) } as const
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return { response: NextResponse.json({ error: 'Accès au module refusé.' }, { status: 403 }) } as const
  }
  return { user, admin } as const
}

export async function GET() {
  const auth = await access()
  if ('response' in auth) return auth.response
  try {
    const projects = await db.query(
      `SELECT p.id,p.name,p.description,p.color,p.is_active,p.created_at,
              COUNT(DISTINCT pm.user_id)::int AS member_count,
              COUNT(DISTINCT sc.id) FILTER (WHERE ($1::boolean OR sc.connected_by=$2))::int AS connection_count
         FROM social_projects p
         LEFT JOIN social_project_members pm ON pm.project_id=p.id
         LEFT JOIN social_connections sc ON sc.project_id=p.id AND sc.status='connected'
        WHERE ($1::boolean OR EXISTS (SELECT 1 FROM social_project_members mine WHERE mine.project_id=p.id AND mine.user_id=$2))
        GROUP BY p.id ORDER BY p.created_at DESC,p.id DESC`,
      [auth.admin, auth.user.id],
    )
    const ids = projects.rows.map((row) => Number(row.id))
    const [members, connections, users] = await Promise.all([
      ids.length ? db.query('SELECT project_id,user_id FROM social_project_members WHERE project_id=ANY($1::bigint[]) ORDER BY user_id', [ids]) : { rows: [] },
      ids.length ? db.query(`SELECT id,project_id,platform,provider_account_id,account_name,account_url,status,token_expires_at,last_checked_at,metadata,created_at,connected_by FROM social_connections WHERE project_id=ANY($1::bigint[]) AND ($2::boolean OR connected_by=$3) ORDER BY platform,account_name`, [ids,auth.admin,auth.user.id]) : { rows: [] },
      auth.admin && ids.length ? db.query('SELECT id,prenom,nom,email FROM user_profiles WHERE is_active=true ORDER BY prenom,nom') : { rows: [] },
    ])
    return NextResponse.json({ projects: projects.rows, members: members.rows, connections: connections.rows, users: users.rows, isAdmin: auth.admin }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('[social/projects] GET:', error)
    return NextResponse.json({ error: 'Impossible de charger les projets Social Media.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  const auth = await access()
  if ('response' in auth) return auth.response
  if (!auth.admin) return NextResponse.json({ error: 'Seul un administrateur peut créer ou gérer les projets.' }, { status: 403 })
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }
  const action = String(body.action ?? '')
  try {
    if (action === 'create') {
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 160) : ''
      const description = typeof body.description === 'string' ? body.description.trim().slice(0, 3000) : ''
      if (!name) return NextResponse.json({ error: 'Le nom du projet est obligatoire.' }, { status: 400 })
      const client = await db.connect()
      let created
      try {
        await client.query('BEGIN')
        created = await client.query('INSERT INTO social_projects(name,description,created_by) VALUES($1,$2,$3) RETURNING id,name,description,color,is_active,created_at', [name, description, auth.user.id])
        await client.query('INSERT INTO social_project_members(project_id,user_id,assigned_by) VALUES($1,$2,$2) ON CONFLICT DO NOTHING', [created.rows[0].id, auth.user.id])
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally { client.release() }
      return NextResponse.json({ project: created.rows[0] }, { status: 201 })
    }
    if (action === 'assign') {
      const projectId = Number(body.projectId)
      const userIds = Array.isArray(body.userIds) ? [...new Set(body.userIds.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))] : []
      if (!Number.isSafeInteger(projectId) || projectId <= 0) return NextResponse.json({ error: 'Projet invalide.' }, { status: 400 })
      const client = await db.connect()
      try {
        await client.query('BEGIN')
        await client.query('DELETE FROM social_project_members WHERE project_id=$1', [projectId])
        for (const userId of userIds) {
          await client.query('INSERT INTO social_project_members(project_id,user_id,assigned_by) VALUES($1,$2,$3) ON CONFLICT(project_id,user_id) DO NOTHING', [projectId,userId,auth.user.id])
        }
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally { client.release() }
      return NextResponse.json({ success: true })
    }
    return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 })
  } catch (error) {
    console.error('[social/projects] POST:', error)
    return NextResponse.json({ error: 'Opération Social Media impossible.' }, { status: 500 })
  }
}
