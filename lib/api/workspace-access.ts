import { db } from '@/lib/db'

/** Admin and Manager share full workspace privileges. Resolve by role name because IDs vary by installation. */
export async function hasFullWorkspaceAccess(roleId: number | string | null | undefined): Promise<boolean> {
  const id = Number(roleId)
  if (!Number.isSafeInteger(id) || id <= 0) return false
  if (id === 1) return true
  const result = await db.query('SELECT lower(trim(nom)) AS role_name FROM roles WHERE id = $1 LIMIT 1', [id])
  const roleName = String(result.rows[0]?.role_name ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
  return roleName === 'manager' || roleName === 'gestionnaire'
}
