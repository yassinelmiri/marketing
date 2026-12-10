import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'
import { decryptMetaToken, metaGraphGet, metaGraphPost } from '@/lib/social/meta'

export const runtime='nodejs'
export const dynamic='force-dynamic'

async function authorize(projectId:number,userId:number,admin:boolean){
  const result=await db.query('SELECT EXISTS(SELECT 1 FROM social_projects p WHERE p.id=$1 AND ($2::boolean OR EXISTS(SELECT 1 FROM social_project_members m WHERE m.project_id=p.id AND m.user_id=$3))) AS allowed',[projectId,admin,userId])
  return Boolean(result.rows[0]?.allowed)
}

export async function GET(request:NextRequest){
  const user=await getCurrentUser()
  if(!user)return NextResponse.json({error:'Connexion requise.'},{status:401})
  const admin=await hasFullWorkspaceAccess(user.role_id)
  if(!admin&&!(await hasPermission(user,'social-media.access')))return NextResponse.json({error:'Accès refusé.'},{status:403})
  const projectId=Number(request.nextUrl.searchParams.get('projectId'))
  if(!Number.isSafeInteger(projectId)||projectId<=0)return NextResponse.json({error:'Projet invalide.'},{status:400})
  if(!(await authorize(projectId,user.id,admin)))return NextResponse.json({error:'Projet non attribué.'},{status:403})
  const accounts=await db.query("SELECT id,provider_account_id,account_name,encrypted_access_token FROM social_connections WHERE project_id=$1 AND platform='meta_ads' AND status='connected' AND ($2::boolean OR connected_by=$3) ORDER BY account_name",[projectId,admin,user.id])
  const campaigns=[]
  const errors=[]
  for(const account of accounts.rows){
    try{
      const accountId=String(account.provider_account_id).replace(/^act_/,'')
      const token=decryptMetaToken(account.encrypted_access_token)
      const data=await metaGraphGet<{data?:Array<Record<string,unknown>>}>(`act_${accountId}/campaigns?fields=id,name,objective,status,daily_budget,lifetime_budget,start_time,stop_time&limit=100`,token)
      for(const campaign of data.data??[])campaigns.push({...campaign,connectionId:Number(account.id),accountName:String(account.account_name)})
    }catch(error){errors.push(`${account.account_name}: ${error instanceof Error?error.message:'Erreur API'}`)}
  }
  return NextResponse.json({campaigns,errors,source:'meta_marketing_api'},{headers:{'Cache-Control':'private, no-store'}})
}

export async function POST(request:NextRequest){
  const origin=sameOriginError(request)
  if(origin)return origin
  const user=await getCurrentUser()
  if(!user)return NextResponse.json({error:'Connexion requise.'},{status:401})
  const admin=await hasFullWorkspaceAccess(user.role_id)
  if(!admin&&!(await hasPermission(user,'social-media.access')))return NextResponse.json({error:'Accès refusé.'},{status:403})
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return NextResponse.json({error:'Requête invalide.'},{status:400})}
  if(body.action==='pause'){
    const projectId=Number(body.projectId),connectionId=Number(body.connectionId)
    const campaignId=typeof body.campaignId==='string'?body.campaignId.trim():''
    if(!Number.isSafeInteger(projectId)||projectId<=0||!Number.isSafeInteger(connectionId)||connectionId<=0||campaignId.length<5||campaignId.length>40||!/^[0-9]+$/.test(campaignId))return NextResponse.json({error:'Paramètres de mise en pause invalides.'},{status:400})
    if(!(await authorize(projectId,user.id,admin)))return NextResponse.json({error:'Projet non attribué.'},{status:403})
    const accountResult=await db.query("SELECT encrypted_access_token FROM social_connections WHERE id=$1 AND project_id=$2 AND platform='meta_ads' AND status='connected' AND ($3::boolean OR connected_by=$4) LIMIT 1",[connectionId,projectId,admin,user.id])
    const account=accountResult.rows[0]
    if(!account)return NextResponse.json({error:'Compte publicitaire introuvable.'},{status:404})
    try{
      const token=decryptMetaToken(account.encrypted_access_token)
      await metaGraphPost(campaignId,token,{status:'PAUSED'})
      await db.query("UPDATE social_ad_campaigns SET status='PAUSED',updated_at=now() WHERE project_id=$1 AND connection_id=$2 AND external_campaign_id=$3",[projectId,connectionId,campaignId])
      return NextResponse.json({success:true,status:'PAUSED'})
    }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Mise en pause Meta impossible.'},{status:502})}
  }
  const projectId=Number(body.projectId),connectionId=Number(body.connectionId)
  const name=typeof body.name==='string'?body.name.trim().slice(0,240):''
  const objective=String(body.objective??'')
  const allowedObjectives=['OUTCOME_AWARENESS','OUTCOME_TRAFFIC','OUTCOME_ENGAGEMENT','OUTCOME_LEADS','OUTCOME_SALES','OUTCOME_APP_PROMOTION']
  if(!Number.isSafeInteger(projectId)||projectId<=0||!Number.isSafeInteger(connectionId)||connectionId<=0||!name||!allowedObjectives.includes(objective))return NextResponse.json({error:'Paramètres de campagne invalides.'},{status:400})
  if(!(await authorize(projectId,user.id,admin)))return NextResponse.json({error:'Projet non attribué.'},{status:403})
  const result=await db.query("SELECT id,provider_account_id,account_name,encrypted_access_token FROM social_connections WHERE id=$1 AND project_id=$2 AND platform='meta_ads' AND status='connected' AND ($3::boolean OR connected_by=$4) LIMIT 1",[connectionId,projectId,admin,user.id])
  const account=result.rows[0]
  if(!account)return NextResponse.json({error:'Compte publicitaire Meta introuvable ou non connecté.'},{status:404})
  try{
    const accountId=String(account.provider_account_id).replace(/^act_/,'')
    const token=decryptMetaToken(account.encrypted_access_token)
    const created=await metaGraphPost<{id:string}>(`act_${accountId}/campaigns`,token,{name,objective,status:'PAUSED',special_ad_categories:'[]'})
    const local=await db.query(
      `INSERT INTO social_ad_campaigns(project_id,connection_id,external_campaign_id,name,objective,status,created_by)
       VALUES($1,$2,$3,$4,$5,'PAUSED',$6) RETURNING id,name,objective,status,external_campaign_id`,
      [projectId,connectionId,created.id,name,objective,user.id],
    )
    return NextResponse.json({campaign:local.rows[0],message:'Campagne créée dans Meta et laissée en pause.'},{status:201})
  }catch(error){
    console.error('[social/meta/campaigns] create failed:',error)
    return NextResponse.json({error:error instanceof Error?error.message:'Création Meta impossible.'},{status:502})
  }
}
