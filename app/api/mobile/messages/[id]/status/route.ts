import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authenticateSmsDevice } from '@/lib/sms/device-auth'

export const runtime='nodejs'
export const dynamic='force-dynamic'

export async function POST(request:NextRequest,{params}:{params:Promise<{id:string}>}){
  const auth=await authenticateSmsDevice(request)
  if('response'in auth)return auth.response
  const {id}=await params
  if(!/^\d+$/.test(id))return NextResponse.json({error:'Identifiant invalide.'},{status:400})
  let body:Record<string,unknown>;try{body=await request.json()}catch{return NextResponse.json({error:'Requête invalide.'},{status:400})}
  const status=String(body.status??'')
  if(!['submitted','failed','rejected'].includes(status))return NextResponse.json({error:'Statut invalide.'},{status:400})
  const detail=typeof body.detail==='string'?body.detail.slice(0,1000):''
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const found=await client.query(
      `SELECT r.id,r.campaign_id,r.status,c.user_id FROM sms_campaign_recipients r
        JOIN sms_campaigns c ON c.id=r.campaign_id
       WHERE r.id=$1 AND r.claimed_by=$2 AND c.device_id=$2 AND c.user_id=$3
       FOR UPDATE OF r,c`,[id,auth.device.id,auth.userId],
    )
    if(!found.rowCount){await client.query('ROLLBACK');return NextResponse.json({error:'Message ou réservation introuvable.'},{status:404})}
    const row=found.rows[0]
    if(row.status!=='processing'){await client.query('ROLLBACK');return NextResponse.json({error:'Ce message a déjà été traité.'},{status:409})}
    await client.query(
      `UPDATE sms_campaign_recipients SET status=$2,lease_until=NULL,error_message=$3,
          submitted_at=CASE WHEN $2='submitted' THEN now() ELSE submitted_at END
        WHERE id=$1`,[id,status,detail||null],
    )
    await client.query('INSERT INTO sms_message_events(recipient_id,device_id,event_type,detail) VALUES($1,$2,$3,$4)',[id,auth.device.id,status,detail])
    await client.query(
      `UPDATE sms_campaigns SET sent_count=(SELECT count(*) FROM sms_campaign_recipients WHERE campaign_id=$1 AND status='submitted'),
          failed_count=(SELECT count(*) FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('failed','rejected')),
          updated_at=now()
        WHERE id=$1`,[row.campaign_id],
    )
    await client.query(
      `UPDATE sms_campaigns SET status='completed',finished_at=now()
        WHERE id=$1 AND status='sending'
          AND NOT EXISTS(SELECT 1 FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('pending','processing'))`,
      [row.campaign_id],
    )
    await client.query('COMMIT')
    return new NextResponse(null,{status:204})
  }catch(error){await client.query('ROLLBACK');console.error('[sms/message/status]',error);return NextResponse.json({error:'Impossible d’enregistrer le résultat.'},{status:500})}
  finally{client.release()}
}
