import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function maskPhone(phone: string) {
  if (phone.length < 7) return '••••'
  return phone.slice(0, 4) + '••••' + phone.slice(-3)
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const isAdmin = await hasFullWorkspaceAccess(user.role_id)
  if (!isAdmin && !(await hasPermission(user, 'sms.access'))) {
    return NextResponse.json({ error: 'Accès SMS refusé.' }, { status: 403 })
  }

  const params = request.nextUrl.searchParams
  const from = params.get('from') || ''
  const to = params.get('to') || ''
  const phone = (params.get('phone') || '').trim().slice(0, 40)
  const campaign = (params.get('campaign') || '').trim().slice(0, 120)
  const status = params.get('status') || ''
  const recipientId = (params.get('recipientId') || '').trim()
  if (recipientId && !/^\\d+$/.test(recipientId)) return NextResponse.json({ error: 'Identifiant SMS invalide.' }, { status: 400 })
  const recipientId = (params.get('recipientId') || '').trim()
  if (recipientId && !/^\\d+$/.test(recipientId)) return NextResponse.json({ error: 'Identifiant SMS invalide.' }, { status: 400 })
  if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) {
    return NextResponse.json({ error: 'Format de date invalide.' }, { status: 400 })
  }
  if (status && !['pending','processing','submitted','failed','rejected'].includes(status)) {
    return NextResponse.json({ error: 'Filtre de statut invalide.' }, { status: 400 })
  }

  const result = await db.query(
    `SELECT r.id,r.phone_e164,r.status,r.created_at,r.submitted_at,r.error_message,
            c.id AS campaign_id,c.name AS campaign_name,c.message,c.source,
            d.name AS device_name,
            (SELECT e.detail FROM sms_message_events e
              WHERE e.recipient_id=r.id ORDER BY e.created_at DESC,e.id DESC LIMIT 1) AS last_event_detail
       FROM sms_campaign_recipients r
       JOIN sms_campaigns c ON c.id=r.campaign_id
       LEFT JOIN sms_devices d ON d.id=c.device_id
      WHERE ($1::boolean OR c.user_id=$2)
        AND ($3::date IS NULL OR r.created_at >= $3::date)
        AND ($4::date IS NULL OR r.created_at < $4::date + interval '1 day')
        AND ($5='' OR r.phone_e164 ILIKE '%' || $5 || '%')
        AND ($6='' OR c.name ILIKE '%' || $6 || '%' OR c.id::text=$6)
        AND ($7='' OR r.status=$7)
        AND ($8='' OR r.id::text=$8)
        AND ($8='' OR r.id::text=$8)
      ORDER BY coalesce(r.submitted_at,r.created_at) DESC
      LIMIT 250`,
    [isAdmin, user.id, from || null, to || null, phone, campaign, status, recipientId],
  )

  return NextResponse.json({
    messages: result.rows.map(row => ({
      ...row,
      phone_display: isAdmin ? row.phone_e164 : maskPhone(String(row.phone_e164 ?? '')),
      operation: row.source === 'individual' ? 'Envoi individuel' : row.campaign_name,
      preview: String(row.message ?? '').slice(0, 140),
      occurred_at: row.submitted_at ?? row.created_at,
      detail: row.error_message || row.last_event_detail || '',
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
