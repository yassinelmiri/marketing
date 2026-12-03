import { randomBytes } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { hashToken } from '@/lib/auth'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

export async function POST(request:NextRequest){
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  const code=typeof body.pairingCode==='string'?body.pairingCode.trim():''
  const name=typeof body.deviceName==='string'?body.deviceName.trim().slice(0,120):'Android device'
  const appVersion=typeof body.appVersion==='string'?body.appVersion.slice(0,40):null
  if(code.length<24||code.length>128)return bad('Code de jumelage invalide.')
  const client=await db.connect()
  const accessToken=randomBytes(48).toString('base64url')
  const expiresAt=new Date(Date.now()+90*24*60*60*1000)
  try{
    await client.query('BEGIN')
    const pairing=await client.query(
      `SELECT id,user_id FROM sms_pairing_codes
        WHERE code_hash=$1 AND used_at IS NULL AND expires_at>now()
        FOR UPDATE`,[hashToken(code)],
    )
    if(!pairing.rowCount){await client.query('ROLLBACK');return bad('Code invalide, expiré ou déjà utilisé.',401)}
    const userId=pairing.rows[0].user_id
    const device=await client.query(
      `INSERT INTO sms_devices(user_id,name,app_version,token_hash,token_expires_at,status,last_seen_at)
       VALUES($1,$2,$3,$4,$5,'active',now()) RETURNING id`,
      [userId,name||'Android device',appVersion,hashToken(accessToken),expiresAt],
    )
    await client.query('UPDATE sms_pairing_codes SET used_at=now() WHERE id=$1',[pairing.rows[0].id])
    await client.query('COMMIT')
    return NextResponse.json({deviceId:device.rows[0].id,accessToken,expiresAt:expiresAt.toISOString()},{status:201})
  }catch(error){await client.query('ROLLBACK');console.error('[sms/pair]',error);return bad('Impossible d’associer cet appareil.',500)}
  finally{client.release()}
}
