import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGet } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type InsightResponse = { data?: Array<{ name?: string; values?: Array<{ value?: number | string }> }> }
function numeric(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })

  const requested = request.nextUrl.searchParams.get('range') ?? 'last_30d'
  const days = requested === 'last_7d' ? 7 : requested === 'last_90d' ? 90 : 30
  const since = new Date()
  since.setUTCDate(since.getUTCDate() - days)
  const posts = await db.query(
    `SELECT p.id,p.connection_id,p.platform,p.caption,p.external_post_id,p.published_at,p.media_urls,c.account_name,c.encrypted_access_token
       FROM social_posts p
       JOIN social_connections c ON c.id=p.connection_id AND c.connected_by=p.created_by
      WHERE ($1::boolean OR p.created_by=$2) AND p.status='published' AND p.external_post_id IS NOT NULL
        AND p.published_at >= $3 AND c.status='connected'
        AND p.platform IN ('facebook','instagram')
      ORDER BY p.published_at DESC LIMIT 40`,
    [admin, user.id, since.toISOString()],
  )

  const errors: string[] = []
  const results = await Promise.all(posts.rows.map(async post => {
    try {
      const token = decryptMetaToken(post.encrypted_access_token)
      const metrics: Record<string, number | null> = { impressions: null, reach: null, engagements: null, likes: null, comments: null, shares: null, saves: null }
      const metricNames = post.platform === 'instagram'
        ? ['views', 'reach', 'total_interactions', 'likes', 'comments', 'shares', 'saved']
        : ['post_impressions', 'post_impressions_unique', 'post_engaged_users', 'post_reactions_by_type_total', 'post_comments', 'post_shares']
      const response = await metaGraphGet<InsightResponse>(String(post.external_post_id) + '/insights?metric=' + metricNames.join(','), token)
      const mapped: Record<string, string> = post.platform === 'instagram'
        ? { views: 'impressions', reach: 'reach', total_interactions: 'engagements', likes: 'likes', comments: 'comments', shares: 'shares', saved: 'saves' }
        : { post_impressions: 'impressions', post_impressions_unique: 'reach', post_engaged_users: 'engagements', post_reactions_by_type_total: 'likes', post_comments: 'comments', post_shares: 'shares' }
      for (const item of response.data ?? []) {
        const key = item.name ? mapped[item.name] : undefined
        if (!key || !item.values?.length) continue
        const values = item.values.map(value => numeric(value.value)).filter((value): value is number => value !== null)
        metrics[key] = values.length ? values.reduce((sum, value) => sum + value, 0) : null
      }
      return {
        id: Number(post.id), platform: String(post.platform), accountName: String(post.account_name),
        caption: String(post.caption).slice(0, 240), publishedAt: post.published_at,
        mediaUrl: Array.isArray(post.media_urls) ? post.media_urls[0] ?? null : null,
        externalPostId: String(post.external_post_id), metrics,
        engagementRate: metrics.reach && metrics.engagements !== null ? Number((metrics.engagements / metrics.reach * 100).toFixed(2)) : null,
      }
    } catch (error) {
      errors.push(String(post.account_name) + ' · publication ' + post.id + ': ' + (error instanceof Error ? error.message : 'Insights indisponibles'))
      return null
    }
  }))

  const ranked = results.filter((post): post is NonNullable<typeof post> => post !== null)
    .sort((a, b) => (b.metrics.engagements ?? -1) - (a.metrics.engagements ?? -1))
    .slice(0, 10)
  return NextResponse.json({
    posts: ranked, errors, range: requested, sampledPosts: posts.rows.length,
    metricsAvailable: ranked.length > 0,
    note: 'Classement basé sur les interactions retournées par Meta pour les publications réellement publiées. Les métriques non autorisées ou non prises en charge restent indisponibles.',
    syncedAt: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
