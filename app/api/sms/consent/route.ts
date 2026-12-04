import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})
function normalizeE164(value:string){
  const compact=value.trim().replace(/[\\s().-]/g,'')
  const normalized=compact.startsWith('00')?'+'+compact.slice(2):compact
  return /^\\+[1-9]\\d{7,14}$/.test(normalized)?normalized:null
}
export async function GET(request:NextRequest){
  const user=await getCurrentUser()
  if(!user)return bad('Connexion requise.',401)
  const full=await hasFullWorkspaceAccess(user.role_id)
  if(!full&&!(await hasPermission(user,'sms.access')))return bad('Accès SMS refusé.',403)
  if(!full)return bad('La gestion du consentement est réservée aux administrateurs.',403)
  const listId=Number(request.nextUrl.searchParams.get('listId')??0)
  if(!Number.isSafeInteger(listId)||listId<1)return bad('Liste invalide.')
  const list=await db.query(
    `SELECT id FROM listes WHERE id=$1 AND (
      $2::boolean OR created_by=$3 OR EXISTS(
        SELECT 1 FROM campagne_listes cl JOIN campagne_membres cm ON cm.campagne_id=cl.campagne_id
        WHERE cl.liste_id=listes.id AND cm.user_id=$3
      ))`,[listId,full,user.id],
  )
  if(!list.rowCount)return bad('Liste introuvable ou accès refusé.',404)
  const contacts=await db.query(
    `SELECT c.id,c.nom,c.prenom,coalesce(nullif(trim(c.mobile),''),nullif(trim(c.telephone),''),'') AS phone,
            coalesce(sc.status,'missing') AS consent_status,sc.consented_at,sc.source,sc.proof,
            EXISTS(SELECT 1 FROM sms_suppressions s WHERE regexp_replace(trim(s.phone_e164), '[[:space:]().-]', '', 'g') IN (regexp_replace(trim(coalesce(c.mobile,'')), '[[:space:]().-]', '', 'g'),regexp_replace(trim(coalesce(c.telephone,'')), '[[:space:]().-]', '', 'g'))) AS suppressed
       FROM contacts c JOIN liste_contacts lc ON lc.contact_id=c.id
       LEFT JOIN sms_contact_consents sc ON sc.contact_id=c.id
      WHERE lc.liste_id=$1 ORDER BY c.nom,c.prenom,c.id LIMIT 1000`,[listId],
  )
  return NextResponse.json({contacts:contacts.rows},{headers:{'Cache-Control':'private, no-store'}})
}

