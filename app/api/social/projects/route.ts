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
      `SELECT id,1::bigint AS project_id,platform,provider_account_id,account_name,account_url,status,
              token_expires_at,last_checked_at,metadata,created_at,connected_by
         FROM social_connections
        WHERE status='connected' AND ($1::boolean OR connected_by=$2)
        ORDER BY platform,account_name,created_at DESC`,
      [admin, user.id],
    )
    return NextResponse.json(
      { projects: [{ id: 1, name: 'Mes comptes', description: '', color: '#8b5cf6', is_active: true, connection_count: result.rows.length }], connections: result.rows, isAdmin: admin },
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
