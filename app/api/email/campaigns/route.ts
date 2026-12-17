import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { sameOriginError } from '@/lib/api/request-security'
import { authorizeEmailAccess } from '@/lib/api/email-auth'
import { getEmailCampaignSettings, normalizePositiveIds } from '@/lib/email/campaign-settings'
import { normalizeUniqueRecipients } from '@/lib/email/recipient-utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

export async function POST(request:NextRequest) {
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await authorizeEmailAccess()
  if('response'in auth)return auth.response
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  try {
    const smtpIds=normalizePositiveIds(Array.isArray(body.smtp_account_ids)?body.smtp_account_ids:[body.smtp_account_id])
    const listeIds=normalizePositiveIds(Array.isArray(body.liste_ids)?body.liste_ids:[body.liste_id])
    const {subject,message,replyTo,batchSize,batchDelay,scheduledAt}=getEmailCampaignSettings(body)
    const templateId=body.template_id?Number(body.template_id):null
    if(!smtpIds.length||!listeIds.length||!subject||!message||Number.isNaN(scheduledAt.getTime()))return bad('Vérifiez l’expéditeur, les listes, l’objet, le contenu et la date de lancement.')
    if(scheduledAt.getTime()<Date.now()-60000)return bad('La date de lancement doit être dans le futur ou maintenant.')
    const [smtpResult,listResult,excludedResult,recipientResult]=await Promise.all([
      db.query('SELECT id,name,email,from_name,is_active FROM smtp_accounts WHERE id=ANY($1::bigint[]) AND is_active=true', [smtpIds]),
      db.query('SELECT id,nom FROM listes WHERE id=ANY($1::bigint[]) AND ($2::boolean OR created_by=$3)',[listeIds,auth.isAdmin,auth.profile.id]),
      db.query('SELECT lower(email) AS email FROM email_unsubscribes'),
      db.query(
        `SELECT DISTINCT lower(trim(c.email)) AS email
           FROM contacts c JOIN liste_contacts lc ON lc.contact_id=c.id
          WHERE lc.liste_id=ANY($1::bigint[]) AND c.email IS NOT NULL AND trim(c.email)<>''`,
        [listeIds],
      ),
    ])
    if(smtpResult.rows.length!==smtpIds.length)return bad('Un ou plusieurs comptes expéditeurs sont introuvables ou désactivés.',404)
    if(listResult.rows.length!==listeIds.length)return bad('Une ou plusieurs listes sont introuvables.',404)
    const smtpById=new Map(smtpResult.rows.map((row)=>[Number(row.id),row]))
    const primary=smtpIds.map((id)=>smtpById.get(id)).find(Boolean)
    if(!primary)return bad('Compte expéditeur introuvable.',404)
    const excluded=new Set(excludedResult.rows.map((row)=>String(row.email).toLowerCase()))
    const recipients=normalizeUniqueRecipients(recipientResult.rows.map((row)=>row.email)).filter((email)=>!excluded.has(email))
    if(!recipients.length)return bad('Aucun destinataire valide après exclusion des désabonnements.')
    if(recipients.length>100000)return bad('Cette campagne dépasse la limite de 100 000 destinataires. Divisez les listes en plusieurs campagnes.',413)
    if(templateId!==null&&(!Number.isSafeInteger(templateId)||templateId<1))return bad('Template invalide.')
    const status=scheduledAt.getTime()>Date.now()?'scheduled':'pending'
    const senderName=primary.from_name||primary.name
    const createdByName=[auth.profile.prenom,auth.profile.nom].filter(Boolean).join(' ')||auth.profile.email
    const client=await db.connect()
    try{
      await client.query('BEGIN')
      if(templateId!==null){
        const template=await client.query('SELECT id FROM email_templates WHERE id=$1',[templateId])
        if(!template.rowCount)throw new Error('Template introuvable.')
      }
      const campaign=await client.query(
        `INSERT INTO email_campaigns
         (smtp_account_id,smtp_account_ids,liste_id,liste_ids,created_by,created_by_name,sender_email,sender_name,liste_nom,
          subject,message,reply_to,template_id,tracking_opens,tracking_clicks,unsubscribe_enabled,batch_size,batch_delay_seconds,
          recipients,total_recipients,sent_count,failed_count,failed_recipients,recipient_offset,scheduled_at,next_batch_at,status,
          started_at,worker_locked_at,updated_at)
         VALUES ($1,$2::jsonb,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,$20,0,0,'[]'::jsonb,0,$21,$21,$22,NULL,NULL,now())
         RETURNING id,status,subject,total_recipients,scheduled_at`,
        [primary.id,JSON.stringify(smtpIds),listeIds[0],JSON.stringify(listeIds),auth.profile.id,createdByName,primary.email,senderName,
         listResult.rows.map((row)=>row.nom).join(', '),subject,message,replyTo||null,templateId,body.tracking_opens!==false,
         body.tracking_clicks!==false,body.unsubscribe_enabled!==false,batchSize,batchDelay,JSON.stringify(recipients),recipients.length,scheduledAt.toISOString(),status],
      )
      const campaignId=campaign.rows[0].id
      for(let offset=0;offset<recipients.length;offset+=500){
        const batch=recipients.slice(offset,offset+500)
        const values:unknown[]=[]
        const placeholders=batch.map((email)=>{
          values.push(campaignId,email,'pending')
          return `($${values.length-2},$${values.length-1},$${values.length})`
        }).join(',')
        await client.query(`INSERT INTO email_campaign_recipients (campaign_id,email,status) VALUES ${placeholders}`,values)
      }
      await client.query('COMMIT')
      return NextResponse.json({success:true,campaign:campaign.rows[0],message:status==='scheduled'?'Campagne planifiée.':'Campagne ajoutée à la file d’envoi.'},{status:201})
    }catch(error){await client.query('ROLLBACK');throw error}
    finally{client.release()}
  }catch(error){
    console.error('[email/campaigns] create failed:',error)
    return bad(error instanceof Error?error.message:'Impossible de préparer cette campagne.',500)
  }
}

