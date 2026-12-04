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

  const [totals, daily, recent] = await Promise.all([
    db.query(
      `SELECT
         count(*) FILTER (WHERE r.status='submitted')::int AS total_submitted,
         count(*) FILTER (WHERE r.status IN ('pending','processing'))::int AS pending,
         count(*) FILTER (WHERE r.status='failed')::int AS failed,
         count(*) FILTER (WHERE r.status='rejected')::int AS rejected,
         count(DISTINCT c.id) FILTER (WHERE c.source='campaign' AND c.status='sending' AND d.status='active' AND d.token_expires_at>now() AND d.last_seen_at>now()-interval '2 minutes')::int AS active_campaigns,
         (SELECT count(*)::int FROM sms_devices d
           WHERE d.status='active' AND d.token_expires_at>now()
             AND d.last_seen_at>now()-interval '2 minutes'
             AND ($1::boolean OR d.user_id=$2)) AS connected_devices,
         count(*) FILTER (WHERE r.status='submitted' AND r.submitted_at >= (date_trunc('day',now() AT TIME ZONE 'Africa/Casablanca') AT TIME ZONE 'Africa/Casablanca'))::int AS today_submitted,
         count(*) FILTER (WHERE r.status='submitted'
           AND r.submitted_at >= ((date_trunc('day',now() AT TIME ZONE 'Africa/Casablanca')-interval '1 day') AT TIME ZONE 'Africa/Casablanca')
           AND r.submitted_at < (date_trunc('day',now() AT TIME ZONE 'Africa/Casablanca') AT TIME ZONE 'Africa/Casablanca'))::int AS yesterday_submitted
       FROM sms_campaign_recipients r
       JOIN sms_campaigns c ON c.id=r.campaign_id
       LEFT JOIN sms_devices d ON d.id=c.device_id
       WHERE ($1::boolean OR c.user_id=$2)`,
      [isAdmin, user.id],
    ),
    db.query(
      `SELECT to_char(days.day,'YYYY-MM-DD') AS day,
              count(events.created_at)::int AS submitted
         FROM generate_series((now() AT TIME ZONE 'Africa/Casablanca')::date-6,(now() AT TIME ZONE 'Africa/Casablanca')::date,interval '1 day') AS days(day)
         LEFT JOIN (
           SELECT e.created_at
             FROM sms_message_events e
             JOIN sms_campaign_recipients r ON r.id=e.recipient_id
             JOIN sms_campaigns c ON c.id=r.campaign_id
            WHERE e.event_type='submitted' AND ($1::boolean OR c.user_id=$2)
         ) events
           ON events.created_at >= (days.day AT TIME ZONE 'Africa/Casablanca')
          AND events.created_at < ((days.day+interval '1 day') AT TIME ZONE 'Africa/Casablanca')
        GROUP BY days.day ORDER BY days.day`,
      [isAdmin, user.id],
    ),
    db.query(
      `SELECT r.id,r.phone_e164,r.status,r.created_at,r.submitted_at,r.error_message,
              c.name AS campaign_name,c.source,d.name AS device_name,latest.created_at AS last_event_at
         FROM sms_campaign_recipients r
         JOIN sms_campaigns c ON c.id=r.campaign_id
         LEFT JOIN sms_devices d ON d.id=c.device_id
         LEFT JOIN LATERAL (SELECT e.created_at FROM sms_message_events e WHERE e.recipient_id=r.id ORDER BY e.created_at DESC,e.id DESC LIMIT 1) latest ON TRUE
        WHERE ($1::boolean OR c.user_id=$2)
        ORDER BY coalesce(latest.created_at,r.submitted_at,r.created_at) DESC LIMIT 8`,
      [isAdmin, user.id],
    ),
  ])

  return NextResponse.json({
    stats: totals.rows[0] ?? {},
    daily: daily.rows,
    recent: recent.rows.map(row => ({
      ...row,
      phone_display: isAdmin ? row.phone_e164 : maskPhone(String(row.phone_e164 ?? '')),
      operation: row.source === 'individual' ? 'Envoi individuel' : row.campaign_name,
      occurred_at: row.last_event_at ?? row.submitted_at ?? row.created_at,
    })),
    checkedAt: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}

function maskPhone(phone: string) {
  if (phone.length < 7) return '••••'
  return phone.slice(0, 4) + '••••' + phone.slice(-3)
}
