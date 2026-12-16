'use client'

import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react'
import { MetaCampaignHierarchy } from './meta-campaign-hierarchy'
import { SocialTopPosts } from './social-top-posts'
import { FacebookPagePerformance, Donut } from './facebook-page-performance'
import { readSessionCache, writeSessionCache } from '@/lib/session-cache'
import {
  Activity, ArrowUpRight, BarChart3, CalendarClock, CalendarDays, ChevronLeft, ChevronRight,
  CheckCircle2, CircleAlert, Music2, Globe, Plus, RefreshCw, X, Eye, Users,
  MousePointerClick, Wallet, Megaphone, FileDown, Send, TrendingUp,
} from 'lucide-react'

type BrandIconProps = { size?: number; color?: string }
const FacebookBrandIcon = ({ size = 18, color = '#1877f2' }: BrandIconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path fill={color} d="M13.4 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.2v3.2H10V21h3.4z" />
  </svg>
)
const InstagramBrandIcon = ({ size = 18, color = '#d9468f' }: BrandIconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" stroke={color} strokeWidth="2" />
    <circle cx="12" cy="12" r="4" stroke={color} strokeWidth="2" />
    <circle cx="17.5" cy="6.7" r="1.2" fill={color} />
  </svg>
)
const LinkedinBrandIcon = ({ size = 18, color = '#0a66c2' }: BrandIconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path fill={color} d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V8.99h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.26 2.37 4.26 5.46v6.29ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V8.99h3.56v11.46ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.44c.98 0 1.79-.77 1.79-1.73V1.73C24 .77 23.19 0 22.21 0h.01Z" />
  </svg>
)
type Project = { id: number; name: string; description: string; color: string; is_active: boolean; connection_count: number }
type Connection = { id: number; project_id: number; platform: string; provider_account_id: string; account_name: string; account_url: string; status: string; connected_by?: number | null; shared_by_count?: number; connected_by_user_ids?: number[]; token_expires_at: string | null; last_checked_at: string | null; metadata: Record<string, unknown> }
type PageInsights = { page?: { id: string; name: string }; platform?: 'facebook' | 'instagram'; range?: string; since?: string; until?: string; metrics: { impressions: number | null; reach: number | null; engagements: number | null; clicks: number | null }; daily?: Array<{ date: string; impressions: number; reach: number; engagements: number; clicks: number }>; syncedAt?: string; errors?: string[] }
type Insights = { totals: { impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number }; comparison?: { previousRange: { since: string; until: string }; totals: { impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number }; accounts: Array<{ accountId: string; accountName: string; impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number }>; successfulAccounts: number; failedAccounts: number }; accounts?: Array<{ accountId: string; accountName: string; impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number }>; daily?: Array<{ date: string; impressions: number; clicks: number; spend: number }>; errors: string[]; range: string; connectedAccounts: number; successfulAccounts?: number; failedAccounts?: number; noDataAccounts?: number; noDataAccountNames?: string[]; accountsAttempted?: number; syncedAt?: string; currency?: string | null }
type AdCampaign = { id: string; name: string; objective: string; status: string; connectionId: number; accountName: string; currency?: string | null; daily_budget?: string; lifetime_budget?: string; start_time?: string; stop_time?: string; performance?: { impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number; cpm?: number; results?: number; costPerResult?: number | null } | null }
type SocialPost = { id: number; connection_id?: number | null; platform: string; caption: string; status: string; scheduled_at: string | null; published_at: string | null; account_name?: string | null; media_urls?: string[] | null; error_message?: string | null; created_at: string }

const platformMeta: Record<string, { label: string; icon: ComponentType<BrandIconProps>; color: string }> = {
  facebook: { label: 'Facebook Page', icon: FacebookBrandIcon, color: '#1877f2' },
  instagram: { label: 'Instagram', icon: InstagramBrandIcon, color: '#d9468f' },
  meta_ads: { label: 'Meta Ads', icon: Megaphone, color: '#f97316' },
  linkedin: { label: 'LinkedIn', icon: LinkedinBrandIcon, color: '#0a66c2' },
  tiktok: { label: 'TikTok', icon: Music2, color: '#111827' },
}

function MediaFilePreview({ file }: { file: File }) {
  const [previewUrl, setPreviewUrl] = useState('')
  useEffect(() => {
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  if (!previewUrl) return null
  return file.type.startsWith('video/')
    ? <video src={previewUrl} controls muted playsInline style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 10, background: '#000' }} />
    : <img src={previewUrl} alt={file.name} style={{ display: 'block', width: '100%', height: 'auto', maxHeight: 520, objectFit: 'contain', objectPosition: 'center', borderRadius: 10, background: 'rgba(148,163,184,.12)' }} />
}

function socialCalendarDateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

const fmt = (v: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number.isFinite(v) ? v : 0)

