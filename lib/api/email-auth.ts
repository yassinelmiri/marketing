import { authorizeModuleAccess } from '@/lib/api/module-auth'

/** Authenticate the current local PostgreSQL user and enforce email-module access. */
export async function authorizeEmailAccess(messages: {
  unauthenticated?: string
  forbidden?: string
} = {}) {
  const access = await authorizeModuleAccess('email.access', {
    unauthenticated: messages.unauthenticated ?? 'Authentification requise.',
    forbidden: messages.forbidden ?? 'Accès e-mail refusé.',
  })
  if (!access.ok) return { response: access.response } as const

  return { profile: access.user, user: access.user, isAdmin: access.isAdmin } as const
}
