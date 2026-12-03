import { NextResponse, type NextRequest } from 'next/server'
import { createDecipheriv } from 'node:crypto'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import { discoverSqlColumns, discoverSqlTables, testSqlConnection, validateSqlConnection } from '@/lib/prospection/sql'

export const runtime='nodejs'
export const dynamic='force-dynamic'

function decrypt(value:string){
  const raw=process.env.PROSPECTION_CONFIG_ENCRYPTION_KEY
  if(!raw)throw new Error('Clé de chiffrement absente.')
  const key=Buffer.from(raw,'base64')
  if(key.length!==32)throw new Error('Clé de chiffrement invalide.')
  const [iv,tag,encrypted]=value.split('.')
  if(!iv||!tag||!encrypted)throw new Error('Mot de passe SQL enregistré illisible.')
  const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64'))
  decipher.setAuthTag(Buffer.from(tag,'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encrypted,'base64')),decipher.final()]).toString('utf8')
}

export async function POST(request:NextRequest){
  const origin=sameOriginError(request)
  if(origin)return origin
  const user=await getCurrentUser()
  if(!user)return NextResponse.json({error:'Authentification requise.'},{status:401})
  if(Number(user.role_id)!==1)return NextResponse.json({error:'Réservé à l’administrateur.'},{status:403})
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return NextResponse.json({error:'Requête invalide.'},{status:400})}
  try{
    const result=await db.query(
      'SELECT sql_provider,sql_host,sql_port,sql_database,sql_username,encrypted_sql_password,sql_ssl,sql_schema FROM prospection_api_config WHERE id=true',
    )
    const stored=result.rows[0]
    const password=typeof body.password==='string'&&body.password?body.password:stored?.encrypted_sql_password?decrypt(stored.encrypted_sql_password):''
    const config=validateSqlConnection({
      provider:body.provider??stored?.sql_provider,host:body.host??stored?.sql_host,port:body.port??stored?.sql_port,
      database:body.database??stored?.sql_database,username:body.username??stored?.sql_username,
      password,ssl:body.ssl??stored?.sql_ssl,schema:body.schema??stored?.sql_schema,
    })
    if(body.action==='tables'){
      const tables=await discoverSqlTables(config)
      return NextResponse.json({success:true,tables})
    }
    if(body.action==='columns'){
      if(typeof body.table!=='string'||!/^[\w$-]{1,128}$/.test(body.table))return NextResponse.json({error:'Table invalide.'},{status:400})
      const columns=await discoverSqlColumns(config,body.table)
      return NextResponse.json({success:true,columns})
    }
    return NextResponse.json(await testSqlConnection(config))
  }catch(error){
    console.error('[prospection-sql-test] failed:',error)
    return NextResponse.json({success:false,error:error instanceof Error?error.message:'Connexion impossible.'},{status:400})
  }
}
