import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ user: null }, { status: 401, headers: { 'Cache-Control': 'no-store' } })

  const roleId = Number(user.role_id)
  const [role, roleLinks, userLinks, permissions, profile] = await Promise.all([
    db.query('SELECT nom FROM roles WHERE id = $1 LIMIT 1', [roleId]),
    db.query('SELECT permission_id FROM role_permissions WHERE role_id = $1', [roleId]),
    db.query('SELECT permission_id, granted FROM user_permissions WHERE user_id = $1', [user.id]),
    db.query('SELECT id, code FROM permissions'),
    db.query('SELECT date_creation, date_dernier_login, ip_address FROM user_profiles WHERE id = $1', [user.id]),
  ])

  return NextResponse.json({
    user: {
      ...user,
      date_creation: profile.rows[0]?.date_creation ?? null,
      date_dernier_login: profile.rows[0]?.date_dernier_login ?? null,
      ip_address: profile.rows[0]?.ip_address ?? null,
    },
    roleName: role.rows[0]?.nom ?? 'Membre',
    roleLinks: roleLinks.rows,
    userLinks: userLinks.rows,
    permissions: permissions.rows,
  }, { headers: { 'Cache-Control': 'no-store' } })
}