export async function PATCH(request:NextRequest) {
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await authorizeEmailAccess()
  if('response'in auth)return auth.response
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=Number(body.id)
  const action=String(body.action??'')
  if(!Number.isSafeInteger(id)||id<1||!['pause','resume','edit'].includes(action))return bad('Action ou identifiant invalide.')
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const found=await client.query('SELECT id,created_by,status,sent_count,worker_locked_at FROM email_campaigns WHERE id=$1 FOR UPDATE',[id])
    const campaign=found.rows[0]
    if(!campaign){await client.query('ROLLBACK');return bad('Campagne introuvable.',404)}
    if(!auth.isAdmin&&Number(campaign.created_by)!==Number(auth.profile.id)){await client.query('ROLLBACK');return bad('Vous ne pouvez pas modifier cette campagne.',403)}
    if(action==='edit'){
      if(!['pending','scheduled','paused'].includes(campaign.status)||Number(campaign.sent_count)>0||campaign.worker_locked_at){await client.query('ROLLBACK');return bad('Modification impossible : la campagne a déjà commencé.',409)}
      const {subject,message,replyTo,batchSize,batchDelay,scheduledAt}=getEmailCampaignSettings(body)
      if(!subject||!message||Number.isNaN(scheduledAt.getTime())||scheduledAt.getTime()<Date.now()-60000){await client.query('ROLLBACK');return bad('Vérifiez l’objet, le contenu et la date de lancement.')}
      const status=scheduledAt.getTime()>Date.now()?'scheduled':'pending'
      await client.query(
        `UPDATE email_campaigns SET subject=$2,message=$3,reply_to=$4,batch_size=$5,batch_delay_seconds=$6,
         scheduled_at=$7,next_batch_at=$7,status=$8,updated_at=now() WHERE id=$1`,
        [id,subject,message,replyTo||null,batchSize,batchDelay,scheduledAt.toISOString(),status],
      )
      await client.query('COMMIT')
      return NextResponse.json({success:true,message:'Campagne modifiée.'})
    }
    if(action==='pause'){
      if(!['pending','scheduled','sending'].includes(campaign.status)){await client.query('ROLLBACK');return bad('Cette campagne ne peut pas être mise en pause.',409)}
      await client.query("UPDATE email_campaigns SET status='paused',next_batch_at=NULL,updated_at=now() WHERE id=$1",[id])
      await client.query('COMMIT')
      return NextResponse.json({success:true,status:'paused'})
    }
    if(campaign.status!=='paused'){await client.query('ROLLBACK');return bad('Cette campagne n’est pas en pause.',409)}
    await client.query("UPDATE email_campaigns SET status='pending',next_batch_at=now(),updated_at=now() WHERE id=$1",[id])
    await client.query('COMMIT')
    return NextResponse.json({success:true,status:'pending'})
  }catch(error){
    await client.query('ROLLBACK')
    console.error('[email/campaigns] PATCH failed:',error)
    return bad('Impossible de modifier cette campagne.',500)
  }finally{client.release()}
}

export async function DELETE(request:NextRequest) {
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await authorizeEmailAccess()
  if('response'in auth)return auth.response
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=Number(body.id)
  if(!Number.isSafeInteger(id)||id<1)return bad('Identifiant invalide.')
  const found=await db.query('SELECT id,created_by,status,worker_locked_at FROM email_campaigns WHERE id=$1',[id])
  const campaign=found.rows[0]
  if(!campaign)return bad('Campagne introuvable.',404)
  if(!auth.isAdmin&&Number(campaign.created_by)!==Number(auth.profile.id))return bad('Vous ne pouvez pas supprimer cette campagne.',403)
  if(campaign.status==='sending'||campaign.worker_locked_at)return bad('Mettez la campagne en pause et attendez la fin du traitement avant de la supprimer.',409)
  await db.query('DELETE FROM email_campaigns WHERE id=$1',[id])
  return NextResponse.json({success:true,message:'Campagne supprimée.'})
}
