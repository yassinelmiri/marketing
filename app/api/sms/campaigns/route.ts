import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})
async function authorize(){
  const user=await getCurrentUser()
  if(!user)return {response:bad('Connexion requise.',401)} as const
  const full=await hasFullWorkspaceAccess(user.role_id)
  if(!full&&!(await hasPermission(user,'sms.access')))return {response:bad('Accès SMS refusé.',403)} as const
  const canReadAllLists = await hasPermission(user,'listes.read')
  return {user,isAdmin:full,canReadAllLists} as const
}
export async function GET(){
  const auth=await authorize();if('response'in auth)return auth.response
  const result=await db.query(
    `SELECT c.id,c.name,c.message,c.status,c.total_count,c.sent_count,c.failed_count,c.created_at,c.updated_at,
            d.name AS device_name,d.status AS device_status,
            (SELECT count(*)::int FROM sms_campaign_recipients r WHERE r.campaign_id=c.id AND r.status IN ('pending','processing')) AS pending_count
       FROM sms_campaigns c JOIN sms_devices d ON d.id=c.device_id
      WHERE ($1::boolean OR c.user_id=$2)
      ORDER BY c.updated_at DESC LIMIT 200`,[auth.isAdmin,auth.user.id],
  )
  return NextResponse.json({campaigns:result.rows},{headers:{'Cache-Control':'private, no-store'}})
}
export async function POST(request:NextRequest){
  const origin=sameOriginError(request);if(origin)return origin
  const auth=await authorize();if('response'in auth)return auth.response
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  const name=typeof body.name==='string'?body.name.trim().slice(0,160):''
  const message=typeof body.message==='string'?body.message.trim().slice(0,1000):''
  const listId=Number(body.listId),deviceId=String(body.deviceId??'')
  if((auth.isAdmin&&(!name||!/^[0-9a-f-]{36}$/i.test(deviceId)))||!message||!Number.isSafeInteger(listId)||listId<1)return bad('Message et liste obligatoires. L’administrateur doit aussi renseigner le nom et le téléphone.')
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const device=auth.isAdmin
      ? await client.query(`SELECT id FROM sms_devices WHERE id=$1 AND user_id=$2 AND status='active' AND token_expires_at>now()`,[deviceId,auth.user.id])
      : await client.query(
          `SELECT d.id FROM sms_devices d
             JOIN user_profiles owner ON owner.id=d.user_id
             LEFT JOIN roles role ON role.id=owner.role_id
            WHERE d.status='active' AND d.token_expires_at>now()
              AND (owner.role_id=1 OR lower(trim(coalesce(role.nom,''))) IN ('manager','gestionnaire'))
            ORDER BY d.last_seen_at DESC NULLS LAST,d.created_at DESC LIMIT 1`,
        )
    if(!device.rowCount)throw new Error('Aucun téléphone Android actif associé par un administrateur.')
    const sharedDeviceId=String(device.rows[0].id)
    const list=await client.query(
      `SELECT l.id FROM listes l WHERE l.id=$1 AND (
        $2::boolean OR l.created_by=$3 OR EXISTS(
          SELECT 1
            FROM campagne_listes cl
            JOIN campagnes c ON c.id=cl.campagne_id
            LEFT JOIN campagne_membres cm ON cm.campagne_id=c.id AND cm.user_id=$3
           WHERE cl.liste_id=l.id AND (c.user_id=$3 OR cm.user_id=$3)
        ))`,[listId,auth.isAdmin||auth.canReadAllLists,auth.user.id],
    )
    if(!list.rowCount)throw new Error('Liste introuvable ou accès refusé.')
    const campaign=await client.query(
      `INSERT INTO sms_campaigns(user_id,device_id,name,message,status,started_at)
       VALUES($1,$2,$3,$4,$5,CASE WHEN $5='sending' THEN now() ELSE NULL END) RETURNING id`,[auth.user.id,sharedDeviceId,name||`Envoi SMS ${new Date().toISOString()}`,message,auth.isAdmin?'draft':'sending'],
    )
    const inserted=await client.query(
      `INSERT INTO sms_campaign_recipients(campaign_id,contact_id,phone_e164)
       SELECT $1,c.id,chosen.phone_e164
       FROM contacts c
       JOIN liste_contacts lc ON lc.contact_id=c.id
       JOIN LATERAL (
         SELECT regexp_replace(trim(candidate.phone), '[[:space:]().-]', '', 'g') AS phone_e164
         FROM (VALUES (c.mobile,1),(c.telephone,2)) AS candidate(phone,priority)
         WHERE trim(coalesce(candidate.phone,''))<>''
           AND regexp_replace(trim(candidate.phone), '[[:space:]().-]', '', 'g') ~ '^\\+[1-9][0-9]{7,14}
    if(!inserted.rowCount)throw new Error('Aucun destinataire avec numéro E.164 et consentement SMS actif.')
    const skipped=await client.query(
      `SELECT count(*)::int AS count FROM contacts c JOIN liste_contacts lc ON lc.contact_id=c.id
        WHERE lc.liste_id=$1 AND NOT EXISTS(
          SELECT 1 FROM sms_contact_consents sc WHERE sc.contact_id=c.id AND sc.status='granted'
            AND sc.consented_at IS NOT NULL AND sc.revoked_at IS NULL
        )`,[listId],
    )
    await client.query('UPDATE sms_campaigns SET total_count=$2,updated_at=now() WHERE id=$1',[campaign.rows[0].id,inserted.rowCount??0])
    await client.query('COMMIT')
    return NextResponse.json({success:true,campaignId:Number(campaign.rows[0].id),status:auth.isAdmin?'draft':'sending',eligible:inserted.rowCount??0,excludedWithoutConsent:Number(skipped.rows[0]?.count??0)},{status:201})
  }catch(error){await client.query('ROLLBACK');const message=error instanceof Error?error.message:'';const safe=['Aucun téléphone Android actif associé par un administrateur.','Liste introuvable ou accès refusé.','Aucun destinataire avec numéro E.164 et consentement SMS actif.'];console.error('[sms/campaigns] create failed:',error);return bad(safe.includes(message)?message:'Création de la campagne impossible.',safe.includes(message)?400:500)}
  finally{client.release()}
}
export async function PATCH(request:NextRequest){
  const origin=sameOriginError(request);if(origin)return origin
  const auth=await authorize();if('response'in auth)return auth.response
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=Number(body.id),action=String(body.action??'')
  if(!Number.isSafeInteger(id)||id<1||!['start','pause','resume','stop'].includes(action))return bad('Action ou identifiant invalide.')
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const found=await client.query('SELECT * FROM sms_campaigns WHERE id=$1 AND ($2::boolean OR user_id=$3) FOR UPDATE',[id,auth.isAdmin,auth.user.id])
    const campaign=found.rows[0]
    if(!campaign){await client.query('ROLLBACK');return bad('Campagne introuvable.',404)}
    if(action==='start'){
      if(!['draft','paused','queued'].includes(campaign.status)){await client.query('ROLLBACK');return bad('Cette campagne ne peut pas démarrer.',409)}
      const device=await client.query(`SELECT id FROM sms_devices WHERE id=$1 AND status='active' AND token_expires_at>now()`,[campaign.device_id])
      if(!device.rowCount){await client.query('ROLLBACK');return bad('L’appareil est déconnecté ou révoqué.',409)}
      const pending=await client.query(`SELECT count(*)::int AS n FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('pending','processing')`,[id])
      if(Number(pending.rows[0]?.n??0)===0){await client.query('ROLLBACK');return bad('Aucun SMS éligible à envoyer.',409)}
      await client.query(`UPDATE sms_campaigns SET status='sending',started_at=coalesce(started_at,now()),finished_at=NULL,updated_at=now() WHERE id=$1`,[id])
    }else if(action==='pause'){
      if(campaign.status!=='sending'){await client.query('ROLLBACK');return bad('La campagne n’est pas en cours.',409)}
      await client.query(`UPDATE sms_campaigns SET status='paused',updated_at=now() WHERE id=$1`,[id])
    }else if(action==='resume'){
      if(campaign.status!=='paused'){await client.query('ROLLBACK');return bad('La campagne n’est pas en pause.',409)}
      await client.query(`UPDATE sms_campaigns SET status='sending',updated_at=now() WHERE id=$1`,[id])
    }else{
      if(['completed','stopped'].includes(campaign.status)){await client.query('ROLLBACK');return bad('La campagne est déjà terminée.',409)}
      await client.query(`UPDATE sms_campaigns SET status='stopped',finished_at=now(),updated_at=now() WHERE id=$1`,[id])
      await client.query(`UPDATE sms_campaign_recipients SET status='rejected',lease_until=NULL,error_message='Campaign stopped' WHERE campaign_id=$1 AND status IN ('pending','processing')`,[id])
      await client.query(`UPDATE sms_campaigns SET failed_count=(SELECT count(*) FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('failed','rejected')),updated_at=now() WHERE id=$1`,[id])
    }
    await client.query('COMMIT')
    return NextResponse.json({success:true,status:action==='start'||action==='resume'?'sending':action==='pause'?'paused':'stopped'})
  }catch(error){await client.query('ROLLBACK');console.error('[sms/campaigns PATCH]',error);return bad('Impossible de modifier la campagne.',500)}
  finally{client.release()}
}

         ORDER BY candidate.priority
         LIMIT 1
       ) chosen ON TRUE
       JOIN sms_contact_consents sc ON sc.contact_id=c.id AND sc.status='granted'
          AND sc.consented_at IS NOT NULL AND sc.revoked_at IS NULL
       WHERE lc.liste_id=$2
         AND NOT EXISTS(
           SELECT 1 FROM sms_suppressions s
           WHERE regexp_replace(trim(coalesce(s.phone_e164,'')), '[[:space:]().-]', '', 'g')=chosen.phone_e164
         )
       ON CONFLICT(campaign_id,contact_id) DO NOTHING RETURNING id`,
      [campaign.rows[0].id,listId],
    )
    if(!inserted.rowCount)throw new Error('Aucun destinataire avec numéro E.164 et consentement SMS actif.')
    const skipped=await client.query(
      `SELECT count(*)::int AS count FROM contacts c JOIN liste_contacts lc ON lc.contact_id=c.id
        WHERE lc.liste_id=$1 AND NOT EXISTS(
          SELECT 1 FROM sms_contact_consents sc WHERE sc.contact_id=c.id AND sc.status='granted'
            AND sc.consented_at IS NOT NULL AND sc.revoked_at IS NULL
        )`,[listId],
    )
    await client.query('UPDATE sms_campaigns SET total_count=$2,updated_at=now() WHERE id=$1',[campaign.rows[0].id,inserted.rowCount??0])
    await client.query('COMMIT')
    return NextResponse.json({success:true,campaignId:Number(campaign.rows[0].id),status:auth.isAdmin?'draft':'sending',eligible:inserted.rowCount??0,excludedWithoutConsent:Number(skipped.rows[0]?.count??0)},{status:201})
  }catch(error){await client.query('ROLLBACK');const message=error instanceof Error?error.message:'';const safe=['Aucun téléphone Android actif associé par un administrateur.','Liste introuvable ou accès refusé.','Aucun destinataire avec numéro E.164 et consentement SMS actif.'];console.error('[sms/campaigns] create failed:',error);return bad(safe.includes(message)?message:'Création de la campagne impossible.',safe.includes(message)?400:500)}
  finally{client.release()}
}
export async function PATCH(request:NextRequest){
  const origin=sameOriginError(request);if(origin)return origin
  const auth=await authorize();if('response'in auth)return auth.response
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=Number(body.id),action=String(body.action??'')
  if(!Number.isSafeInteger(id)||id<1||!['start','pause','resume','stop'].includes(action))return bad('Action ou identifiant invalide.')
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const found=await client.query('SELECT * FROM sms_campaigns WHERE id=$1 AND ($2::boolean OR user_id=$3) FOR UPDATE',[id,auth.isAdmin,auth.user.id])
    const campaign=found.rows[0]
    if(!campaign){await client.query('ROLLBACK');return bad('Campagne introuvable.',404)}
    if(action==='start'){
      if(!['draft','paused','queued'].includes(campaign.status)){await client.query('ROLLBACK');return bad('Cette campagne ne peut pas démarrer.',409)}
      const device=await client.query(`SELECT id FROM sms_devices WHERE id=$1 AND status='active' AND token_expires_at>now()`,[campaign.device_id])
      if(!device.rowCount){await client.query('ROLLBACK');return bad('L’appareil est déconnecté ou révoqué.',409)}
      const pending=await client.query(`SELECT count(*)::int AS n FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('pending','processing')`,[id])
      if(Number(pending.rows[0]?.n??0)===0){await client.query('ROLLBACK');return bad('Aucun SMS éligible à envoyer.',409)}
      await client.query(`UPDATE sms_campaigns SET status='sending',started_at=coalesce(started_at,now()),finished_at=NULL,updated_at=now() WHERE id=$1`,[id])
    }else if(action==='pause'){
      if(campaign.status!=='sending'){await client.query('ROLLBACK');return bad('La campagne n’est pas en cours.',409)}
      await client.query(`UPDATE sms_campaigns SET status='paused',updated_at=now() WHERE id=$1`,[id])
    }else if(action==='resume'){
      if(campaign.status!=='paused'){await client.query('ROLLBACK');return bad('La campagne n’est pas en pause.',409)}
      await client.query(`UPDATE sms_campaigns SET status='sending',updated_at=now() WHERE id=$1`,[id])
    }else{
      if(['completed','stopped'].includes(campaign.status)){await client.query('ROLLBACK');return bad('La campagne est déjà terminée.',409)}
      await client.query(`UPDATE sms_campaigns SET status='stopped',finished_at=now(),updated_at=now() WHERE id=$1`,[id])
      await client.query(`UPDATE sms_campaign_recipients SET status='rejected',lease_until=NULL,error_message='Campaign stopped' WHERE campaign_id=$1 AND status IN ('pending','processing')`,[id])
      await client.query(`UPDATE sms_campaigns SET failed_count=(SELECT count(*) FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('failed','rejected')),updated_at=now() WHERE id=$1`,[id])
    }
    await client.query('COMMIT')
    return NextResponse.json({success:true,status:action==='start'||action==='resume'?'sending':action==='pause'?'paused':'stopped'})
  }catch(error){await client.query('ROLLBACK');console.error('[sms/campaigns PATCH]',error);return bad('Impossible de modifier la campagne.',500)}
  finally{client.release()}
}
