import { NextResponse } from 'next/server'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

type AccessMessages = {
  unauthenticated?: string
  forbidden?: string
}

/** Authenticate a local user and enforce access to a permission-controlled module. */
export async function authorizeModuleAccess(
  permissionCode: string,
  messages: AccessMessages = {},
) {
  const user = await getCurrentUser()
  if (!user) {
    return {
      response: NextResponse.json(
        { error: messages.unauthenticated ?? 'Authentification requise.' },
        { status: 401 },
      ),
    } as const
  }

  const isAdmin = await hasFullWorkspaceAccess(user.role_id)
  if (!isAdmin && !(await hasPermission(user, permissionCode))) {
    return {
      response: NextResponse.json(
        { error: messages.forbidden ?? 'Accès à ce module refusé.' },
        { status: 403 },
      ),
    } as const
  }

  return { user, isAdmin } as const
}
