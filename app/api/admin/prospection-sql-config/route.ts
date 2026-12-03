import { NextResponse, type NextRequest } from 'next/server'
import { createCipheriv, randomBytes } from 'node:crypto'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import { validateSqlConnection } from '@/lib/prospection/sql'

export const runtime='nodejs'
export const dynamic='force-dynamic'

function encrypt(value:string){
  const raw=process.env.PROSPECTION_CONFIG_ENCRYPTION_KEY
  if(!raw)throw new Error('La variable PROSPECTION_CONFIG_ENCRYPTION_KEY est absente.')
  const key=Buffer.from(raw,'base64')
  if(key.length!==32)throw new Error('La clé de chiffrement doit contenir 32 octets.')
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  const encrypted=Buffer.concat([cipher.update(value,'utf8'),cipher.final()])
  return [iv.toString('base64'),cipher.getAuthTag().toString('base64'),encrypted.toString('base64')].join('.')
}
async function adminOnly(){
  const profile=await getCurrentUser()
  if(!profile)return {response:NextResponse.json({error:'Authentification requise.'},{status:401})} as const
  if(Number(profile.role_id)!==1)return {response:NextResponse.json({error:'Réservé à l’administrateur.'},{status:403})} as const
  return {profile} as const
}
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

export async function GET(){
  const auth=await adminOnly()
  if('response'in auth)return auth.response
  try{
    const result=await db.query(
      'SELECT sql_provider,sql_host,sql_port,sql_database,sql_username,encrypted_sql_password,sql_ssl,sql_schema,sql_table,sql_mapping,updated_at FROM prospection_api_config WHERE id=true',
    )
    const data=result.rows[0]
    return NextResponse.json({config:{
      provider:data?.sql_provider??'rest',host:data?.sql_host??'',port:data?.sql_port??5432,
      database:data?.sql_database??'',username:data?.sql_username??'',passwordConfigured:Boolean(data?.encrypted_sql_password),
      ssl:data?.sql_ssl??true,schema:data?.sql_schema??'public',table:data?.sql_table??'',mapping:data?.sql_mapping??{},updatedAt:data?.updated_at??null,
    }},{headers:{'Cache-Control':'private, no-store, max-age=0'}})
  }catch(error){console.error('[prospection-sql-config] GET failed:',error);return bad('Configuration SQL indisponible.',503)}
}

export async function PUT(request:NextRequest){
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await adminOnly()
  if('response'in auth)return auth.response
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  try{
    const password=typeof body.password==='string'?body.password.slice(0,4000):''
    const config=validateSqlConnection({...body,password:password||'temporary-validation'})
    const table=typeof body.table==='string'?body.table.trim():''
    if(!table||!/^[\w$-]{1,128}$/.test(table))return bad('Choisissez une table source avant d’enregistrer.')
    const raw=body.mapping&&typeof body.mapping==='object'&&!Array.isArray(body.mapping)?body.mapping as Record<string,unknown>:{}
    const mapping:Record<string,string>={}
    for(const [key,value] of Object.entries(raw)){
      if(!['name','firstName','lastName','email','phone','city','postalCode','address','country'].includes(key))continue
      if(typeof value==='string'&&value&&/^[\w$-]{1,128}$/.test(value))mapping[key]=value
    }
    const current=await db.query('SELECT encrypted_sql_password FROM prospection_api_config WHERE id=true')
    const encryptedPassword=password?encrypt(password):current.rows[0]?.encrypted_sql_password??null
    if(!encryptedPassword)return bad('Le mot de passe de connexion est obligatoire.')
    await db.query(
      `INSERT INTO prospection_api_config
       (id,sql_provider,sql_host,sql_port,sql_database,sql_username,encrypted_sql_password,sql_ssl,sql_schema,sql_table,sql_mapping,updated_by,updated_at)
       VALUES (true,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,now())
       ON CONFLICT (id) DO UPDATE SET sql_provider=EXCLUDED.sql_provider,sql_host=EXCLUDED.sql_host,
       sql_port=EXCLUDED.sql_port,sql_database=EXCLUDED.sql_database,sql_username=EXCLUDED.sql_username,
       encrypted_sql_password=EXCLUDED.encrypted_sql_password,sql_ssl=EXCLUDED.sql_ssl,sql_schema=EXCLUDED.sql_schema,
       sql_table=EXCLUDED.sql_table,sql_mapping=EXCLUDED.sql_mapping,updated_by=EXCLUDED.updated_by,updated_at=now()`,
      [config.provider,config.host,config.port,config.database,config.username,encryptedPassword,config.ssl,config.schema,table,JSON.stringify(mapping),auth.profile.id],
    )
    return NextResponse.json({success:true,passwordConfigured:true})
  }catch(error){return bad(error instanceof Error?error.message:'Enregistrement impossible.',400)}
}

export async function DELETE(request:NextRequest){
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await adminOnly()
  if('response'in auth)return auth.response
  try{
    await db.query(
      `UPDATE prospection_api_config SET sql_provider='rest',sql_host=NULL,sql_port=NULL,sql_database=NULL,
       sql_username=NULL,encrypted_sql_password=NULL,sql_table=NULL,sql_mapping='{}'::jsonb,updated_by=$1,updated_at=now()
       WHERE id=true`,[auth.profile.id],
    )
    return NextResponse.json({success:true})
  }catch(error){console.error('[prospection-sql-config] DELETE failed:',error);return bad('Impossible de désactiver la connexion SQL.',500)}
}
