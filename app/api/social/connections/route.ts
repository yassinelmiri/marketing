import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'
import { decryptMetaToken, metaGraphGetAll } from '@/lib/social/meta'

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
    // Snapshot promoted Pages before revoking a Meta Ads token. This keeps the
    // account-to-Page relationship visible after disconnect without retaining credentials.
    const selected = await db.query(
      `SELECT platform, provider_account_id, encrypted_access_token, metadata
         FROM social_connections
        WHERE id=$1 AND status='connected'
          AND platform IN ('facebook','instagram','meta_ads')
          AND ($2::boolean OR connected_by=$3)
        LIMIT 1`,
      [connectionId, admin, user.id],
    )
    const connection = selected.rows[0]
    if (!connection) {
      return NextResponse.json(
        { error: 'Connexion introuvable, déjà déconnectée ou accès non autorisé.' },
        { status: 404 },
      )
    }

    let linkedPages: Array<{ id: string; name: string }> | null = null
    if (connection.platform === 'meta_ads') {
      try {
        const accountId = String(connection.provider_account_id).replace(/^act_/, '')
        const token = decryptMetaToken(String(connection.encrypted_access_token))
        const promoted = await metaGraphGetAll<{ id: string; name: string }>(
          `act_${accountId}/promote_pages?fields=id,name`,
          token,
        )
        const unique = new Map<string, { id: string; name: string }>()
        for (const page of promoted.data) {
          if (page?.id && page?.name) unique.set(String(page.id), { id: String(page.id), name: String(page.name) })
        }
        linkedPages = Array.from(unique.values()).sort((x, y) => x.name.localeCompare(y.name, 'fr'))
      } catch (snapshotError) {
        // Disconnect must still work if Meta is temporarily unavailable.
        console.warn('[social/connections] Could not snapshot promoted Pages:', snapshotError)
      }
    }

    const result = await db.query(
      `UPDATE social_connections
          SET status='revoked', encrypted_access_token='', token_expires_at=NULL,
              metadata=COALESCE(metadata,'{}'::jsonb)
                || jsonb_build_object('disconnectedAt',now())
                || CASE WHEN $4::jsonb IS NULL THEN '{}'::jsonb
                        ELSE jsonb_build_object('linkedPages', $4::jsonb) END,
              updated_at=now()
        WHERE id=$1 AND status='connected'
          AND ($2::boolean OR connected_by=$3)
        RETURNING id`,
      [connectionId, admin, user.id, linkedPages ? JSON.stringify(linkedPages) : null],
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
