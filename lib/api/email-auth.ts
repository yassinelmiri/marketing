import { NextResponse } from 'next/server'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

/** Authenticate the current local PostgreSQL user and enforce email-module access. */
export async function authorizeEmailAccess() {
  const profile = await getCurrentUser()
  if (!profile) {
    return { response: NextResponse.json({ error: 'Authentification requise.' }, { status: 401 }) } as const
  }

  const isAdmin = await hasFullWorkspaceAccess(profile.role_id)
  if (!isAdmin && !(await hasPermission(profile, 'email.access'))) {
    return { response: NextResponse.json({ error: 'Accès e-mail refusé.' }, { status: 403 }) } as const
  }

  return { profile, user: profile, isAdmin } as const
}
