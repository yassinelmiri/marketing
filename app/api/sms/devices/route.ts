import { randomBytes } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission, hashToken } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

async function authorize(){
  const user=await getCurrentUser()
  if(!user)return {response:bad('Connexion requise.',401)} as const
  const full=await hasFullWorkspaceAccess(user.role_id)
  if(!full&&!(await hasPermission(user,'sms.access')))return {response:bad('Accès SMS refusé.',403)} as const
  return {user,isAdmin:full} as const
}

export async function GET(){
  const auth=await authorize()
  if('response'in auth)return auth.response
  const rows=await db.query(
    `SELECT id,name,phone_number,app_version,status,capacity_per_minute,last_seen_at,created_at,
            (status='active' AND last_seen_at>now()-interval '2 minutes') AS online
       FROM sms_devices WHERE status<>'revoked' AND ($1::boolean OR user_id=$2)
      ORDER BY created_at DESC LIMIT 200`,
    [auth.isAdmin,auth.user.id],
  )
  return NextResponse.json({devices:rows.rows},{headers:{'Cache-Control':'private, no-store'}})
}

export async function POST(request:NextRequest){
  const origin=sameOriginError(request);if(origin)return origin
  const auth=await authorize();if('response'in auth)return auth.response
  if(!auth.isAdmin)return bad('La gestion des appareils SMS est réservée aux administrateurs.',403)
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  if(body.action!=='pairing-code')return bad('Action inconnue.')
  const code=randomBytes(24).toString('base64url')
  const expiresAt=new Date(Date.now()+10*60*1000)
  await db.query('DELETE FROM sms_pairing_codes WHERE expires_at<now() OR used_at IS NOT NULL')
  await db.query('INSERT INTO sms_pairing_codes(user_id,code_hash,expires_at) VALUES($1,$2,$3)',[auth.user.id,hashToken(code),expiresAt])
  return NextResponse.json({pairingCode:code,expiresAt},{status:201})
}

export async function PATCH(request:NextRequest){
  const origin=sameOriginError(request);if(origin)return origin
  const auth=await authorize();if('response'in auth)return auth.response
  if(!auth.isAdmin)return bad('La gestion des appareils SMS est réservée aux administrateurs.',403)
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=String(body.deviceId??'')
  if(!/^[0-9a-f-]{36}$/i.test(id))return bad('Identifiant appareil invalide.')
  const result=await db.query(
    `UPDATE sms_devices SET status='revoked',revoked_at=now(),token_hash=NULL
      WHERE id=$1 AND ($2::boolean OR user_id=$3) AND status<>'revoked' RETURNING id`,
    [id,auth.isAdmin,auth.user.id],
  )
  if(!result.rowCount)return bad('Appareil introuvable.',404)
  await db.query(`UPDATE sms_campaigns SET status='paused',updated_at=now() WHERE device_id=$1 AND status='sending'`,[id])
  const uncertain=await db.query(
    `UPDATE sms_campaign_recipients r
        SET status='failed',lease_until=NULL,error_message='Device revoked while SMS submission was in progress'
      WHERE r.status='processing'
        AND EXISTS(SELECT 1 FROM sms_campaigns c WHERE c.id=r.campaign_id AND c.device_id=$1)
      RETURNING campaign_id`,[id],
  )
  for(const row of uncertain.rows){
    await db.query(
      `UPDATE sms_campaigns SET failed_count=(SELECT count(*) FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('failed','rejected')),updated_at=now() WHERE id=$1`,
      [row.campaign_id],
    )
  }
  return NextResponse.json({success:true})
}
