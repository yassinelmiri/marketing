import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime='nodejs'
export const dynamic='force-dynamic'

async function authorize(){
  const user=await getCurrentUser()
  if(!user)return {response:NextResponse.json({error:'Connexion requise.'},{status:401})} as const
  const canReadAll=await hasPermission(user,'listes.read')
  return {user,canReadAll} as const
}
function clean(value:unknown,max=2000){return typeof value==='string'?value.trim().slice(0,max):''}
function validId(value:unknown){const id=Number(value);return Number.isSafeInteger(id)&&id>0?id:null}
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

export async function GET(){
  const auth=await authorize()
  if('response'in auth)return auth.response
  try{
    const result=auth.canReadAll
      ?await db.query('SELECT id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by FROM listes ORDER BY date_creation DESC,id DESC')
      :await db.query(
        `SELECT DISTINCT l.id,l.nom,l.description,l.cible,l.note,l.ajoute_par_nom,l.date_creation,l.date_modification,l.created_by
         FROM listes l
         JOIN campagne_listes cl ON cl.liste_id=l.id
         JOIN campagnes c ON c.id=cl.campagne_id
         LEFT JOIN campagne_membres cm ON cm.campagne_id=c.id AND cm.user_id=$1
         WHERE c.user_id=$1 OR cm.user_id=$1 ORDER BY l.date_creation DESC,l.id DESC`,[auth.user.id],
      )
    return NextResponse.json({listes:result.rows},{headers:{'Cache-Control':'no-store'}})
  }catch(error){console.error('[lists] GET failed:',error);return bad('Impossible de charger les listes.',500)}
}

export async function POST(request:NextRequest){
  const originError=sameOriginError(request)
  if(originError)return originError
  const auth=await authorize()
  if('response'in auth)return auth.response
  if(!auth.canReadAll)return bad('Droits insuffisants pour modifier les listes.',403)
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const action=clean(body.action,30)
  const id=validId(body.id)
  try{
    if(action==='create'){
      const nom=clean(body.nom,200)
      if(!nom)return bad('Le nom de la liste est obligatoire.')
      const result=await db.query(
        `INSERT INTO listes (nom,description,cible,note,ajoute_par_nom,created_by)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by`,
        [nom,clean(body.description),clean(body.cible),clean(body.note),clean(body.ajoute_par_nom,160)||null,auth.user.id],
      )
      return NextResponse.json({liste:result.rows[0]},{status:201})
    }
    if(action==='update'){
      if(!id)return bad('Identifiant de liste invalide.')
      const allowed=['nom','description','cible','note','ajoute_par_nom'] as const
      const entries=allowed.filter((field)=>field in body).map((field)=>[field,clean(body[field],field==='nom'?200:2000)] as const)
      if(!entries.length)return NextResponse.json({success:true})
      if(entries.some(([field,value])=>field==='nom'&&!value))return bad('Le nom de la liste est obligatoire.')
      const assignments=entries.map(([field],index)=>field+'=$'+(index+2)).join(',')
      const result=await db.query(`UPDATE listes SET ${assignments},date_modification=now() WHERE id=$1 RETURNING id`,[id,...entries.map((entry)=>entry[1]||null)])
      if(!result.rowCount)return bad('Liste introuvable.',404)
      return NextResponse.json({success:true})
    }
    if(action==='delete'){
      if(!id)return bad('Identifiant de liste invalide.')
      const result=await db.query('DELETE FROM listes WHERE id=$1 RETURNING id',[id])
      if(!result.rowCount)return bad('Liste introuvable.',404)
      return NextResponse.json({success:true})
    }
    return bad('Action inconnue.')
  }catch(error){
    const pgError=error as {code?:string}
    if(pgError.code==='23503')return bad('Cette liste est encore utilisée par des données associées.',409)
    console.error('[lists] PostgreSQL operation failed:',error)
    return bad('Opération sur la liste impossible.',500)
  }
}
