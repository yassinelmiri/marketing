import { NextResponse, type NextRequest } from 'next/server'
import { createDecipheriv, createCipheriv, randomBytes } from 'node:crypto'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime='nodejs'
export const dynamic='force-dynamic'

function encryptSecret(secret:string){
  const rawKey=process.env.PROSPECTION_CONFIG_ENCRYPTION_KEY
  if(!rawKey)throw new Error('La variable PROSPECTION_CONFIG_ENCRYPTION_KEY est absente.')
  const key=Buffer.from(rawKey,'base64')
  if(key.length!==32)throw new Error('PROSPECTION_CONFIG_ENCRYPTION_KEY doit être une clé base64 de 32 octets.')
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  const encrypted=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()])
  return [iv.toString('base64'),cipher.getAuthTag().toString('base64'),encrypted.toString('base64')].join('.')
}
async function authorizeAdmin(){
  const profile=await getCurrentUser()
  if(!profile)return {response:NextResponse.json({error:'Authentification requise.'},{status:401})} as const
  if(Number(profile.role_id)!==1)return {response:NextResponse.json({error:'Réservé à l’administrateur.'},{status:403})} as const
  return {profile} as const
}
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

export async function GET(){
  const auth=await authorizeAdmin()
  if('response'in auth)return auth.response
  try{
    const result=await db.query('SELECT base_url,auth_type,auth_header,encrypted_secret,updated_at FROM prospection_api_config WHERE id=true')
    const data=result.rows[0]
    return NextResponse.json({config:{
      baseUrl:data?.base_url??'',authType:data?.auth_type??'bearer',authHeader:data?.auth_header??'x-api-key',
      secretConfigured:Boolean(data?.encrypted_secret),secretPreview:data?.encrypted_secret?'••••••••••••':'',updatedAt:data?.updated_at??null,
    }},{headers:{'Cache-Control':'private, no-store, max-age=0'}})
  }catch(error){console.error('[prospection-config] read failed:',error);return bad('Impossible de charger la configuration API.',500)}
}

export async function PUT(request:NextRequest){
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await authorizeAdmin()
  if('response'in auth)return auth.response
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const baseUrl=typeof body.baseUrl==='string'?body.baseUrl.trim().slice(0,2000):''
  const authType=['none','bearer','api_key'].includes(String(body.authType))?String(body.authType):'bearer'
  const authHeader=typeof body.authHeader==='string'?body.authHeader.trim().slice(0,80):'x-api-key'
  const secret=typeof body.secret==='string'?body.secret.trim().slice(0,4000):''
  if(baseUrl){
    let parsed:URL
    try{parsed=new URL(baseUrl)}catch{return bad('URL API invalide.')}
    if(parsed.protocol!=='https:'&&parsed.hostname!=='localhost'&&parsed.hostname!=='127.0.0.1')return bad('L’API doit utiliser HTTPS.')
  }
  if(authType==='api_key'&&!/^[a-zA-Z0-9-]+$/.test(authHeader))return bad('Nom d’en-tête API invalide.')
  try{
    const current=await db.query('SELECT encrypted_secret FROM prospection_api_config WHERE id=true')
    let encrypted=current.rows[0]?.encrypted_secret??null
    if(body.clearSecret===true)encrypted=null
    else if(secret)encrypted=encryptSecret(secret)
    await db.query(
      `INSERT INTO prospection_api_config (id,base_url,auth_type,auth_header,encrypted_secret,updated_by,sql_provider,updated_at)
       VALUES (true,$1,$2,$3,$4,$5,'rest',now())
       ON CONFLICT (id) DO UPDATE SET base_url=EXCLUDED.base_url,auth_type=EXCLUDED.auth_type,
       auth_header=EXCLUDED.auth_header,encrypted_secret=EXCLUDED.encrypted_secret,sql_provider='rest',
       updated_by=EXCLUDED.updated_by,updated_at=now()`,
      [baseUrl,authType,authHeader,encrypted,auth.profile.id],
    )
    return NextResponse.json({success:true,message:'Configuration API enregistrée.',secretConfigured:Boolean(encrypted)})
  }catch(error){console.error('[prospection-config] save failed:',error);return bad(error instanceof Error?error.message:'Enregistrement impossible.',500)}
}
