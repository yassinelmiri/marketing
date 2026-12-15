import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function DELETE(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError

  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès au module refusé.' }, { status: 403 })
  }

  try {
    // This is an explicit workspace-wide admin action: the admin sees all Meta assets,
    // so disconnect every active Meta asset in that workspace. Non-admin users remain
    // restricted to their own connections.
    const result = admin
      ? await db.query(
          `UPDATE social_connections
              SET status='revoked', encrypted_access_token='', token_expires_at=NULL,
                  metadata=COALESCE(metadata,'{}'::jsonb) || jsonb_build_object('disconnectedAt',now()),
                  updated_at=now()
            WHERE status='connected' AND platform IN ('facebook','instagram','meta_ads')
            RETURNING id`,
        )
      : await db.query(
          `UPDATE social_connections
              SET status='revoked', encrypted_access_token='', token_expires_at=NULL,
                  metadata=COALESCE(metadata,'{}'::jsonb) || jsonb_build_object('disconnectedAt',now()),
                  updated_at=now()
            WHERE connected_by=$1 AND status='connected'
              AND platform IN ('facebook','instagram','meta_ads')
            RETURNING id`,
          [user.id],
        )
    if ((result.rowCount ?? 0) === 0) {
      return NextResponse.json({ error: 'Aucune connexion Meta active à déconnecter.' }, { status: 404 })
    }
    return NextResponse.json({ success: true, disconnectedCount: result.rowCount }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('[social/connections] DELETE:', error)
    return NextResponse.json({ error: 'Impossible de déconnecter ce compte Meta.' }, { status: 500 })
  }
}
