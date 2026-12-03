import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { getCasablancaDayStart } from '@/lib/dates/casablanca'
import { sameOriginError } from '@/lib/api/request-security'
import { getWhatsAppClient } from '@/lib/whatsapp/client'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime='nodejs'
export const dynamic='force-dynamic'

type CampaignStatus='draft'|'in_progress'|'paused'|'completed'
type RecipientStatus='pending'|'opened'|'sent'|'failed'|'skipped'
const validRecipientStatus=(v:unknown):v is RecipientStatus=>['pending','opened','sent','failed','skipped'].includes(String(v))
const validCampaignStatus=(v:unknown):v is CampaignStatus=>['draft','in_progress','paused','completed'].includes(String(v))
const cleanText=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):''
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

async function authorize(){
  const user=await getCurrentUser()
  if(!user)return {response:bad('Connexion requise.',401)} as const
  const isAdmin=await hasFullWorkspaceAccess(user.role_id)
  if(!isAdmin&&!(await hasPermission(user,'whatsapp.access')))return {response:bad('Accès WhatsApp refusé.',403)} as const
  return {user,userId:Number(user.id),isAdmin} as const
}

export async function GET(request:NextRequest){
  const auth=await authorize()
  if('response'in auth)return auth.response
  const campaignId=Number(request.nextUrl.searchParams.get('id')??0)
  try{
    if(campaignId>0){
      const found=await db.query(
        `SELECT id,user_id,name,source_file,message,consent_confirmed_at,status,total_recipients,created_at,updated_at
           FROM whatsapp_campaigns WHERE id=$1`,[campaignId],
      )
      const campaign=found.rows[0]
      if(!campaign||(!auth.isAdmin&&Number(campaign.user_id)!==auth.userId))return bad('Campagne introuvable.',404)
      const page=Math.max(1,Math.min(100000,Math.floor(Number(request.nextUrl.searchParams.get('page'))||1)))
      const pageSize=Math.max(10,Math.min(100,Math.floor(Number(request.nextUrl.searchParams.get('pageSize'))||50)))
      const [recipients,count]=await Promise.all([
        db.query('SELECT id,contact_name,phone,status FROM whatsapp_campaign_recipients WHERE campaign_id=$1 ORDER BY id LIMIT $2 OFFSET $3',[campaignId,pageSize,(page-1)*pageSize]),
        db.query(`SELECT count(*)::int AS total,
          count(*) FILTER(WHERE status='sent')::int AS sent,
          count(*) FILTER(WHERE status='failed')::int AS failed,
          count(*) FILTER(WHERE status='skipped')::int AS skipped,
          count(*) FILTER(WHERE status IN ('pending','opened','processing'))::int AS pending
          FROM whatsapp_campaign_recipients WHERE campaign_id=$1`,[campaignId]),
      ])
      const counts=count.rows[0]??{}
      return NextResponse.json({campaign,recipients:recipients.rows,counts,page,pageSize,totalPages:Math.max(1,Math.ceil(Number(counts.total??0)/pageSize))},{headers:{'Cache-Control':'private, no-store, max-age=0'}})
    }
    const values:unknown[]=[]
    const where=auth.isAdmin?'':'WHERE user_id=$1'
    if(!auth.isAdmin)values.push(auth.userId)
    const campaigns=await db.query(
      `SELECT id,name,source_file,message,status,total_recipients,created_at,updated_at,user_id
       FROM whatsapp_campaigns ${where} ORDER BY updated_at DESC LIMIT 500`,values,
    )
    const ids=campaigns.rows.map((row)=>Number(row.id))
    const now=new Date()
    const todayStart=getCasablancaDayStart(now)
    const tomorrowStart=getCasablancaDayStart(new Date(now.getTime()+86400000))
    const yesterdayStart=getCasablancaDayStart(new Date(now.getTime()-86400000))
    const stats=ids.length?await db.query(
      `SELECT campaign_id,
          count(*) FILTER(WHERE status='sent')::int AS sent,
          count(*) FILTER(WHERE status='failed')::int AS failed,
          count(*) FILTER(WHERE status='skipped')::int AS skipped,
          count(*) FILTER(WHERE status NOT IN ('sent','failed','skipped'))::int AS pending,
          count(*) FILTER(WHERE status='sent' AND updated_at >= $2 AND updated_at < $3)::int AS today_sent,
          count(*) FILTER(WHERE status='sent' AND updated_at >= $4 AND updated_at < $2)::int AS yesterday_sent
         FROM whatsapp_campaign_recipients
        WHERE campaign_id=ANY($1::bigint[])
        GROUP BY campaign_id`,
      [ids,todayStart,tomorrowStart,yesterdayStart],
    ):{rows:[] as any[]}
    const counts=new Map<number,{sent:number;failed:number;pending:number;skipped:number}>(
      ids.map((id)=>[id,{sent:0,failed:0,pending:0,skipped:0}]),
    )
    const daily={today_sent:0,yesterday_sent:0}
    for(const row of stats.rows){
      const item=counts.get(Number(row.campaign_id))
      if(item){
        item.sent=Number(row.sent??0)
        item.failed=Number(row.failed??0)
        item.pending=Number(row.pending??0)
        item.skipped=Number(row.skipped??0)
      }
      daily.today_sent+=Number(row.today_sent??0)
      daily.yesterday_sent+=Number(row.yesterday_sent??0)
    }
    return NextResponse.json({campaigns:campaigns.rows.map((row)=>({...row,counts:counts.get(Number(row.id))})),daily_stats:daily},{headers:{'Cache-Control':'no-store'}})
  }catch(error){console.error('[whatsapp/campaigns] GET failed:',error);return bad('Chargement des campagnes impossible.',500)}
}

