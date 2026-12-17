import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGet, metaGraphGetAll } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PAGE_CACHE_TTL = 5 * 60 * 1000
const pagePerformanceCache = new Map<string, { expiresAt: number; payload: unknown }>()

async function mapWithConcurrency<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++
      if (index >= items.length) return
      results[index] = await mapper(items[index])
    }
  })
  await Promise.all(workers)
  return results
}

type MetricPoint = { value?: number | string; end_time?: string; date_start?: string }
type MetricResponse = { data?: Array<{ name?: string; values?: MetricPoint[] }> }
type PostsResponse = { data?: Array<{ id?: string; created_time?: string }> }
const METRICS = [
  { key: 'impressions', name: 'page_media_view' },
  { key: 'reach', name: 'page_total_media_view_unique' },
  { key: 'engagements', name: 'page_post_engagements' },
] as const

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })
  }

  const rawRange = request.nextUrl.searchParams.get('range') ?? 'last_30d'
  const range = ['last_7d', 'last_30d', 'last_90d'].includes(rawRange) ? rawRange : 'last_30d'
  const days = range === 'last_7d' ? 7 : range === 'last_90d' ? 90 : 30
  const untilDate = new Date()
  const sinceDate = new Date(untilDate)
  sinceDate.setUTCDate(sinceDate.getUTCDate() - days + 1)
  const since = sinceDate.toISOString().slice(0, 10)
  const until = untilDate.toISOString().slice(0, 10)
  const cacheKey = `${admin ? 'workspace' : `user:${user.id}`}:pages:${range}:${since}:${until}`
  const forceRefresh = request.nextUrl.searchParams.get('refresh') === '1'
  const cached = pagePerformanceCache.get(cacheKey)
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload, { headers: { 'Cache-Control': 'private, no-store', 'X-Analytics-Cache': 'HIT' } })
  }

  const result = await db.query(
    `SELECT id, provider_account_id, account_name, encrypted_access_token, metadata
       FROM social_connections
      WHERE ($1::boolean OR connected_by=$2) AND platform='facebook' AND status='connected'
      ORDER BY provider_account_id, updated_at DESC NULLS LAST, id DESC`,
    [admin, user.id],
  )

  const uniquePageConnectionMap = new Map<string, (typeof result.rows)[number]>()
  for (const page of result.rows) {
    const pageId = String(page.provider_account_id)
    if (!uniquePageConnectionMap.has(pageId)) uniquePageConnectionMap.set(pageId, page)
  }
  const uniquePageConnections = Array.from(uniquePageConnectionMap.values())
  const pageResults = await mapWithConcurrency(uniquePageConnections, 3, async (page) => {
    const metrics: Record<string, number | null> = {
      impressions: null, reach: null, engagements: null, clicks: null,
    }
    const pageErrors: string[] = []
    const metadata = typeof page.metadata === 'string'
      ? (() => { try { return JSON.parse(page.metadata) as Record<string, unknown> } catch { return {} } })()
      : (page.metadata ?? {}) as Record<string, unknown>
    const grantedPermissions = Array.isArray(metadata.grantedPermissions)
      ? metadata.grantedPermissions.filter((value): value is string => typeof value === 'string')
      : []
    const pageTasks = Array.isArray(metadata.pageTasks)
      ? metadata.pageTasks.filter((value): value is string => typeof value === 'string')
      : []
    const dailyMap = new Map<string, { date: string; impressions: number; reach: number; engagements: number; clicks: number }>()
    try {
      const token = decryptMetaToken(page.encrypted_access_token)
      const values = await Promise.all(METRICS.map(async metric => {
        try {
          const response = await metaGraphGet<MetricResponse>(
            `${page.provider_account_id}/insights?metric=${metric.name}&period=day&since=${since}&until=${until}`,
            token,
          )
          const item = response.data?.find(entry => entry.name === metric.name) ?? response.data?.[0]
          if (!item || !Array.isArray(item.values) || item.values.length === 0) {
            pageErrors.push(`${metric.key}: Meta n’a retourné aucune valeur.`)
            return [metric.key, null] as const
          }
          const numbers = item.values.map(point => toNumber(point.value)).filter((value): value is number => value !== null)
          if (!numbers.length) {
            pageErrors.push(`${metric.key}: valeur non exploitable.`)
            return [metric.key, null] as const
          }
          for (const point of item.values) {
            const value = toNumber(point.value)
            const rawDate = point.end_time ?? point.date_start
            if (value === null || !rawDate) continue
            const date = rawDate.slice(0, 10)
            const row = dailyMap.get(date) ?? { date, impressions: 0, reach: 0, engagements: 0, clicks: 0 }
            row[metric.key] += value
            dailyMap.set(date, row)
          }
          return [metric.key, numbers.reduce((sum, value) => sum + value, 0)] as const
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Donnée indisponible'
          pageErrors.push(`${metric.key}: ${message}`)
          if (/pages_read_engagement|pages_read_user_content|impersonating a user's page/i.test(message)) {
            pageErrors.push(`Diagnostic Meta — permissions accordées: ${grantedPermissions.length ? grantedPermissions.join(', ') : 'aucune remontée'}; tâches de la Page: ${pageTasks.length ? pageTasks.join(', ') : 'non disponibles'}.`)
          }
          return [metric.key, null] as const
        }
      }))
      for (const [key, value] of values) metrics[key] = value

      // Match the per-Page detail metric: sum post_clicks for posts published in the selected period.
      try {
        const feed = await metaGraphGetAll<{ id?: string; created_time?: string }>(
          page.provider_account_id + '/posts?fields=id,created_time&since=' + since + '&until=' + until + '&limit=100',
          token,
        )
        const posts = feed.data.filter((post): post is { id: string; created_time: string } => Boolean(post.id && post.created_time))
        let clickTotal = 0
        let successful = 0
        for (let index = 0; index < posts.length; index += 5) {
          const batch = posts.slice(index, index + 5)
          const clickResults = await Promise.all(batch.map(async post => {
            try {
              const response = await metaGraphGet<MetricResponse>(post.id + '/insights?metric=post_clicks&period=lifetime', token)
              const metric = response.data?.find(item => item.name === 'post_clicks')
              const raw = metric?.values?.[0]?.value
              if (raw === undefined || raw === null) return { value: 0, ok: false, post }
              const value = Number(raw)
              return { value: Number.isFinite(value) ? value : 0, ok: Number.isFinite(value), post }
            } catch (error) {
              pageErrors.push('post_clicks (' + post.id + '): ' + (error instanceof Error ? error.message : 'Donnée indisponible'))
              return { value: 0, ok: false, post }
            }
          }))
          for (const result of clickResults) {
            if (result.ok) successful += 1
            clickTotal += result.value
            const date = result.post.created_time.slice(0, 10)
            const row = dailyMap.get(date) ?? { date, impressions: 0, reach: 0, engagements: 0, clicks: 0 }
            row.clicks += result.value
            dailyMap.set(date, row)
          }
        }
        metrics.clicks = posts.length === 0 ? 0 : successful > 0 ? clickTotal : null
        if (posts.length > 0 && successful === 0) pageErrors.push('post_clicks: Meta n’a retourné aucune métrique de clics pour les publications de cette période.')
      } catch (error) {
        metrics.clicks = null
        pageErrors.push('post_clicks: ' + (error instanceof Error ? error.message : 'Lecture des clics impossible.'))
      }
      await db.query('UPDATE social_connections SET last_checked_at=now() WHERE id=$1', [page.id])
    } catch (error) {
      pageErrors.push(error instanceof Error ? error.message : 'Erreur Meta inconnue')
    }

    const availableMetrics = Object.values(metrics).filter(value => value !== null).length
    const reach = metrics.reach
    const engagements = metrics.engagements
    return {
      connectionId: Number(page.id),
      pageId: String(page.provider_account_id),
      pageName: String(page.account_name),
      impressions: metrics.impressions,
      reach,
      engagements,
      clicks: metrics.clicks,
      engagementRate: reach && engagements !== null ? Number((engagements / reach * 100).toFixed(2)) : null,
      availableMetrics,
      daily: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      errors: pageErrors,
    }
  })
  const pages = Array.from(pageResults.reduce((map, page) => {
    const current = map.get(page.pageId)
    const pageScore = page.availableMetrics * 1_000_000 + (page.clicks ?? -1)
    const currentScore = current ? current.availableMetrics * 1_000_000 + (current.clicks ?? -1) : Number.NEGATIVE_INFINITY
    // A Page may be connected more than once by different members. Prefer the
    // connection with the richest metrics, then the one returning real post clicks.
    if (!current || pageScore > currentScore) map.set(page.pageId, page)
    return map
  }, new Map<string, typeof pageResults[number]>()).values())
  const errors = pages.filter(page => page.errors.length > 0).map(page => `${page.pageName}: ${page.errors.join(' / ')}`)

  const totals = pages.reduce((acc, page) => {
    for (const key of ['impressions', 'reach', 'engagements', 'clicks'] as const) {
      if (page[key] !== null) acc[key] += page[key] as number
    }
    return acc
  }, { impressions: 0, reach: 0, engagements: 0, clicks: 0 })
  const successfulPages = pages.filter(page => page.availableMetrics > 0).length
  const rankedPages = [...pages].sort((a, b) =>
    (b.engagements ?? -1) - (a.engagements ?? -1) ||
    (b.engagementRate ?? -1) - (a.engagementRate ?? -1),
  )

  const payload = {
    range, since, until, totals,
    engagementRate: totals.reach > 0 ? Number((totals.engagements / totals.reach * 100).toFixed(2)) : null,
    pages: rankedPages,
    summary: {
      connectedPages: pages.length,
      successfulPages,
      incompletePages: pages.length - successfulPages,
      failedPages: pages.filter(page => page.availableMetrics === 0).length,
    },
    errors,
    source: 'meta_page_insights',
    syncedAt: new Date().toISOString(),
  }
  const hasPermissionError = pages.some(page =>
    page.errors.some(message => /pages_read_engagement|pages_read_user_content|impersonating a user's page/i.test(message)),
  )
  // Do not retain permission failures: a user may reconnect Meta and grant scopes moments later.
  if (!hasPermissionError) {
    pagePerformanceCache.set(cacheKey, { expiresAt: Date.now() + PAGE_CACHE_TTL, payload })
  }
  return NextResponse.json(payload, { headers: { 'Cache-Control': 'private, no-store', 'X-Analytics-Cache': 'MISS' } })
}
