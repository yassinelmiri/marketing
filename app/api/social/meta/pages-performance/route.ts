import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGet } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type MetricPoint = { value?: number | string; end_time?: string }
type MetricResponse = { data?: Array<{ name?: string; values?: MetricPoint[] }> }
const METRICS = [
  { key: 'impressions', name: 'page_media_view' },
  { key: 'reach', name: 'page_total_media_view_unique' },
  { key: 'engagements', name: 'page_post_engagements' },
  { key: 'clicks', name: 'page_total_actions' },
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

  const result = await db.query(
    `SELECT id, provider_account_id, account_name, encrypted_access_token
       FROM social_connections
      WHERE ($1::boolean OR connected_by=$2) AND platform='facebook' AND status='connected'
      ORDER BY account_name`,
    [admin, user.id],
  )

  const pages: Array<{
    connectionId: number
    pageId: string
    pageName: string
    impressions: number | null
    reach: number | null
    engagements: number | null
    clicks: number | null
    engagementRate: number | null
    availableMetrics: number
    daily: Array<{ date: string; impressions: number; reach: number; engagements: number; clicks: number }>
    errors: string[]
  }> = []
  const errors: string[] = []

  for (const page of result.rows) {
    const metrics: Record<string, number | null> = {
      impressions: null, reach: null, engagements: null, clicks: null,
    }
    const pageErrors: string[] = []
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
            if (value === null || !point.end_time) continue
            const date = point.end_time.slice(0, 10)
            const row = dailyMap.get(date) ?? { date, impressions: 0, reach: 0, engagements: 0, clicks: 0 }
            row[metric.key] += value
            dailyMap.set(date, row)
          }
          return [metric.key, numbers.reduce((sum, value) => sum + value, 0)] as const
        } catch (error) {
          pageErrors.push(`${metric.key}: ${error instanceof Error ? error.message : 'Donnée indisponible'}`)
          return [metric.key, null] as const
        }
      }))
      for (const [key, value] of values) metrics[key] = value
      await db.query(
        'UPDATE social_connections SET last_checked_at=now() WHERE id=$1',
        [page.id],
      )
    } catch (error) {
      pageErrors.push(error instanceof Error ? error.message : 'Erreur Meta inconnue')
    }

    const availableMetrics = Object.values(metrics).filter(value => value !== null).length
    const reach = metrics.reach
    const engagements = metrics.engagements
    pages.push({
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
    })
    if (pageErrors.length) errors.push(`${page.account_name}: ${pageErrors.join(' / ')}`)
  }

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

  return NextResponse.json({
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
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