export async function POST(request:NextRequest){
  const origin=sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if(origin)return origin
  const auth=await authorize()
  if('response'in auth)return auth.response
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  if(body.action==='send'){
    const phone=cleanText(body.phone,20).replace(/\D/g,'')
    const message=cleanText(body.message,10000)
    if(!phone||!message)return bad('Numéro ou message manquant.')
    try{
      const client=await getWhatsAppClient(auth.userId)
      await client.sendMessage(phone+'@c.us',message)
      return NextResponse.json({success:true,sent_to:phone})
    }catch(error){console.error('[whatsapp/send]',error);return bad('Échec de l’envoi WhatsApp.',500)}
  }
  if(body.action==='send_all'){
    const campaignId=Number(body.campaign_id)
    if(!Number.isSafeInteger(campaignId)||campaignId<=0)return bad('campaign_id manquant.')
    const client=await db.connect()
    try{
      await client.query('BEGIN')
      const found=await client.query('SELECT * FROM whatsapp_campaigns WHERE id=$1 FOR UPDATE',[campaignId])
      const campaign=found.rows[0]
      if(!campaign||(!auth.isAdmin&&Number(campaign.user_id)!==auth.userId)){await client.query('ROLLBACK');return bad('Campagne introuvable.',404)}
      if(!campaign.consent_confirmed_at){await client.query('ROLLBACK');return bad('Confirmation de consentement requise avant envoi.')}
      if(campaign.status==='in_progress'){await client.query('ROLLBACK');return bad('Cette campagne est déjà en cours.',409)}
      const pending=await client.query("SELECT count(*)::int AS count FROM whatsapp_campaign_recipients WHERE campaign_id=$1 AND status='pending'",[campaignId])
      const pendingCount=Number(pending.rows[0]?.count??0)
      if(!pendingCount){await client.query('ROLLBACK');return bad('Aucun destinataire en attente.')}
      const active=await client.query(
        `SELECT id FROM background_jobs WHERE module='whatsapp' AND job_type='whatsapp.campaign.send'
         AND payload->>'campaign_id'=$1 AND status IN ('queued','processing') LIMIT 1`,[String(campaignId)],
      )
      if(active.rowCount){await client.query('ROLLBACK');return bad('Une tâche active existe déjà pour cette campagne.',409)}
      const job=await client.query(
        `INSERT INTO background_jobs (module,job_type,title,payload,created_by,total_items,priority)
         VALUES ('whatsapp','whatsapp.campaign.send',$1,$2::jsonb,$3,$4,1) RETURNING id`,
        ['Envoi WhatsApp — campagne #'+campaignId,JSON.stringify({campaign_id:campaignId}),auth.userId,pendingCount],
      )
      await client.query("UPDATE whatsapp_campaigns SET status='in_progress',updated_at=now() WHERE id=$1",[campaignId])
      await client.query("INSERT INTO activity_logs (user_id,action,description,entity_type,entity_id) VALUES ($1,'send_queued','Envoi WhatsApp mis en file','whatsapp_campaign',$2)",[auth.userId,campaignId])
      await client.query('COMMIT')
      return NextResponse.json({success:true,queued:true,job_id:job.rows[0].id,pending:pendingCount,message:'Campagne ajoutée à la file de traitement.'},{status:202})
    }catch(error){await client.query('ROLLBACK');console.error('[whatsapp/campaigns] enqueue failed:',error);return bad('Impossible de mettre la campagne en file d’attente.',500)}
    finally{client.release()}
  }

  const name=cleanText(body.name,160)
  const message=cleanText(body.message,10000)
  const sourceFile=cleanText(body.source_file,255)
  const recipients=Array.isArray(body.recipients)?body.recipients:[]
  if(!name||!message||body.consent_confirmed!==true)return bad('Nom, message et confirmation du consentement obligatoires.')
  if(!recipients.length||recipients.length>50000)return bad('La campagne doit contenir entre 1 et 50 000 destinataires.')
  const cleanRecipients:{contact_name:string;phone:string}[]=[]
  const seen=new Set<string>()
  for(const item of recipients){
    if(!item||typeof item!=='object')continue
    const row=item as Record<string,unknown>
    const phone=cleanText(row.phone,20).replace(/\D/g,'')
    if(!phone||phone.length<8||phone.length>15||seen.has(phone))continue
    seen.add(phone)
    cleanRecipients.push({contact_name:cleanText(row.name,160),phone})
  }
  if(!cleanRecipients.length)return bad('Aucun numéro valide à enregistrer.')
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const campaign=await client.query(
      `INSERT INTO whatsapp_campaigns (user_id,name,source_file,message,consent_confirmed_at,status,total_recipients)
       VALUES ($1,$2,$3,$4,now(),'draft',$5)
       RETURNING id,name,source_file,message,status,total_recipients,created_at,updated_at`,
      [auth.userId,name,sourceFile,message,cleanRecipients.length],
    )
    const campaignId=Number(campaign.rows[0].id)
    for(let offset=0;offset<cleanRecipients.length;offset+=500){
      const batch=cleanRecipients.slice(offset,offset+500)
      const values:unknown[]=[]
      const placeholders=batch.map((row)=>{
        values.push(campaignId,row.contact_name,row.phone)
        return `($${values.length-2},$${values.length-1},$${values.length},'pending')`
      }).join(',')
      await client.query(`INSERT INTO whatsapp_campaign_recipients (campaign_id,contact_name,phone,status) VALUES ${placeholders}`,values)
    }
    await client.query('COMMIT')
    return NextResponse.json({success:true,campaign:campaign.rows[0]},{status:201})
  }catch(error){await client.query('ROLLBACK');console.error('[whatsapp/campaigns] create failed:',error);return bad('Création de la campagne impossible.',500)}
  finally{client.release()}
}

