import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})
async function authorize(){
 const user=await getCurrentUser(); if(!user)return {response:bad('Connexion requise.',401)} as const
 const full=await hasFullWorkspaceAccess(user.role_id)
 if(!full&&!(await hasPermission(user,'sms.access')))return {response:bad('Accès SMS refusé.',403)} as const
 if(!full)return {response:bad('La gestion des autorisations SMS est réservée aux administrateurs.',403)} as const
 return {user} as const
}
export async function GET(){
 const auth=await authorize(); if('response' in auth)return auth.response
 const result=await db.query(`SELECT p.phone_e164,p.status,o.reason,p.updated_at,o.created_at FROM sms_permissions p LEFT JOIN sms_opt_outs o ON o.phone_e164=p.phone_e164 ORDER BY CASE p.status WHEN 'PENDING' THEN 0 WHEN 'OPTED_OUT' THEN 1 ELSE 2 END,p.updated_at DESC LIMIT 2000`)
 return NextResponse.json({permissions:result.rows},{headers:{'Cache-Control':'private, no-store'}})
}
export async function POST(request:NextRequest){
 const origin=sameOriginError(request); if(origin)return origin
 const auth=await authorize(); if('response' in auth)return auth.response
 let body:Record<string,unknown>; try{body=await request.json()}catch{return bad('Requête invalide.')}
 const raw=typeof body.phone==='string'?body.phone.trim().replace(/[\\s().-]/g,''):''
 const phone=raw.startsWith('00')?'+'+raw.slice(2):raw
 if(!/^\\+[1-9]\\d{7,14}$/.test(phone))return bad('Numéro international invalide.')
 const requestedStatus=String(body.status??'');
 const action=requestedStatus?requestedStatus:(String(body.action??'')==='grant'?'ALLOWED':'PENDING');
 if(!['PENDING','ALLOWED','OPTED_OUT'].includes(action))return bad('Statut invalide.')
 const client=await db.connect()
 try{
  await client.query('BEGIN')
  const blocked=await client.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM sms_opt_outs WHERE phone_e164=$1) OR EXISTS(SELECT 1 FROM sms_suppressions WHERE phone_e164=$1) LIMIT 1`,[phone])
  if(action==='ALLOWED'){
   if(blocked.rowCount)throw new Error('Ce numéro est marqué STOP/désinscrit. Une nouvelle autorisation explicite doit être vérifiée avant toute réactivation.')
   await client.query(`INSERT INTO sms_permissions(phone_e164,status,updated_by,updated_at) VALUES($1,'ALLOWED',$2,now()) ON CONFLICT(phone_e164) DO UPDATE SET status='ALLOWED',updated_by=EXCLUDED.updated_by,updated_at=now()`,[phone,auth.user.id])
   await client.query(`INSERT INTO sms_phone_consent_events(phone_e164,event_type,source,proof,created_by) VALUES($1,'consent_granted','admin_review','',$2)`,[phone,auth.user.id])
  }else if(action==='OPTED_OUT'){
   await client.query(`INSERT INTO sms_opt_outs(phone_e164,reason) VALUES($1,'admin_review') ON CONFLICT(phone_e164) DO NOTHING`,[phone])
   await client.query(`INSERT INTO sms_permissions(phone_e164,status,updated_by,updated_at) VALUES($1,'OPTED_OUT',$2,now()) ON CONFLICT(phone_e164) DO UPDATE SET status='OPTED_OUT',updated_by=EXCLUDED.updated_by,updated_at=now()`,[phone,auth.user.id])
  }else{
   // A PENDING review never deletes an existing STOP/suppression record.
   await client.query(`INSERT INTO sms_permissions(phone_e164,status,updated_by,updated_at) VALUES($1,'PENDING',$2,now()) ON CONFLICT(phone_e164) DO UPDATE SET status='PENDING',updated_by=EXCLUDED.updated_by,updated_at=now()`,[phone,auth.user.id])
  }
  await client.query('COMMIT'); return NextResponse.json({success:true,status:action})
 }catch(error){
  await client.query('ROLLBACK'); const message=error instanceof Error?error.message:''
  if(message.startsWith('Ce numéro est marqué STOP'))return bad(message,409)
  console.error('[sms/permissions]',error); return bad('Impossible de mettre à jour cette autorisation.',500)
 }finally{client.release()}
}
