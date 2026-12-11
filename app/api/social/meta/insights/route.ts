import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGet } from '@/lib/social/meta'

export const runtime='nodejs'
export const dynamic='force-dynamic'

type InsightRow={impressions?:string;reach?:string;clicks?:string;spend?:string;ctr?:string;cpc?:string;date_start?:string;date_stop?:string;actions?:Array<{action_type:string;value:string}>}
type InsightResponse={data?:InsightRow[]}

export async function GET(request:NextRequest){
  const user=await getCurrentUser()
  if(!user)return NextResponse.json({error:'Connexion requise.'},{status:401})
  const admin=await hasFullWorkspaceAccess(user.role_id)
  if(!admin&&!(await hasPermission(user,'social-media.access')))return NextResponse.json({error:'Accès refusé.'},{status:403})
  const requestedRange=request.nextUrl.searchParams.get('range')??'last_30d'
  const datePreset=['last_7d','last_30d','last_90d'].includes(requestedRange)?requestedRange:'last_30d'
  const accounts=await db.query("SELECT id,provider_account_id,account_name,encrypted_access_token,metadata FROM social_connections WHERE platform='meta_ads' AND status='connected' AND connected_by=$1 ORDER BY account_name",[user.id])
  const totals={impressions:0,reach:0,clicks:0,spend:0,ctr:0,cpc:0}
  const dailyMap=new Map<string,{date:string;impressions:number;clicks:number;spend:number}>()
  const rows: Array<{accountId:string;accountName:string;impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number}>=[]
  const errors:string[]=[]
  let failedAccounts=0
  for(const account of accounts.rows){
    try{
      const accountId=String(account.provider_account_id).replace(/^act_/,'')
      const token=decryptMetaToken(account.encrypted_access_token)
      const response=await metaGraphGet<InsightResponse>(`act_${accountId}/insights?fields=impressions,reach,clicks,spend,ctr,cpc&date_preset=${datePreset}&level=account`,token)
      const item=response.data?.[0]??{}
      const metrics={impressions:Number(item.impressions??0),reach:Number(item.reach??0),clicks:Number(item.clicks??0),spend:Number(item.spend??0),ctr:Number(item.ctr??0),cpc:Number(item.cpc??0)}
      for(const key of Object.keys(totals) as Array<keyof typeof totals>)totals[key]+=metrics[key]
      rows.push({accountId,accountName:String(account.account_name),...metrics})
      const dailyResponse=await metaGraphGet<InsightResponse>(`act_${accountId}/insights?fields=impressions,clicks,spend,date_start&date_preset=${datePreset}&time_increment=1&level=account&limit=100`,token)
      for(const point of dailyResponse.data??[]){
        if(!point.date_start)continue
        const current=dailyMap.get(point.date_start)??{date:point.date_start,impressions:0,clicks:0,spend:0}
        current.impressions+=Number(point.impressions??0)
        current.clicks+=Number(point.clicks??0)
        current.spend+=Number(point.spend??0)
        dailyMap.set(point.date_start,current)
      }
      await db.query('UPDATE social_connections SET last_checked_at=now(),status=\'connected\' WHERE id=$1',[account.id])
    }catch(error){
      failedAccounts++
      const message=error instanceof Error?error.message:'Erreur API inconnue'
      errors.push(`${account.account_name}: ${message}`)
    }
  }
  totals.ctr=totals.impressions?Number(((totals.clicks/totals.impressions)*100).toFixed(2)):0
  totals.cpc=totals.clicks?Number((totals.spend/totals.clicks).toFixed(2)):0
  const daily=Array.from(dailyMap.values()).sort((a,b)=>a.date.localeCompare(b.date))
  return NextResponse.json({range:datePreset,currency:rows.length?(accounts.rows.find((account: {provider_account_id:string;metadata?:{currency?:string|null}})=>rows.some(row=>row.accountId===String(account.provider_account_id).replace(/^act_/,'')))?.metadata?.currency??null):null,totals,accounts:rows,daily,errors,source:'meta_marketing_api',connectedAccounts:accounts.rowCount??accounts.rows.length,successfulAccounts:rows.length,failedAccounts,accountsAttempted:accounts.rows.length,syncedAt:new Date().toISOString()},{headers:{'Cache-Control':'private, no-store'}})
}
