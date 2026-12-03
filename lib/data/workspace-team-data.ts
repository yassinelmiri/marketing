import type { Role, User } from '@/lib/storage'

export interface WorkspaceTeamData {
  roles: Role[]
  users: User[]
}

/** Load local PostgreSQL team data through the authenticated application API. */
export async function loadWorkspaceTeamData(
  currentUser: Pick<User, 'id' | 'role_id'>,
): Promise<WorkspaceTeamData> {
  const response = await fetch('/api/workspace/team', { cache: 'no-store', credentials: 'same-origin' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'Impossible de charger les membres de l’équipe.')

  return {
    roles: Array.isArray(data.roles) ? data.roles : [],
    users: Array.isArray(data.users) ? data.users : [],
  }
}
