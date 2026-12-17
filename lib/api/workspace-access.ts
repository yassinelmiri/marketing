import { db } from '@/lib/db'

/** Resolve global workspace access from the actual role name.
 * Role IDs can differ between installations, so the role record takes precedence.
 * ID 1 remains a compatibility fallback only when no role record is available.
 */
export async function hasFullWorkspaceAccess(roleId: number | string | null | undefined): Promise<boolean> {
  const id = Number(roleId)
  if (!Number.isSafeInteger(id) || id <= 0) return false

  const result = await db.query('SELECT lower(trim(nom)) AS role_name FROM roles WHERE id = $1 LIMIT 1', [id])
  const roleName = String(result.rows[0]?.role_name ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
  if (roleName) return ['admin', 'administrateur', 'manager', 'gestionnaire'].includes(roleName)

  // Legacy installations may not have a matching role row.
  return id === 1
}
