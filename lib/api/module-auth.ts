import { NextResponse } from 'next/server'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

type AccessMessages = {
  unauthenticated?: string
  forbidden?: string
}

type ModuleAccessResult =
  | { ok: true; user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>; isAdmin: boolean }
  | { ok: false; response: NextResponse }

/** Authenticate a local user and enforce access to a permission-controlled module. */
export async function authorizeModuleAccess(
  permissionCode: string,
  messages: AccessMessages = {},
): Promise<ModuleAccessResult> {
  const user = await getCurrentUser()
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: messages.unauthenticated ?? 'Authentification requise.' },
        { status: 401 },
      ),
    }
  }

  const isAdmin = await hasFullWorkspaceAccess(user.role_id)
  if (!isAdmin && !(await hasPermission(user, permissionCode))) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: messages.forbidden ?? 'Accès à ce module refusé.' },
        { status: 403 },
      ),
    }
  }

  return { ok: true, user, isAdmin }
}
