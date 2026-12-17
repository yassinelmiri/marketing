import { GRANTABLE_PAGES, type ViewKey } from '../permissions'

type PermissionLink = { permission_id: number | string }
type UserPermissionLink = PermissionLink & { granted: boolean }
type PermissionRecord = { id: number | string; code: string }

const PERMISSION_TO_PAGE: Record<string, ViewKey> = {
  'campagne.read': 'campagnes',
  'prospection.access': 'prospection',
  'tasks.access': 'tasks',
  'listes.read': 'listes',
  'equipe.read': 'equipe',
  'whatsapp.access': 'whatsapp',
  'email.access': 'email',
  'sms.access': 'sms',
  'social-media.access': 'social-media',
}

export function resolveWorkspacePermissions(
  roleId: number,
  roleLinks: PermissionLink[] = [],
  userLinks: UserPermissionLink[] = [],
  permissions: PermissionRecord[] = [],
  roleName = '',
): ViewKey[] {
  const normalizedRoleName = roleName.trim().toLocaleLowerCase('fr')
  const isAdmin = roleId === 1 || ['admin', 'administrateur', 'manager', 'gestionnaire'].includes(normalizedRoleName)
  const inheritedIds = new Set(roleLinks.map(({ permission_id }) => Number(permission_id)))
  const overrides = new Map(userLinks.map(({ permission_id, granted }) => [Number(permission_id), granted]))
  const pagePermissions = new Set<ViewKey>(isAdmin ? GRANTABLE_PAGES.map(({ key }) => key) : ['dashboard'])

  if (!isAdmin) {
    for (const permission of permissions) {
      const id = Number(permission.id)
      const granted = overrides.has(id) ? overrides.get(id) : inheritedIds.has(id)
      const page = PERMISSION_TO_PAGE[permission.code]
      if (granted && page) pagePermissions.add(page)
      if (granted && ['email.access', 'whatsapp.access', 'sms.access'].includes(permission.code)) pagePermissions.add('campagnes')
    }
  }
  // Le tableau de bord et les paramètres du profil restent disponibles comme espaces de base.
  // Les modules opérationnels sont accordés individuellement via le catalogue permissions.
  pagePermissions.add('dashboard')
  pagePermissions.add('settings')
  return [...pagePermissions]
}