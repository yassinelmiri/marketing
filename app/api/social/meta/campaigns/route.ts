import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'
import { decryptMetaToken, metaGraphGet, metaGraphPost } from '@/lib/social/meta'

export const runtime='nodejs'
export const dynamic='force-dynamic'

export async function GET(request:NextRequest){
  const user=await getCurrentUser()
  if(!user)return NextResponse.json({error:'Connexion requise.'},{status:401})
  const admin=await hasFullWorkspaceAccess(user.role_id)
  if(!admin&&!(await hasPermission(user,'social-media.access')))return NextResponse.json({error:'Accès refusé.'},{status:403})
  const requestedRange=request.nextUrl.searchParams.get('range')??'last_30d'
  const datePreset=['last_7d','last_30d','last_90d'].includes(requestedRange)?requestedRange:'last_30d'
  const accounts=await db.query("SELECT id,provider_account_id,account_name,encrypted_access_token,metadata FROM social_connections WHERE platform='meta_ads' AND status='connected' AND connected_by=$1 ORDER BY account_name",[user.id])
  const campaigns:Array<Record<string,unknown>>=[]
  const errors:string[]=[]
  for(const account of accounts.rows){
    try{
      const accountId=String(account.provider_account_id).replace(/^act_/,'')
      const token=decryptMetaToken(account.encrypted_access_token)
      const data=await metaGraphGet<{data?:Array<Record<string,unknown>>}>(`act_${accountId}/campaigns?fields=id,name,objective,status,daily_budget,lifetime_budget,start_time,stop_time&limit=100`,token)
      const accountCampaigns=data.data??[]
      let metricsByCampaign=new Map<string,Record<string,number>>()
      try{
        const report=await metaGraphGet<{data?:Array<Record<string,unknown>>}>(`act_${accountId}/insights?fields=campaign_id,impressions,reach,clicks,spend,ctr,cpc&level=campaign&date_preset=${datePreset}&limit=500`,token)
        for(const row of report.data??[]){
          const id=String(row.campaign_id??'')
          if(!id)continue
          metricsByCampaign.set(id,{
            impressions:Number(row.impressions??0),reach:Number(row.reach??0),clicks:Number(row.clicks??0),
            spend:Number(row.spend??0),ctr:Number(row.ctr??0),cpc:Number(row.cpc??0),
          })
        }
      }catch(error){
        errors.push(`${account.account_name}: statistiques des campagnes indisponibles — ${error instanceof Error?error.message:'Erreur API'}`)
      }
      for(const campaign of accountCampaigns){
        const id=String(campaign.id??'')
        campaigns.push({...campaign,connectionId:Number(account.id),accountName:String(account.account_name),currency:typeof account.metadata?.currency==='string'?account.metadata.currency:null,performance:metricsByCampaign.get(id)??null})
      }
    }catch(error){errors.push(`${account.account_name}: ${error instanceof Error?error.message:'Erreur API'}`)}
  }
  return NextResponse.json({campaigns,errors,range:datePreset,source:'meta_marketing_api',syncedAt:new Date().toISOString()},{headers:{'Cache-Control':'private, no-store'}})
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
    const connectionId=Number(body.connectionId)
    const campaignId=typeof body.campaignId==='string'?body.campaignId.trim():''
    if(!Number.isSafeInteger(connectionId)||connectionId<=0||campaignId.length<5||campaignId.length>40||!/^[0-9]+$/.test(campaignId))return NextResponse.json({error:'Paramètres de mise en pause invalides.'},{status:400})
    const accountResult=await db.query("SELECT encrypted_access_token FROM social_connections WHERE id=$1 AND platform='meta_ads' AND status='connected' AND connected_by=$2 LIMIT 1",[connectionId,user.id])
    const account=accountResult.rows[0]
    if(!account)return NextResponse.json({error:'Compte publicitaire introuvable.'},{status:404})
    try{
      const token=decryptMetaToken(account.encrypted_access_token)
      await metaGraphPost(campaignId,token,{status:'PAUSED'})
      await db.query("UPDATE social_ad_campaigns SET status='PAUSED',updated_at=now() WHERE connection_id=$1 AND external_campaign_id=$2",[connectionId,campaignId])
      return NextResponse.json({success:true,status:'PAUSED'})
    }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Mise en pause Meta impossible.'},{status:502})}
  }
  const connectionId=Number(body.connectionId)
  const name=typeof body.name==='string'?body.name.trim().slice(0,240):''
  const objective=String(body.objective??'')
  const allowedObjectives=['OUTCOME_AWARENESS','OUTCOME_TRAFFIC','OUTCOME_ENGAGEMENT','OUTCOME_LEADS','OUTCOME_SALES','OUTCOME_APP_PROMOTION']
  if(!Number.isSafeInteger(connectionId)||connectionId<=0||!name||!allowedObjectives.includes(objective))return NextResponse.json({error:'Paramètres de campagne invalides.'},{status:400})
  const result=await db.query("SELECT id,provider_account_id,account_name,encrypted_access_token FROM social_connections WHERE id=$1 AND platform='meta_ads' AND status='connected' AND connected_by=$2 LIMIT 1",[connectionId,user.id])
  const account=result.rows[0]
  if(!account)return NextResponse.json({error:'Compte publicitaire Meta introuvable ou non connecté.'},{status:404})
  try{
    const accountId=String(account.provider_account_id).replace(/^act_/,'')
    const token=decryptMetaToken(account.encrypted_access_token)
    const created=await metaGraphPost<{id:string}>(`act_${accountId}/campaigns`,token,{name,objective,status:'PAUSED',special_ad_categories:'[]'})
    const local=await db.query(
      `INSERT INTO social_ad_campaigns(project_id,connection_id,external_campaign_id,name,objective,status,created_by)
       VALUES(NULL,$1,$2,$3,$4,'PAUSED',$5) RETURNING id,name,objective,status,external_campaign_id`,
      [connectionId,created.id,name,objective,user.id],
    )
    return NextResponse.json({campaign:local.rows[0],message:'Campagne créée dans Meta et laissée en pause.'},{status:201})
  }catch(error){
    console.error('[social/meta/campaigns] create failed:',error)
    return NextResponse.json({error:error instanceof Error?error.message:'Création Meta impossible.'},{status:502})
  }
}
