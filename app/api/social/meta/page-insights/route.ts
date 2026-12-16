import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGet, metaGraphGetAll } from '@/lib/social/meta'

export const runtime='nodejs'
export const dynamic='force-dynamic'

type InsightValue={value?:number|string;end_time?:string}
type MetricResult={data?:Array<{name?:string;values?:InsightValue[]}>}

const METRICS=[
  {key:'impressions',name:'page_media_view'},
  {key:'reach',name:'page_total_media_view_unique'},
  {key:'engagements',name:'page_post_engagements'},
] as const

function dateRange(range:string){
  const days=range==='last_7d'?7:range==='last_90d'?90:30
  const until=new Date()
  const since=new Date(until)
  since.setUTCDate(since.getUTCDate()-days+1)
  return {since:since.toISOString().slice(0,10),until:until.toISOString().slice(0,10)}
}

export async function GET(request:NextRequest){
  const user=await getCurrentUser()
  if(!user)return NextResponse.json({error:'Connexion requise.'},{status:401})
  const admin=await hasFullWorkspaceAccess(user.role_id)
  if(!admin&&!(await hasPermission(user,'social-media.access')))return NextResponse.json({error:'Accès refusé.'},{status:403})

  const connectionId=Number(request.nextUrl.searchParams.get('connectionId'))
  if(!Number.isSafeInteger(connectionId)||connectionId<=0)return NextResponse.json({error:'Identifiant de Page invalide.'},{status:400})
  const rangeParam=request.nextUrl.searchParams.get('range')??'last_30d'
  const range=['last_7d','last_30d','last_90d'].includes(rangeParam)?rangeParam:'last_30d'
  const result=await db.query(
    "SELECT id,provider_account_id,account_name,encrypted_access_token FROM social_connections WHERE id=$1 AND platform='facebook' AND status='connected' AND ($2::boolean OR connected_by=$3) LIMIT 1",
    [connectionId,admin,user.id],
  )
  const page=result.rows[0]
  if(!page)return NextResponse.json({error:'Page Facebook introuvable ou non autorisée.'},{status:404})

  const token=decryptMetaToken(page.encrypted_access_token)
  const {since,until}=dateRange(range)
  const metrics:Record<string,number|null>={impressions:null,reach:null,engagements:null,clicks:null}
  const errors:string[]=[]
  const daily=new Map<string,{date:string;impressions:number;reach:number;engagements:number;clicks:number}>()
  const clicksDiagnostics={postsFound:0,postsQueried:0,metricsFound:0,metricsMissing:0,clicksTotal:0 as number|null}

  await Promise.all(METRICS.map(async metric=>{
    try{
      const response=await metaGraphGet<MetricResult>(
        `${page.provider_account_id}/insights?metric=${metric.name}&period=day&since=${since}&until=${until}`,
        token,
      )
      const item=response.data?.find(entry=>entry.name===metric.name)??response.data?.[0]
      if(!item){metrics[metric.key]=null;errors.push(`${metric.name}: Meta n’a retourné aucune valeur pour cette métrique.`);return}
      if(!Array.isArray(item.values)||item.values.length===0){metrics[metric.key]=null;errors.push(metric.name+': Meta n’a retourné aucune valeur exploitable.');return}
      let total=0
      for(const point of item.values??[]){
        const value=Number(point.value??0)
        if(!Number.isFinite(value))continue
        total+=value
        if(point.end_time){
          const date=point.end_time.slice(0,10)
          const row=daily.get(date)??{date,impressions:0,reach:0,engagements:0,clicks:0}
          row[metric.key]+=value
          daily.set(date,row)
        }
      }
      metrics[metric.key]=total
    }catch(error){
      errors.push(`${metric.name}: ${error instanceof Error?error.message:'Donnée indisponible'}`)
    }
  }))

  // post_clicks is a lifetime Page-post metric in Graph API v27.0.
  // Sum it for posts published inside the selected date range; never use page_total_actions (CTA clicks).
  try {
    const feed = await metaGraphGetAll<{id?:string;created_time?:string}>(
      page.provider_account_id + '/posts?fields=id,created_time&since=' + since + '&until=' + until + '&limit=100',
      token,
    )
    const posts = feed.data.filter((post): post is {id:string;created_time:string} => Boolean(post.id && post.created_time))
    clicksDiagnostics.postsFound=posts.length
    let clickTotal = 0
    let successfulPostInsights = 0
    for (let index = 0; index < posts.length; index += 5) {
      const batch = posts.slice(index, index + 5)
      const results = await Promise.all(batch.map(async post => {
        try {
          const response = await metaGraphGet<MetricResult>(post.id + '/insights?metric=post_clicks&period=lifetime', token)
          const metric = response.data?.find(item => item.name === 'post_clicks')
          const rawValue = metric?.values?.[0]?.value
          if (!metric || rawValue === undefined || rawValue === null) {
            return {post, value: 0, ok: false, missing: true}
          }
          const value = Number(rawValue)
          return {post, value: Number.isFinite(value) ? value : 0, ok: Number.isFinite(value), missing: false}
        } catch (error) {
          errors.push('post_clicks (' + post.id + '): ' + (error instanceof Error ? error.message : 'Donnée indisponible'))
          return {post, value: 0, ok: false, missing: false}
        }
      }))
      for (const result of results) {
        clicksDiagnostics.postsQueried += 1
        if (result.ok) { successfulPostInsights += 1; clicksDiagnostics.metricsFound += 1 }
        else { clicksDiagnostics.metricsMissing += 1 }

        clickTotal += result.value
        const date = result.post.created_time.slice(0, 10)
        const row = daily.get(date) ?? {date, impressions:0, reach:0, engagements:0, clicks:0}
        row.clicks += result.value
        daily.set(date, row)
      }
    }
    metrics.clicks = posts.length === 0 ? 0 : successfulPostInsights > 0 ? clickTotal : null
    clicksDiagnostics.clicksTotal=metrics.clicks
    if (posts.length > 0 && successfulPostInsights === 0) errors.push('post_clicks: Meta n’a retourné aucune valeur pour les ' + posts.length + ' publications trouvées. Vérifiez read_insights, pages_read_engagement et la tâche ANALYZE.')
    else if (posts.length > 0 && clicksDiagnostics.metricsMissing > 0) errors.push('post_clicks: ' + clicksDiagnostics.metricsMissing + ' publication(s) sans métrique de clics renvoyée par Meta.')
  } catch (error) {
    errors.push('post_clicks: ' + (error instanceof Error ? error.message : 'Lecture des clics des publications impossible.'))
    metrics.clicks = null
  }

  await db.query('UPDATE social_connections SET last_checked_at=now() WHERE id=$1',[connectionId])
  return NextResponse.json({
    page:{id:String(page.provider_account_id),name:String(page.account_name)},
    range,since,until,metrics,daily:Array.from(daily.values()).sort((a,b)=>a.date.localeCompare(b.date)),
    errors,clicksDiagnostics,source:'meta_page_insights',syncedAt:new Date().toISOString(),
    advertising:{spend:null,ctr:null,cpc:null,note:'Les dépenses, le CTR et le CPC sont des indicateurs publicitaires. Ils doivent être lus depuis un compte publicitaire et ne sont pas fournis par les statistiques organiques de la Page.'},
  },{headers:{'Cache-Control':'private, no-store'}})
}
