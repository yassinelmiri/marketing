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

  const id = Number(request.nextUrl.searchParams.get('id'))
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Compte invalide.' }, { status: 400 })
  }

  try {
    // Disconnect only the current user's Meta connection. Keep the row and analytics/history,
    // but erase its stored credential and mark it revoked. Other members' accounts are untouched.
    const result = await db.query(
      `UPDATE social_connections
          SET status='revoked', encrypted_access_token='', token_expires_at=NULL,
              metadata=COALESCE(metadata,'{}'::jsonb) || jsonb_build_object('disconnectedAt',now()),
              updated_at=now()
        WHERE id=$1 AND connected_by=$2
          AND platform IN ('facebook','instagram','meta_ads')
        RETURNING id,account_name`,
      [id, user.id],
    )
    if (!result.rows[0]) {
      return NextResponse.json({ error: 'Compte introuvable ou vous ne possédez pas cette connexion.' }, { status: 404 })
    }
    return NextResponse.json({ success: true, connection: result.rows[0] }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('[social/connections] DELETE:', error)
    return NextResponse.json({ error: 'Impossible de déconnecter ce compte Meta.' }, { status: 500 })
  }
}