export function SocialMediaView({ userId, isAdmin }: { userId: number; isAdmin: boolean }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [connections, setConnections] = useState<Connection[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [disconnectingId, setDisconnectingId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedProject, setSelectedProject] = useState<number | null>(null)
  const [insights, setInsights] = useState<Insights | null>(null)
  const [insightsError, setInsightsError] = useState('')
  const [topPublishedPages, setTopPublishedPages] = useState<Array<{ connectionId: number; pageName: string; engagements: number | null; engagementRate: number | null; reach: number | null }>>([])
  const [topPublishedPagesLoading, setTopPublishedPagesLoading] = useState(false)
  const [performanceRefreshKey, setPerformanceRefreshKey] = useState(0)
  const [period, setPeriod] = useState<'last_7d' | 'last_30d' | 'last_90d'>('last_30d')
  const [adCampaigns, setAdCampaigns] = useState<AdCampaign[]>([])
  const [campaignSearch, setCampaignSearch] = useState('')
  const [campaignStatusFilter, setCampaignStatusFilter] = useState('all')
  const [adLoading, setAdLoading] = useState(false)
  const [campaignName, setCampaignName] = useState('')
  const [campaignObjective, setCampaignObjective] = useState('OUTCOME_TRAFFIC')
  const [adAccountId, setAdAccountId] = useState<number | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<{ kind: 'connection'; item: Connection } | { kind: 'campaign'; item: AdCampaign } | null>(null)
  const [pageInsights, setPageInsights] = useState<PageInsights | null>(null)
  const [pageInsightsLoading, setPageInsightsLoading] = useState(false)
  const [pageInsightsError, setPageInsightsError] = useState('')
  const [adminSelectedAdAccountId, setAdminSelectedAdAccountId] = useState('')
  const [adminAdAccountPages, setAdminAdAccountPages] = useState<Array<{ id: string; name: string }>>([])
  const [adminAdPagesLoading, setAdminAdPagesLoading] = useState(false)
  const [adminAdPagesError, setAdminAdPagesError] = useState('')
  const [unifiedAnalytics, setUnifiedAnalytics] = useState<{
    totals: { ads: { impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number; cpm: number; results: number; costPerResult: number | null }; organic: { views: number; reach: number; engagements: number; clicks: number; engagementRate: number | null } }
    platforms: Array<{ connectionId: number; platform: string; accountName: string; metrics: Record<string, number | null> }>
    errors: string[]
    summary: { connectedAccounts: number; adsAccountsOk: number; organicAccountsOk: number }
  } | null>(null)
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsConnectionId, setAnalyticsConnectionId] = useState('all')

  const [posts, setPosts] = useState<SocialPost[]>([])
  const [metaPublishedPosts, setMetaPublishedPosts] = useState<Array<{ id: string; connection_id: number; platform: 'facebook' | 'instagram'; account_name: string; caption: string; published_at: string | null; permalink: string | null; media_url: string | null; media_type: string | null; thumbnail_url: string | null; media_items?: Array<{ url: string; thumbnail_url: string | null; media_type: string | null }> }>>([])
  const [metaPostsErrors, setMetaPostsErrors] = useState<Array<{ connectionId: number; platform: string; accountName: string; error: string }>>([])
  const [metaPostsLoading, setMetaPostsLoading] = useState(false)
  const [metaPostsSyncedAt, setMetaPostsSyncedAt] = useState('')
  const [metaPostSearch, setMetaPostSearch] = useState('')
  const [postSearch, setPostSearch] = useState('')
  const [postStatusFilter, setPostStatusFilter] = useState('all')
  const [postListPlatformFilter, setPostListPlatformFilter] = useState('all')
  const [postPlatform, setPostPlatform] = useState('facebook')
  const [postConnectionId, setPostConnectionId] = useState<number | null>(null)
  const [postCaption, setPostCaption] = useState('')
  const [postActionType, setPostActionType] = useState<'none' | 'whatsapp' | 'messenger' | 'link' | 'call'>('none')
  const [postActionValue, setPostActionValue] = useState('')
  const [postMediaUrls, setPostMediaUrls] = useState('')
  const [postMediaFiles, setPostMediaFiles] = useState<File[]>([])
  const [postScheduledAt, setPostScheduledAt] = useState('')
  const [postSaving, setPostSaving] = useState(false)
  const [editingPostId, setEditingPostId] = useState<number | null>(null)
  const [calendarMode, setCalendarMode] = useState<'month' | 'week'>('month')
  const [calendarAnchor, setCalendarAnchor] = useState(() => new Date())
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<string | null>(null)
  const [calendarPlatformFilter, setCalendarPlatformFilter] = useState<'all' | 'facebook' | 'instagram'>('all')
  const [calendarConnectionFilter, setCalendarConnectionFilter] = useState('all')
  const [activeTab, setActiveTab] = useState<'dashboard' | 'accounts' | 'performance' | 'publications' | 'reports'>('dashboard')

  const refresh = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/api/social/projects', { cache: 'no-store', credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Chargement impossible.')
      setProjects(Array.isArray(data.projects) ? data.projects : [])
      setConnections(Array.isArray(data.connections) ? data.connections : [])
      setSelectedProject((current: number | null) => current && data.projects?.some((p: Project) => p.id === current) ? current : (data.projects?.[0]?.id ?? null))
    } catch (e) { setError(e instanceof Error ? e.message : 'Erreur de chargement.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    if (activeTab !== 'dashboard') return
    const controller = new AbortController()
    setTopPublishedPagesLoading(true)
    fetch(`/api/social/meta/pages-performance?range=${period}`, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Classement des Pages indisponible.')
        return data
      })
      .then(data => {
        if (controller.signal.aborted) return
        const pages = Array.isArray(data.pages) ? data.pages : []
        setTopPublishedPages(pages
          .filter((page: { engagements?: number | null; engagementRate?: number | null }) => page.engagements !== null || page.engagementRate !== null)
          .sort((a: { engagements: number | null; engagementRate: number | null }, b: { engagements: number | null; engagementRate: number | null }) =>
            (b.engagements ?? -1) - (a.engagements ?? -1) || (b.engagementRate ?? -1) - (a.engagementRate ?? -1))
          .slice(0, 3))
      })
      .catch(() => { if (!controller.signal.aborted) setTopPublishedPages([]) })
      .finally(() => { if (!controller.signal.aborted) setTopPublishedPagesLoading(false) })
    return () => controller.abort()
  }, [activeTab, period, connections.length])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const result = params.get('social')
    const connectedProject = Number(params.get('project'))
    if (Number.isSafeInteger(connectedProject) && connectedProject > 0) setSelectedProject(connectedProject)
    if (result === 'meta-connected') { setNotice('Meta est connecté. Les Pages, comptes Instagram professionnels et comptes publicitaires accessibles ont été importés.'); void refresh() }
    if (result === 'meta-error') setError('La connexion Meta n’a pas abouti. Vérifiez les autorisations et la configuration OAuth.')
    if (result) { params.delete('social'); params.delete('project'); const query = params.toString(); window.history.replaceState({}, '', window.location.pathname + (query ? '?' + query : '')) }
  }, [refresh])

  const activeProject = projects.find(p => p.id === selectedProject) ?? null
  const projectConnections = useMemo(() => connections, [connections])

  useEffect(() => {
    const first = projectConnections.find(c => ['facebook', 'instagram', 'linkedin', 'tiktok'].includes(c.platform) && c.status === 'connected')
    setPostPlatform(first?.platform ?? 'facebook'); setPostConnectionId(null)
  }, [selectedProject, projectConnections])

  const adAccounts = useMemo(() => projectConnections.filter(c => c.platform === 'meta_ads' && c.status === 'connected'), [projectConnections])

  useEffect(() => {
    if (!isAdmin) return
    setAdminSelectedAdAccountId(current => current && adAccounts.some(account => String(account.id) === current) ? current : String(adAccounts[0]?.id ?? ''))
  }, [isAdmin, adAccounts])

  useEffect(() => {
    if (!isAdmin || !adminSelectedAdAccountId) {
      setAdminAdAccountPages([])
      setAdminAdPagesError('')
      setAdminAdPagesLoading(false)
      return
    }
    const controller = new AbortController()
    setAdminAdAccountPages([])
    setAdminAdPagesError('')
    setAdminAdPagesLoading(true)
    fetch('/api/social/meta/ad-account-pages?connectionId=' + encodeURIComponent(adminSelectedAdAccountId), {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Impossible de charger les Pages liées à ce compte.')
        return data
      })
      .then(data => { if (!controller.signal.aborted) setAdminAdAccountPages(Array.isArray(data.pages) ? data.pages : []) })
      .catch(error => { if (!controller.signal.aborted) setAdminAdPagesError(error instanceof Error ? error.message : 'Erreur Meta inconnue.') })
      .finally(() => { if (!controller.signal.aborted) setAdminAdPagesLoading(false) })
    return () => controller.abort()
  }, [isAdmin, adminSelectedAdAccountId])
  const accountPerformance = useMemo(() => insights?.accounts ?? [], [insights])
  const maxAccountSpend = Math.max(1, ...accountPerformance.map(a => a.spend))

  const campaignStatusStats = useMemo(() => {
    const counts = new Map<string, number>()
    for (const c of adCampaigns) {
      const status = String(c.status || 'UNKNOWN').toUpperCase()
      counts.set(status, (counts.get(status) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  }, [adCampaigns])
  const maxCampaignStatusCount = Math.max(1, ...campaignStatusStats.map(([, c]) => c))

  const syncMetaPublishedPosts = useCallback(async (force = false) => {
    const connectionScope = connections
      .filter(connection => ['facebook', 'instagram'].includes(connection.platform) && connection.status === 'connected')
      .map(connection => connection.id).sort((a, b) => a - b).join(',')
    const cacheKey = `social-meta-published-posts:${userId}:${isAdmin ? 'admin' : 'member'}:${connectionScope}`
    if (!force) {
      const cached = readSessionCache<{ posts: typeof metaPublishedPosts; errors: typeof metaPostsErrors; syncedAt: string }>(cacheKey)
      if (cached) {
        setMetaPublishedPosts(cached.posts)
        setMetaPostsErrors(cached.errors)
        setMetaPostsSyncedAt(cached.syncedAt)
        return
      }
    }
    setMetaPostsLoading(true)
    setMetaPostsErrors([])
    try {
      const response = await fetch('/api/social/meta/published-posts', { cache: 'no-store', credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Synchronisation Meta impossible.')
      const postsData = Array.isArray(data.posts) ? data.posts : []
      const errorsData = Array.isArray(data.errors) ? data.errors : []
      const syncedAt = typeof data.syncedAt === 'string' ? data.syncedAt : new Date().toISOString()
      setMetaPublishedPosts(postsData)
      setMetaPostsErrors(errorsData)
      setMetaPostsSyncedAt(syncedAt)
      writeSessionCache(cacheKey, { posts: postsData, errors: errorsData, syncedAt }, 12 * 60 * 60 * 1000)
    } catch (error) {
      setMetaPostsErrors([{ connectionId: 0, platform: 'meta', accountName: 'Meta', error: error instanceof Error ? error.message : 'Synchronisation impossible.' }])
    } finally {
      setMetaPostsLoading(false)
    }
  }, [connections, userId, isAdmin])

  useEffect(() => {
    if (activeTab !== 'publications') return
    void syncMetaPublishedPosts(false)
  }, [activeTab, syncMetaPublishedPosts])

  const filteredPosts = useMemo(() => posts.filter(post => {
    const q = postSearch.trim().toLocaleLowerCase('fr')
    const matchQ = !q || [post.caption, post.account_name, post.platform].some(v => String(v ?? '').toLocaleLowerCase('fr').includes(q))
    return matchQ && (postStatusFilter === 'all' || post.status === postStatusFilter) && (postListPlatformFilter === 'all' || post.platform === postListPlatformFilter)
  }), [posts, postSearch, postStatusFilter, postListPlatformFilter])

  const calendarDays = useMemo(() => {
    const anchor = new Date(calendarAnchor.getFullYear(), calendarAnchor.getMonth(), calendarAnchor.getDate())
    const mondayOffset = (anchor.getDay() + 6) % 7
    const start = calendarMode === 'week'
      ? new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - mondayOffset)
      : new Date(anchor.getFullYear(), anchor.getMonth(), 1 - ((new Date(anchor.getFullYear(), anchor.getMonth(), 1).getDay() + 6) % 7))
    const count = calendarMode === 'week' ? 7 : 42
    return Array.from({ length: count }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  }, [calendarAnchor, calendarMode])

  const calendarTitle = calendarMode === 'month'
    ? calendarAnchor.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    : (calendarDays.length
        ? calendarDays[0].toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' – ' + calendarDays[6].toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
        : '')

  const calendarPostDate = (post: SocialPost) => post.status === 'published' ? (post.published_at || post.scheduled_at) : (post.scheduled_at || post.published_at)

  const filteredMetaCalendarPosts = useMemo(() => metaPublishedPosts.filter(post => {
    const q = postSearch.trim().toLocaleLowerCase('fr')
    const matchQ = !q || [post.caption, post.account_name, post.platform].some(value => String(value ?? '').toLocaleLowerCase('fr').includes(q))
    const matchPlatform = calendarPlatformFilter === 'all' || post.platform === calendarPlatformFilter
    const matchAccount = calendarConnectionFilter === 'all' || String(post.connection_id) === calendarConnectionFilter
    const matchStatus = postStatusFilter === 'all' || postStatusFilter === 'published'
    return matchQ && matchPlatform && matchAccount && matchStatus && Boolean(post.published_at)
  }), [metaPublishedPosts, postSearch, postStatusFilter, calendarPlatformFilter, calendarConnectionFilter])

  const visibleMetaPublishedPosts = useMemo(() => metaPublishedPosts.filter(post => {
    const matchPlatform = calendarPlatformFilter === 'all' || post.platform === calendarPlatformFilter
    const matchAccount = calendarConnectionFilter === 'all' || String(post.connection_id) === calendarConnectionFilter
    const matchDay = !selectedCalendarDay || Boolean(post.published_at && socialCalendarDateKey(new Date(post.published_at)) === selectedCalendarDay)
    return matchPlatform && matchAccount && matchDay
  }), [metaPublishedPosts, calendarPlatformFilter, calendarConnectionFilter, selectedCalendarDay])

  const searchedMetaPublishedPosts = useMemo(() => {
    const query = metaPostSearch.trim().toLocaleLowerCase('fr')
    if (!query) return visibleMetaPublishedPosts
    return visibleMetaPublishedPosts.filter(post => [post.caption, post.account_name, post.platform].some(value => String(value ?? '').toLocaleLowerCase('fr').includes(query)))
  }, [visibleMetaPublishedPosts, metaPostSearch])

  const filteredCalendarAppPosts = useMemo(() => filteredPosts.filter(post => {
    const matchPlatform = calendarPlatformFilter === 'all' || post.platform === calendarPlatformFilter
    const matchAccount = calendarConnectionFilter === 'all' || String(post.connection_id ?? '') === calendarConnectionFilter
    return matchPlatform && matchAccount
  }), [filteredPosts, calendarPlatformFilter, calendarConnectionFilter])

  const calendarPostsByDay = useMemo(() => {
    type CalendarEntry = {
      id: string
      platform: string
      caption: string
      account_name?: string | null
      date: string
      source: 'app' | 'meta'
      status?: string
      permalink?: string | null
    }
    const grouped = new Map<string, CalendarEntry[]>()
    const add = (entry: CalendarEntry) => {
      const date = new Date(entry.date)
      if (!Number.isFinite(date.getTime())) return
      const key = socialCalendarDateKey(date)
      grouped.set(key, [...(grouped.get(key) ?? []), entry])
    }
    for (const post of filteredCalendarAppPosts) {
      const value = calendarPostDate(post)
      if (value) add({ id: 'app-' + post.id, platform: post.platform, caption: post.caption, account_name: post.account_name, date: value, source: 'app', status: post.status })
    }
    for (const post of filteredMetaCalendarPosts) {
      if (post.published_at) add({ id: 'meta-' + post.id, platform: post.platform, caption: post.caption, account_name: post.account_name, date: post.published_at, source: 'meta', status: 'published', permalink: post.permalink })
    }
    for (const entries of grouped.values()) entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    return grouped
  }, [filteredCalendarAppPosts, filteredMetaCalendarPosts])

  const calendarPosts = filteredCalendarAppPosts.filter(p => calendarPostDate(p)).length + filteredMetaCalendarPosts.length

  const postStats = useMemo(() => {
    const total = posts.length
    const by = (s: string) => posts.filter(p => p.status === s).length
    return {
      total,
      published: by('published'),
      scheduled: by('scheduled'),
      publishing: by('publishing'),
      drafts: by('draft'),
      failed: by('failed'),
      byPlatform: ['facebook', 'instagram', 'linkedin', 'tiktok'].map(p => ({
        platform: p,
        label: platformMeta[p]?.label || p,
        count: posts.filter(x => x.platform === p).length,
        color: platformMeta[p]?.color || '#64748b',
      })),
    }
  }, [posts])

  const connectedPlatformStats = useMemo(() =>
    ['facebook', 'instagram', 'linkedin', 'tiktok', 'meta_ads'].map(p => ({
      platform: p,
      label: platformMeta[p]?.label || p,
      count: projectConnections.filter(c => c.platform === p && c.status === 'connected').length,
      color: platformMeta[p]?.color || '#64748b',
    })), [projectConnections])

  const filteredCampaigns = useMemo(() => adCampaigns.filter(c => {
    const q = campaignSearch.trim().toLocaleLowerCase('fr')
    const mQ = !q || [c.name, c.accountName, c.objective, c.id].some(v => String(v ?? '').toLocaleLowerCase('fr').includes(q))
    const mS = campaignStatusFilter === 'all' || String(c.status).toUpperCase() === campaignStatusFilter
    return mQ && mS
  }), [adCampaigns, campaignSearch, campaignStatusFilter])

  const formatMetaBudget = (value?: string, currency?: string | null) => {
    if (!value) return '—'
    const amount = Number(value)
    if (!Number.isFinite(amount)) return '—'
    return currency ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount / 100) : fmt(amount / 100) + ' (devise Meta)'
  }
  const formatMetaDate = (value?: string) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toLocaleDateString('fr-FR') : '—'

  const dailyPerformance = insights?.daily ?? []
  const dailyMax = Math.max(1, ...dailyPerformance.map(p => p.impressions))
  const dailyClickMax = Math.max(1, ...dailyPerformance.map(p => p.clicks))
  const maxDailyImpressions = Math.max(1, ...dailyPerformance.map(p => p.impressions))
  const maxDailySpend = Math.max(1, ...dailyPerformance.map(p => p.spend))
  const dailyLinePoints = dailyPerformance.map((p, i) => `${dailyPerformance.length > 1 ? i / (dailyPerformance.length - 1) * 700 : 350},${180 - (p.impressions / maxDailyImpressions) * 160}`).join(' ')

    useEffect(() => {
    if (!selectedProject) { setInsights(null); setAdCampaigns([]); return }
    let active = true
    const cacheKey = `social-performance:${userId}:${selectedProject}:${period}`
    const cachedInsights = readSessionCache<Insights>(cacheKey + ':insights')
    const cachedCampaigns = readSessionCache<AdCampaign[]>(cacheKey + ':campaigns')
    if (cachedInsights && performanceRefreshKey === 0) setInsights(cachedInsights)
    if (cachedCampaigns && performanceRefreshKey === 0) setAdCampaigns(cachedCampaigns)
    setAdLoading(!(cachedInsights && cachedCampaigns))
    setInsightsError('')

    const fetchJson = async (url: string) => {
      try {
        const res = await fetch(url, { cache: 'no-store', credentials: 'same-origin' })
        const ct = res.headers.get('content-type') || ''
        if (!ct.includes('json')) return { ok: false as const, error: `Réponse non-JSON (HTTP ${res.status}) pour ${url.split('?')[0]}` }
        const data = await res.json()
        if (!res.ok) return { ok: false as const, error: data?.error || `HTTP ${res.status}` }
        return { ok: true as const, data }
      } catch (e) { return { ok: false as const, error: e instanceof Error ? e.message : 'Erreur réseau' } }
    }

    const insightsRequest = fetchJson('/api/social/meta/insights?projectId=' + selectedProject + '&range=' + period + '&refresh=' + (performanceRefreshKey > 0 ? 1 : 0)).then(insRes => {
      if (!active) return
      if (insRes.ok) {
        setInsights(insRes.data)
        writeSessionCache(cacheKey + ':insights', insRes.data as Insights, 90_000)
        const apiErrors = Array.isArray(insRes.data?.errors) ? insRes.data.errors : []
        setInsightsError(apiErrors.join(' · '))
      } else if (!cachedInsights) {
        setInsights(null)
        if (!insRes.error.includes('non-JSON')) setInsightsError(insRes.error)
      } else setInsightsError('Affichage des dernières statistiques enregistrées dans cet onglet. Actualisation Meta momentanément indisponible.')
    })

    const campaignsRequest = fetchJson('/api/social/meta/campaigns?projectId=' + selectedProject + '&range=' + period).then(campRes => {
      if (!active) return
      if (campRes.ok && Array.isArray(campRes.data?.campaigns)) {
        setAdCampaigns(campRes.data.campaigns)
        writeSessionCache(cacheKey + ':campaigns', campRes.data.campaigns as AdCampaign[], 90_000)
      } else if (!cachedCampaigns) setAdCampaigns([])
    })
    Promise.allSettled([insightsRequest, campaignsRequest]).finally(() => { if (active) setAdLoading(false) })
    return () => { active = false }
  }, [selectedProject, projectConnections.length, period, performanceRefreshKey, userId])
  useEffect(() => {
    if (!selectedProject || activeTab !== 'publications') {
      if (!selectedProject) setPosts([])
      return
    }

    let disposed = false
    let requestController: AbortController | null = null
    let intervalId: number | null = null

    const loadPosts = () => {
      if (document.visibilityState === 'hidden' || disposed) return
      requestController?.abort()
      const controller = new AbortController()
      requestController = controller
      fetch('/api/social/posts?projectId=' + selectedProject, {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      })
        .then(async response => {
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || 'Publications indisponibles')
          return data
        })
        .then(data => {
          if (!disposed && !controller.signal.aborted) setPosts(Array.isArray(data.posts) ? data.posts : [])
        })
        .catch(error => {
          if (!disposed && error?.name !== 'AbortError') {
            setError(error instanceof Error ? error.message : 'Chargement des publications impossible.')
          }
        })
    }

    const startPolling = () => {
      if (intervalId !== null) window.clearInterval(intervalId)
      loadPosts()
      intervalId = window.setInterval(loadPosts, 15000)
    }
    const stopPolling = () => {
      if (intervalId !== null) window.clearInterval(intervalId)
      intervalId = null
      requestController?.abort()
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') startPolling()
      else stopPolling()
    }

    startPolling()
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      disposed = true
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [selectedProject, activeTab])

  useEffect(() => {
    const conn = selectedDetail?.kind === 'connection' ? selectedDetail.item : null
    if (!conn || !['facebook', 'instagram'].includes(conn.platform)) { setPageInsights(null); setPageInsightsError(''); setPageInsightsLoading(false); return }
    const controller = new AbortController()
    const endpoint = conn.platform === 'instagram' ? '/api/social/meta/instagram-insights' : '/api/social/meta/page-insights'
    const cacheKey = `social-account-performance:${userId}:${conn.id}:${period}`
    const cached = readSessionCache<PageInsights>(cacheKey)
    if (cached && performanceRefreshKey === 0) setPageInsights(cached)
    else setPageInsights(null)
    setPageInsightsError(''); setPageInsightsLoading(!cached || performanceRefreshKey > 0)
    fetch(endpoint + '?connectionId=' + conn.id + '&range=' + period + '&refresh=' + performanceRefreshKey, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Statistiques indisponibles.'); return d })
      .then(d => {
        if (controller.signal.aborted) return
        setPageInsights(d)
        writeSessionCache(cacheKey, d as PageInsights, 90_000)
        setPageInsightsError(Array.isArray(d.errors) ? d.errors.join(' · ') : '')
      })
      .catch(e => {
        if (controller.signal.aborted) return
        setPageInsightsError(cached ? 'Affichage des dernières données enregistrées dans cet onglet. ' + (e instanceof Error ? e.message : '') : (e instanceof Error ? e.message : 'Impossible de charger les statistiques.'))
      })
      .finally(() => { if (!controller.signal.aborted) setPageInsightsLoading(false) })
    return () => controller.abort()
  }, [selectedDetail, period, performanceRefreshKey, userId])

  useEffect(() => {
    const controller = new AbortController()
    const cacheKey = `social-unified-performance:${userId}:${period}:${analyticsConnectionId}`
    const cached = readSessionCache<NonNullable<typeof unifiedAnalytics>>(cacheKey)
    if (cached && performanceRefreshKey === 0) setUnifiedAnalytics(cached)
    setAnalyticsLoading(!cached || performanceRefreshKey > 0)
    fetch('/api/social/analytics?range=' + period + (analyticsConnectionId !== 'all' ? '&connectionId=' + encodeURIComponent(analyticsConnectionId) : ''), {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Analyses unifiées indisponibles.'); return d })
      .then(d => {
        if (controller.signal.aborted) return
        setUnifiedAnalytics(d)
        writeSessionCache(cacheKey, d as NonNullable<typeof unifiedAnalytics>, 90_000)
      })
      .catch(() => { if (!controller.signal.aborted && !cached) setUnifiedAnalytics(null) })
      .finally(() => { if (!controller.signal.aborted) setAnalyticsLoading(false) })
    return () => controller.abort()
  }, [period, performanceRefreshKey, projectConnections.length, analyticsConnectionId, userId])

  function downloadReport() {
    if (!activeProject) return
    const rows: string[][] = [['Projet', 'Période', 'Type', 'Date', 'Élément', 'Indicateur / statut', 'Valeur', 'Source']]
    rows.push([activeProject.name, period, 'Synthèse', '', 'Comptes connectés', 'Total', String(projectConnections.filter(c => c.status === 'connected').length), 'Base Social Media'])
    for (const item of [{ platform: 'facebook', label: 'Pages Facebook' }, { platform: 'instagram', label: 'Comptes Instagram' }, { platform: 'linkedin', label: 'Comptes LinkedIn' }, { platform: 'tiktok', label: 'Comptes TikTok' }, { platform: 'meta_ads', label: 'Comptes publicitaires Meta' }])
      rows.push([activeProject.name, period, 'Comptes', '', item.label, 'Connectés', String(projectConnections.filter(c => c.platform === item.platform && c.status === 'connected').length), 'Base Social Media'])
    if (unifiedAnalytics) {
      const paid = unifiedAnalytics.totals.ads, organic = unifiedAnalytics.totals.organic
      for (const [label, value] of Object.entries(paid)) rows.push([activeProject.name, period, 'Synthèse payante', '', 'Meta Ads', label, String(value ?? 'N/D'), 'Meta Marketing API'])
      for (const [label, value] of Object.entries(organic)) rows.push([activeProject.name, period, 'Synthèse organique', '', 'Facebook & Instagram', label, String(value ?? 'N/D'), 'Meta Insights'])
      for (const acc of unifiedAnalytics.platforms) for (const [label, value] of Object.entries(acc.metrics)) rows.push([activeProject.name, period, 'Performance compte', '', acc.accountName, label, String(value ?? 'N/D'), acc.platform])
    }
    if (insights) {
      for (const [k, v] of Object.entries(insights.totals)) rows.push([activeProject.name, period, 'Performance Meta Ads', '', k, 'Total', String(v), 'Meta Marketing API'])
      for (const a of insights.accounts ?? []) {
        rows.push([activeProject.name, period, 'Compte publicitaire', '', a.accountName, 'Impressions', String(a.impressions), 'Meta Marketing API'])
        rows.push([activeProject.name, period, 'Compte publicitaire', '', a.accountName, 'Couverture', String(a.reach), 'Meta Marketing API'])
        rows.push([activeProject.name, period, 'Compte publicitaire', '', a.accountName, 'Clics', String(a.clicks), 'Meta Marketing API'])
        rows.push([activeProject.name, period, 'Compte publicitaire', '', a.accountName, 'Dépenses', String(a.spend), insights.currency || 'Devise Meta'])
        rows.push([activeProject.name, period, 'Compte publicitaire', '', a.accountName, 'CTR (%)', String(a.ctr), 'Meta Marketing API'])
        rows.push([activeProject.name, period, 'Compte publicitaire', '', a.accountName, 'CPC', String(a.cpc), insights.currency || 'Devise Meta'])
      }
      for (const p of insights.daily ?? []) {
        rows.push([activeProject.name, period, 'Performance quotidienne', p.date, 'Tous les comptes', 'Impressions', String(p.impressions), 'Meta Marketing API'])
        rows.push([activeProject.name, period, 'Performance quotidienne', p.date, 'Tous les comptes', 'Clics', String(p.clicks), 'Meta Marketing API'])
        rows.push([activeProject.name, period, 'Performance quotidienne', p.date, 'Tous les comptes', 'Dépenses', String(p.spend), insights.currency || 'Devise Meta'])
      }
    }
    for (const c of adCampaigns) {
      rows.push([activeProject.name, period, 'Campagne Meta', '', c.name, 'Statut', c.status, 'Meta Marketing API'])
      rows.push([activeProject.name, period, 'Campagne Meta', c.start_time ?? '', c.name, 'Objectif', c.objective, 'Meta Marketing API'])
      rows.push([activeProject.name, period, 'Campagne Meta', c.stop_time ?? '', c.name, 'Compte', c.accountName, 'Meta Marketing API'])
      if (c.daily_budget) rows.push([activeProject.name, period, 'Campagne Meta', '', c.name, 'Budget quotidien', formatMetaBudget(c.daily_budget, c.currency), 'Meta Marketing API'])
      if (c.lifetime_budget) rows.push([activeProject.name, period, 'Campagne Meta', '', c.name, 'Budget total', formatMetaBudget(c.lifetime_budget, c.currency), 'Meta Marketing API'])
      if (c.performance) {
        const p = c.performance
        for (const [label, value] of [['Impressions', p.impressions], ['Couverture', p.reach], ['Clics', p.clicks], ['Dépenses', p.spend], ['CTR (%)', p.ctr], ['CPC', p.cpc], ['CPM', p.cpm ?? null], ['Résultats', p.results ?? null], ['Coût par résultat', p.costPerResult ?? null]] as Array<[string, number | null]>)
          rows.push([activeProject.name, period, 'Performance campagne', '', c.name, label, String(value ?? 'N/D'), c.currency || 'Meta Marketing API'])
      }
    }
    for (const post of posts) {
      const date = calendarPostDate(post) ?? ''
      rows.push([activeProject.name, period, 'Publication', date, post.account_name || post.platform, 'Statut', post.status, 'Social Media'])
      rows.push([activeProject.name, period, 'Publication', date, post.account_name || post.platform, 'Plateforme', post.platform, 'Social Media'])
      rows.push([activeProject.name, period, 'Publication', date, post.account_name || post.platform, 'Texte', post.caption, 'Social Media'])
      rows.push([activeProject.name, period, 'Publication', date, post.account_name || post.platform, 'Nombre de médias', String(post.media_urls?.length ?? 0), 'Social Media'])
    }
    const safeCsvCell = (value: unknown) => {
      const text = String(value ?? '')
      const trimmed = text.trimStart()
      const safe = (/^[=+@]/.test(trimmed) || trimmed.startsWith('-')) ? "'" + text : text
      return '"' + safe.replace(/"/g, '""') + '"'
    }
    const csv = '\uFEFF' + rows.map(r => r.map(safeCsvCell).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'social-media-' + activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + new Date().toISOString().slice(0, 10) + '.csv'
    document.body.appendChild(link); link.click(); link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function getPostActionPreviewUrl() {
    const value = postActionValue.trim()
    if (postActionType === 'whatsapp') return 'https://wa.me/' + value.replace(/\D/g, '')
    if (postActionType === 'messenger') return /^https:\/\//i.test(value) ? value : 'https://m.me/' + value.replace(/^@/, '')
    if (postActionType === 'call') return 'tel:' + value.replace(/[^+\d]/g, '')
    return value
  }

  function buildPostCaption() {
    const baseCaption = postCaption.trim()
    if (!baseCaption) throw new Error('Le texte de la publication est obligatoire.')
    if (postActionType === 'none') return baseCaption
    const rawValue = postActionValue.trim()
    if (!rawValue) throw new Error('Saisissez la destination du lien choisi.')
    let url = ''
    let label = ''
    if (postActionType === 'whatsapp') {
      const phone = rawValue.replace(/\D/g, '')
      if (phone.length < 8 || phone.length > 15) throw new Error('Saisissez un numéro WhatsApp avec indicatif pays, par exemple 212612345678.')
      url = 'https://wa.me/' + phone; label = 'WhatsApp'
    } else if (postActionType === 'messenger') {
      url = /^https:\/\//i.test(rawValue) ? rawValue : 'https://m.me/' + rawValue.replace(/^@/, '')
      if (!/^https:\/\/(?:m\.me|www\.facebook\.com)\//i.test(url)) throw new Error('Saisissez un identifiant de Page ou un lien Messenger valide.')
      label = 'Messenger'
    } else if (postActionType === 'link') {
      if (!/^https:\/\//i.test(rawValue)) throw new Error('Le lien externe doit commencer par https://.')
      url = rawValue; label = 'Lien'
    } else {
      const phone = rawValue.replace(/[^+\d]/g, '')
      if (phone.replace(/\D/g, '').length < 8 || phone.replace(/\D/g, '').length > 15) throw new Error('Saisissez un numéro de téléphone valide avec indicatif pays.')
      url = 'tel:' + phone; label = 'Appel'
    }
    const result = baseCaption + '\n\n↗ ' + label + ' : ' + url
    if (result.length > 5000) throw new Error('Le texte et le lien dépassent la limite de 5 000 caractères.')
    return result
  }

  async function saveSocialPost() {
    if (!selectedProject || !postConnectionId || !postCaption.trim()) return
    setPostSaving(true); setError('')
    try {
      let uploadedUrls: string[] = []
      if (postMediaFiles.length) {
        const formData = new FormData()
        postMediaFiles.forEach(f => formData.append('files', f))
        const uploadRes = await fetch('/api/social/uploads?projectId=' + selectedProject, { method: 'POST', body: formData, credentials: 'same-origin' })
        const uploadData = await uploadRes.json()
        if (!uploadRes.ok) throw new Error(uploadData.error || 'Téléversement des médias impossible.')
        uploadedUrls = (uploadData.files ?? []).map((f: { url: string }) => f.url)
      }
      const mediaUrls = [...postMediaUrls.split(/\n|,/).map(v => v.trim()).filter(Boolean), ...uploadedUrls]
      const caption = buildPostCaption()
      const response = await fetch('/api/social/posts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ projectId: selectedProject, connectionId: postConnectionId, platform: postPlatform, caption, mediaUrls, scheduledAt: postScheduledAt ? new Date(postScheduledAt).toISOString() : null }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Enregistrement impossible.')
      setNotice(data.message || 'Publication enregistrée.')
      setPostCaption(''); setPostActionType('none'); setPostActionValue(''); setPostMediaUrls(''); setPostMediaFiles([]); setPostScheduledAt('')
      const list = await fetch('/api/social/posts?projectId=' + selectedProject, { cache: 'no-store' }).then(r => r.json())
      setPosts(Array.isArray(list.posts) ? list.posts : [])
    } catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible.') }
    finally { setPostSaving(false) }
  }

  function startEditingSocialPost(post: SocialPost) {
    if (!['draft', 'scheduled'].includes(post.status)) return
    setEditingPostId(post.id)
    setPostPlatform(post.platform)
    setPostConnectionId(post.connection_id ?? null)
    const actionMatch = post.caption.match(/\n\n↗ (WhatsApp|Messenger|Lien|Appel) : (https?:\/\/\S+|tel:\S+)$/i)
    setPostCaption(actionMatch ? post.caption.slice(0, actionMatch.index).trimEnd() : post.caption)
    if (actionMatch) {
      const kind = actionMatch[1].toLowerCase()
      setPostActionType(kind === 'lien' ? 'link' : kind === 'appel' ? 'call' : kind as 'whatsapp' | 'messenger')
      const destination = actionMatch[2]
      setPostActionValue(kind === 'whatsapp' ? destination.replace('https://wa.me/', '') : kind === 'messenger' ? destination.replace('https://m.me/', '') : kind === 'appel' ? destination.replace(/^tel:/, '') : destination)
    } else { setPostActionType('none'); setPostActionValue('') }
    setPostMediaUrls((post.media_urls ?? []).join('\n'))
    setPostMediaFiles([])
    setPostScheduledAt(post.scheduled_at ? new Date(new Date(post.scheduled_at).getTime() - new Date(post.scheduled_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
    document.getElementById('social-publishing')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function cancelEditingSocialPost() {
    setEditingPostId(null); setPostCaption(''); setPostActionType('none'); setPostActionValue(''); setPostMediaUrls(''); setPostMediaFiles([]); setPostScheduledAt(''); setPostConnectionId(null)
  }

  async function updateSocialPost() {
    if (!selectedProject || !editingPostId || !postCaption.trim()) return
    setPostSaving(true); setError('')
    try {
      let uploadedUrls: string[] = []
      if (postMediaFiles.length) {
        const formData = new FormData()
        postMediaFiles.forEach(f => formData.append('files', f))
        const uploadRes = await fetch('/api/social/uploads?projectId=' + selectedProject, { method: 'POST', body: formData, credentials: 'same-origin' })
        const uploadData = await uploadRes.json()
        if (!uploadRes.ok) throw new Error(uploadData.error || 'Téléversement des médias impossible.')
        uploadedUrls = (uploadData.files ?? []).map((f: { url: string }) => f.url)
      }
      const mediaUrls = [...postMediaUrls.split(/\n|,/).map(v => v.trim()).filter(Boolean), ...uploadedUrls]
      const caption = buildPostCaption()
      const response = await fetch('/api/social/posts', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ id: editingPostId, projectId: selectedProject, caption, mediaUrls, scheduledAt: postScheduledAt ? new Date(postScheduledAt).toISOString() : null }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Modification impossible.')
      setNotice(data.message || 'Publication mise à jour.')
      cancelEditingSocialPost()
      const list = await fetch('/api/social/posts?projectId=' + selectedProject, { cache: 'no-store' }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Actualisation impossible.'); return d })
      setPosts(Array.isArray(list.posts) ? list.posts : [])
    } catch (e) { setError(e instanceof Error ? e.message : 'Modification impossible.') }
    finally { setPostSaving(false) }
  }

  async function deleteSocialPost(post: SocialPost) {
    if (!selectedProject || !window.confirm('Supprimer définitivement ce brouillon / cette programmation ? Cette action ne peut pas être annulée.')) return
    setPostSaving(true); setError('')
    try {
      const response = await fetch('/api/social/posts', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ id: post.id, projectId: selectedProject }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Suppression impossible.')
      setNotice(data.message || 'Publication supprimée.')
      if (editingPostId === post.id) cancelEditingSocialPost()
      setPosts(cur => cur.filter(p => p.id !== post.id))
    } catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible.') }
    finally { setPostSaving(false) }
  }

  async function createMetaCampaign() {
    if (!selectedProject || !adAccountId || !campaignName.trim()) return
    setSaving(true); setError('')
    try {
      const response = await fetch('/api/social/meta/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ projectId: selectedProject, connectionId: adAccountId, name: campaignName, objective: campaignObjective }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Création de campagne impossible.')
      setNotice('Campagne créée dans Meta et laissée en pause. Ajoutez ensuite un ensemble publicitaire et une création avant toute diffusion.')
      setCampaignName('')
      const list = await fetch('/api/social/meta/campaigns?projectId=' + selectedProject + '&range=' + period, { cache: 'no-store' }).then(r => r.json())
      setAdCampaigns(Array.isArray(list.campaigns) ? list.campaigns : [])
    } catch (e) { setError(e instanceof Error ? e.message : 'Création Meta impossible.') }
    finally { setSaving(false) }
  }

  async function updateMetaCampaign(campaign: AdCampaign, action: 'pause' | 'resume' | 'archive' | 'edit') {
    let name: string | undefined
    if (action === 'pause' && !window.confirm('Mettre cette campagne en pause dans Meta ?')) return
    if (action === 'resume' && !window.confirm('Réactiver cette campagne dans Meta ? La diffusion et les dépenses pourront reprendre.')) return
    if (action === 'archive' && !window.confirm('Archiver définitivement cette campagne dans Meta ?')) return
    if (action === 'edit') {
      const value = window.prompt('Nouveau nom de campagne :', campaign.name)
      if (value === null) return
      name = value.trim()
      if (!name) return
    }
    setSaving(true); setError('')
    try {
      const response = await fetch('/api/social/meta/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ action, connectionId: campaign.connectionId, campaignId: campaign.id, name }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Modification de campagne impossible.')
      setNotice(action === 'pause' ? 'Campagne mise en pause dans Meta.' : action === 'resume' ? 'Campagne réactivée dans Meta.' : action === 'archive' ? 'Campagne archivée dans Meta.' : 'Nom de campagne modifié.')
      const list = await fetch('/api/social/meta/campaigns?range=' + period, { cache: 'no-store' }).then(r => r.json())
      setAdCampaigns(Array.isArray(list.campaigns) ? list.campaigns : [])
      setSelectedDetail(cur => cur?.kind === 'campaign' ? { kind: 'campaign', item: { ...cur.item, ...(action === 'edit' ? { name } : {}), ...(action !== 'edit' ? { status: data.status } : {}) } } : cur)
    } catch (e) { setError(e instanceof Error ? e.message : 'Modification Meta impossible.') }
    finally { setSaving(false) }
  }

  function connectMeta() { window.location.assign('/api/social/meta/connect') }

  async function disconnectMetaConnection(connection: Connection) {
    const confirmed = window.confirm(`Déconnecter uniquement la connexion sélectionnée pour « ${connection.account_name} » ? Si cette Page est partagée, elle peut rester visible via les connexions des autres membres. L’historique et les publications seront conservés.`)
    if (!confirmed) return
    setDisconnectingId(connection.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/social/connections', {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: connection.id }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Déconnexion Meta impossible.')
      setSelectedDetail(cur => cur?.kind === 'connection' && cur.item.id === connection.id ? null : cur)
      setNotice(`Le compte « ${connection.account_name} » a été déconnecté. Les autres connexions et l’historique sont conservés.`)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Déconnexion Meta impossible.')
    } finally {
      setDisconnectingId(null)
    }
  }

  const renderConnectionGroup = (platform: string, sectionId: string, title: string, description: string) => {
    const group = projectConnections.filter(c => c.platform === platform && c.status === 'connected')
    const meta = platformMeta[platform] ?? platformMeta.facebook
    const Icon = meta.icon
    return (
      <section id={sectionId} key={platform} className="sm-panel sm-panel--tight" style={{ marginTop: 18, scrollMarginTop: 90 }}>
        <div className="sm-section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span style={{ width: 38, height: 38, display: 'grid', placeItems: 'center', borderRadius: 11, background: meta.color + '18', flexShrink: 0 }}>
              <Icon size={21} color={meta.color} />
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>{title}</h3>
              <p style={{ margin: '3px 0 0', fontSize: 12 }}>{description}</p>
            </div>
          </div>
          <span className="sm-chart-total">{group.filter(c => c.status === 'connected').length} connecté(s)</span>
        </div>
        {group.length === 0
          ? <div className="sm-empty" style={{ padding: 18 }}>Aucun compte {title} connecté. Utilisez « Connecter Meta Business » pour importer vos comptes.</div>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 10 }}>
              {group.map(conn => (
                <div key={conn.id} className="sm-account-card" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <button type="button" onClick={() => setSelectedDetail({ kind: 'connection', item: conn })} aria-label={'Voir les détails du compte ' + conn.account_name} style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, padding: 0, border: 0, background: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                    <span className="sm-account-card__icon" style={{ background: meta.color + '15' }}>
                      <Icon size={18} color={meta.color} />
                    </span>
                    <span className="sm-account-card__body">
                      <strong>{conn.account_name}</strong>
                      <small>{conn.provider_account_id}</small>
                      {isAdmin && (conn.shared_by_count ?? 1) > 1 && <small className="sm-shared-note">Partagée par {conn.shared_by_count} membres</small>}
                    </span>
                    <span className="sm-account-card__status" style={{ color: conn.status === 'connected' ? 'var(--sm-green)' : 'var(--sm-amber)' }}>
                      {conn.status === 'connected' ? 'Connecté' : 'Déconnecté'}
                    </span>
                  </button>
                  {conn.platform === 'meta_ads' && conn.status === 'connected' && (isAdmin || conn.connected_by === userId) && (
                    <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => void disconnectMetaConnection(conn)} disabled={disconnectingId === conn.id} style={{ flexShrink: 0 }}>
                      {disconnectingId === conn.id ? <RefreshCw size={13} className="sm-spin" /> : <X size={13} />}
                      {disconnectingId === conn.id ? 'Déconnexion…' : 'Déconnecter'}
                    </button>
                  )}
                </div>
              ))}
            </div>}
      </section>
    )
  }

  /* ---------- Données donut ---------- */
  const adsTotalsDonut = insights ? [
    { label: 'Impressions', value: insights.totals.impressions, color: '#f97316' },
    { label: 'Couverture', value: insights.totals.reach, color: '#a78bfa' },
    { label: 'Clics', value: insights.totals.clicks, color: '#3b82f6' },
  ].filter(d => d.value > 0) : []

  const postsDonut = postStats.total > 0 ? [
    { label: 'Publiées', value: postStats.published, color: '#22c55e' },
    { label: 'Programmées', value: postStats.scheduled, color: '#f97316' },
    { label: 'En cours', value: postStats.publishing, color: '#3b82f6' },
    { label: 'Brouillons', value: postStats.drafts, color: '#f59e0b' },
    { label: 'Échecs', value: postStats.failed, color: '#ef4444' },
  ].filter(d => d.value > 0) : []

  const campaignDonut = adCampaigns.length > 0
    ? campaignStatusStats.slice(0, 5).map(([status, count]) => ({
        label: status === 'ACTIVE' ? 'Actives' : status === 'PAUSED' ? 'En pause' : status === 'ARCHIVED' ? 'Archivées' : status,
        value: count,
        color: status === 'ACTIVE' ? '#22c55e' : status === 'PAUSED' ? '#f59e0b' : status === 'ARCHIVED' ? '#94a3b8' : '#a78bfa',
      }))
    : []

  const accountsDonut = connectedPlatformStats.filter(x => x.count > 0).map(x => ({ label: x.label, value: x.count, color: x.color }))
  const activeMetaConnections = projectConnections.filter(c => ['facebook', 'instagram', 'meta_ads'].includes(c.platform) && c.status === 'connected')

  return (
    <section className="sm-shell">
      {/* Header */}
      <div className="sm-header">
        <div>
          <span className="sm-eyebrow">Social Media & Ads Manager</span>
          <h2>{isAdmin ? 'Vue globale des réseaux sociaux' : 'Tous vos réseaux, compte par compte'}</h2>
          <p className="sm-muted" style={{ margin: 0 }}>{isAdmin ? 'Toutes les pages autorisées par les membres, regroupées sans doublons.' : 'Connectez vos comptes sociaux et publicitaires via les API officielles.'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="sm-btn sm-btn--secondary" type="button" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw size={16} /> Actualiser
          </button>
        </div>
      </div>

      {error && (
        <div className="sm-alert sm-alert--error" role="alert">
          <CircleAlert size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="sm-alert sm-alert--ok" role="status">
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span style={{ flex: 1 }}>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Fermer" className="sm-btn sm-btn--ghost sm-btn--icon"><X size={15} /></button>
        </div>
      )}

      {/* Navigation tabs */}
      {activeProject && (
        <nav className="sm-tabs" aria-label="Navigation Social Media">
          {([
            ['dashboard', 'Vue d’ensemble', Activity],
            ['accounts', 'Comptes', Globe],
            ['performance', 'Performance', BarChart3],
            ['publications', 'Publications', CalendarDays],
            ['reports', 'Rapports', FileDown],
          ] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" className={'sm-tab' + (activeTab === id ? ' active' : '')} aria-current={activeTab === id ? 'page' : undefined} onClick={() => setActiveTab(id)}>
              <Icon size={16} /><span>{label}</span>
              {id === 'accounts' && <small>{connections.filter(c => c.status === 'connected').length}</small>}
              {id === 'publications' && <small>{posts.length}</small>}
            </button>
          ))}
        </nav>
      )}

      {/* DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="sm-grid">
          {/* Comptes par plateforme — donut */}
          <div className="sm-panel">
            <div className="sm-section-head">
              <div>
                <h3>Comptes connectés par plateforme</h3>
                <p>Répartition des connexions actives.</p>
              </div>
              <span className="sm-chart-total">{connections.filter(c => c.status === 'connected').length} actifs</span>
            </div>
            {accountsDonut.length
              ? <Donut data={accountsDonut} centerLabel="Comptes" />
              : <p className="sm-muted">Aucun compte connecté pour le moment.</p>}
          </div>

          {/* Posts — donut */}
          <div className="sm-panel">
            <div className="sm-section-head">
              <div>
                <h3>État des publications</h3>
                <p>Répartition par statut.</p>
              </div>
              <span className="sm-chart-total">{postStats.total} au total</span>
            </div>
            {postsDonut.length
              ? <Donut data={postsDonut} centerLabel="Publications" />
              : <p className="sm-muted">Aucune publication pour le moment.</p>}
            <div className="sm-top-pages">
              <div className="sm-top-pages__heading">
                <strong>Top 3 des Pages</strong>
                <span>Classement par interactions · {period === 'last_7d' ? '7 jours' : period === 'last_90d' ? '90 jours' : '30 jours'}</span>
              </div>
              {topPublishedPagesLoading ? <p className="sm-muted">Chargement du classement…</p> : topPublishedPages.length ? topPublishedPages.map((page, index) => (
                <div className={'sm-top-page sm-top-page--' + (index + 1)} key={page.connectionId}>
                  <span className="sm-top-page__rank">{index + 1}</span>
                  <span className="sm-top-page__info"><strong>{page.pageName}</strong><small>{fmt(page.engagements ?? 0)} interactions · {page.engagementRate === null ? 'Taux N/D' : fmt(page.engagementRate) + '% engagement'}</small></span>
                  <span className="sm-top-page__reach">{page.reach === null ? '—' : fmt(page.reach)}</span>
                </div>
              )) : <p className="sm-muted">Aucune donnée d’interaction disponible pour classer les Pages.</p>}
            </div>
          </div>

          {/* Ads — donut */}
          <div className="sm-panel">
            <div className="sm-section-head">
              <div>
                <h3>Volume publicitaire</h3>
                <p>Impressions · couverture · clics.</p>
              </div>
              <span className="sm-chart-total">{adLoading ? 'Sync…' : 'Meta API'}</span>
            </div>
            {adsTotalsDonut.length
              ? <Donut data={adsTotalsDonut} centerLabel="Volume Meta Ads" centerValue={fmt(insights?.totals.impressions ?? 0)} />
              : <p className="sm-muted">Aucune donnée publicitaire pour la période.</p>}
          </div>

          {/* Campagnes — donut */}
          <div className="sm-panel">
            <div className="sm-section-head">
              <div>
                <h3>Campagnes par statut</h3>
                <p>Vue d’ensemble des campagnes Meta.</p>
              </div>
              <span className="sm-chart-total">{adCampaigns.length} campagnes</span>
            </div>
            {campaignDonut.length
              ? <Donut data={campaignDonut} centerLabel="Campagnes" />
              : <p className="sm-muted">Aucune campagne à analyser.</p>}
          </div>

          {/* Évolution quotidienne — pleine largeur */}
          <div className="sm-panel" style={{ gridColumn: '1/-1' }}>
            <div className="sm-section-head">
              <div>
                <h3>Évolution des impressions et des clics</h3>
                <p>Valeurs quotidiennes récupérées depuis Meta Ads · période sélectionnée.</p>
              </div>
              <span className="sm-chart-total">{dailyPerformance.length} jours</span>
            </div>
            {dailyPerformance.length
              ? <div className="sm-daily-chart" role="img" aria-label="Graphique quotidien des impressions et clics">
                  {dailyPerformance.map(p => (
                    <div className="sm-daily-column" key={p.date} title={p.date + ': ' + fmt(p.impressions) + ' impressions · ' + fmt(p.clicks) + ' clics'}>
                      <div className="sm-daily-bars">
                        <i style={{ height: (p.impressions / dailyMax * 100) + '%' }} />
                        <b style={{ height: (p.clicks / dailyClickMax * 100) + '%' }} />
                      </div>
                      <small>{new Date(p.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</small>
                    </div>
                  ))}
                </div>
              : <p className="sm-chart-empty">Les données quotidiennes apparaîtront dès que Meta renverra des statistiques pour la période.</p>}
            <div className="sm-chart-legend">
              <span><i />Impressions</span><span><i />Clics</span>
            </div>
          </div>
        </div>
      )}

      {/* ACCOUNTS */}
      {activeTab === 'accounts' && (
        <>
          {loading ? <div className="sm-panel">Chargement des comptes…</div> : (
              <div className="sm-panel sm-accounts-panel">
                <div className="sm-section-head">
                  <div style={{ minWidth: 0 }}>
                    <span className="sm-eyebrow">Connexion centralisée</span>
                    <h3 style={{ marginTop: 6 }}>{isAdmin ? 'Toutes les pages et tous les comptes Meta' : 'Comptes Meta connectés'}</h3>
                    <p>{isAdmin ? 'Chaque Page Facebook ou compte Instagram partagé entre plusieurs membres apparaît une seule fois. Les connexions individuelles restent séparées.' : 'Gérez vos Pages Facebook, comptes Instagram et comptes publicitaires depuis un seul espace. Les données historiques sont conservées lors d’une déconnexion.'}</p>
                    <p className="sm-muted" style={{ margin: '8px 0 0', fontSize: 12 }}>
                      {activeMetaConnections.length} compte(s) Meta actif(s)
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'flex-end' }}>
                    <button type="button" className="sm-btn sm-btn--primary" onClick={connectMeta}>
                      <Globe size={16} /> Ajouter un compte Meta <ArrowUpRight size={15} />
                    </button>
                    <span className="sm-muted" style={{ flexBasis: '100%', textAlign: 'right', fontSize: 11 }}>
                      Chaque collaborateur connecte son propre compte Facebook depuis cette page. Pour changer de profil, utilisez une fenêtre privée ou déconnectez-vous d’abord de Facebook dans ce navigateur.
                    </span>
                    <span className="sm-muted" style={{ fontSize: 11 }}>
                      Les Pages Facebook restent consultables sans bouton de déconnexion dans cette interface.
                    </span>
                  </div>
                </div>

                {activeMetaConnections.length === 0 && (
                  <div className="sm-accounts-empty">
                    <span className="sm-accounts-empty__icon"><Globe size={22} /></span>
                    <div>
                      <strong>Aucun compte Meta connecté pour le moment</strong>
                      <p>Ajoutez votre compte Facebook pour importer automatiquement les Pages, les comptes Instagram professionnels et les comptes publicitaires autorisés.</p>
                    </div>
                    <button type="button" className="sm-btn sm-btn--primary" onClick={connectMeta}>
                      <Plus size={16} /> Ajouter mon compte
                    </button>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, marginTop: 22 }}>
                  {['facebook', 'instagram', 'meta_ads', 'linkedin', 'tiktok'].map(platform => {
                    const meta = platformMeta[platform]
                    const Icon = meta.icon
                    const count = projectConnections.filter(c => c.platform === platform && c.status === 'connected').length
                    return (
                      <div key={platform} className="sm-kpi" style={{ ['--kpi-color' as string]: meta.color, background: 'var(--sm-bg-2)', padding: 15 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <Icon size={18} color={meta.color} />
                            <strong style={{ fontSize: 13 }}>{meta.label}</strong>
                          </span>
                          <span style={{ width: 8, height: 8, borderRadius: 8, background: count ? 'var(--sm-green)' : 'var(--sm-text-dim)' }} />
                        </div>
                        <p className="sm-muted" style={{ fontSize: 12, margin: '9px 0 0' }}>
                          {count ? count + ' compte(s) connecté(s)' : 'Non connecté'}
                        </p>
                      </div>
                    )
                  })}
                </div>

                <div style={{ marginTop: 22 }}>
                  <div style={{ marginBottom: 12 }}>
                    <h3 style={{ margin: 0 }}>Comptes des réseaux sociaux</h3>
                    <p className="sm-muted" style={{ margin: '5px 0 0', fontSize: 13 }}>Chaque plateforme dispose de son propre espace pour faciliter la consultation et le suivi.</p>
                  </div>
                  {renderConnectionGroup('facebook', 'social-facebook', 'Pages Facebook', 'Gérez les Pages Facebook que vous avez autorisées.')}
                  {renderConnectionGroup('instagram', 'social-instagram', 'Comptes Instagram', 'Consultez les comptes Instagram professionnels et leurs connexions.')}
                  <div id="social-other-accounts" style={{ scrollMarginTop: 90 }}>
                    <h3 style={{ margin: '20px 0 10px', fontSize: 16 }}>Autres plateformes</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))', gap: 12 }}>
                      {['linkedin', 'tiktok', 'meta_ads'].map(platform => {
                        const meta = platformMeta[platform]
                        const Icon = meta.icon
                        const group = projectConnections.filter(c => c.platform === platform)
                        return (
                          <section key={platform} className="sm-panel sm-panel--tight">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10 }}>
                              <Icon size={19} color={meta.color} />
                              <strong>{meta.label}</strong>
                              <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--sm-text-muted)' }}>{group.length} compte(s)</span>
                            </div>
                            {group.length === 0
                              ? <p className="sm-muted" style={{ fontSize: 12, margin: 0 }}>Aucun compte connecté.</p>
                              : <div style={{ display: 'grid', gap: 8 }}>
                                  {group.map(conn => (
                                    <div key={conn.id} className="sm-account-card" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <button type="button" onClick={() => setSelectedDetail({ kind: 'connection', item: conn })} style={{ flex: 1, minWidth: 0, padding: 0, border: 0, background: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                                        <span className="sm-account-card__body">
                                        <strong style={{ fontSize: 13 }}>{conn.account_name}</strong>
                                        {isAdmin && (conn.shared_by_count ?? 1) > 1 && <small className="sm-shared-note">Partagé par {conn.shared_by_count} membres</small>}
                                      </span>
                                      </button>
                                      <span className="sm-account-card__status" style={{ color: conn.status === 'connected' ? 'var(--sm-green)' : 'var(--sm-amber)' }}>
                                        {conn.status === 'connected' ? 'Connecté' : 'Déconnecté'}
                                      </span>
                                      {['instagram', 'meta_ads'].includes(conn.platform) && conn.status === 'connected' && (
                                        <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => void disconnectMetaConnection(conn)} disabled={disconnectingId === conn.id}>
                                          {disconnectingId === conn.id ? <RefreshCw size={13} className="sm-spin" /> : <X size={13} />}
                                          {disconnectingId === conn.id ? 'Déconnexion…' : 'Déconnecter'}
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>}
                          </section>
                        )
                      })}
                    </div>
                  </div>
                  {isAdmin && (
                    <section className="sm-panel sm-admin-ad-pages" aria-label="Pages liées aux comptes Meta Ads">
                      <div className="sm-section-head">
                        <div>
                          <h3>Pages liées à un compte Meta Ads</h3>
                          <p>Sélectionnez un compte publicitaire pour afficher les Pages qu’il a déjà promues dans Meta.</p>
                        </div>
                        <label className="sm-field sm-admin-ad-pages__select">
                          <span>Compte Meta Ads</span>
                          <select value={adminSelectedAdAccountId} onChange={event => setAdminSelectedAdAccountId(event.target.value)}>
                            <option value="">Sélectionner un compte</option>
                            {adAccounts.map(account => <option key={account.id} value={String(account.id)}>{account.account_name}</option>)}
                          </select>
                        </label>
                      </div>
                      {!adAccounts.length ? (
                        <div className="sm-empty">Aucun compte Meta Ads connecté.</div>
                      ) : adminAdPagesLoading ? (
                        <p className="sm-muted">Chargement des Pages depuis Meta…</p>
                      ) : adminAdPagesError ? (
                        <div className="sm-alert sm-alert--warn" role="alert">{adminAdPagesError}</div>
                      ) : adminAdAccountPages.length ? (
                        <div className="sm-admin-ad-pages__list">
                          {adminAdAccountPages.map(page => (
                            <div className="sm-account-card" key={page.id}>
                              <span className="sm-account-card__icon" style={{ background: '#1877f215' }}><FacebookBrandIcon size={19} /></span>
                              <span className="sm-account-card__body"><strong>{page.name}</strong><small>{page.id}</small></span>
                              <span className="sm-account-card__status">Page promue</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="sm-empty">Meta n’a retourné aucune Page promue pour ce compte publicitaire.</div>
                      )}
                    </section>
                  )}
                </div>
              </div>
            )}
        </>
      )}

      {/* PERFORMANCE */}
      {activeTab === 'performance' && (
        <div id="social-performance" className="sm-panel">
          <div className="sm-section-head">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <BarChart3 size={20} />
              <div>
                <h3>Performance Meta Ads</h3>
                <p>Analyse des résultats de vos comptes publicitaires Meta</p>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => setPerformanceRefreshKey(v => v + 1)} disabled={adLoading}>
                <RefreshCw size={14} /> {adLoading ? 'Synchronisation…' : 'Synchroniser'}
              </button>
              <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={downloadReport} disabled={!activeProject}>
                <FileDown size={14} /> Exporter CSV
              </button>
              <label className="sm-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <span style={{ whiteSpace: 'nowrap' }}>Période</span>
                <select value={period} onChange={e => setPeriod(e.target.value as 'last_7d' | 'last_30d' | 'last_90d')}>
                  <option value="last_7d">7 derniers jours</option>
                  <option value="last_30d">30 derniers jours</option>
                  <option value="last_90d">90 derniers jours</option>
                </select>
              </label>
              <label className="sm-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <span style={{ whiteSpace: 'nowrap' }}>Page Facebook</span>
                <select value={analyticsConnectionId} onChange={e => setAnalyticsConnectionId(e.target.value)} style={{ maxWidth: 220 }}>
                  <option value="all">Toutes les Pages Facebook</option>
                  {projectConnections.filter(c => c.status === 'connected' && c.platform === 'facebook').map(c => (
                    <option key={c.id} value={String(c.id)}>{c.account_name}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <FacebookPagePerformance
            userId={userId}
            range={period}
            refreshKey={performanceRefreshKey}
            connectionsKey={projectConnections.filter(c => c.platform === 'facebook' && c.status === 'connected').map(c => c.id).sort((a, b) => a - b).join(',')}
            selectedConnectionId={analyticsConnectionId}
          />

          {insightsError && (
            <div className="sm-alert sm-alert--warn" role="alert" style={{ marginTop: 16 }}>
              <CircleAlert size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong style={{ display: 'block', fontSize: 13, marginBottom: 5 }}>Synchronisation Meta incomplète</strong>
                <span style={{ fontSize: 12, lineHeight: 1.6 }}>{insightsError}</span>
                <p style={{ margin: '8px 0 0', fontSize: 11.5, color: 'var(--sm-text-muted)' }}>
                  Ce message correspond à une erreur réellement retournée par Meta. Une réponse vide pour une période sans diffusion est traitée séparément et ne signifie pas que le jeton ou ads_read est invalide.
                </p>
              </div>
            </div>
          )}

          {insights?.noDataAccounts ? (
            <div className="sm-alert" role="status" style={{ marginTop: 16, borderColor: 'var(--sm-border)', background: 'rgba(148,163,184,.06)' }}>
              <div>
                <strong style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>Aucune diffusion sur certains comptes</strong>
                <span style={{ fontSize: 11.5, color: 'var(--sm-text-muted)' }}>
                  Meta n’a retourné aucune ligne de statistiques pour {insights.noDataAccounts} compte(s) sur la période sélectionnée ({insights.noDataAccountNames?.join(', ') || 'noms non communiqués'}). Cela peut signifier qu’aucune publicité n’a été diffusée ou que le compte ne dispose pas de données sur cette période. Les données ne sont pas remplacées par des zéros artificiels.
                </span>
              </div>
            </div>
          ) : null}

          {insights?.comparison && insights.connectedAccounts > 0 && insights.comparison.successfulAccounts === 0 && (
            <section className="sm-panel sm-panel--tight" style={{ marginTop: 16 }}>
              <div className="sm-section-head">
                <div>
                  <h3>Évolution par rapport à la période précédente</h3>
                  <p>Comparaison non disponible · {insights.comparison.previousRange.since} au {insights.comparison.previousRange.until}</p>
                </div>
                <span className="sm-chart-total">N/D</span>
              </div>
              <p className="sm-muted" style={{ margin: 0 }}>Meta n’a retourné aucune statistique exploitable pour la période précédente. Les variations ne sont pas calculées afin d’éviter d’afficher des zéros trompeurs.</p>
            </section>
          )}

          {insights?.comparison && insights.comparison.successfulAccounts > 0 && (
            <section className="sm-panel sm-panel--tight" style={{ marginTop: 16 }}>
              <div className="sm-section-head">
                <div>
                  <h3>Évolution par rapport à la période précédente</h3>
                  <p>Comparaison de durées équivalentes · {insights.comparison.previousRange.since} au {insights.comparison.previousRange.until}</p>
                </div>
                <span className="sm-chart-total">{insights.comparison.successfulAccounts} compte(s) comparé(s)</span>
              </div>
              <div className="sm-kpi-grid">
                {([{ label: 'Impressions', key: 'impressions' }, { label: 'Couverture', key: 'reach' }, { label: 'Clics', key: 'clicks' }, { label: 'Dépenses', key: 'spend' }] as const).map(metric => {
                  const current = insights.totals[metric.key]
                  const previous = insights.comparison!.totals[metric.key]
                  const delta = previous === 0 ? null : ((current - previous) / previous) * 100
                  return (
                    <div key={metric.key} className="sm-kpi" style={{ ['--kpi-color' as string]: metric.key === 'spend' ? '#ef4444' : '#f97316' }}>
                      <div className="sm-kpi__head"><span>{metric.label}</span><TrendingUp size={15} style={{ opacity: .7 }} /></div>
                      <strong className="sm-kpi__value">{fmt(current)}</strong>
                      <small className={'sm-kpi__delta ' + (delta === null ? 'sm-kpi__delta--flat' : delta >= 0 ? 'sm-kpi__delta--up' : 'sm-kpi__delta--down')}>
                        {delta === null ? 'Base précédente nulle' : (delta > 0 ? '+' : '') + fmt(delta) + '% vs période précédente'}
                      </small>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {insights && Number(insights.successfulAccounts ?? 0) > 0 ? (
            <div className="sm-kpi-grid" style={{ marginTop: 16 }}>
              {[
                { label: 'Impressions', value: insights.totals.impressions, icon: Eye, color: '#f97316' },
                { label: 'Couverture', value: insights.totals.reach, icon: Users, color: '#a78bfa' },
                { label: 'Clics', value: insights.totals.clicks, icon: MousePointerClick, color: '#3b82f6' },
                { label: 'Dépenses', value: insights.totals.spend.toFixed(2) + ' ' + (insights.currency || ''), icon: Wallet, color: '#ef4444' },
                { label: 'CTR', value: insights.totals.ctr.toFixed(2) + '%', icon: Activity, color: '#22c55e' },
                { label: 'CPC', value: insights.totals.cpc.toFixed(2), icon: BarChart3, color: '#f97316' },
              ].map(item => {
                const Icon = item.icon
                return (
                  <div key={item.label} className="sm-kpi" style={{ ['--kpi-color' as string]: item.color }}>
                    <div className="sm-kpi__head"><span>{item.label}</span><Icon size={15} style={{ opacity: .7 }} /></div>
                    <strong className="sm-kpi__value">{typeof item.value === 'number' ? fmt(item.value) : item.value}</strong>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="sm-empty" style={{ marginTop: 14, padding: 16 }}>
              <h3 style={{ fontSize: 14 }}>{adAccounts.length ? 'Aucune statistique récupérée' : 'Aucun compte publicitaire Meta connecté'}</h3>
              <p style={{ margin: '6px 0 0' }}>
                {adAccounts.length
                  ? 'Le compte est bien enregistré, mais Meta ne retourne aucune donnée pour la période choisie. Vérifiez les autorisations et essayez une autre période.'
                  : 'Connectez Meta Business puis autorisez l’accès aux comptes publicitaires pour afficher les performances.'}
              </p>
            </div>
          )}

          {insights && insights.connectedAccounts > 0 && (
            <section className="sm-panel sm-panel--tight" style={{ marginTop: 16 }} aria-label="Évolution quotidienne des performances">
              <div className="sm-section-head">
                <div>
                  <h4>Évolution des performances</h4>
                  <p>Impressions quotidiennes · source Meta Marketing API</p>
                </div>
                <span className="sm-chart-total">{dailyPerformance.length} jours</span>
              </div>
              {dailyPerformance.length > 0 ? (
                <>
                  <svg viewBox="0 0 700 200" role="img" aria-label="Courbe des impressions quotidiennes" style={{ display: 'block', width: '100%', height: 'auto', minHeight: 150 }}>
                    <defs>
                      <linearGradient id="smImpressionsFill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#f97316" stopOpacity=".28" />
                        <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {[20, 60, 100, 140, 180].map(y => (
                      <line key={y} x1="0" x2="700" y1={y} y2={y} stroke="currentColor" opacity=".09" strokeDasharray="4 5" />
                    ))}
                    <polygon points={`0,180 ${dailyLinePoints} 700,180`} fill="url(#smImpressionsFill)" />
                    <polyline points={dailyLinePoints} fill="none" stroke="#f97316" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                    {dailyPerformance.map((p, i) => (
                      <circle key={p.date} cx={dailyPerformance.length > 1 ? i / (dailyPerformance.length - 1) * 700 : 350} cy={180 - (p.impressions / maxDailyImpressions) * 160} r="3.5" fill="#fdba74">
                        <title>{p.date}: {fmt(p.impressions)} impressions</title>
                      </circle>
                    ))}
                  </svg>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--sm-text-dim)' }}>
                    <span>{dailyPerformance[0]?.date}</span>
                    <span>{dailyPerformance[dailyPerformance.length - 1]?.date}</span>
                  </div>
                  <div className="sm-chart-legend">
                    <span><i style={{ background: '#f97316' }} />Impressions</span>
                    <span style={{ color: 'var(--sm-text-muted)' }}>Total : <strong style={{ color: 'inherit' }}>{fmt(insights.totals.impressions)}</strong></span>
                    <span style={{ color: 'var(--sm-text-muted)' }}>Clics : <strong style={{ color: 'inherit' }}>{fmt(insights.totals.clicks)}</strong></span>
                  </div>
                  <div style={{ marginTop: 18, paddingTop: 15, borderTop: '1px solid var(--sm-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
                      <strong style={{ fontSize: 13 }}>Dépenses par jour</strong>
                      <span style={{ fontSize: 12, color: 'var(--sm-text-muted)' }}>{insights.currency || 'Devise Meta'}</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${dailyPerformance.length},minmax(2px,1fr))`, alignItems: 'end', gap: 3, height: 76 }}>
                      {dailyPerformance.map(p => (
                        <div key={p.date} title={`${p.date} · ${fmt(p.spend)} ${insights.currency || ''}`} style={{ height: `${Math.max(4, (p.spend / maxDailySpend) * 100)}%`, borderRadius: '4px 4px 1px 1px', background: 'linear-gradient(180deg,#f97316,#ea580c)', opacity: .88, minWidth: 2 }} />
                      ))}
                    </div>
                  </div>
                </>
              ) : <p className="sm-chart-empty" style={{ marginTop: 16 }}>
                {insights.totals.impressions > 0 || insights.totals.clicks > 0 || insights.totals.spend > 0
                  ? 'Les totaux sont disponibles, mais Meta n’a pas fourni le détail journalier pour cette période. Les données ne sont pas remplacées par des valeurs estimées.'
                  : 'Aucune activité publicitaire enregistrée sur cette période. Essayez une autre période ou vérifiez la diffusion des campagnes.'}
              </p>}
            </section>
          )}

          {insights && insights.connectedAccounts > 0 && (
            <div className="sm-grid" style={{ marginTop: 16 }}>
              <section className="sm-panel sm-panel--tight" aria-label="Dépenses par compte publicitaire">
                <div className="sm-section-head">
                  <div>
                    <h4>Dépenses par compte</h4>
                    <p>Comparaison sur la période sélectionnée</p>
                  </div>
                  <Wallet size={18} style={{ opacity: .65 }} />
                </div>
                {accountPerformance.length === 0 ? <p className="sm-muted">Aucune donnée par compte disponible.</p> : (
                  <div style={{ display: 'grid', gap: 14 }}>
                    {[...accountPerformance].sort((a, b) => b.spend - a.spend).map((account, index) => (
                      <div key={account.accountId}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, marginBottom: 7 }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={account.accountName}><strong style={{ color: index < 3 ? '#fb923c' : 'var(--sm-text-muted)', marginRight: 6 }}>#{index + 1}</strong>{account.accountName}</span>
                          <strong style={{ whiteSpace: 'nowrap' }}>{fmt(account.spend)} {insights.currency || ''}</strong>
                        </div>
                        <div role="img" aria-label={`Dépenses de ${account.accountName}: ${fmt(account.spend)}`} className="sm-bar-track">
                          <div style={{ height: '100%', width: `${Math.max(0, Math.min(100, (account.spend / maxAccountSpend) * 100))}%`, borderRadius: 99, background: 'linear-gradient(90deg,#f97316,#fb923c)', transition: 'width .35s ease' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="sm-panel sm-panel--tight" aria-label="Répartition des campagnes par statut">
                <div className="sm-section-head">
                  <div>
                    <h4>Campagnes par statut</h4>
                    <p>Vue d’ensemble des campagnes Meta</p>
                  </div>
                  <Megaphone size={18} style={{ opacity: .65 }} />
                </div>
                {campaignStatusStats.length === 0 ? <p className="sm-muted">Aucune campagne à analyser pour vos comptes.</p> : (
                  <div style={{ display: 'grid', gap: 14 }}>
                    {campaignStatusStats.map(([status, count]) => {
                      const color = status === 'ACTIVE' ? '#22c55e' : status === 'PAUSED' ? '#f59e0b' : status === 'DELETED' || status === 'ARCHIVED' ? '#94a3b8' : '#a78bfa'
                      return (
                        <div key={status}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, marginBottom: 7 }}>
                            <span>{status === 'ACTIVE' ? 'Actives' : status === 'PAUSED' ? 'En pause' : status === 'DELETED' ? 'Supprimées' : status === 'ARCHIVED' ? 'Archivées' : status}</span>
                            <strong>{count}</strong>
                          </div>
                          <div className="sm-bar-track">
                            <div style={{ height: '100%', width: `${(count / maxCampaignStatusCount) * 100}%`, borderRadius: 99, background: color, transition: 'width .35s ease' }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--sm-border)', paddingTop: 12, marginTop: 16, fontSize: 12, color: 'var(--sm-text-muted)' }}>
                  <span>Total des campagnes</span>
                  <strong style={{ color: 'inherit' }}>{adCampaigns.length}</strong>
                </div>
              </section>
            </div>
          )}

          {insights?.syncedAt && (
            <small style={{ display: 'block', marginTop: 10, color: 'var(--sm-text-dim)' }}>
              Dernière synchronisation : {new Date(insights.syncedAt).toLocaleString('fr-FR')} · {insights.successfulAccounts ?? 0}/{insights.connectedAccounts ?? 0} compte(s) OK
            </small>
          )}

          {/* Créer une campagne */}
          <div style={{ borderTop: '1px solid var(--sm-border)', marginTop: 22, paddingTop: 20 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <Megaphone size={19} />
              <h3 style={{ margin: 0 }}>Créer une campagne Meta</h3>
            </div>
            <p className="sm-muted">La campagne sera créée directement dans le compte publicitaire et restera en pause par sécurité.</p>
            {adAccounts.length === 0 ? (
              <p style={{ padding: 12, borderRadius: 10, background: 'rgba(148,163,184,.07)', fontSize: 13 }}>Aucun compte publicitaire connecté. Connectez Meta Business pour importer vos comptes.</p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10, alignItems: 'end' }}>
                <label className="sm-field">
                  <span>Compte publicitaire</span>
                  <select value={adAccountId ?? ''} onChange={e => setAdAccountId(Number(e.target.value) || null)}>
                    <option value="">Sélectionner</option>
                    {adAccounts.map(a => <option key={a.id} value={a.id}>{a.account_name}</option>)}
                  </select>
                </label>
                <label className="sm-field">
                  <span>Nom de campagne</span>
                  <input value={campaignName} onChange={e => setCampaignName(e.target.value)} placeholder="Ex. Campagne Leads Décembre" maxLength={240} />
                </label>
                <label className="sm-field">
                  <span>Objectif</span>
                  <select value={campaignObjective} onChange={e => setCampaignObjective(e.target.value)}>
                    <option value="OUTCOME_AWARENESS">Notoriété</option>
                    <option value="OUTCOME_TRAFFIC">Trafic</option>
                    <option value="OUTCOME_ENGAGEMENT">Interactions</option>
                    <option value="OUTCOME_LEADS">Prospects / Leads</option>
                    <option value="OUTCOME_SALES">Ventes</option>
                    <option value="OUTCOME_APP_PROMOTION">Promotion d’application</option>
                  </select>
                </label>
                <button type="button" className="sm-btn sm-btn--primary" onClick={() => void createMetaCampaign()} disabled={saving || !adAccountId || !campaignName.trim()}>
                  <Plus size={15} />{saving ? 'Création…' : 'Créer dans Meta (pause)'}
                </button>
              </div>
            )}

            <div style={{ marginTop: 20 }}>
              <div className="sm-section-head">
                <h4>Campagnes existantes <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--sm-text-muted)' }}>({filteredCampaigns.length}/{adCampaigns.length})</span></h4>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input aria-label="Rechercher une campagne" value={campaignSearch} onChange={e => setCampaignSearch(e.target.value)} placeholder="Rechercher une campagne…" className="sm-input" style={{ minWidth: 190 }} />
                  <select aria-label="Filtrer par statut" value={campaignStatusFilter} onChange={e => setCampaignStatusFilter(e.target.value)} className="sm-input">
                    <option value="all">Tous les statuts</option>
                    <option value="ACTIVE">Actives</option>
                    <option value="PAUSED">En pause</option>
                    <option value="ARCHIVED">Archivées</option>
                  </select>
                </div>
              </div>
              {adLoading ? <p className="sm-muted">Chargement des campagnes…</p>
                : adCampaigns.length === 0 ? <p className="sm-muted">Aucune campagne récupérée depuis l’API Meta.</p>
                : filteredCampaigns.length === 0 ? <p className="sm-muted">Aucune campagne ne correspond à votre recherche.</p>
                : <div style={{ display: 'grid', gap: 8 }}>
                    {filteredCampaigns.map(c => (
                      <div key={c.id} className="sm-campaign">
                        <button type="button" className="sm-campaign__main" onClick={() => setSelectedDetail({ kind: 'campaign', item: c })}>
                          <Megaphone size={18} style={{ flexShrink: 0 }} />
                          <span style={{ minWidth: 0 }}>
                            <strong>{c.name}</strong>
                            <small>{c.accountName} · {c.objective}</small>
                            <small style={{ marginTop: 5 }}>
                              {c.performance
                                ? `${fmt(c.performance.spend)} ${c.currency || insights?.currency || ''} dépensés · ${fmt(c.performance.clicks)} clics · CTR ${fmt(c.performance.ctr)}% · CPM ${fmt(c.performance.cpm ?? 0)}`
                                : 'Performance N/D pour cette période'}
                              {(c.daily_budget || c.lifetime_budget) && (
                                <> · Budget {c.daily_budget ? 'quotidien ' + formatMetaBudget(c.daily_budget, c.currency) : 'total ' + formatMetaBudget(c.lifetime_budget, c.currency)}</>
                              )}
                            </small>
                          </span>
                          <ArrowUpRight size={14} style={{ flexShrink: 0 }} />
                        </button>
                        <div className="sm-campaign__actions">
                          <span className={'sm-status-pill ' + (String(c.status).toUpperCase() === 'ACTIVE' ? 'sm-status-pill--active' : String(c.status).toUpperCase() === 'PAUSED' ? 'sm-status-pill--paused' : 'sm-status-pill--archived')}>{c.status}</span>
                          <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" disabled={saving} onClick={() => void updateMetaCampaign(c, 'edit')}>Modifier</button>
                          {String(c.status).toUpperCase() === 'PAUSED'
                            ? <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" disabled={saving} onClick={() => void updateMetaCampaign(c, 'resume')}>Reprendre</button>
                            : String(c.status).toUpperCase() !== 'ARCHIVED' && <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" disabled={saving} onClick={() => void updateMetaCampaign(c, 'pause')}>Pause</button>}
                        </div>
                      </div>
                    ))}
                  </div>}
            </div>
          </div>

          <div className="sm-pill-row">
            <span className="sm-status-pill">Insights API</span>
            <span className="sm-status-pill">Meta Campaigns</span>
            <span className="sm-status-pill">Calendrier éditorial</span>
            <span className="sm-status-pill">LinkedIn & TikTok</span>
          </div>
          <small style={{ display: 'block', marginTop: 12, color: 'var(--sm-text-dim)' }}>
            <CalendarClock size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> Une campagne seule ne diffuse aucune annonce : l’ensemble publicitaire, l’audience, le budget et la création restent à configurer avant publication.
          </small>
        </div>
      )}

      {/* PUBLICATIONS */}
      {activeTab === 'publications' && (
        <section id="social-publishing" className="sm-panel sm-publishing">
          <div className="sm-section-head">
            <div>
              <span className="sm-eyebrow">Calendrier éditorial</span>
              <h3 style={{ marginTop: 6 }}>{editingPostId ? 'Modifier une publication' : 'Créer une publication'}</h3>
              <p>{editingPostId ? 'Modifiez le texte, les médias ou la date de cette publication.' : 'Préparez un brouillon ou ajoutez-le au calendrier du projet sélectionné.'}</p>
            </div>
            <Send size={22} />
          </div>

          {projectConnections.filter(c => ['facebook', 'instagram'].includes(c.platform) && c.status === 'connected').length === 0
            ? <p style={{ marginTop: 16, padding: 14, borderRadius: 12, background: 'rgba(148,163,184,.08)' }}>Aucun compte de publication disponible. Connectez d’abord une plateforme compatible.</p>
            : <div className="sm-composer-grid">
                <div className="sm-composer-fields">
                <label className="sm-field">
                  <span>Plateforme</span>
                  <select value={postPlatform} disabled={Boolean(editingPostId)} onChange={e => { setPostPlatform(e.target.value); setPostConnectionId(null) }}>
                    {['facebook', 'instagram'].filter(p => projectConnections.some(c => c.platform === p && c.status === 'connected')).map(p => (
                      <option key={p} value={p}>{platformMeta[p]?.label || p}</option>
                    ))}
                  </select>
                </label>
                <label className="sm-field">
                  <span>Compte à utiliser</span>
                  <select value={postConnectionId ?? ''} disabled={Boolean(editingPostId)} onChange={e => setPostConnectionId(Number(e.target.value) || null)}>
                    <option value="">Sélectionner un compte</option>
                    {projectConnections.filter(c => c.platform === postPlatform && c.status === 'connected').map(c => (
                      <option key={c.id} value={c.id}>{c.account_name}</option>
                    ))}
                  </select>
                </label>
                <p style={{ gridColumn: '1/-1', fontSize: 12, color: 'var(--sm-text-muted)', margin: 0 }}>
                  En mode modification, la plateforme et le compte d’origine sont verrouillés pour éviter de déplacer une publication vers un autre compte.
                </p>
                <label className="sm-field">
                  <span>Date et heure (facultatif)</span>
                  <input type="datetime-local" value={postScheduledAt} min={new Date(Date.now() + 60000).toISOString().slice(0, 16)} onChange={e => setPostScheduledAt(e.target.value)} />
                </label>
                <label className="sm-field" style={{ gridColumn: '1/-1' }}>
                  <span>Texte de la publication</span>
                  <textarea value={postCaption} onChange={e => setPostCaption(e.target.value)} rows={4} maxLength={5000} placeholder="Rédigez votre publication…" />
                </label>
                <div style={{ gridColumn: '1/-1', display: 'grid', gap: 10 }}>
                  <label className="sm-field">
                    <span>Ajouter un lien d’action à la publication (facultatif)</span>
                    <select value={postActionType} onChange={e => { setPostActionType(e.target.value as typeof postActionType); setPostActionValue('') }}>
                      <option value="none">Aucun lien</option><option value="whatsapp">WhatsApp</option><option value="messenger">Messenger</option><option value="link">Lien externe</option><option value="call">Appel téléphonique</option>
                    </select>
                  </label>
                  {postActionType !== 'none' && <label className="sm-field">
                    <span>{postActionType === 'whatsapp' ? 'Numéro WhatsApp avec indicatif pays' : postActionType === 'messenger' ? 'Identifiant de Page ou lien Messenger' : postActionType === 'link' ? 'Adresse HTTPS' : 'Numéro de téléphone avec indicatif pays'}</span>
                    <input value={postActionValue} onChange={e => setPostActionValue(e.target.value)} placeholder={postActionType === 'whatsapp' ? '212612345678' : postActionType === 'messenger' ? 'nomdelapage' : postActionType === 'link' ? 'https://votre-site.com' : '+212612345678'} />
                    <small>Le lien sera ajouté automatiquement à la fin du texte de la publication. Sur Instagram, les liens dans la légende ne sont pas cliquables ; les visiteurs devront les copier.</small>
                  </label>}
                  <label className="sm-field">
                    <span>Ajouter des images ou vidéos / Reels</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" multiple onChange={e => setPostMediaFiles(cur => [...cur, ...Array.from(e.target.files ?? [])].slice(0, 10))} />
                    <small>JPG, PNG, WEBP, GIF, MP4, MOV ou WEBM · 10 fichiers maximum · 100 Mo par fichier.</small>
                  </label>
                  {postMediaFiles.length > 0 && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }}>
                      {postMediaFiles.map((file, index) => (
                        <div key={file.name + file.lastModified + index} style={{ minWidth: 0, padding: 8, border: '1px solid var(--sm-border)', borderRadius: 12 }}>
                          <MediaFilePreview file={file} />
                          <div className="sm-file-chip">
                            <span title={file.name}>{file.name}</span>
                            <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => setPostMediaFiles(cur => cur.filter((_, i) => i !== index))}>Retirer</button>
                          </div>
                          <small style={{ fontSize: 10, color: 'var(--sm-text-dim)' }}>{(file.size / 1024 / 1024).toFixed(1)} Mo</small>
                        </div>
                      ))}
                    </div>
                  )}
                  <label className="sm-field">
                    <span>Ou URL(s) HTTPS des médias (facultatif)</span>
                    <textarea value={postMediaUrls} onChange={e => setPostMediaUrls(e.target.value)} rows={2} placeholder="https://…" />
                  </label>
                </div>

                </div>

                {/* Aperçu */}
                <div className="sm-post-preview sm-composer-preview" aria-live="polite">
                  <div className="sm-section-head" style={{ marginBottom: 12 }}>
                    <div>
                      <span className="sm-eyebrow">Aperçu en direct</span>
                      <h4 style={{ marginTop: 4 }}>Aperçu de la publication</h4>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--sm-text-dim)' }}>Simulation · non publiée</span>
                  </div>
                  <div className="sm-post-preview__card">
                    <div className="sm-post-preview__head">
                      <span style={{ display: 'grid', placeItems: 'center', width: 36, height: 36, borderRadius: 11, background: (platformMeta[postPlatform]?.color || '#f97316') + '18' }}>
                        {(() => { const Brand = platformMeta[postPlatform]?.icon || Globe; return <Brand size={20} color={platformMeta[postPlatform]?.color || '#f97316'} /> })()}
                      </span>
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ display: 'block', fontSize: 13 }}>{projectConnections.find(c => c.id === postConnectionId)?.account_name || 'Votre compte'}</strong>
                        <small style={{ color: 'var(--sm-text-muted)' }}>{platformMeta[postPlatform]?.label || postPlatform} · {postScheduledAt ? new Date(postScheduledAt).toLocaleString('fr-FR') : 'Publication sans date'}</small>
                      </span>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '5px 8px', borderRadius: 20, background: 'rgba(249,115,22,.12)', color: 'var(--sm-orange-400)' }}>APERÇU</span>
                    </div>
                    <div className="sm-post-preview__body">
                      <p style={{ whiteSpace: 'pre-wrap' }}>{postCaption || 'Le texte de votre publication apparaîtra ici…'}{postActionType !== 'none' && postActionValue.trim() ? '\n\n↗ ' + ({ whatsapp: 'WhatsApp', messenger: 'Messenger', link: 'Lien', call: 'Appel' } as const)[postActionType] + ' : ' + getPostActionPreviewUrl() : ''}</p>
                      {(postMediaFiles.length > 0 || postMediaUrls.split(/\n|,/).map(v => v.trim()).filter(Boolean).length > 0) && (
                        <div className="sm-post-preview__media">
                          {postMediaFiles.map((file, index) => (
                            <div key={file.name + file.lastModified + index}><MediaFilePreview file={file} /></div>
                          ))}
                          {postMediaUrls.split(/\n|,/).map(v => v.trim()).filter(v => /^https:\/\//i.test(v)).slice(0, 10).map((url, index) => (
                            <div key={url + index}>
                              {/\.(mp4|mov|webm)(\?|$)/i.test(url)
                                ? <video src={url} controls muted playsInline style={{ display: 'block', width: '100%', height: 145, objectFit: 'cover' }} />
                                : <img src={url} alt="Aperçu du média" loading="lazy" style={{ display: 'block', width: '100%', height: 'auto', maxHeight: 520, objectFit: 'contain', objectPosition: 'center' }} />}
                            </div>
                          ))}
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--sm-border)', fontSize: 11, color: 'var(--sm-text-dim)' }}>
                        <span>{postCaption.length}/5000 caractères · {postMediaFiles.length + postMediaUrls.split(/\n|,/).map(v => v.trim()).filter(Boolean).length} média(s)</span>
                        <span>{postScheduledAt ? 'Programmation prévue' : 'Brouillon'}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ gridColumn: '1/-1', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button type="button" className="sm-btn sm-btn--primary" onClick={() => void (editingPostId ? updateSocialPost() : saveSocialPost())} disabled={postSaving || (!editingPostId && !postConnectionId) || !postCaption.trim()}>
                    {postSaving ? 'Enregistrement…' : editingPostId ? (postScheduledAt ? 'Enregistrer la reprogrammation' : 'Enregistrer les modifications') : (postScheduledAt ? 'Ajouter au calendrier' : 'Enregistrer le brouillon')}
                  </button>
                  {editingPostId && <button type="button" className="sm-btn sm-btn--secondary" onClick={cancelEditingSocialPost} disabled={postSaving}>Annuler</button>}
                  <span style={{ fontSize: 12, color: 'var(--sm-text-muted)' }}>La programmation est enregistrée dans le calendrier. L’envoi automatique nécessite toujours un worker de publication actif.</span>
                </div>
              </div>}

          {/* Calendrier */}
          <div className="sm-panel sm-panel--tight" style={{ marginTop: 22 }}>
            <div className="sm-section-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CalendarDays size={19} />
                <div>
                  <h4>Calendrier éditorial</h4>
                  <small style={{ color: 'var(--sm-text-muted)' }}>{calendarPosts} publication(s) datée(s) · selon les filtres actifs</small>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="sm-btn sm-btn--secondary sm-btn--icon" aria-label="Période précédente" onClick={() => setCalendarAnchor(d => new Date(d.getFullYear(), d.getMonth() + (calendarMode === 'month' ? -1 : 0), calendarMode === 'month' ? 1 : d.getDate() - 7))}><ChevronLeft size={16} /></button>
                  <button type="button" className="sm-btn sm-btn--secondary sm-btn--icon" aria-label="Période suivante" onClick={() => setCalendarAnchor(d => new Date(d.getFullYear(), d.getMonth() + (calendarMode === 'month' ? 1 : 0), calendarMode === 'month' ? 1 : d.getDate() + 7))}><ChevronRight size={16} /></button>
                </div>
                <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => setCalendarAnchor(new Date())}>Aujourd’hui</button>
                <div role="group" aria-label="Affichage du calendrier" style={{ display: 'flex', padding: 3, gap: 3, border: '1px solid var(--sm-border-strong)', borderRadius: 10 }}>
                  <button type="button" aria-pressed={calendarMode === 'week'} onClick={() => setCalendarMode('week')} className={'sm-btn ' + (calendarMode === 'week' ? 'sm-btn--primary' : 'sm-btn--secondary')} style={{ padding: '7px 10px' }}>Semaine</button>
                  <button type="button" aria-pressed={calendarMode === 'month'} onClick={() => setCalendarMode('month')} className={'sm-btn ' + (calendarMode === 'month' ? 'sm-btn--primary' : 'sm-btn--secondary')} style={{ padding: '7px 10px' }}>Mois</button>
                </div>
              </div>
            </div>
            <div className="sm-calendar-filters">
              <label className="sm-calendar-filter">
                <span>Plateforme</span>
                <select value={calendarPlatformFilter} onChange={event => setCalendarPlatformFilter(event.target.value as 'all' | 'facebook' | 'instagram')} className="sm-input" aria-label="Filtrer le calendrier par plateforme">
                  <option value="all">Facebook + Instagram</option>
                  <option value="facebook">Facebook uniquement</option>
                  <option value="instagram">Instagram uniquement</option>
                </select>
              </label>
              <label className="sm-calendar-filter">
                <span>Page / compte</span>
                <select value={calendarConnectionFilter} onChange={event => setCalendarConnectionFilter(event.target.value)} className="sm-input" aria-label="Filtrer le calendrier par page ou compte">
                  <option value="all">Toutes les pages et tous les comptes</option>
                  {connections.filter(connection => ['facebook', 'instagram'].includes(connection.platform) && connection.status === 'connected').map(connection => (
                    <option key={connection.id} value={String(connection.id)}>{connection.account_name} · {platformMeta[connection.platform]?.label || connection.platform}</option>
                  ))}
                </select>
              </label>
              <strong className="sm-calendar-current-title">{calendarTitle}</strong>
            </div>
            <div className="sm-calendar-grid">
              {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(d => (
                <div key={d} style={{ padding: '7px 4px', textAlign: 'center', fontSize: 11, fontWeight: 750, color: 'var(--sm-text-muted)' }}>{d}</div>
              ))}
              {calendarDays.map(day => {
                const key = socialCalendarDateKey(day)
                const dayPosts = calendarPostsByDay.get(key) ?? []
                const inMonth = day.getMonth() === calendarAnchor.getMonth()
                const today = key === socialCalendarDateKey(new Date())
                const limit = calendarMode === 'week' ? 5 : 2
                return (
                  <div key={key} className={'sm-calendar-day' + (today ? ' is-today' : '') + (calendarMode === 'month' && !inMonth ? ' is-outside' : '') + (selectedCalendarDay === key ? ' is-selected' : '')} style={{ minHeight: calendarMode === 'week' ? 150 : 112 }}>
                    <button type="button" aria-pressed={selectedCalendarDay === key} onClick={() => { setSelectedCalendarDay(key); setCalendarAnchor(day) }} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, marginBottom: 7, width: '100%', padding: '3px 5px', border: 0, borderRadius: 7, background: selectedCalendarDay === key ? 'rgba(249,115,22,.18)' : 'transparent', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                      <strong style={{ fontSize: 12, color: today ? 'var(--sm-orange-400)' : 'inherit' }}>{day.getDate()}</strong>
                      {dayPosts.length > 0 && <span style={{ fontSize: 10, color: 'var(--sm-text-dim)' }}>{dayPosts.length} post(s)</span>}
                    </button>
                    <div style={{ display: 'grid', gap: 5 }}>
                      {dayPosts.slice(0, limit).map(post => post.source === 'meta' ? (
                        <a key={post.id} href={post.permalink || '#'} target="_blank" rel="noreferrer" title={post.caption} className="sm-calendar-post sm-calendar-post--published sm-calendar-post--meta">
                          <strong>{platformMeta[post.platform]?.label || post.platform} · Meta</strong>
                          <span>{post.account_name || post.caption || 'Publication publiée'}</span>
                        </a>
                      ) : (
                        <button type="button" key={post.id} title={post.caption} onClick={() => {
                          const appPost = filteredPosts.find(item => 'app-' + item.id === post.id)
                          if (appPost && ['draft', 'scheduled', 'failed'].includes(appPost.status)) startEditingSocialPost(appPost)
                          else setNotice('Cette publication est déjà envoyée sur la plateforme. Son édition ou sa suppression distante n’est pas disponible depuis ce calendrier.')
                        }} className={'sm-calendar-post' + (post.status === 'published' ? ' sm-calendar-post--published' : post.status === 'failed' ? ' sm-calendar-post--failed' : '')}>
                          <strong>{platformMeta[post.platform]?.label || post.platform}</strong>
                          <span>{post.caption}</span>
                        </button>
                      ))}
                      {dayPosts.length > limit && <small style={{ color: 'var(--sm-text-dim)' }}>+{dayPosts.length - limit} autre(s)</small>}
                    </div>
                  </div>
                )
              })}
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 12, fontSize: 11, color: 'var(--sm-text-muted)' }}>
              <span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 8, background: 'var(--sm-orange-400)', marginRight: 6 }} />Programmée / brouillon daté</span>
              <span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 8, background: 'var(--sm-green)', marginRight: 6 }} />Publiée</span>
              <span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 8, background: 'var(--sm-red)', marginRight: 6 }} />Échec</span>
            </div>
            {calendarPosts === 0 && (
              <p style={{ fontSize: 12, color: 'var(--sm-text-dim)', margin: '12px 0 0' }}>
                Aucune publication datée à afficher. Les brouillons sans date restent visibles dans la liste ci-dessous.
              </p>
            )}
          </div>

          {/* Publications importées depuis Meta */}
          <div className="sm-panel sm-panel--tight" style={{ marginTop: 22 }}>
            <div className="sm-section-head">
              <div>
                <span className="sm-eyebrow">Facebook & Instagram</span>
                <h4>Publications déjà publiées (Meta)</h4>
                <p className="sm-muted">Dernières publications récupérées directement depuis les comptes connectés. Elles restent séparées des brouillons et publications programmées dans l’application.</p>
                {metaPostsSyncedAt && <small className="sm-muted">Dernière synchronisation : {new Date(metaPostsSyncedAt).toLocaleString('fr-FR')}</small>}
                <small className="sm-muted" style={{ display: 'block', marginTop: 5 }}>Page : {calendarConnectionFilter === 'all' ? 'Toutes' : connections.find(connection => String(connection.id) === calendarConnectionFilter)?.account_name || 'Sélectionnée'} · {selectedCalendarDay ? new Date(selectedCalendarDay + 'T12:00:00').toLocaleDateString('fr-FR') : 'Toutes les dates'}</small>
                <small className="sm-muted" style={{ display: 'block', marginTop: 4 }}>{searchedMetaPublishedPosts.length} affichée(s) sur {metaPublishedPosts.length} publication(s) importée(s)</small>
              </div>
              <button type="button" className="sm-btn sm-btn--secondary" onClick={() => void syncMetaPublishedPosts(true)} disabled={metaPostsLoading}>
                <RefreshCw size={14} className={metaPostsLoading ? 'sm-spin' : ''} /> {metaPostsLoading ? 'Synchronisation…' : 'Synchroniser'}
              </button>
            </div>
            {metaPostsErrors.length > 0 && <div className="sm-alert sm-alert--warn" role="status">
              {metaPostsErrors.map((item, index) => <p key={item.connectionId + ':' + index} style={{ margin: '4px 0' }}><strong>{item.accountName}</strong> : {item.error}</p>)}
            </div>}
            <div className="sm-meta-post-toolbar">
              <label className="sm-field sm-meta-post-search">
                <span>Rechercher dans les publications importées</span>
                <input value={metaPostSearch} onChange={event => setMetaPostSearch(event.target.value)} placeholder="Texte, nom de page ou plateforme…" aria-label="Rechercher dans les publications importées" />
              </label>
              {metaPostSearch && <button type="button" className="sm-btn sm-btn--ghost sm-btn--sm" onClick={() => setMetaPostSearch('')}>Effacer la recherche</button>}
            </div>
            {selectedCalendarDay && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '12px 0' }}>
                <strong style={{ fontSize: 13 }}>Publications du {new Date(selectedCalendarDay + 'T12:00:00').toLocaleDateString('fr-FR')} · {searchedMetaPublishedPosts.length}</strong>
                <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => setSelectedCalendarDay(null)}>Afficher toutes les dates</button>
              </div>
            )}
            {metaPostsLoading && metaPublishedPosts.length === 0
              ? <p className="sm-muted">Récupération des publications depuis Meta…</p>
              : searchedMetaPublishedPosts.length === 0
                ? <p className="sm-chart-empty">{metaPostSearch.trim() ? 'Aucune publication ne correspond à votre recherche.' : selectedCalendarDay ? 'Aucune publication Meta pour ce jour et ces filtres.' : 'Aucune publication Meta ne correspond aux filtres sélectionnés.'}</p>
                : <div className="sm-meta-post-grid">
                    {searchedMetaPublishedPosts.map(post => (
                      <article key={post.id} className="sm-post-item sm-meta-post-card">
                        {(post.thumbnail_url || post.media_url) && (
                          <a href={post.permalink || post.media_url || '#'} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
                            {post.media_type?.toUpperCase().includes('VIDEO')
                              ? <video src={post.media_url || undefined} poster={post.thumbnail_url || undefined} controls playsInline style={{ width: '100%', maxHeight: 230, objectFit: 'cover', borderRadius: 10 }} />
                              : <img src={post.thumbnail_url || post.media_url || ''} alt="Média publié" loading="lazy" style={{ width: '100%', maxHeight: 230, objectFit: 'cover', borderRadius: 10 }} />}
                          </a>
                        )}
                        {!post.thumbnail_url && !post.media_url && <div className="sm-meta-post-no-media"><span>Aucun aperçu média disponible</span></div>}
                        {(post.media_items?.length ?? 0) > 1 && (
                          <div className="sm-meta-post-extra-media" aria-label="Autres médias de cette publication">
                            {post.media_items?.slice(1, 5).map((media, mediaIndex) => (
                              <a key={post.id + '-media-' + mediaIndex} href={post.permalink || media.url} target="_blank" rel="noreferrer" title="Ouvrir la publication">
                                <img src={media.thumbnail_url || media.url} alt={`Média ${mediaIndex + 2} de la publication`} loading="lazy" />
                              </a>
                            ))}
                            {(post.media_items?.length ?? 0) > 5 && <span>+{(post.media_items?.length ?? 0) - 5}</span>}
                          </div>
                        )}
                        <div className="sm-post-item__body">
                          <strong>{platformMeta[post.platform]?.label} · {post.account_name}</strong>
                          <p style={{ whiteSpace: 'pre-wrap' }}>{post.caption || 'Publication sans texte'}</p>
                          <small>{post.published_at ? new Date(post.published_at).toLocaleString('fr-FR') : 'Date indisponible'}</small>
                        </div>
                        {post.permalink && <a className="sm-btn sm-btn--secondary sm-btn--sm" href={post.permalink} target="_blank" rel="noreferrer">Voir sur {post.platform === 'facebook' ? 'Facebook' : 'Instagram'} <ArrowUpRight size={13} /></a>}
                      </article>
                    ))}
                  </div>}
          </div>

          {/* Liste publications */}
          <div style={{ marginTop: 22, borderTop: '1px solid var(--sm-border)', paddingTop: 16 }}>
            <div className="sm-section-head">
              <div>
                <h4>Historique des publications</h4>
                <small style={{ color: 'var(--sm-text-muted)' }}>{posts.filter(p => p.status === 'scheduled').length} programmée(s) · {posts.filter(p => p.status === 'draft').length} brouillon(s) · {posts.filter(p => p.status === 'published').length} publiée(s)</small>
                <p className="sm-muted">Historique des publications créées ou suivies dans cette application. Les anciens posts publiés directement sur Facebook ou Instagram nécessitent une synchronisation Meta séparée.</p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input aria-label="Rechercher une publication" value={postSearch} onChange={e => setPostSearch(e.target.value)} placeholder="Rechercher…" className="sm-input" style={{ minWidth: 150 }} />
                <select aria-label="Filtrer les publications par plateforme" value={postListPlatformFilter} onChange={e => setPostListPlatformFilter(e.target.value)} className="sm-input">
                  <option value="all">Toutes les plateformes</option>
                  {['facebook', 'instagram', 'linkedin', 'tiktok'].map(p => <option key={p} value={p}>{platformMeta[p]?.label || p}</option>)}
                </select>
                <select aria-label="Filtrer les publications par statut" value={postStatusFilter} onChange={e => setPostStatusFilter(e.target.value)} className="sm-input">
                  <option value="all">Tous les statuts</option>
                  <option value="scheduled">Programmées</option>
                  <option value="publishing">En cours</option>
                  <option value="draft">Brouillons</option>
                  <option value="published">Publiées</option>
                  <option value="failed">Échecs</option>
                </select>
              </div>
            </div>
            {posts.length === 0 ? <p className="sm-muted">Aucun brouillon ou post programmé.</p>
              : filteredPosts.length === 0 ? <p className="sm-muted">Aucune publication ne correspond à votre recherche.</p>
              : <div style={{ display: 'grid', gap: 8 }}>
                  {filteredPosts.map(post => (
                    <div key={post.id} className="sm-post-item">
                      <div className="sm-post-item__body">
                        <strong>{platformMeta[post.platform]?.label || post.platform} · {post.account_name || 'Compte'}</strong>
                        <p>{post.caption}</p>
                        {Array.isArray(post.media_urls) && post.media_urls.length > 0 && (
                          <div className="sm-media-grid">
                            {post.media_urls.map((url, index) => /\.(mp4|mov|webm)(\?|$)/i.test(url)
                              ? <video key={url + index} src={url} controls playsInline />
                              : <a key={url + index} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Média de la publication" loading="lazy" /></a>)}
                          </div>
                        )}
                        <small>{post.scheduled_at ? 'Programmé : ' + new Date(post.scheduled_at).toLocaleString('fr-FR') : 'Sans programmation'} · {post.status}</small>
                        {post.error_message && <p role="alert" style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--sm-red)', overflowWrap: 'anywhere' }}>Détail : {post.error_message}</p>}
                      </div>
                      <div className="sm-post-item__actions">
                        <span className="sm-status-pill">{post.status === 'scheduled' ? 'Programmé' : post.status === 'publishing' ? 'Publication en cours' : post.status === 'published' ? 'Publié' : post.status === 'failed' ? 'Échec' : 'Brouillon'}</span>
                        {['draft', 'scheduled', 'failed'].includes(post.status) && (
                          <>
                            <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => startEditingSocialPost(post)} disabled={postSaving}>Modifier</button>
                            <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm sm-btn--danger" onClick={() => void deleteSocialPost(post)} disabled={postSaving}>Supprimer</button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>}
          </div>
        </section>
      )}

      {/* REPORTS */}
      {activeTab === 'reports' && (
        <section id="social-reports" className="sm-panel">
          <div className="sm-section-head">
            <div>
              <h3>Rapports & export</h3>
              <p>Synthèse calculée à partir des données Meta et de votre calendrier éditorial.</p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="sm-btn sm-btn--primary" onClick={downloadReport} disabled={!activeProject}>
                <FileDown size={16} /> Télécharger le rapport CSV
              </button>
              <button type="button" className="sm-btn sm-btn--secondary" onClick={() => window.print()}>
                <FileDown size={16} /> Imprimer / PDF
              </button>
            </div>
          </div>

          <div className="sm-panel sm-panel--tight" style={{ marginTop: 18 }}>
            <div className="sm-section-head">
              <div>
                <h4>Vue unifiée · Publicité vs organique</h4>
                <p>Comparaison des données réellement retournées par les comptes Meta connectés.</p>
              </div>
              <span className="sm-chart-total">
                {analyticsLoading ? 'Actualisation…' : unifiedAnalytics ? unifiedAnalytics.summary.connectedAccounts + ' comptes analysés' : 'Données indisponibles'}
              </span>
            </div>
            {unifiedAnalytics ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 12, marginTop: 14 }}>
                  <div style={{ padding: 14, borderRadius: 11, background: 'rgba(249,115,22,.07)', border: '1px solid rgba(249,115,22,.18)' }}>
                    <strong style={{ fontSize: 13 }}>Meta Ads · Payant</strong>
                    <div style={{ fontSize: 22, fontWeight: 800, marginTop: 8 }}>
                      {fmt(unifiedAnalytics.totals.ads.spend)} <small style={{ fontSize: 11, fontWeight: 500 }}>{insights?.currency || 'devise Meta'}</small>
                    </div>
                    <small style={{ color: 'var(--sm-text-muted)' }}>{fmt(unifiedAnalytics.totals.ads.impressions)} impressions · {fmt(unifiedAnalytics.totals.ads.clicks)} clics</small>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, marginTop: 10 }}>
                      <span>CTR {fmt(unifiedAnalytics.totals.ads.ctr)}%</span>
                      <span>CPM {fmt(unifiedAnalytics.totals.ads.cpm)}</span>
                      <span>CPC {fmt(unifiedAnalytics.totals.ads.cpc)}</span>
                      <span>Résultats {fmt(unifiedAnalytics.totals.ads.results)}</span>
                    </div>
                  </div>
                  <div style={{ padding: 14, borderRadius: 11, background: 'rgba(34,197,94,.07)', border: '1px solid rgba(34,197,94,.18)' }}>
                    <strong style={{ fontSize: 13 }}>Facebook & Instagram · Organique</strong>
                    <div style={{ fontSize: 22, fontWeight: 800, marginTop: 8 }}>
                      {fmt(unifiedAnalytics.totals.organic.engagements)} <small style={{ fontSize: 11, fontWeight: 500 }}>interactions</small>
                    </div>
                    <small style={{ color: 'var(--sm-text-muted)' }}>{fmt(unifiedAnalytics.totals.organic.views)} vues · {fmt(unifiedAnalytics.totals.organic.reach)} couverture</small>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, marginTop: 10 }}>
                      <span>Engagement {unifiedAnalytics.totals.organic.engagementRate === null ? 'N/D' : fmt(unifiedAnalytics.totals.organic.engagementRate) + '%'}</span>
                      <span>{fmt(unifiedAnalytics.totals.organic.clicks)} clics / vues profil</span>
                    </div>
                  </div>
                </div>

                {unifiedAnalytics.platforms.length > 0 && (
                  <div className="sm-table-wrap">
                    <table className="sm-table">
                      <thead>
                        <tr>
                          <th>Compte</th><th>Type</th><th>Vues / impressions</th><th>Couverture</th><th>Interactions / clics</th><th>Engagement</th>
                        </tr>
                      </thead>
                      <tbody>
                        {unifiedAnalytics.platforms.map(account => (
                          <tr key={account.connectionId}>
                            <td>{account.accountName}</td>
                            <td>{account.platform === 'meta_ads' ? 'Meta Ads' : account.platform === 'instagram' ? 'Instagram' : 'Facebook'}</td>
                            <td>{fmt(account.metrics.impressions ?? account.metrics.views ?? 0)}</td>
                            <td>{fmt(account.metrics.reach ?? 0)}</td>
                            <td>{fmt(account.metrics.clicks ?? account.metrics.engagements ?? 0)}</td>
                            <td>{account.metrics.engagementRate === null || account.metrics.engagementRate === undefined ? 'N/D' : fmt(account.metrics.engagementRate) + '%'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : <p className="sm-muted" style={{ marginTop: 12 }}>Connectez vos comptes Meta ou vérifiez les autorisations Insights pour afficher cette comparaison.</p>}

            {unifiedAnalytics?.errors && unifiedAnalytics.errors.length > 0 && (
              <details style={{ marginTop: 12, fontSize: 11.5, color: 'var(--sm-text-muted)' }}>
                <summary style={{ cursor: 'pointer' }}>{unifiedAnalytics.errors.length} avertissement(s) Meta · données partielles</summary>
                <ul style={{ margin: '8px 0 0 16px', padding: 0 }}>
                  {unifiedAnalytics.errors.map((msg, i) => <li key={i} style={{ marginBottom: 4 }}>{msg}</li>)}
                </ul>
              </details>
            )}
          </div>

          {/* Top campagnes */}
          <div className="sm-panel sm-panel--tight" style={{ marginTop: 18 }}>
            <div className="sm-section-head">
              <div>
                <h4>Campagnes les plus performantes</h4>
                <p>Classement selon les dépenses, clics et résultats retournés par Meta pour la période sélectionnée.</p>
              </div>
              <span className="sm-chart-total">{adCampaigns.filter(c => c.performance).length} avec stats</span>
            </div>
            {adCampaigns.filter(c => c.performance).length === 0 ? (
              <p className="sm-muted" style={{ marginTop: 12 }}>Aucune statistique de campagne disponible pour cette période.</p>
            ) : (
              <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                {[...adCampaigns].filter(c => c.performance).sort((a, b) => (b.performance?.results ?? b.performance?.clicks ?? 0) - (a.performance?.results ?? a.performance?.clicks ?? 0)).slice(0, 5).map((campaign, index) => (
                  <button key={campaign.connectionId + '-' + campaign.id} type="button" onClick={() => setSelectedDetail({ kind: 'campaign', item: campaign })} className="sm-campaign" style={{ gridTemplateColumns: '26px minmax(0,1fr) auto', textAlign: 'left', cursor: 'pointer' }}>
                    <strong style={{ width: 25, height: 25, display: 'grid', placeItems: 'center', borderRadius: 7, background: 'rgba(249,115,22,.12)', fontSize: 12, color: 'var(--sm-orange-400)' }}>#{index + 1}</strong>
                    <span style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{campaign.name}</strong>
                      <small style={{ color: 'var(--sm-text-muted)' }}>{campaign.accountName} · {campaign.status}</small>
                    </span>
                    <span style={{ fontSize: 11, textAlign: 'right' }}>
                      <strong>{fmt(campaign.performance?.results ?? campaign.performance?.clicks ?? 0)}</strong>
                      <small style={{ display: 'block', color: 'var(--sm-text-muted)' }}>{campaign.performance?.results !== undefined ? 'Résultats' : 'Clics'} · {fmt(campaign.performance?.spend ?? 0)} {campaign.currency || ''}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <SocialTopPosts range={period} />

          <div className="sm-status-grid" style={{ marginTop: 18 }}>
            {[
              { label: 'Impressions', value: fmt(insights?.totals.impressions ?? 0) },
              { label: 'Couverture', value: fmt(insights?.totals.reach ?? 0) },
              { label: 'Clics', value: fmt(insights?.totals.clicks ?? 0) },
              { label: 'CTR', value: (insights?.totals.ctr ?? 0).toFixed(2) + '%' },
              { label: 'Publications', value: String(postStats.total) },
              { label: 'Campagnes', value: String(adCampaigns.length) },
            ].map(item => (
              <div key={item.label}>
                <strong>{item.value}</strong>
                <span>{item.label}</span>
                <i style={{ background: 'var(--sm-orange-500)', width: '100%' }} />
              </div>
            ))}
          </div>

          <div className="sm-panel sm-panel--tight" style={{ marginTop: 18 }}>
            <div className="sm-section-head">
              <div>
                <h3>Évolution des dépenses publicitaires</h3>
                <p>Montants retournés par Meta Ads sur la période sélectionnée.</p>
              </div>
              <span className="sm-chart-total">{dailyPerformance.length} jours</span>
            </div>
            {dailyPerformance.length ? (
              <div className="sm-daily-chart" role="img" aria-label="Évolution quotidienne des dépenses publicitaires">
                {dailyPerformance.map(point => (
                  <div className="sm-daily-column" key={point.date} title={point.date + ': ' + fmt(point.spend)}>
                    <div className="sm-daily-bars">
                      <i style={{ height: (point.spend / Math.max(maxDailySpend, 0.01) * 100) + '%' }} />
                    </div>
                    <small>{new Date(point.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</small>
                  </div>
                ))}
              </div>
            ) : <p className="sm-chart-empty">Aucune dépense quotidienne disponible pour cette période.</p>}
          </div>

          <p style={{ marginTop: 14, fontSize: 11, color: 'var(--sm-text-dim)' }}>
            Les métriques indisponibles chez Meta ne sont pas estimées. Les compteurs utilisent uniquement les données réellement disponibles.
          </p>
        </section>
      )}

      {/* Modale détail */}
      {selectedDetail && (
        <div className="sm-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setSelectedDetail(null) }}>
          <section className="sm-modal" role="dialog" aria-modal="true" aria-labelledby="social-detail-title">
            <div className="sm-modal__head">
              <div>
                <h2 id="social-detail-title">{selectedDetail.kind === 'connection' ? 'Détails du compte' : 'Détails de la campagne'}</h2>
                <span>{selectedDetail.kind === 'connection' ? 'Informations du compte connecté' : 'Informations de la campagne Meta'}</span>
              </div>
              <button type="button" className="sm-btn sm-btn--ghost sm-btn--icon" onClick={() => setSelectedDetail(null)} aria-label="Fermer">
                <X size={18} />
              </button>
            </div>
            <div className="sm-modal__body">
              {selectedDetail.kind === 'connection' ? (
                <>
                  <div className="sm-detail-grid">
                    {[
                      ['Plateforme', platformMeta[selectedDetail.item.platform]?.label || selectedDetail.item.platform],
                      ['Nom du compte', selectedDetail.item.account_name],
                      ['Identifiant', selectedDetail.item.provider_account_id],
                      ['Statut', selectedDetail.item.status],
                      ['Dernière vérification', selectedDetail.item.last_checked_at ? new Date(selectedDetail.item.last_checked_at).toLocaleString('fr-FR') : 'Non disponible'],
                      ['Expiration du jeton', selectedDetail.item.token_expires_at ? new Date(selectedDetail.item.token_expires_at).toLocaleString('fr-FR') : 'Non communiquée'],
                    ].map(([label, value]) => (
                      <div key={label} className="sm-detail-cell">
                        <small>{label}</small>
                        <strong>{value || '—'}</strong>
                      </div>
                    ))}
                    {selectedDetail.item.account_url && (
                      <a href={selectedDetail.item.account_url} target="_blank" rel="noreferrer" style={{ gridColumn: '1/-1', color: 'var(--sm-orange-400)', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        Ouvrir le compte sur la plateforme <ArrowUpRight size={14} />
                      </a>
                    )}
                  </div>

                  {['facebook', 'instagram'].includes(selectedDetail.item.platform) && (
                    <section className="sm-panel sm-panel--tight" style={{ marginTop: 20 }}>
                      <div className="sm-section-head">
                        <div>
                          <h3>Performance {selectedDetail.item.platform === 'instagram' ? 'de ce compte Instagram' : 'de cette Page Facebook'}</h3>
                          <p>Données organiques Meta · {period === 'last_7d' ? '7 derniers jours' : period === 'last_90d' ? '90 derniers jours' : '30 derniers jours'}</p>
                        </div>
                        <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => setPerformanceRefreshKey(v => v + 1)} disabled={pageInsightsLoading}>
                          <RefreshCw size={14} /> Actualiser
                        </button>
                      </div>

                      {pageInsightsLoading && <p className="sm-muted" style={{ marginTop: 16 }}>Chargement des statistiques de la Page…</p>}

                      {pageInsightsError && (
                        <div className="sm-alert sm-alert--warn" role="alert" style={{ marginTop: 14 }}>
                          <div>
                            {pageInsightsError}
                            <p style={{ margin: '7px 0 0', color: 'var(--sm-text-muted)' }}>
                              Vérifiez l’autorisation read_insights et le rôle d’analyse sur cette Page. Les métriques indisponibles restent affichées N/D.
                            </p>
                          </div>
                        </div>
                      )}

                      {pageInsights && (
                        <>
                          <div className="sm-kpi-grid" style={{ marginTop: 14 }}>
                            {[
                              { label: selectedDetail.item.platform === 'instagram' ? 'Vues' : 'Vues de contenu', value: pageInsights.metrics?.impressions, icon: Eye, color: '#f97316' },
                              { label: selectedDetail.item.platform === 'instagram' ? 'Comptes touchés' : 'Spectateurs uniques', value: pageInsights.metrics?.reach, icon: Users, color: '#a78bfa' },
                              { label: selectedDetail.item.platform === 'instagram' ? 'Vues du profil' : 'Clics CTA', value: pageInsights.metrics?.clicks, icon: MousePointerClick, color: '#3b82f6' },
                              { label: 'Interactions', value: pageInsights.metrics?.engagements, icon: Activity, color: '#22c55e' },
                            ].map(metric => {
                              const Icon = metric.icon
                              return (
                                <div key={metric.label} className="sm-kpi" style={{ ['--kpi-color' as string]: metric.color }}>
                                  <div className="sm-kpi__head"><span>{metric.label}</span><Icon size={14} style={{ opacity: .7 }} /></div>
                                  <strong className="sm-kpi__value">{metric.value === null || metric.value === undefined ? 'N/D' : fmt(metric.value)}</strong>
                                </div>
                              )
                            })}
                          </div>

                          {pageInsights.daily && pageInsights.daily.length > 0 && (
                            <div style={{ marginTop: 16 }}>
                              <h4 style={{ fontSize: 13, margin: '0 0 10px' }}>Évolution quotidienne · vues et interactions</h4>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(48px,1fr))', gap: 7, alignItems: 'end' }}>
                                {pageInsights.daily.map(point => {
                                  const max = Math.max(1, ...pageInsights.daily!.map(d => Math.max(d.impressions, d.engagements)))
                                  return (
                                    <div key={point.date} title={point.date + ' · ' + fmt(point.impressions) + ' vues · ' + fmt(point.engagements) + ' interactions'} style={{ minWidth: 0, textAlign: 'center' }}>
                                      <div style={{ height: 94, display: 'flex', alignItems: 'end', justifyContent: 'center', gap: 3, borderBottom: '1px solid var(--sm-border)' }}>
                                        <i style={{ display: 'block', width: 9, height: Math.max(2, point.impressions / max * 88), borderRadius: '4px 4px 0 0', background: 'var(--sm-orange-500)' }} />
                                        <i style={{ display: 'block', width: 9, height: Math.max(2, point.engagements / max * 88), borderRadius: '4px 4px 0 0', background: 'var(--sm-blue)' }} />
                                      </div>
                                      <small style={{ display: 'block', fontSize: 9, marginTop: 5, color: 'var(--sm-text-dim)' }}>
                                        {new Date(point.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}
                                      </small>
                                    </div>
                                  )
                                })}
                              </div>
                              <div className="sm-chart-legend" style={{ marginTop: 9 }}>
                                <span><i style={{ background: 'var(--sm-orange-500)' }} />Vues</span>
                                <span><i style={{ background: 'var(--sm-blue)' }} />Interactions</span>
                              </div>
                            </div>
                          )}

                          <div style={{ marginTop: 12, padding: 11, borderRadius: 10, background: 'rgba(249,115,22,.07)', fontSize: 12, color: 'var(--sm-text-muted)' }}>
                            {selectedDetail.item.platform === 'instagram'
                              ? 'Les statistiques Instagram organiques sont séparées des données publicitaires Meta Ads.'
                              : 'Dépenses, CTR et CPC sont des indicateurs publicitaires, pas des statistiques organiques de Page. Consultez Performance Meta Ads pour les données des comptes publicitaires.'}
                          </div>

                          {pageInsights.syncedAt && (
                            <small style={{ display: 'block', marginTop: 10, color: 'var(--sm-text-dim)' }}>
                              Dernière synchronisation : {new Date(pageInsights.syncedAt).toLocaleString('fr-FR')}
                            </small>
                          )}
                        </>
                      )}
                    </section>
                  )}
                </>
              ) : (
                <div className="sm-detail-grid">
                  {[
                    ['Nom', selectedDetail.item.name],
                    ['Identifiant Meta', selectedDetail.item.id],
                    ['Compte publicitaire', selectedDetail.item.accountName],
                    ['Objectif', selectedDetail.item.objective],
                    ['Statut', selectedDetail.item.status],
                    ['Budget quotidien', formatMetaBudget(selectedDetail.item.daily_budget, selectedDetail.item.currency)],
                    ['Budget total', formatMetaBudget(selectedDetail.item.lifetime_budget, selectedDetail.item.currency)],
                    ['Début', formatMetaDate(selectedDetail.item.start_time)],
                    ['Fin', formatMetaDate(selectedDetail.item.stop_time)],
                    ['Impressions', selectedDetail.item.performance ? fmt(selectedDetail.item.performance.impressions) : 'N/D'],
                    ['Couverture', selectedDetail.item.performance ? fmt(selectedDetail.item.performance.reach) : 'N/D'],
                    ['Clics', selectedDetail.item.performance ? fmt(selectedDetail.item.performance.clicks) : 'N/D'],
                    ['Dépenses', selectedDetail.item.performance ? fmt(selectedDetail.item.performance.spend) + ' ' + (insights?.currency || '') : 'N/D'],
                    ['CTR', selectedDetail.item.performance ? fmt(selectedDetail.item.performance.ctr) + '%' : 'N/D'],
                    ['CPC', selectedDetail.item.performance ? fmt(selectedDetail.item.performance.cpc) + ' ' + (insights?.currency || '') : 'N/D'],
                  ].map(([label, value]) => (
                    <div key={label} className="sm-detail-cell">
                      <small>{label}</small>
                      <strong>{value || '—'}</strong>
                    </div>
                  ))}
                  <div style={{ gridColumn: '1/-1', marginTop: 6 }}>
                    <MetaCampaignHierarchy connectionId={selectedDetail.item.connectionId} campaignId={selectedDetail.item.id} />
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </section>
  )
}