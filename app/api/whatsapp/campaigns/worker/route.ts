import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getWhatsAppClient } from '@/lib/whatsapp/client'

export const runtime='nodejs'
export const dynamic='force-dynamic'

export async function POST(request:NextRequest){
  const secret=(process.env.CRON_SECRET||'').replace(/\r/g,'').trim()
  if(!secret||request.headers.get('authorization')!=='Bearer '+secret)return NextResponse.json({error:'Unauthorized'},{status:401})
  let body:{campaign_id?:number}
  try{body=await request.json()}catch{return NextResponse.json({error:'Invalid JSON'},{status:400})}
  const campaignId=Number(body.campaign_id)
  if(!Number.isSafeInteger(campaignId)||campaignId<=0)return NextResponse.json({error:'Invalid campaign id'},{status:400})

  const client=await db.connect()
  let campaign:any
  let recipient:any
  let advisoryLockKey:string|null=null
  let advisoryLocked=false
  let keepClientForSend=false
  try{
    await client.query('BEGIN')
    const found=await client.query('SELECT id,user_id,status,message,consent_confirmed_at FROM whatsapp_campaigns WHERE id=$1 FOR UPDATE',[campaignId])
    campaign=found.rows[0]
    if(!campaign){await client.query('ROLLBACK');return NextResponse.json({error:'Campaign not found'},{status:404})}
    if(!campaign.consent_confirmed_at){await client.query('ROLLBACK');return NextResponse.json({error:'Consent confirmation missing'},{status:400})}
    if(campaign.status==='paused'){await client.query('ROLLBACK');return NextResponse.json({paused:true})}
    if(campaign.status==='completed'){await client.query('ROLLBACK');return NextResponse.json({completed:true})}
    if(campaign.status!=='in_progress'){await client.query('ROLLBACK');return NextResponse.json({error:'Campaign is not active'},{status:409})}

    // Serialize sends per WhatsApp account, even when multiple campaigns/jobs run at once.
    advisoryLockKey='whatsapp-user:'+String(campaign.user_id)
    const accountLock=await client.query(
      'SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',
      [advisoryLockKey],
    )
    advisoryLocked=Boolean(accountLock.rows[0]?.locked)
    if(!advisoryLocked){
      await client.query('ROLLBACK')
      return NextResponse.json({busy:true})
    }

    const claimed=await client.query(
      `WITH candidate AS (
         SELECT id FROM whatsapp_campaign_recipients
          WHERE campaign_id=$1 AND (
            status='pending' OR (status='processing' AND updated_at < now()-interval '5 minutes')
          )
          ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1
       )
       UPDATE whatsapp_campaign_recipients r
          SET status='processing',updated_at=now()
         FROM candidate c WHERE r.id=c.id
       RETURNING r.id,r.contact_name,r.phone`,
      [campaignId],
    )
    recipient=claimed.rows[0]
    if(!recipient){
      const counts=await client.query(
        `SELECT count(*) FILTER(WHERE status='processing')::int AS processing,
                count(*) FILTER(WHERE status='pending')::int AS pending
           FROM whatsapp_campaign_recipients WHERE campaign_id=$1`,[campaignId],
      )
      const c=counts.rows[0]
      if(Number(c.processing)>0||Number(c.pending)>0){await client.query('COMMIT');return NextResponse.json({busy:true})}
      await client.query("UPDATE whatsapp_campaigns SET status='completed',updated_at=now() WHERE id=$1 AND status='in_progress'",[campaignId])
      await client.query('COMMIT')
      return NextResponse.json({completed:true})
    }
    await client.query('COMMIT')
    keepClientForSend=Boolean(recipient)
  }catch(error){
    await client.query('ROLLBACK')
    console.error('[whatsapp/job-send] claim failed:',error)
    return NextResponse.json({error:'Recipient claim failed.'},{status:500})
  }finally{
    // Keep the session-level advisory lock and its connection until the send finishes.
    if(!keepClientForSend){
      if(advisoryLocked&&advisoryLockKey){
        try{await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[advisoryLockKey])}catch{}
      }
      client.release()
    }
  }

  try{
    const message=String(campaign.message||'').replaceAll('{nom}',recipient.contact_name||'').replaceAll('{tel}','+'+recipient.phone)
    const whatsapp=await getWhatsAppClient(Number(campaign.user_id))
    if(!whatsapp.info)throw new Error('Le WhatsApp du propriétaire de cette campagne n’est pas connecté.')
    await whatsapp.sendMessage(String(recipient.phone)+'@c.us',message)
    await client.query("UPDATE whatsapp_campaign_recipients SET status='sent',updated_at=now() WHERE id=$1 AND status='processing'",[recipient.id])
    return NextResponse.json({processed:true,sent:true,recipient_id:recipient.id})
  }catch(error){
    console.error('[whatsapp/job-send]',error)
    const reason=error instanceof Error?error.message:'Erreur inconnue lors de l’envoi WhatsApp.'
    await client.query("UPDATE whatsapp_campaign_recipients SET status='failed',updated_at=now() WHERE id=$1 AND status='processing'",[recipient.id])
    await client.query(
      "INSERT INTO activity_logs (user_id,action,description,entity_type,entity_id) VALUES ($1,'recipient_failed',$2,'whatsapp_recipient',$3)",
      [campaign.user_id,reason,String(recipient.id)],
    ).catch((logError)=>console.warn('[whatsapp/job-send] failure reason could not be logged:',logError))
    return NextResponse.json({processed:true,sent:false,recipient_id:recipient.id,error:reason})
  }finally{
    if(advisoryLocked&&advisoryLockKey){
      try{await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[advisoryLockKey])}catch{}
    }
    client.release()
  }
}
