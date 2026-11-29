import type { EmailCampaign, EmailTemplate, EmailUnsubscribe, SmtpAccount } from '@/lib/email/types'
import { normalizeTemplate } from '@/lib/email/view-utils'
import { readSessionCache, writeSessionCache, removeSessionCache } from '@/lib/session-cache'

type ApiResponse = {
  accounts?: SmtpAccount[]
  campaigns?: EmailCampaign[]
  templates?: unknown[]
  unsubscribes?: EmailUnsubscribe[]
}

export type EmailSenderData = {
  accounts: SmtpAccount[]
  campaigns: EmailCampaign[]
  templates: EmailTemplate[]
  unsubscribes: EmailUnsubscribe[]
}

const STATIC_DATA_TTL = 5 * 60 * 1000
const staticCacheKey = (userId: number) => `${userId}:email:static-data`

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.error || 'Erreur de chargement des données e-mail.')
  }
  return data as T
}

/**
 * SMTP metadata (never credentials) and reusable templates are cached per user
 * for five minutes. Campaign progress and unsubscribe addresses are always fresh.
 */
export async function loadEmailSenderData(userId: number): Promise<EmailSenderData> {
  const cachedStatic = readSessionCache<{ accounts: SmtpAccount[]; templates: EmailTemplate[] }>(staticCacheKey(userId))

  const staticPromise = cachedStatic
    ? Promise.resolve(cachedStatic)
    : Promise.all([
        fetchJson<ApiResponse>('/api/email/smtp-accounts'),
        fetchJson<ApiResponse>('/api/email/templates'),
      ]).then(([accountsResponse, templatesResponse]) => {
        const value = {
          accounts: (accountsResponse.accounts ?? []).map((account) => ({
            id: account.id,
            name: account.name,
            email: account.email,
            host: account.host,
            port: account.port,
            secure: account.secure,
            username: account.username,
            from_name: account.from_name,
            is_active: account.is_active,
          })),
          templates: Array.isArray(templatesResponse.templates)
            ? templatesResponse.templates.map(normalizeTemplate)
            : [],
        }
        writeSessionCache(staticCacheKey(userId), value, STATIC_DATA_TTL)
        return value
      })

  const [staticData, campaignsResponse, unsubscribesResponse] = await Promise.all([
    staticPromise,
    fetchJson<ApiResponse>('/api/email/send'),
    fetchJson<ApiResponse>('/api/email/unsubscribes'),
  ])

  return {
    ...staticData,
    campaigns: campaignsResponse.campaigns ?? [],
    unsubscribes: unsubscribesResponse.unsubscribes ?? [],
  }
}

export function invalidateEmailStaticCache(userId: number): void {
  removeSessionCache(staticCacheKey(userId))
}
