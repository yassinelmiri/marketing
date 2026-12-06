// lib/permissions.ts

/** Pages accessibles dans le workspace. */
export type ViewKey =
  | 'dashboard' | 'campagnes' | 'prospection' | 'listes' | 'equipe' | 'scraping'
  | 'tasks' | 'whatsapp' | 'email' | 'sms' | 'social-media' | 'admin-users' | 'settings'

/** Pages accordables par un administrateur à un membre. */
export const GRANTABLE_PAGES: Array<{ key: ViewKey; label: string }> = [
  { key: 'dashboard', label: 'Tableau de bord' },
  { key: 'campagnes', label: 'Campagnes' },
  { key: 'prospection', label: 'Prospection' },
  { key: 'listes', label: 'Listes & contacts' },
  { key: 'scraping', label: 'Scrapping' },
  { key: 'whatsapp', label: 'Campagnes WhatsApp' },
  { key: 'email', label: 'E-mail' },
  { key: 'sms', label: 'SMS' },
  { key: 'social-media', label: 'Social Media Management' },
  { key: 'admin-users', label: 'Utilisateurs' },
  { key: 'settings', label: 'Paramètres' },
]

export const DEFAULT_MEMBER_PERMISSIONS: ViewKey[] = ['dashboard', 'prospection']

export function sanitizePermissions(input: unknown): ViewKey[] {
  if (!Array.isArray(input)) return [...DEFAULT_MEMBER_PERMISSIONS]
  const allowed = new Set<ViewKey>(GRANTABLE_PAGES.map((p) => p.key))
  const result: ViewKey[] = []
  for (const item of input) {
    if (typeof item === 'string' && allowed.has(item as ViewKey) && !result.includes(item as ViewKey)) result.push(item as ViewKey)
  }
  if (!result.includes('dashboard')) result.unshift('dashboard')
  return result
}

export function isViewKey(value: string): value is ViewKey {
  return GRANTABLE_PAGES.some((p) => p.key === value)
}