import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sameOriginError } from '@/lib/api/request-security'
import { authorizeEmailAccess } from '@/lib/api/email-auth'
import { getCasablancaDayStart } from '@/lib/dates/casablanca'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'


export async function GET(request: NextRequest) {
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response
  try {
    const admin = createAdminClient()
    let query = admin.from('email_campaigns')
      .select('id, smtp_account_id, liste_id, created_by, created_by_name, sender_email, sender_name, liste_nom, subject, message, reply_to, batch_size, batch_delay_seconds, total_recipients, sent_count, failed_count, recipient_offset, scheduled_at, next_batch_at, status, sent_at, created_at')
      .order('created_at', { ascending: false }).limit(100)
    if (Number(auth.profile.role_id) !== 1) query = query.eq('created_by', auth.profile.id)
    const { data, error } = await query
    if (error) throw error
    const ids = (data ?? []).map((item) => Number(item.id))
    const detailsRequested = request.nextUrl.searchParams.get('details') === '1'
    const kind = detailsRequested ? request.nextUrl.searchParams.get('kind') || 'open' : null
    const campaignById = new Map((data ?? []).map((item) => [Number(item.id), item]))
    // Load only the event data required for this request. Sent/failed recipient
    // details do not need tracking events; unread only needs open events.
    const eventTypes = detailsRequested
      ? kind === 'open' || kind === 'click' ? [kind] : kind === 'unread' ? ['open'] : []
      : null
    const shouldLoadEvents = ids.length > 0 && (!eventTypes || eventTypes.length > 0)
    const events: { campaign_id: number; recipient_email: string; event_type: string; target_url: string | null }[] = []
    if (shouldLoadEvents) {
      // Do not cap tracking reads at 5,000: that made campaign open/click
      // totals inaccurate as soon as a campaign passed that volume.
      const eventPageSize = 1000
      for (let offset = 0; ; offset += eventPageSize) {
        let eventQuery = admin.from('email_campaign_events')
          .select('id,campaign_id,recipient_email,event_type,target_url')
          .in('campaign_id', ids)
        if (eventTypes) eventQuery = eventQuery.in('event_type', eventTypes)
        const { data: page, error: pageError } = await eventQuery
          .order('id', { ascending: true })
          .range(offset, offset + eventPageSize - 1)
        if (pageError) throw pageError
        events.push(...(page ?? []))
        if (!page || page.length < eventPageSize) break
      }
    }

    if (detailsRequested) {
      if (kind === 'open' || kind === 'click') {
        const unique = new Map<string, { campaign_id: number; campaign_subject: string; recipient_email: string; event_type: string; target_url: string | null; created_at: null }>()
        for (const event of (events ?? []).filter((item) => item.event_type === kind && campaignById.has(Number(item.campaign_id)))) {
          const campaignId = Number(event.campaign_id)
          const email = String(event.recipient_email ?? '')
          const targetUrl = event.target_url ?? null
          const key = campaignId + ':' + email.toLowerCase() + (kind === 'click' ? ':' + String(targetUrl ?? '') : '')
          if (!unique.has(key)) unique.set(key, {
            campaign_id: campaignId, campaign_subject: campaignById.get(campaignId)?.subject ?? '',
            recipient_email: email, event_type: event.event_type,
            target_url: targetUrl, created_at: null,
          })
        }
        return NextResponse.json({ details: Array.from(unique.values()), kind }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
      }
      if (kind === 'sent' || kind === 'failed' || kind === 'unread') {
        const page = Math.max(1, Number(request.nextUrl.searchParams.get('page')) || 1)
        const pageSize = Math.min(200, Math.max(25, Number(request.nextUrl.searchParams.get('pageSize')) || 100))
        const statuses = kind === 'failed' ? ['failed'] : ['sent']
        const { data: recipientRows, count: total, error: recipientError } = await admin
          .from('email_campaign_recipients')
          .select('campaign_id,email,status,processed_at', { count: 'exact' })
          .in('campaign_id', ids).in('status', statuses)
          .order('id', { ascending: true })
          .range((page - 1) * pageSize, page * pageSize - 1)
        if (recipientError) throw recipientError
        const openedRecipients = new Set((events ?? []).filter((event) => event.event_type === 'open').map((event) => Number(event.campaign_id) + ':' + String(event.recipient_email ?? '').toLowerCase()))
        const details = (recipientRows ?? []).filter((row) =>
          kind !== 'unread' || !openedRecipients.has(Number(row.campaign_id) + ':' + String(row.email).toLowerCase())
        ).map((row) => ({
          campaign_id: Number(row.campaign_id),
          campaign_subject: campaignById.get(Number(row.campaign_id))?.subject ?? '',
          recipient_email: String(row.email), event_type: kind, target_url: null,
          created_at: row.processed_at ?? campaignById.get(Number(row.campaign_id))?.sent_at ?? null,
        }))
        return NextResponse.json({ details, kind, total: Number(total ?? 0), page, pageSize, totalPages: Math.max(1, Math.ceil(Number(total ?? 0) / pageSize)) }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
      }
      return NextResponse.json({ details: [], kind }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }
    const counts = new Map<number, { opens: Set<string>; clicks: Set<string> }>()
    for (const event of events ?? []) {
      const id = Number(event.campaign_id)
      const value = counts.get(id) ?? { opens: new Set<string>(), clicks: new Set<string>() }
      const recipient = String(event.recipient_email ?? '').toLowerCase()
      if (recipient && event.event_type === 'open') value.opens.add(recipient)
      if (recipient && event.event_type === 'click') value.clicks.add(recipient)
      counts.set(id, value)
    }
    const now = new Date()
    const todayStart = getCasablancaDayStart(now).toISOString()
    const tomorrowStart = getCasablancaDayStart(new Date(now.getTime() + 24 * 60 * 60 * 1000)).toISOString()
    const yesterdayStart = getCasablancaDayStart(new Date(now.getTime() - 24 * 60 * 60 * 1000)).toISOString()
    const [todaySentResult, yesterdaySentResult] = ids.length ? await Promise.all([
      admin.from('email_campaign_recipients').select('id', { count: 'exact', head: true }).in('campaign_id', ids).eq('status', 'sent').gte('processed_at', todayStart).lt('processed_at', tomorrowStart),
      admin.from('email_campaign_recipients').select('id', { count: 'exact', head: true }).in('campaign_id', ids).eq('status', 'sent').gte('processed_at', yesterdayStart).lt('processed_at', todayStart),
    ]) : [{ count: 0, error: null }, { count: 0, error: null }]
    if (todaySentResult.error || yesterdaySentResult.error) throw todaySentResult.error || yesterdaySentResult.error
    return NextResponse.json({
      campaigns: (data ?? []).map((item) => ({ ...item, open_count: counts.get(Number(item.id))?.opens.size ?? 0, click_count: counts.get(Number(item.id))?.clicks.size ?? 0 })),
      daily_stats: { today_sent: Number(todaySentResult.count ?? 0), yesterday_sent: Number(yesterdaySentResult.count ?? 0) },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[email/history] failed:', error)
    return NextResponse.json({ error: 'Impossible de charger l’historique des e-mails.' }, { status: 500 })
  }
}

// Keep the legacy endpoint compatible, but always enqueue delivery.
// The shared campaign endpoint validates access and writes durable recipient rows;
// no SMTP work is performed inside this HTTP request.
export async function POST(request: NextRequest) {
  const { POST: enqueueCampaign } = await import('@/app/api/email/campaigns/route')
  return enqueueCampaign(request)
}
