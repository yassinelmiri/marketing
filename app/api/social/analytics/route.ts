import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGet, metaGraphGetAll } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type MetricPoint = { value?: number | string; end_time?: string }
type MetricResult = { data?: Array<{ name?: string; values?: MetricPoint[]; total_value?: { value?: number | string } }> }
type AdsResult = { data?: Array<Record<string, unknown>> }
type PagePostsResult = { data?: Array<{ id?: string; created_time?: string }> }
type PostInsightResult = { data?: Array<{ name?: string; values?: MetricPoint[] }> }
type MediaItem = { media_type?: string; media_product_type?: string; timestamp?: string; attachments?: { data?: Array<{ media_type?: string }> } }
type MediaResult = { data?: MediaItem[] }
const presets = ['last_7d', 'last_30d', 'last_90d'] as const
type Preset = typeof presets[number]

function daysFor(range: Preset) { return range === 'last_7d' ? 7 : range === 'last_90d' ? 90 : 30 }
function totalValues(values?: MetricPoint[]) {
  if (!Array.isArray(values)) return null
  return values.reduce((sum, point) => {
    const value = Number(point.value ?? 0)
    return sum + (Number.isFinite(value) ? value : 0)
  }, 0)
}
async function organicMetric(token: string, accountId: string, metric: string, since: string, until: string, instagram = false) {
  const totalValueMetric = instagram && ['views', 'total_interactions', 'profile_views', 'follows_and_unfollows'].includes(metric)
  const query = totalValueMetric
    ? `metric=${metric}&period=day&metric_type=total_value&since=${since}&until=${until}`
    : `metric=${metric}&period=day&since=${since}&until=${until}`
  const result = await metaGraphGet<MetricResult>(`${accountId}/insights?${query}`, token)
  const item = result.data?.find(entry => entry.name === metric) ?? result.data?.[0]
  if (totalValueMetric) {
    const value = Number(item?.total_value?.value)
    return item?.total_value?.value !== undefined && Number.isFinite(value) ? value : null
  }
  return totalValues(item?.values)
}
async function countVideoReels(token: string, accountId: string, since: string, until: string, instagram: boolean) {
  const fields = instagram ? 'media_type,media_product_type,timestamp' : 'created_time,attachments{media_type}';
  const path = instagram
    ? accountId + '/media?fields=' + fields + '&limit=100'
    : accountId + '/posts?fields=' + fields + '&since=' + since + '&until=' + until + '&limit=100';
  const response = await metaGraphGetAll<MediaItem>(path, token);
  return response.data.filter(item => {
    if (instagram) {
      const timestamp = item.timestamp ? new Date(item.timestamp).toISOString().slice(0, 10) : '';
      return timestamp >= since && timestamp <= until && (String(item.media_type).toUpperCase() === 'VIDEO' || String(item.media_product_type).toUpperCase() === 'REELS');
    }
    const types = item.attachments?.data?.map(attachment => String(attachment.media_type ?? '').toLowerCase()) ?? [];
    return types.some(type => type.includes('video'));
  }).length;
}
async function facebookOrganicPostClicks(token: string, pageId: string, since: string, until: string) {
  const feed = await metaGraphGetAll<{ id?: string; created_time?: string }>(
    pageId + '/posts?fields=id,created_time&since=' + since + '&until=' + until + '&limit=100',
    token,
  )
  const posts = feed.data.filter((post): post is { id: string; created_time: string } => Boolean(post.id && post.created_time))
  if (posts.length === 0) return { clicks: 0, postsFound: 0 }
  let clicks = 0
  let successful = 0
  const failures: string[] = []
  for (let index = 0; index < posts.length; index += 5) {
    const batch = posts.slice(index, index + 5)
    const results = await Promise.all(batch.map(async post => {
      try {
        const response = await metaGraphGet<PostInsightResult>(post.id + '/insights?metric=post_clicks&period=lifetime', token)
        const metric = response.data?.find(item => item.name === 'post_clicks')
        const raw = metric?.values?.[0]?.value
        if (raw === undefined || raw === null) return { ok: false, value: 0, id: post.id }
        const value = Number(raw)
        return { ok: Number.isFinite(value), value: Number.isFinite(value) ? value : 0, id: post.id }
      } catch (error) {
        failures.push(post.id + ': ' + (error instanceof Error ? error.message : 'indisponible'))
        return { ok: false, value: 0, id: post.id }
      }
    }))
    for (const result of results) {
      if (result.ok) successful++
      clicks += result.value
    }
  }
  if (successful === 0) throw new Error('Meta n’a retourné aucune métrique post_clicks pour ' + posts.length + ' publications. ' + failures.slice(0, 2).join(' · '))
  return { clicks, postsFound: posts.length }
}