export async function POST(request:NextRequest){
  const origin=sameOriginError(request);if(origin)return origin
  const user=await getCurrentUser()
  if(!user)return bad('Connexion requise.',401)
  const full=await hasFullWorkspaceAccess(user.role_id)
  if(!full&&!(await hasPermission(user,'sms.access')))return bad('Accès SMS refusé.',403)
  if(!full)return bad('La gestion du consentement est réservée aux administrateurs.',403)
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  const action=String(body.action??'')
  if(typeof body.phone==='string'){
    const phone=normalizeE164(body.phone)
    if(!phone||!['grant','revoke','stop'].includes(action))return bad('Numéro international ou action invalide.')
    const source=typeof body.source==='string'?body.source.trim().slice(0,160):''
    const proof=typeof body.proof==='string'?body.proof.trim().slice(0,2000):''
    if((action==='grant'||action==='stop')&&(!source||!proof))return bad('La source et la preuve du consentement ou du STOP sont obligatoires.')
    const client=await db.connect()
    try{
      await client.query('BEGIN')
      if(action==='grant'){
        await client.query(
          `INSERT INTO sms_phone_consents(phone_e164,status,consented_at,source,proof,wording_version,revoked_at,updated_by,updated_at)
           VALUES($1,'granted',now(),$2,$3,$4,NULL,$5,now())
           ON CONFLICT(phone_e164) DO UPDATE SET status='granted',consented_at=now(),source=EXCLUDED.source,
             proof=EXCLUDED.proof,wording_version=EXCLUDED.wording_version,revoked_at=NULL,updated_by=EXCLUDED.updated_by,updated_at=now()`,
          [phone,source,proof,typeof body.wordingVersion==='string'?body.wordingVersion.slice(0,80):'',user.id],
        )
        await client.query(
          `INSERT INTO sms_phone_consent_events(phone_e164,event_type,source,proof,created_by)
           VALUES($1,'consent_granted',$2,$3,$4)`,[phone,source,proof,user.id],
        )
      }else{
        const eventType=action==='stop'?'stop_received':'consent_revoked'
        const reason=action==='stop'?'STOP':'unsubscribe'
        await client.query(
          `INSERT INTO sms_phone_consents(phone_e164,status,source,proof,revoked_at,updated_by,updated_at)
           VALUES($1,'revoked',$2,$3,now(),$4,now())
           ON CONFLICT(phone_e164) DO UPDATE SET status='revoked',revoked_at=now(),source=EXCLUDED.source,
             proof=EXCLUDED.proof,updated_by=EXCLUDED.updated_by,updated_at=now()`,
          [phone,source||'manual',proof,user.id],
        )
        await client.query(
          `INSERT INTO sms_phone_consent_events(phone_e164,event_type,source,proof,created_by)
           VALUES($1,$2,$3,$4,$5)`,[phone,eventType,source||'manual',proof,user.id],
        )
        await client.query(
          `INSERT INTO sms_suppressions(phone_e164,reason,source) VALUES($1,$2,$3)
           ON CONFLICT(phone_e164) DO UPDATE SET reason=EXCLUDED.reason,source=EXCLUDED.source,created_at=now()`,
          [phone,reason,source||'manual'],
        )
      }
      await client.query('COMMIT')
      return NextResponse.json({success:true,status:action==='grant'?'granted':'revoked',phone})
    }catch(error){await client.query('ROLLBACK');console.error('[sms/phone-consent]',error);return bad('Impossible de mettre à jour le consentement du numéro.',500)}
    finally{client.release()}
  }
  const contactId=Number(body.contactId)
  if(!Number.isSafeInteger(contactId)||contactId<1||!['grant','revoke','stop'].includes(action))return bad('Contact ou action invalide.')
  const source=typeof body.source==='string'?body.source.trim().slice(0,160):''
  const proof=typeof body.proof==='string'?body.proof.trim().slice(0,2000):''
  if((action==='grant'||action==='stop')&&(!source||!proof))return bad('La source et la preuve du consentement ou du STOP sont obligatoires.')
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const contact=await client.query(
      `SELECT id,mobile,telephone FROM contacts WHERE id=$1 AND (
        $2::boolean OR created_by=$3 OR EXISTS(
          SELECT 1 FROM liste_contacts lc JOIN campagne_listes cl ON cl.liste_id=lc.liste_id
          JOIN campagne_membres cm ON cm.campagne_id=cl.campagne_id
          WHERE lc.contact_id=contacts.id AND cm.user_id=$3
        )) FOR UPDATE`,[contactId,full,user.id],
    )
    if(!contact.rowCount){await client.query('ROLLBACK');return bad('Contact introuvable ou accès refusé.',404)}
    const phoneCandidates=[contact.rows[0].mobile,contact.rows[0].telephone].map(value=>String(value||'').trim().replace(/[\s().-]/g,'')).map(value=>value.startsWith('00')?'+'+value.slice(2):value)
    const phones=[...new Set(phoneCandidates.filter(value=>/^\+[1-9]\d{7,14}$/.test(value)))]
    if(action==='grant'){
      await client.query(
        `INSERT INTO sms_contact_consents(contact_id,status,consented_at,source,proof,wording_version,revoked_at,updated_by,updated_at)
         VALUES($1,'granted',now(),$2,$3,$4,NULL,$5,now())
         ON CONFLICT(contact_id) DO UPDATE SET status='granted',consented_at=now(),source=EXCLUDED.source,
           proof=EXCLUDED.proof,wording_version=EXCLUDED.wording_version,revoked_at=NULL,updated_by=EXCLUDED.updated_by,updated_at=now()`,
        [contactId,source,proof,typeof body.wordingVersion==='string'?body.wordingVersion.slice(0,80):'',user.id],
      )
      await client.query(`INSERT INTO sms_consent_events(contact_id,event_type,source,proof,created_by) VALUES($1,'consent_granted',$2,$3,$4)`,[contactId,source,proof,user.id])
    }else{
      await client.query(
        `INSERT INTO sms_contact_consents(contact_id,status,source,proof,revoked_at,updated_by,updated_at)
         VALUES($1,'revoked',$2,$3,now(),$4,now())
         ON CONFLICT(contact_id) DO UPDATE SET status='revoked',revoked_at=now(),source=EXCLUDED.source,
           proof=EXCLUDED.proof,updated_by=EXCLUDED.updated_by,updated_at=now()`,
        [contactId,source||'manual',proof,user.id],
      )
      await client.query(`INSERT INTO sms_consent_events(contact_id,event_type,source,proof,details,created_by) VALUES($1,$2,$3,$4,$5,$6)`,
        [contactId,action==='stop'?'stop_received':'consent_revoked',source||'manual',proof,action==='stop'?'STOP received':'Consent revoked',user.id])
      for(const phone of phones)await client.query(
        `INSERT INTO sms_suppressions(phone_e164,reason,source) VALUES($1,$2,$3)
         ON CONFLICT(phone_e164) DO UPDATE SET reason=EXCLUDED.reason,source=EXCLUDED.source,created_at=now()`,
        [phone,action==='stop'?'STOP':'unsubscribe',source||'manual'],
      )
    }
    await client.query('COMMIT')
    return NextResponse.json({success:true,status:action==='grant'?'granted':'revoked'})
  }catch(error){await client.query('ROLLBACK');console.error('[sms/consent]',error);return bad('Impossible de mettre à jour le consentement.',500)}
  finally{client.release()}
}
