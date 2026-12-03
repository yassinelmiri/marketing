import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import nodemailer from 'nodemailer'
import { encryptSmtpPassword, decryptSmtpPassword } from '@/lib/email/smtp-crypto'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function access() {
  const profile = await getCurrentUser()
  if (!profile) return { response: NextResponse.json({ error: 'Authentification requise.' }, { status: 401 }) } as const
  const isAdmin = await hasFullWorkspaceAccess(profile.role_id)
  if (!isAdmin && !(await hasPermission(profile,'email.access'))) {
    return { response: NextResponse.json({ error: 'Accès au module E-mail refusé.' }, { status: 403 }) } as const
  }
  return { profile, isAdmin } as const
}
const bad = (message: string,status=400) => NextResponse.json({error:message},{status})

export async function GET() {
  const auth = await access()
  if ('response' in auth) return auth.response
  try {
    const columns = auth.isAdmin
      ? 'id,name,email,host,port,secure,username,from_name,is_active,created_at'
      : 'id,name,email,from_name,is_active,created_at'
    const result = await db.query(`SELECT ${columns} FROM smtp_accounts ORDER BY created_at DESC,id DESC`)
    return NextResponse.json({accounts:result.rows,isAdmin:auth.isAdmin},{headers:{'Cache-Control':'no-store'}})
  } catch(error) {
    console.error('[smtp] GET failed:',error)
    return bad('Impossible de charger les comptes SMTP.',500)
  }
}

export async function POST(request:NextRequest) {
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await access()
  if('response'in auth)return auth.response
  if(!auth.isAdmin)return bad('Seul un administrateur peut gérer les comptes SMTP.',403)
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  if(body.action==='test'){
    const id=Number(body.id)
    if(!Number.isSafeInteger(id)||id<1)return bad('Identifiant SMTP invalide.')
    const found=await db.query('SELECT host,port,secure,username,password_encrypted FROM smtp_accounts WHERE id=$1',[id])
    const account=found.rows[0]
    if(!account)return bad('Compte SMTP introuvable.',404)
    const transporter=nodemailer.createTransport({
      host:account.host,port:Number(account.port),secure:Boolean(account.secure),
      auth:{user:account.username,pass:decryptSmtpPassword(account.password_encrypted)},
      connectionTimeout:12000,greetingTimeout:12000,socketTimeout:15000,
    })
    try{await transporter.verify();return NextResponse.json({success:true,message:'Connexion SMTP vérifiée avec succès.'})}
    catch(error){console.error('[smtp] test failed:',error);return bad('Connexion SMTP impossible. Vérifiez le serveur, le port et les identifiants.',400)}
    finally{transporter.close()}
  }
  const name=typeof body.name==='string'?body.name.trim().slice(0,100):''
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():''
  const host=typeof body.host==='string'?body.host.trim().slice(0,255):''
  const port=Number(body.port??587)
  const username=typeof body.username==='string'?body.username.trim().slice(0,254):''
  const password=typeof body.password==='string'?body.password:''
  const fromName=typeof body.from_name==='string'?body.from_name.trim().slice(0,120):''
  const secure=Boolean(body.secure)
  if(!name||!/^\S+@\S+\.\S+$/.test(email)||!host||!username||!password||!Number.isInteger(port)||port<1||port>65535)return bad('Vérifiez le nom, l’adresse e-mail, le serveur SMTP, le port, identifiant et mot de passe.')
  try{
    const result=await db.query(
      `INSERT INTO smtp_accounts (name,email,host,port,secure,username,password_encrypted,from_name,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id,name,email,host,port,secure,username,from_name,is_active,created_at`,
      [name,email,host,port,secure,username,encryptSmtpPassword(password),fromName||null,auth.profile.id],
    )
    return NextResponse.json({account:result.rows[0]},{status:201})
  }catch(error){console.error('[smtp] POST failed:',error);return bad('Création du compte SMTP impossible. Vérifiez SMTP_ENCRYPTION_KEY.',500)}
}

export async function PATCH(request:NextRequest) {
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await access()
  if('response'in auth)return auth.response
  if(!auth.isAdmin)return bad('Accès administrateur requis.',403)
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=Number(body.id)
  if(!Number.isSafeInteger(id)||id<1)return bad('Identifiant invalide.')
  const allowed=['name','email','host','username','from_name','port','secure','is_active'] as const
  const values:unknown[]=[]
  const sets:string[]=[]
  for(const key of allowed){
    if(!(key in body))continue
    let value=body[key]
    if(['name','email','host','username','from_name'].includes(key)&&typeof value==='string')value=value.trim()
    if(key==='email'&&typeof value==='string')value=value.toLowerCase()
    if(['port'].includes(key)){value=Number(value);if(!Number.isInteger(value)||Number(value)<1||Number(value)>65535)return bad('Port SMTP invalide.')}
    if(['secure','is_active'].includes(key)&&typeof value!=='boolean')return bad('Paramètre SMTP invalide.')
    values.push(value)
    sets.push(`${key}=$${values.length+1}`)
  }
  if(typeof body.password==='string'&&body.password.length){values.push(encryptSmtpPassword(body.password));sets.push(`password_encrypted=$${values.length+1}`)}
  if(!sets.length)return bad('Aucune modification fournie.')
  sets.push('updated_at=now()')
  try{
    const result=await db.query(
      `UPDATE smtp_accounts SET ${sets.join(',')} WHERE id=$1
       RETURNING id,name,email,host,port,secure,username,from_name,is_active,created_at`,
      [id,...values],
    )
    if(!result.rowCount)return bad('Compte SMTP introuvable.',404)
    return NextResponse.json({account:result.rows[0]})
  }catch(error){console.error('[smtp] PATCH failed:',error);return bad('Modification du compte SMTP impossible.',500)}
}

export async function DELETE(request:NextRequest) {
  const origin=sameOriginError(request)
  if(origin)return origin
  const auth=await access()
  if('response'in auth)return auth.response
  if(!auth.isAdmin)return bad('Accès administrateur requis.',403)
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=Number(body.id)
  if(!Number.isSafeInteger(id)||id<1)return bad('Identifiant invalide.')
  try{
    const result=await db.query('DELETE FROM smtp_accounts WHERE id=$1',[id])
    if(!result.rowCount)return bad('Compte SMTP introuvable.',404)
    return NextResponse.json({success:true})
  }catch(error){console.error('[smtp] DELETE failed:',error);return bad('Suppression du compte SMTP impossible.',500)}
}
