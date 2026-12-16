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

  let body: { connectionId?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const connectionId = Number(body.connectionId)
  if (!Number.isSafeInteger(connectionId) || connectionId <= 0) {
    return NextResponse.json({ error: 'Identifiant de connexion invalide.' }, { status: 400 })
  }

  try {
    // A request can revoke exactly one connection. Admins may target any visible
    // employee connection; regular users are always restricted to their own.
    const result = await db.query(
      `UPDATE social_connections
          SET status='revoked', encrypted_access_token='', token_expires_at=NULL,
              metadata=COALESCE(metadata,'{}'::jsonb) || jsonb_build_object('disconnectedAt',now()),
              updated_at=now()
        WHERE id=$1
          AND status='connected'
          AND platform IN ('facebook','instagram','meta_ads')
          AND ($2::boolean OR connected_by=$3)
        RETURNING id`,
      [connectionId, admin, user.id],
    )

    if ((result.rowCount ?? 0) === 0) {
      return NextResponse.json(
        { error: 'Connexion introuvable, déjà déconnectée ou accès non autorisé.' },
        { status: 404 },
      )
    }

    return NextResponse.json(
      { success: true, disconnectedId: connectionId },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (error) {
    console.error('[social/connections] DELETE:', error)
    return NextResponse.json({ error: 'Impossible de déconnecter ce compte Meta.' }, { status: 500 })
  }
}
