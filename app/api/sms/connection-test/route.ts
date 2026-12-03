import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })

  const isAdmin = await hasFullWorkspaceAccess(user.role_id)
  if (!isAdmin && !(await hasPermission(user, 'sms.access'))) {
    return NextResponse.json({ error: 'Accès SMS refusé.' }, { status: 403 })
  }

  const result = await db.query(
    "SELECT d.name, d.app_version, d.last_seen_at, " +
    "(d.status = 'active' AND d.token_expires_at > now() " +
    " AND d.last_seen_at > now() - interval '2 minutes') AS connected " +
    "FROM sms_devices d " +
    "JOIN user_profiles owner ON owner.id = d.user_id " +
    "LEFT JOIN roles role ON role.id = owner.role_id " +
    "WHERE d.status = 'active' AND d.token_expires_at > now() " +
    "AND (owner.role_id = 1 OR lower(trim(coalesce(role.nom, ''))) IN ('manager', 'gestionnaire')) " +
    "ORDER BY d.last_seen_at DESC NULLS LAST, d.created_at DESC LIMIT 1"
  )

  const device = result.rows[0]
  const connected = Boolean(device?.connected)
  return NextResponse.json({
    siteReachable: true,
    connected,
    deviceName: device?.name ?? null,
    appVersion: device?.app_version ?? null,
    lastSeenAt: device?.last_seen_at ?? null,
    message: connected
      ? 'Le site répond et le téléphone Android a envoyé un signal au serveur au cours des 2 dernières minutes.'
      : device
        ? 'Le site répond, mais le téléphone Android ne communique pas actuellement. Ouvre l’application et vérifie Internet et les autorisations.'
        : 'Le site répond, mais aucun téléphone Android partagé actif n’est associé. Vérifie le jumelage dans Paramètres.',
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
