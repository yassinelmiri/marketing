import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type TrackingItem = {
  id: string
  channel: 'email' | 'whatsapp' | 'sms'
  name: string
  status: string
  total: number
  sent: number
  failed: number
  skipped: number
  pending: number
  progress: number
  error: string | null
  created_at: string
  updated_at: string
}

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const isAdmin = await hasFullWorkspaceAccess(user.role_id)
  const [canEmail, canWhatsapp, canSms] = await Promise.all([
    isAdmin || hasPermission(user, 'email.access'),
    isAdmin || hasPermission(user, 'whatsapp.access'),
    isAdmin || hasPermission(user, 'sms.access'),
  ])
  const items: TrackingItem[] = []
  try {
    const tasks: Promise<void>[] = []
    if (canEmail) tasks.push((async () => {
      const values = isAdmin ? [] : [user.id]
      const where = isAdmin ? '' : 'WHERE c.created_by=$1'
      const result = await db.query(
        `SELECT c.id,c.subject,c.liste_nom,c.status,c.total_recipients,c.sent_count,c.failed_count,c.created_at,c.updated_at,
                COALESCE(r.failed_detail,NULL) AS error
           FROM email_campaigns c
           LEFT JOIN LATERAL (
             SELECT string_agg(DISTINCT error_message, ' · ') AS failed_detail
               FROM email_campaign_recipients
              WHERE campaign_id=c.id AND status='failed' AND error_message IS NOT NULL
           ) r ON true
          ${where}
          ORDER BY c.created_at DESC LIMIT 100`, values)
      for (const row of result.rows) {
        const total=Number(row.total_recipients||0),sent=Number(row.sent_count||0),failed=Number(row.failed_count||0)
        const pending=Math.max(0,total-sent-failed)
        const status=String(row.status)
        items.push({id:String(row.id),channel:'email',name:String(row.subject||row.liste_nom||'Campagne e-mail'),status,total,sent,failed,skipped:0,pending,progress:total?Math.min(100,Math.round((sent+failed)/total*100)):0,error:row.error?String(row.error):null,created_at:new Date(row.created_at).toISOString(),updated_at:new Date(row.updated_at||row.created_at).toISOString()})
      }
    })())
    if (canWhatsapp) tasks.push((async () => {
      const values = isAdmin ? [] : [user.id]
      const where = isAdmin ? '' : 'WHERE c.user_id=$1'
      const result = await db.query(
        `SELECT c.id,c.name,c.status,c.total_recipients,c.created_at,c.updated_at,
                count(r.id)::int AS actual_total,
                count(r.id) FILTER(WHERE r.status='sent')::int AS sent,
                count(r.id) FILTER(WHERE r.status='failed')::int AS failed,
                count(r.id) FILTER(WHERE r.status='skipped')::int AS skipped,
                job_error.error_message AS error
           FROM whatsapp_campaigns c
           LEFT JOIN whatsapp_campaign_recipients r ON r.campaign_id=c.id
           LEFT JOIN LATERAL (
             SELECT string_agg(DISTINCT failures.error_message,' · ') AS error_message
               FROM (
                 SELECT j.error_message
                   FROM background_jobs j
                  WHERE j.module='whatsapp' AND j.job_type='whatsapp.campaign.send'
                    AND j.payload->>'campaign_id'=c.id::text AND j.error_message IS NOT NULL
                 UNION ALL
                 SELECT al.description AS error_message
                   FROM activity_logs al
                  WHERE al.action='recipient_failed' AND al.entity_type='whatsapp_recipient'
                    AND al.entity_id::text IN (
                      SELECT r2.id::text FROM whatsapp_campaign_recipients r2 WHERE r2.campaign_id=c.id
                    )
               ) failures
           ) job_error ON true
          ${where}
          GROUP BY c.id,job_error.error_message ORDER BY c.created_at DESC LIMIT 100`, values)
      for (const row of result.rows) {
        const total=Number(row.actual_total||row.total_recipients||0),sent=Number(row.sent||0),failed=Number(row.failed||0),skipped=Number(row.skipped||0)
        const pending=Math.max(0,total-sent-failed-skipped)
        const status=String(row.status)
        items.push({id:String(row.id),channel:'whatsapp',name:String(row.name||'Campagne WhatsApp'),status,total,sent,failed,skipped,pending,progress:total?Math.min(100,Math.round((sent+failed+skipped)/total*100)):0,error:row.error?String(row.error):null,created_at:new Date(row.created_at).toISOString(),updated_at:new Date(row.updated_at||row.created_at).toISOString()})
      }
    })())
    if (canSms) tasks.push((async () => {
      const values = isAdmin ? [] : [user.id]
      const where = isAdmin ? '' : 'WHERE c.user_id=$1'
      const result = await db.query(
        `SELECT c.id,c.name,c.status,c.total,c.sent,c.failed,c.created_at,c.updated_at,
                count(m.id)::int AS actual_total,
                count(m.id) FILTER(WHERE m.status='sent')::int AS actual_sent,
                count(m.id) FILTER(WHERE m.status='failed')::int AS actual_failed,
                count(m.id) FILTER(WHERE m.status IN ('pending','claimed'))::int AS actual_pending,
                (array_agg(m.error_message ORDER BY m.updated_at DESC) FILTER(WHERE m.status='failed' AND m.error_message IS NOT NULL))[1] AS error
           FROM sms_campaigns c
           LEFT JOIN sms_messages m ON m.campaign_id=c.id
          ${where}
          GROUP BY c.id ORDER BY c.created_at DESC LIMIT 100`, values)
      for (const row of result.rows) {
        const total=Number(row.actual_total||row.total||0),sent=Number(row.actual_sent??row.sent??0),failed=Number(row.actual_failed??row.failed??0),pending=Number(row.actual_pending??Math.max(0,total-sent-failed))
        const status=String(row.status)
        items.push({id:String(row.id),channel:'sms',name:String(row.name||'Campagne SMS'),status,total,sent,failed,skipped:0,pending,progress:total?Math.min(100,Math.round((sent+failed)/total*100)):0,error:row.error?String(row.error):null,created_at:new Date(row.created_at).toISOString(),updated_at:new Date(row.updated_at||row.created_at).toISOString()})
      }
    })())
    await Promise.all(tasks)
    items.sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))
    return NextResponse.json({items},{headers:{'Cache-Control':'private, no-store, max-age=0'}})
  } catch (error) {
    console.error('[campaign-tracking] GET failed:',error)
    return NextResponse.json({error:'Impossible de charger le suivi des envois.'},{status:500})
  }
}
