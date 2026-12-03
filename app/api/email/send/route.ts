import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { sameOriginError } from '@/lib/api/request-security'
import { authorizeEmailAccess } from '@/lib/api/email-auth'
import { getCasablancaDayStart } from '@/lib/dates/casablanca'

export const runtime='nodejs'
export const dynamic='force-dynamic'

export async function GET(request:NextRequest) {
  const auth=await authorizeEmailAccess()
  if('response'in auth)return auth.response
  try{
    const params:unknown[]=[]
    const ownerFilter=auth.isAdmin?'':'WHERE created_by=$1'
    if(!auth.isAdmin)params.push(auth.profile.id)
    const campaigns=await db.query(
      `SELECT id,smtp_account_id,liste_id,created_by,created_by_name,sender_email,sender_name,liste_nom,subject,message,reply_to,
       batch_size,batch_delay_seconds,total_recipients,sent_count,failed_count,recipient_offset,scheduled_at,next_batch_at,
       status,sent_at,created_at FROM email_campaigns ${ownerFilter} ORDER BY created_at DESC LIMIT 100`,
      params,
    )
    const rows=campaigns.rows
    const ids=rows.map((row)=>Number(row.id))
    const byId=new Map(rows.map((row)=>[Number(row.id),row]))
    const detailsRequested=request.nextUrl.searchParams.get('details')==='1'
    const kind=detailsRequested?request.nextUrl.searchParams.get('kind')||'open':null
    if(detailsRequested&&(kind==='open'||kind==='click')){
      if(!ids.length)return NextResponse.json({details:[],kind})
      const events=await db.query(
        `SELECT DISTINCT ON (campaign_id,lower(recipient_email),COALESCE(target_url,'')) campaign_id,recipient_email,event_type,target_url
           FROM email_campaign_events WHERE campaign_id=ANY($1::bigint[]) AND event_type=$2
          ORDER BY campaign_id,lower(recipient_email),COALESCE(target_url,''),id`,
        [ids,kind],
      )
      const details=events.rows.map((event)=>({
        campaign_id:Number(event.campaign_id),
        campaign_subject:byId.get(Number(event.campaign_id))?.subject??'',
        recipient_email:event.recipient_email,event_type:event.event_type,target_url:event.target_url??null,created_at:null,
      }))
      return NextResponse.json({details,kind},{headers:{'Cache-Control':'private, no-store, max-age=0'}})
    }
    if(detailsRequested&&(kind==='sent'||kind==='failed'||kind==='unread')){
      const page=Math.max(1,Number(request.nextUrl.searchParams.get('page'))||1)
      const pageSize=Math.min(200,Math.max(25,Number(request.nextUrl.searchParams.get('pageSize'))||100))
      const status=kind==='failed'?'failed':'sent'
      const values:unknown[]=[ids,status]
      const unreadClause=kind==='unread'?"AND NOT EXISTS (SELECT 1 FROM email_campaign_events e WHERE e.campaign_id=r.campaign_id AND lower(e.recipient_email)=lower(r.email) AND e.event_type='open')":''
      const count=await db.query(
        `SELECT count(*)::int AS total FROM email_campaign_recipients r
          WHERE r.campaign_id=ANY($1::bigint[]) AND r.status=$2 ${unreadClause}`,
        values,
      )
      const total=Number(count.rows[0]?.total??0)
      const result=await db.query(
        `SELECT r.campaign_id,r.email,r.status,r.processed_at
           FROM email_campaign_recipients r
          WHERE r.campaign_id=ANY($1::bigint[]) AND r.status=$2 ${unreadClause}
          ORDER BY r.id LIMIT $3 OFFSET $4`,
        [...values,pageSize,(page-1)*pageSize],
      )
      const details=result.rows.map((row)=>({
        campaign_id:Number(row.campaign_id),campaign_subject:byId.get(Number(row.campaign_id))?.subject??'',
        recipient_email:row.email,event_type:kind,target_url:null,
        created_at:row.processed_at??byId.get(Number(row.campaign_id))?.sent_at??null,
      }))
      return NextResponse.json({details,kind,total,page,pageSize,totalPages:Math.max(1,Math.ceil(total/pageSize))},{headers:{'Cache-Control':'private, no-store, max-age=0'}})
    }
    if(detailsRequested)return NextResponse.json({details:[],kind},{headers:{'Cache-Control':'private, no-store, max-age=0'}})

    const events=ids.length?await db.query(
      `SELECT campaign_id,lower(recipient_email) AS email,event_type FROM email_campaign_events
        WHERE campaign_id=ANY($1::bigint[]) AND event_type IN ('open','click')`,[ids],
    ): {rows:[] as any[]}
    const counts=new Map<number,{opens:Set<string>;clicks:Set<string>}>()
    for(const event of events.rows){
      const id=Number(event.campaign_id)
      const value=counts.get(id)??{opens:new Set<string>(),clicks:new Set<string>()}
      if(event.event_type==='open')value.opens.add(event.email)
      if(event.event_type==='click')value.clicks.add(event.email)
      counts.set(id,value)
    }
    const now=new Date()
    const today=getCasablancaDayStart(now)
    const tomorrow=getCasablancaDayStart(new Date(now.getTime()+86400000))
    const yesterday=getCasablancaDayStart(new Date(now.getTime()-86400000))
    const daily=ids.length?await db.query(
      `SELECT count(*) FILTER (WHERE processed_at >= $2 AND processed_at < $3)::int AS today_sent,
              count(*) FILTER (WHERE processed_at >= $4 AND processed_at < $2)::int AS yesterday_sent
         FROM email_campaign_recipients WHERE campaign_id=ANY($1::bigint[]) AND status='sent'`,
      [ids,today.toISOString(),tomorrow.toISOString(),yesterday.toISOString()],
    ):{rows:[{today_sent:0,yesterday_sent:0}]}
    return NextResponse.json({
      campaigns:rows.map((row)=>({...row,open_count:counts.get(Number(row.id))?.opens.size??0,click_count:counts.get(Number(row.id))?.clicks.size??0})),
      daily_stats:{today_sent:Number(daily.rows[0]?.today_sent??0),yesterday_sent:Number(daily.rows[0]?.yesterday_sent??0)},
    },{headers:{'Cache-Control':'private, no-store, max-age=0'}})
  }catch(error){
    console.error('[email/history] PostgreSQL read failed:',error)
    return NextResponse.json({error:'Impossible de charger l’historique des e-mails.'},{status:500})
  }
}

export async function POST(request:NextRequest) {
  const origin=sameOriginError(request)
  if(origin)return origin
  const {POST:enqueueCampaign}=await import('@/app/api/email/campaigns/route')
  return enqueueCampaign(request)
}
