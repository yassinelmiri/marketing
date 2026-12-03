import { NextResponse } from 'next/server'
import { statfs } from 'node:fs/promises'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TABLES = [
  'user_profiles', 'user_sessions', 'roles', 'permissions', 'role_permissions', 'user_permissions',
  'contacts', 'listes', 'liste_contacts', 'campagnes', 'campagne_listes', 'campagne_membres', 'commentaires', 'type_campagnes',
  'tasks', 'task_assignments', 'notifications', 'activity_logs', 'background_jobs',
  'smtp_accounts', 'email_templates', 'email_campaigns', 'email_campaign_recipients', 'email_campaign_events',
  'email_unsubscribe_tokens', 'email_unsubscribes', 'prospection_api_config', 'prospection_leads',
  'whatsapp_campaigns', 'whatsapp_campaign_recipients', 'whatsapp_connections',
] as const

type Alert = { level: 'warning' | 'error'; title: string; detail: string }

async function saveAlerts(userId: number, alerts: Alert[]) {
  if (!alerts.length) return
  const since = new Date(Date.now() - 6 * 60 * 60 * 1000)
  for (const alert of alerts) {
    try {
      const existing = await db.query(
        "SELECT 1 FROM notifications WHERE user_id=$1 AND type='system_alert' AND title=$2 AND created_at >= $3 LIMIT 1",
        [userId, alert.title, since],
      )
      if (!existing.rowCount) {
        await db.query(
          "INSERT INTO notifications (user_id,type,title,body) VALUES ($1,'system_alert',$2,$3)",
          [userId, alert.title, alert.detail],
        )
      }
    } catch (error) {
      // Monitoring must remain available even if the optional notification table is absent.
      console.warn('[admin/health] Could not persist a system alert:', error)
      return
    }
  }
}

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  if (!(await hasFullWorkspaceAccess(user.role_id))) {
    return NextResponse.json({ error: 'Accès administrateur requis.' }, { status: 403 })
  }

  try {
    // The database size query is independent from table-by-table diagnostics.
    const sizeResult = await db.query(
      'SELECT pg_database_size(current_database())::bigint AS bytes, current_database() AS name',
    )
    const sizeBytes = Number(sizeResult.rows[0]?.bytes ?? 0)
    const databaseListResult = await db.query(
      'SELECT datname AS name, pg_database_size(datname)::bigint AS bytes FROM pg_database WHERE datallowconn = true ORDER BY pg_database_size(datname) DESC',
    )
    const databases = databaseListResult.rows.map((row: { name: string; bytes: string | number }) => ({
      name: String(row.name),
      sizeBytes: Number(row.bytes),
    }))
    const filesystem = await statfs('/')
    const blockSize = Number(filesystem.bsize)
    const totalDiskBytes = Number(filesystem.blocks) * blockSize
    const availableDiskBytes = Number(filesystem.bavail) * blockSize
    const usedDiskBytes = Math.max(0, totalDiskBytes - availableDiskBytes)
    const diskUsagePercent = totalDiskBytes > 0
      ? Math.min(100, Math.max(0, Math.round((usedDiskBytes / totalDiskBytes) * 100)))
      : null

    const databaseName = String(sizeResult.rows[0]?.name ?? '')
    const configuredLimitMb = Number(
      process.env.DATABASE_SIZE_LIMIT_MB || process.env.SUPABASE_DB_SIZE_LIMIT_MB || 0,
    )
    const limitBytes = Number.isFinite(configuredLimitMb) && configuredLimitMb > 0
      ? configuredLimitMb * 1024 * 1024
      : null
    const usagePercent = limitBytes
      ? Math.min(100, Math.max(0, Math.round((sizeBytes / limitBytes) * 100)))
      : null

    // Use PostgreSQL statistics instead of running one full COUNT(*) scan per table.
    // Counts are estimates, but this keeps the health page from opening many connections
    // and scanning every large table whenever an administrator visits it.
    const tableStats = await db.query(
      `SELECT requested.name,
              CASE WHEN to_regclass('public.' || requested.name) IS NULL THEN NULL
                   ELSE COALESCE(stats.n_live_tup, 0)::bigint END AS rows,
              to_regclass('public.' || requested.name) IS NOT NULL AS available
         FROM unnest($1::text[]) AS requested(name)
         LEFT JOIN pg_stat_user_tables stats
           ON stats.schemaname = 'public' AND stats.relname = requested.name
        ORDER BY array_position($1::text[], requested.name)`,
      [TABLES],
    )
    const tables = tableStats.rows.map((row) => ({
      name: String(row.name),
      rows: row.rows === null ? null : Number(row.rows),
      available: Boolean(row.available),
      estimated: true,
    }))
    const totalRows = tables.reduce((sum, item) => sum + (item.rows ?? 0), 0)
    const unavailableTables = tables.filter((table) => !table.available).map((table) => table.name)
    const alerts: Alert[] = []

    const critical = ['contacts', 'campagnes', 'user_profiles', 'notifications']
    const missingCritical = critical.filter((name) =>
      tables.some((table) => table.name === name && !table.available),
    )
    if (missingCritical.length) {
      alerts.push({
        level: 'error',
        title: 'Tables principales indisponibles',
        detail: 'Tables PostgreSQL manquantes ou inaccessibles : ' + missingCritical.join(', '),
      })
    }
    if (unavailableTables.length) {
      alerts.push({
        level: 'warning',
        title: 'Diagnostic partiel des tables',
        detail: unavailableTables.length + ' table(s) non disponibles pour le comptage.',
      })
    }
    if (limitBytes && usagePercent !== null && usagePercent >= 85) {
      alerts.push({
        level: 'warning',
        title: 'Espace de base de données élevé',
        detail: 'Utilisation actuelle : ' + usagePercent + '% de la limite configurée.',
      })
    }

    await saveAlerts(Number(user.id), alerts)
    return NextResponse.json({
      database: {
        name: databaseName,
        databases,
        serverDisk: { totalBytes: totalDiskBytes, usedBytes: usedDiskBytes, availableBytes: availableDiskBytes, usagePercent: diskUsagePercent, mountPoint: '/' },
        totalRows,
        sizeBytes,
        limitBytes,
        usagePercent,
        tables,
        checkedAt: new Date().toISOString(),
      },
      website: null,
      alerts,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[admin/health] PostgreSQL check failed:', error)
    return NextResponse.json({
      error: 'Impossible de vérifier la taille de la base PostgreSQL locale.',
    }, { status: 503 })
  }
}
