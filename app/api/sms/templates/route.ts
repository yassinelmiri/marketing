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
  return {user,isAdmin:full} as const
}
export async function GET(){
  const auth=await authorize();if('response'in auth)return auth.response
  const result=await db.query(
    `SELECT id,name,content,created_at,updated_at
       FROM sms_templates WHERE ($1::boolean OR created_by=$2)
      ORDER BY updated_at DESC LIMIT 200`,[auth.isAdmin,auth.user.id],
  )
  return NextResponse.json({templates:result.rows},{headers:{'Cache-Control':'private, no-store'}})
}
export async function POST(request:NextRequest){
  const origin=sameOriginError(request);if(origin)return origin
  const auth=await authorize();if('response'in auth)return auth.response
  if(!auth.isAdmin)return bad('La gestion des modèles SMS est réservée aux administrateurs.',403)
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  const name=typeof body.name==='string'?body.name.trim().slice(0,120):''
  const content=typeof body.content==='string'?body.content.trim().slice(0,1000):''
  if(!name||!content)return bad('Nom et contenu du modèle obligatoires.')
  const result=await db.query(
    `INSERT INTO sms_templates(name,content,created_by) VALUES($1,$2,$3)
     RETURNING id,name,content,created_at,updated_at`,[name,content,auth.user.id],
  )
  return NextResponse.json({template:result.rows[0]},{status:201})
}
export async function DELETE(request:NextRequest){
  const origin=sameOriginError(request);if(origin)return origin
  const auth=await authorize();if('response'in auth)return auth.response
  let body:Record<string,unknown>;try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=Number(body.id)
  if(!Number.isSafeInteger(id)||id<1)return bad('Identifiant invalide.')
  const result=await db.query('DELETE FROM sms_templates WHERE id=$1 AND ($2::boolean OR created_by=$3) RETURNING id',[id,auth.isAdmin,auth.user.id])
  if(!result.rowCount)return bad('Modèle introuvable ou accès refusé.',404)
  return NextResponse.json({success:true})
}
