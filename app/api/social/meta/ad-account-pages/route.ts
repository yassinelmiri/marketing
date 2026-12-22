import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGetAll } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type PromotedPage = { id: string; name: string }

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })
  }

  const rawId = request.nextUrl.searchParams.get('connectionId') || ''
  const connectionId = Number(rawId)
  if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(connectionId) || connectionId <= 0) {
    return NextResponse.json({ error: 'Compte Meta Ads invalide.' }, { status: 400 })
  }

  try {
    const result = await db.query(
      `SELECT id, provider_account_id, encrypted_access_token, status, metadata
         FROM social_connections
        WHERE id=$1 AND platform='meta_ads'
          AND ($2::boolean OR connected_by=$3)
        LIMIT 1`,
      [connectionId, admin, user.id],
    )
    const account = result.rows[0]
    if (!account) return NextResponse.json({ error: 'Compte Meta Ads introuvable ou accès refusé.' }, { status: 404 })

    // Revoked accounts return their safe Page snapshot; no Meta token is retained.
    if (account.status !== 'connected') {
      const stored = Array.isArray(account.metadata?.linkedPages) ? account.metadata.linkedPages : []
      const pages = stored
        .filter((page: unknown): page is PromotedPage => Boolean(page && typeof page === 'object' && 'id' in page && 'name' in page))
        .map((page: PromotedPage) => ({ id: String(page.id), name: String(page.name) }))
      return NextResponse.json(
        { accountId: String(account.provider_account_id).replace(/^act_/, ''), pages, total: pages.length, disconnected: true },
        { headers: { 'Cache-Control': 'private, no-store' } },
      )
    }

    const accountId = String(account.provider_account_id).replace(/^act_/, '')
    const token = decryptMetaToken(String(account.encrypted_access_token))
    const response = await metaGraphGetAll<PromotedPage>(
      `act_${accountId}/promote_pages?fields=id,name`,
      token,
    )
    const pagesById = new Map<string, PromotedPage>()
    for (const page of response.data) {
      if (page?.id && page?.name) pagesById.set(String(page.id), { id: String(page.id), name: String(page.name) })
    }
    const pages = Array.from(pagesById.values()).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    return NextResponse.json(
      { accountId, pages, total: pages.length },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (error) {
    console.error('[social/meta/ad-account-pages] GET:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Impossible de charger les Pages liées à ce compte Meta Ads.' },
      { status: 502 },
    )
  }
}