export async function PATCH(request:NextRequest){
  const origin=sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if(origin)return origin
  const auth=await authorize()
  if('response'in auth)return auth.response
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const campaignId=Number(body.campaign_id)
  if(!Number.isSafeInteger(campaignId)||campaignId<=0)return bad('Identifiant de campagne invalide.')
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const found=await client.query('SELECT * FROM whatsapp_campaigns WHERE id=$1 FOR UPDATE',[campaignId])
    const campaign=found.rows[0]
    if(!campaign||(!auth.isAdmin&&Number(campaign.user_id)!==auth.userId)){await client.query('ROLLBACK');return bad('Campagne introuvable.',404)}
    if(typeof body.message==='string'){
      const message=cleanText(body.message,10000)
      if(!message){await client.query('ROLLBACK');return bad('Le message ne peut pas être vide.')}
      await client.query('UPDATE whatsapp_campaigns SET message=$2,updated_at=now() WHERE id=$1',[campaignId,message])
      await client.query("INSERT INTO activity_logs (user_id,action,description,entity_type,entity_id) VALUES ($1,'message_updated','Message de campagne modifié','whatsapp_campaign',$2)",[auth.userId,campaignId])
      await client.query('COMMIT')
      return NextResponse.json({success:true})
    }
    if(body.recipient_id!==undefined){
      const recipientId=Number(body.recipient_id)
      const status=body.recipient_status
      if(!Number.isSafeInteger(recipientId)||recipientId<=0||!validRecipientStatus(status)){await client.query('ROLLBACK');return bad('Destinataire ou statut invalide.')}
      const existing=await client.query('SELECT id,status FROM whatsapp_campaign_recipients WHERE id=$1 AND campaign_id=$2 FOR UPDATE',[recipientId,campaignId])
      const row=existing.rows[0]
      if(!row){await client.query('ROLLBACK');return bad('Destinataire introuvable.',404)}
      if(['sent','failed','skipped'].includes(row.status)&&row.status!==status){await client.query('ROLLBACK');return bad('Un destinataire déjà traité ne peut pas être réouvert.',409)}
      await client.query('UPDATE whatsapp_campaign_recipients SET status=$2,updated_at=now() WHERE id=$1',[recipientId,status])
      await client.query("INSERT INTO activity_logs (user_id,action,description,entity_type,entity_id) VALUES ($1,'recipient_status',$2,'whatsapp_recipient',$3)",[auth.userId,row.status+' → '+status,recipientId])
      const counts=await client.query(
        `SELECT count(*)::int AS total,count(*) FILTER(WHERE status='sent')::int AS sent,
         count(*) FILTER(WHERE status='failed')::int AS failed,count(*) FILTER(WHERE status='skipped')::int AS skipped,
         count(*) FILTER(WHERE status IN ('pending','opened','processing'))::int AS pending
         FROM whatsapp_campaign_recipients WHERE campaign_id=$1`,[campaignId],
      )
      const value=counts.rows[0]
      const nextStatus=Number(value.pending)===0?'completed':'in_progress'
      await client.query('UPDATE whatsapp_campaigns SET status=$2,updated_at=now() WHERE id=$1',[campaignId,nextStatus])
      await client.query('COMMIT')
      return NextResponse.json({success:true,campaign_status:nextStatus,counts:value})
    }
    const status=body.status
    if(!validCampaignStatus(status)){await client.query('ROLLBACK');return bad('Statut de campagne invalide.')}
    await client.query('UPDATE whatsapp_campaigns SET status=$2,updated_at=now() WHERE id=$1',[campaignId,status])
    await client.query("INSERT INTO activity_logs (user_id,action,description,entity_type,entity_id) VALUES ($1,'campaign_status',$2,'whatsapp_campaign',$3)",[auth.userId,campaign.status+' → '+status,campaignId])
    await client.query('COMMIT')
    return NextResponse.json({success:true,status})
  }catch(error){await client.query('ROLLBACK');console.error('[whatsapp/campaigns] PATCH failed:',error);return bad('Mise à jour de la campagne impossible.',500)}
  finally{client.release()}
}