function number(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })

  const rawRange = request.nextUrl.searchParams.get('range') ?? 'last_30d'
  const range: Preset = presets.includes(rawRange as Preset) ? rawRange as Preset : 'last_30d'
  const selectedConnection = request.nextUrl.searchParams.get('connectionId')
  const connectionId = selectedConnection ? Number(selectedConnection) : null
  if (selectedConnection && (!Number.isSafeInteger(connectionId) || (connectionId as number) <= 0)) {
    return NextResponse.json({ error: 'Filtre de compte invalide.' }, { status: 400 })
  }

  const untilDate = new Date()
  const sinceDate = new Date(untilDate)
  sinceDate.setUTCDate(sinceDate.getUTCDate() - daysFor(range) + 1)
  const since = sinceDate.toISOString().slice(0, 10)
  const until = untilDate.toISOString().slice(0, 10)
  const params: unknown[] = [admin, user.id]
  let filter = ''
  if (connectionId) { params.push(connectionId); filter = ' AND id=$3' }
  const connections = await db.query(
    `SELECT id,platform,provider_account_id,account_name,encrypted_access_token,metadata
     FROM social_connections
     WHERE ($1::boolean OR connected_by=$2) AND status='connected' AND platform IN ('facebook','instagram','meta_ads')${filter}
     ORDER BY platform,account_name`,
    params,
  )

  const totals = {
    ads: { impressions: 0, reach: 0, clicks: 0, spend: 0, ctr: 0, cpc: 0, cpm: 0, results: 0, costPerResult: null as number | null },
    organic: { views: 0, reach: 0, engagements: 0, clicks: 0, postClicks: 0, engagementRate: null as number | null },
  }
  const platforms: Array<Record<string, unknown>> = []
  const errors: string[] = []
  let adsAccountsOk = 0
  let organicAccountsOk = 0

  for (const account of connections.rows) {
    try {
      const token = decryptMetaToken(account.encrypted_access_token)
      if (account.platform === 'meta_ads') {
        const accountId = String(account.provider_account_id).replace(/^act_/, '')
        const response = await metaGraphGet<AdsResult>(
          `act_${accountId}/insights?fields=impressions,reach,clicks,spend,actions&level=account&date_preset=${range}`,
          token,
        )
        const row = response.data?.[0] ?? {}
        const impressions = number(row.impressions)
        const reach = number(row.reach)
        const clicks = number(row.clicks)
        const spend = number(row.spend)
        const actions = Array.isArray(row.actions) ? row.actions as Array<{ action_type?: string; value?: string | number }> : []
        const preferred = ['lead', 'offsite_conversion', 'purchase', 'complete_registration', 'onsite_conversion.lead_grouped']
        const resultAction = preferred.map(key => actions.find(action => action.action_type === key)).find(Boolean)
        const results = number(resultAction?.value)
        const metric = {
          impressions, reach, clicks, spend,
          ctr: impressions ? Number((clicks / impressions * 100).toFixed(2)) : 0,
          cpc: clicks ? Number((spend / clicks).toFixed(2)) : 0,
          cpm: impressions ? Number((spend / impressions * 1000).toFixed(2)) : 0,
          results,
          costPerResult: results ? Number((spend / results).toFixed(2)) : null,
        }
        totals.ads.impressions += impressions; totals.ads.reach += reach; totals.ads.clicks += clicks; totals.ads.spend += spend; totals.ads.results += results
        platforms.push({ connectionId: Number(account.id), platform: 'meta_ads', accountName: String(account.account_name), currency: account.metadata?.currency ?? null, metrics: metric })
        adsAccountsOk++
      } else {
        const isInstagram = account.platform === 'instagram'
        const metricNames = isInstagram
          ? { views: 'views', reach: 'reach', engagements: 'total_interactions', clicks: 'profile_views' }
          : { views: 'page_media_view', reach: 'page_total_media_view_unique', engagements: 'page_post_engagements' }
        const entries = await Promise.all(Object.entries(metricNames).map(async ([key, metric]) => {
          try { return [key, await organicMetric(token, String(account.provider_account_id), metric, since, until, isInstagram)] as const }
          catch (error) { errors.push(`${account.account_name} · ${metric}: ${error instanceof Error ? error.message : 'indisponible'}`); return [key, null] as const }
        }))
        if (!isInstagram) {
          try {
            const postClicks = await facebookOrganicPostClicks(token, String(account.provider_account_id), since, until)
            entries.push(['clicks', postClicks.clicks])
          } catch (error) {
            errors.push(`${account.account_name} · post_clicks: ${error instanceof Error ? error.message : 'indisponible'}`)
            entries.push(['clicks', null])
          }
        }
        const metrics = Object.fromEntries(entries)
        const postClicks = !isInstagram ? metrics.clicks as number | null : null
        const organic = {
          views: metrics.views as number | null,
          reach: metrics.reach as number | null,
          engagements: metrics.engagements as number | null,
          clicks: metrics.clicks as number | null,
          postClicks,
          engagementRate: metrics.reach && metrics.engagements !== null ? Number((metrics.engagements / metrics.reach * 100).toFixed(2)) : null,
        }
        if (organic.views !== null) totals.organic.views += organic.views
        if (organic.reach !== null) totals.organic.reach += organic.reach
        if (organic.engagements !== null) totals.organic.engagements += organic.engagements
        if (organic.clicks !== null) totals.organic.clicks += organic.clicks
        if (postClicks !== null) totals.organic.postClicks += postClicks
        platforms.push({ connectionId: Number(account.id), platform: account.platform, accountName: String(account.account_name), metrics: organic })
        organicAccountsOk++
      }
    } catch (error) {
      errors.push(`${account.account_name}: ${error instanceof Error ? error.message : 'Données indisponibles'}`)
    }
  }

  const ads = totals.ads
  ads.ctr = ads.impressions ? Number((ads.clicks / ads.impressions * 100).toFixed(2)) : 0
  ads.cpc = ads.clicks ? Number((ads.spend / ads.clicks).toFixed(2)) : 0
  ads.cpm = ads.impressions ? Number((ads.spend / ads.impressions * 1000).toFixed(2)) : 0
  ads.costPerResult = ads.results ? Number((ads.spend / ads.results).toFixed(2)) : null
  const organic = totals.organic
  organic.engagementRate = organic.reach ? Number((organic.engagements / organic.reach * 100).toFixed(2)) : null

  return NextResponse.json({
    range, since, until, totals, platforms, errors,
    summary: { connectedAccounts: connections.rows.length, adsAccountsOk, organicAccountsOk },
    comparison: { paid: { spend: ads.spend, impressions: ads.impressions, clicks: ads.clicks, results: ads.results }, organic: { views: organic.views, reach: organic.reach, engagements: organic.engagements, engagementRate: organic.engagementRate } },
    source: 'meta_marketing_api', syncedAt: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
