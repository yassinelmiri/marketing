import type { ComponentType } from 'react'
import { Megaphone, Music2 } from 'lucide-react'

export type BrandIconProps = { size?: number; color?: string }
export const FacebookBrandIcon = ({ size = 18, color = '#1877f2' }: BrandIconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path fill={color} d="M13.4 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.2v3.2H10V21h3.4z" />
  </svg>
)
export const InstagramBrandIcon = ({ size = 18, color = '#d9468f' }: BrandIconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" stroke={color} strokeWidth="2" />
    <circle cx="12" cy="12" r="4" stroke={color} strokeWidth="2" />
    <circle cx="17.5" cy="6.7" r="1.2" fill={color} />
  </svg>
)
export const LinkedinBrandIcon = ({ size = 18, color = '#0a66c2' }: BrandIconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path fill={color} d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V8.99h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.26 2.37 4.26 5.46v6.29ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V8.99h3.56v11.46ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.44c.98 0 1.79-.77 1.79-1.73V1.73C24 .77 23.19 0 22.21 0h.01Z" />
  </svg>
)
export type Project = { id: number; name: string; description: string; color: string; is_active: boolean; connection_count: number }
export type Connection = { id: number; project_id: number; platform: string; provider_account_id: string; account_name: string; account_url: string; status: string; connected_by?: number | null; shared_by_count?: number; connected_by_user_ids?: number[]; token_expires_at: string | null; last_checked_at: string | null; metadata: Record<string, unknown> }
export type PageInsights = { page?: { id: string; name: string }; platform?: 'facebook' | 'instagram'; range?: string; since?: string; until?: string; metrics: { impressions: number | null; reach: number | null; engagements: number | null; clicks: number | null }; daily?: Array<{ date: string; impressions: number; reach: number; engagements: number; clicks: number }>; clicksDiagnostics?: { postsFound: number; postsQueried: number; metricsFound: number; metricsMissing: number; clicksTotal: number | null }; syncedAt?: string; errors?: string[] }
export type Insights = { totals: { impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number }; comparison?: { previousRange: { since: string; until: string }; totals: { impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number }; accounts: Array<{ accountId: string; accountName: string; impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number }>; successfulAccounts: number; failedAccounts: number }; accounts?: Array<{ accountId: string; accountName: string; impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number }>; daily?: Array<{ date: string; impressions: number; clicks: number; spend: number }>; errors: string[]; range: string; connectedAccounts: number; successfulAccounts?: number; failedAccounts?: number; noDataAccounts?: number; noDataAccountNames?: string[]; accountsAttempted?: number; syncedAt?: string; currency?: string | null }
export type AdCampaign = { id: string; name: string; objective: string; status: string; connectionId: number; accountName: string; currency?: string | null; daily_budget?: string; lifetime_budget?: string; start_time?: string; stop_time?: string; performance?: { impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number; cpm?: number; results?: number; costPerResult?: number | null } | null }
export type SocialPost = { id: number; connection_id?: number | null; platform: string; caption: string; status: string; scheduled_at: string | null; published_at: string | null; account_name?: string | null; media_urls?: string[] | null; error_message?: string | null; created_at: string }

export function resolveSocialMediaUrl(value: string): string {
  if (typeof window === 'undefined') return value
  try {
    const parsed = new URL(value, window.location.origin)
    if (['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) && parsed.pathname.startsWith('/uploads/social/')) {
      return new URL(parsed.pathname + parsed.search + parsed.hash, window.location.origin).toString()
    }
    return parsed.toString()
  } catch {
    return value
  }
}

export const platformMeta: Record<string, { label: string; icon: ComponentType<BrandIconProps>; color: string }> = {
  facebook: { label: 'Facebook Page', icon: FacebookBrandIcon, color: '#1877f2' },
  instagram: { label: 'Instagram', icon: InstagramBrandIcon, color: '#d9468f' },
  meta_ads: { label: 'Meta Ads', icon: Megaphone, color: '#f97316' },
  linkedin: { label: 'LinkedIn', icon: LinkedinBrandIcon, color: '#0a66c2' },
  tiktok: { label: 'TikTok', icon: Music2, color: '#111827' },
}

export function socialCalendarDateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export const fmt = (v: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number.isFinite(v) ? v : 0)
