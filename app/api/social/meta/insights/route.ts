import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGet } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type InsightRow = {
  impressions?: string
  reach?: string
  clicks?: string
  spend?: string
  ctr?: string
  cpc?: string
  date_start?: string
  date_stop?: string
}
type InsightResponse = { data?: InsightRow[] }
type AccountRow = {
  id: number
  provider_account_id: string
  account_name: string
  encrypted_access_token: string
  metadata?: { currency?: string | null } | null
}
type AccountMetrics = {
  accountId: string
  accountName: string
  impressions: number
  reach: number
  clicks: number
  spend: number
  ctr: number
  cpc: number
}
type DailyPoint = { date: string; impressions: number; clicks: number; spend: number }

const INSIGHTS_CACHE_TTL = 5 * 60 * 1000
const insightsCache = new Map<string, { expiresAt: number; payload: unknown }>()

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

function metricValue(value: string | undefined): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })
  }

  const requestedRange = request.nextUrl.searchParams.get('range') ?? 'last_30d'
  const datePreset = ['last_7d', 'last_30d', 'last_90d'].includes(requestedRange) ? requestedRange : 'last_30d'
  const cacheKey = `${admin ? 'workspace' : `user:${user.id}`}:ads-insights:${datePreset}`
  const forceRefresh = request.nextUrl.searchParams.get('refresh') === '1'
  const cached = insightsCache.get(cacheKey)
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload, { headers: { 'Cache-Control': 'private, no-store', 'X-Analytics-Cache': 'HIT' } })
  }

  const accountsResult = await db.query(
    "SELECT id,provider_account_id,account_name,encrypted_access_token,metadata FROM social_connections WHERE platform='meta_ads' AND status='connected' AND ($1::boolean OR connected_by=$2) ORDER BY account_name",
    [admin, user.id],
  )
  const accounts = accountsResult.rows as AccountRow[]
  const periodDays = datePreset === 'last_7d' ? 7 : datePreset === 'last_90d' ? 90 : 30
  const currentUntil = new Date()
  const currentSince = new Date(currentUntil)
  currentSince.setUTCDate(currentSince.getUTCDate() - periodDays + 1)
  const currentRange = JSON.stringify({
    since: currentSince.toISOString().slice(0, 10),
    until: currentUntil.toISOString().slice(0, 10),
  })
  const previousUntil = new Date()
  previousUntil.setUTCDate(previousUntil.getUTCDate() - periodDays)
  const previousSince = new Date(previousUntil)
  previousSince.setUTCDate(previousSince.getUTCDate() - periodDays + 1)
  const previousSinceText = previousSince.toISOString().slice(0, 10)
  const previousUntilText = previousUntil.toISOString().slice(0, 10)
  const previousRange = JSON.stringify({ since: previousSinceText, until: previousUntilText })

  const accountResults = await mapWithConcurrency(accounts, 3, async account => {
    const accountId = String(account.provider_account_id).replace(/^act_/, '')
    const accountName = String(account.account_name)
    const token = decryptMetaToken(account.encrypted_access_token)
    const errors: string[] = []

    const currentPromise = (async (): Promise<InsightResponse> => {
      let accountResponse: InsightResponse | null = null
      let accountError: unknown = null
      try {
        accountResponse = await metaGraphGet<InsightResponse>(
          `act_${accountId}/insights?fields=impressions,reach,clicks,spend,ctr,cpc&date_preset=${datePreset}&level=account`,
          token,
        )
      } catch (error) {
        accountError = error
      }

      const accountItem = accountResponse?.data?.[0]
      const accountHasClicks = accountItem?.clicks !== undefined && accountItem.clicks !== null && accountItem.clicks !== ''
      if (accountResponse && accountItem && accountHasClicks) return accountResponse

      // Some ad accounts return no account-level row while campaign-level insights are available.
      // Retry at campaign level so clicks and spend are not hidden when Meta omits the account aggregate.
      try {
        const campaignResponse = await metaGraphGet<InsightResponse>(
          `act_${accountId}/insights?fields=impressions,reach,clicks,spend&date_preset=${datePreset}&level=campaign&limit=500`,
          token,
        )
        const campaignRows = campaignResponse.data ?? []
        if (campaignRows.length) {
          const sum = (key: 'impressions' | 'reach' | 'clicks' | 'spend') =>
            campaignRows.reduce((total, row) => total + metricValue(row[key]), 0)
          const currentItem = accountResponse?.data?.[0]
          return {
            data: [{
              ...currentItem,
              impressions: currentItem?.impressions ?? String(sum('impressions')),
              reach: currentItem?.reach ?? String(sum('reach')),
              clicks: accountHasClicks ? accountItem!.clicks : String(sum('clicks')),
              spend: currentItem?.spend ?? String(sum('spend')),
              ctr: currentItem?.ctr ?? (sum('impressions') ? String(Number((sum('clicks') / sum('impressions') * 100).toFixed(2))) : '0'),
              cpc: currentItem?.cpc ?? (sum('clicks') ? String(Number((sum('spend') / sum('clicks')).toFixed(2))) : '0'),
            }],
          }
        }
      } catch (fallbackError) {
        if (!accountResponse) throw accountError ?? fallbackError
      }
      return accountResponse ?? { data: [] }
    })()
    const previousPromise = metaGraphGet<InsightResponse>(
      `act_${accountId}/insights?fields=impressions,reach,clicks,spend&time_range=${encodeURIComponent(previousRange)}&level=account`,
      token,
    )
    const dailyPromise = metaGraphGet<InsightResponse>(
      `act_${accountId}/insights?fields=impressions,clicks,spend,date_start&time_range=${encodeURIComponent(currentRange)}&time_increment=1&level=account&limit=100`,
      token,
    ).then(async response => {
      if (response.data?.length) return response
      // Fallback Meta date_preset in case the explicit date range has no daily breakdown.
      return metaGraphGet<InsightResponse>(
        `act_${accountId}/insights?fields=impressions,clicks,spend,date_start&date_preset=${datePreset}&time_increment=1&level=account&limit=100`,
        token,
      )
    })

    const [currentResult, previousResult, dailyResult] = await Promise.allSettled([
      currentPromise, previousPromise, dailyPromise,
    ])
    if (currentResult.status === 'rejected') {
      return { account: null, accountName, previous: null, daily: [] as DailyPoint[], errors: [`${accountName}: ${currentResult.reason instanceof Error ? currentResult.reason.message : 'Erreur API inconnue'}`], failed: true, noData: false, previousFailed: false }
    }
    const currentItem = currentResult.value.data?.[0]
    if (!currentItem || ![currentItem.impressions, currentItem.reach, currentItem.clicks, currentItem.spend].some(value => value !== undefined && value !== null && value !== '')) {
      // Une réponse vide est valide : le compte peut simplement n'avoir eu aucune diffusion
      // pendant la période. Ne pas la présenter comme un échec ads_read ou de jeton.
      return { account: null, accountName, previous: null, daily: [] as DailyPoint[], errors: [], failed: false, noData: true, previousFailed: false }
    }
    const impressions = metricValue(currentItem.impressions)
    const reach = metricValue(currentItem.reach)
    const clicks = metricValue(currentItem.clicks)
    const spend = metricValue(currentItem.spend)
    const current: AccountMetrics = {
      accountId, accountName, impressions, reach, clicks, spend,
      ctr: metricValue(currentItem.ctr),
      cpc: metricValue(currentItem.cpc),
    }

    let previous: AccountMetrics | null = null
    let previousFailed = false
    if (previousResult.status === 'fulfilled' && previousResult.value.data?.[0] && [previousResult.value.data[0].impressions, previousResult.value.data[0].reach, previousResult.value.data[0].clicks, previousResult.value.data[0].spend].some(value => value !== undefined && value !== null && value !== '')) {
      const item = previousResult.value.data[0]
      const previousImpressions = metricValue(item.impressions)
      const previousReach = metricValue(item.reach)
      const previousClicks = metricValue(item.clicks)
      const previousSpend = metricValue(item.spend)
      previous = {
        accountId, accountName,
        impressions: previousImpressions,
        reach: previousReach,
        clicks: previousClicks,
        spend: previousSpend,
        ctr: previousImpressions ? Number((previousClicks / previousImpressions * 100).toFixed(2)) : 0,
        cpc: previousClicks ? Number((previousSpend / previousClicks).toFixed(2)) : 0,
      }
    } else {
      previousFailed = true
      const reason = previousResult.status === 'rejected' ? previousResult.reason : null
      errors.push(`${accountName} (période précédente): ${reason instanceof Error ? reason.message : 'Meta n’a retourné aucune donnée; comparaison indisponible.'}`)
    }

    const daily: DailyPoint[] = []
    if (dailyResult.status === 'fulfilled') {
      for (const point of dailyResult.value.data ?? []) {
        if (!point.date_start) continue
        daily.push({
          date: point.date_start,
          impressions: metricValue(point.impressions),
          clicks: metricValue(point.clicks),
          spend: metricValue(point.spend),
        })
      }
    } else {
      errors.push(`${accountName} (série quotidienne): ${dailyResult.reason instanceof Error ? dailyResult.reason.message : 'Donnée quotidienne indisponible'}`)
    }

    try {
      await db.query("UPDATE social_connections SET last_checked_at=now(),status='connected' WHERE id=$1", [account.id])
    } catch {
      // A stats refresh must not fail because the optional last_checked_at update failed.
    }
    return { account: current, accountName, previous, daily, errors, failed: false, noData: false, previousFailed }
  })

  const totals = { impressions: 0, reach: 0, clicks: 0, spend: 0, ctr: 0, cpc: 0 }
  const previousTotals = { impressions: 0, reach: 0, clicks: 0, spend: 0, ctr: 0, cpc: 0 }
  const rows: AccountMetrics[] = []
  const previousRows: AccountMetrics[] = []
  const dailyMap = new Map<string, DailyPoint>()
  const errors: string[] = []
  let failedAccounts = 0
  let noDataAccounts = 0
  const noDataAccountNames: string[] = []
  let failedPreviousAccounts = 0

  for (const result of accountResults) {
    errors.push(...result.errors)
    if (result.failed) {
      failedAccounts++
      continue
    }
    if (result.noData || !result.account) {
      noDataAccounts++
      noDataAccountNames.push(result.accountName ?? 'Compte Meta Ads')
      continue
    }
    const row = result.account
    rows.push(row)
    totals.impressions += row.impressions
    totals.reach += row.reach
    totals.clicks += row.clicks
    totals.spend += row.spend
    if (result.previous) {
      previousRows.push(result.previous)
      previousTotals.impressions += result.previous.impressions
      previousTotals.reach += result.previous.reach
      previousTotals.clicks += result.previous.clicks
      previousTotals.spend += result.previous.spend
    } else if (result.previousFailed) {
      failedPreviousAccounts++
    }
    for (const point of result.daily) {
      const current = dailyMap.get(point.date) ?? { date: point.date, impressions: 0, clicks: 0, spend: 0 }
      current.impressions += point.impressions
      current.clicks += point.clicks
      current.spend += point.spend
      dailyMap.set(point.date, current)
    }
  }

  totals.ctr = totals.impressions ? Number((totals.clicks / totals.impressions * 100).toFixed(2)) : 0
  totals.cpc = totals.clicks ? Number((totals.spend / totals.clicks).toFixed(2)) : 0
  previousTotals.ctr = previousTotals.impressions ? Number((previousTotals.clicks / previousTotals.impressions * 100).toFixed(2)) : 0
  previousTotals.cpc = previousTotals.clicks ? Number((previousTotals.spend / previousTotals.clicks).toFixed(2)) : 0
  const daily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date))
  const currency = rows.length
    ? accounts.find(account => rows.some(row => row.accountId === String(account.provider_account_id).replace(/^act_/, '')))?.metadata?.currency ?? null
    : null

  const payload = {
    range: datePreset, currency, totals, accounts: rows,
    comparison: {
      previousRange: { since: previousSinceText, until: previousUntilText },
      totals: previousTotals, accounts: previousRows,
      successfulAccounts: previousRows.length, failedAccounts: failedPreviousAccounts,
    },
    daily, errors, source: 'meta_marketing_api',
    connectedAccounts: accounts.length,
    successfulAccounts: rows.length,
    failedAccounts,
    noDataAccounts,
    noDataAccountNames,
    accountsAttempted: accounts.length,
    syncedAt: new Date().toISOString(),
  }
  insightsCache.set(cacheKey, { expiresAt: Date.now() + INSIGHTS_CACHE_TTL, payload })
  return NextResponse.json(payload, { headers: { 'Cache-Control': 'private, no-store', 'X-Analytics-Cache': 'MISS' } })
}
