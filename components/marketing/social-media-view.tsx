'use client'

import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react'
import { MetaCampaignHierarchy } from './meta-campaign-hierarchy'
import { SocialTopPosts } from './social-top-posts'
import { FacebookPagePerformance } from './facebook-page-performance'
import { Activity, ArrowUpRight, BarChart3, CalendarClock, CalendarDays, ChevronLeft, ChevronRight, CheckCircle2, CircleAlert, Music2, BriefcaseBusiness, Globe, Plus, RefreshCw, X, Eye, Users, MousePointerClick, Wallet, Megaphone, FileDown, Send } from 'lucide-react'

type BrandIconProps = {size?:number;color?:string}
const FacebookBrandIcon = ({size=18,color='#1877f2'}:BrandIconProps) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path fill={color} d="M13.4 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.2v3.2H10V21h3.4z"/></svg>
const InstagramBrandIcon = ({size=18,color='#d9468f'}:BrandIconProps) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" stroke={color} strokeWidth="2"/><circle cx="12" cy="12" r="4" stroke={color} strokeWidth="2"/><circle cx="17.5" cy="6.7" r="1.2" fill={color}/></svg>
const LinkedinBrandIcon = ({size=18,color='#0a66c2'}:BrandIconProps) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path fill={color} d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V8.99h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.26 2.37 4.26 5.46v6.29ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V8.99h3.56v11.46ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.44c.98 0 1.79-.77 1.79-1.73V1.73C24 .77 23.19 0 22.21 0h.01Z"/></svg>
type Project = { id:number; name:string; description:string; color:string; is_active:boolean; connection_count:number }
type Connection = { id:number; project_id:number; platform:string; provider_account_id:string; account_name:string; account_url:string; status:string; connected_by?:number|null; token_expires_at:string|null; last_checked_at:string|null; metadata:Record<string,unknown> }
type PageInsights = { page?:{id:string;name:string}; platform?:'facebook'|'instagram'; range?:string; since?:string; until?:string; metrics:{impressions:number|null;reach:number|null;engagements:number|null;clicks:number|null}; daily?:Array<{date:string;impressions:number;reach:number;engagements:number;clicks:number}>; syncedAt?:string; errors?:string[] }
type Insights = { totals:{impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number}; comparison?:{previousRange:{since:string;until:string};totals:{impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number};accounts:Array<{accountId:string;accountName:string;impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number}>;successfulAccounts:number;failedAccounts:number}; accounts?:Array<{accountId:string;accountName:string;impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number}>; daily?:Array<{date:string;impressions:number;clicks:number;spend:number}>; errors:string[]; range:string; connectedAccounts:number; successfulAccounts?:number; failedAccounts?:number; accountsAttempted?:number; syncedAt?:string; currency?:string|null }
type AdCampaign = { id:string; name:string; objective:string; status:string; connectionId:number; accountName:string; currency?:string|null; daily_budget?:string; lifetime_budget?:string; start_time?:string; stop_time?:string; performance?:{impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number;cpm?:number;results?:number;costPerResult?:number|null}|null }
type SocialPost = { id:number; connection_id?:number|null; platform:string; caption:string; status:string; scheduled_at:string|null; published_at:string|null; account_name?:string|null; media_urls?:string[]|null; error_message?:string|null; created_at:string }

const platformMeta:Record<string,{label:string;icon:ComponentType<BrandIconProps>;color:string}> = {
  facebook:{label:'Facebook Page',icon:FacebookBrandIcon,color:'#1877f2'},
  instagram:{label:'Instagram',icon:InstagramBrandIcon,color:'#d9468f'},
  meta_ads:{label:'Meta Ads',icon:Megaphone,color:'#1877f2'},
  linkedin:{label:'LinkedIn',icon:LinkedinBrandIcon,color:'#0a66c2'},
  tiktok:{label:'TikTok',icon:Music2,color:'#111827'},
}

function MediaFilePreview({file}:{file:File}) {
  const [previewUrl,setPreviewUrl]=useState('')
  useEffect(()=>{
    const url=URL.createObjectURL(file)
    setPreviewUrl(url)
    return()=>URL.revokeObjectURL(url)
  },[file])
  if(!previewUrl)return null
  return file.type.startsWith('video/')
    ? <video src={previewUrl} controls muted playsInline style={{width:'100%',height:150,objectFit:'cover',borderRadius:10,background:'#000'}}/>
    : <img src={previewUrl} alt={file.name} style={{width:'100%',height:150,objectFit:'cover',borderRadius:10,background:'rgba(148,163,184,.12)'}}/>
}

function socialCalendarDateKey(date:Date){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')}

export function SocialMediaView({userId}:{userId:number;isAdmin:boolean}) {
  const [projects,setProjects]=useState<Project[]>([])
  const [connections,setConnections]=useState<Connection[]>([])
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [selectedProject,setSelectedProject]=useState<number|null>(null)
  const [insights,setInsights]=useState<Insights|null>(null)
  const [insightsError,setInsightsError]=useState('')
  const [performanceRefreshKey,setPerformanceRefreshKey]=useState(0)
  const [period,setPeriod]=useState<'last_7d'|'last_30d'|'last_90d'>('last_30d')
  const [adCampaigns,setAdCampaigns]=useState<AdCampaign[]>([])
  const [campaignSearch,setCampaignSearch]=useState('')
  const [campaignStatusFilter,setCampaignStatusFilter]=useState('all')
  const [adLoading,setAdLoading]=useState(false)
  const [campaignName,setCampaignName]=useState('')
  const [campaignObjective,setCampaignObjective]=useState('OUTCOME_TRAFFIC')
  const [adAccountId,setAdAccountId]=useState<number|null>(null)
  const [selectedDetail,setSelectedDetail]=useState<{kind:'connection';item:Connection}|{kind:'campaign';item:AdCampaign}|null>(null)
  const [pageInsights,setPageInsights]=useState<PageInsights|null>(null)
  const [pageInsightsLoading,setPageInsightsLoading]=useState(false)
  const [pageInsightsError,setPageInsightsError]=useState('')
  const [unifiedAnalytics,setUnifiedAnalytics]=useState<{
    totals:{ads:{impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number;cpm:number;results:number;costPerResult:number|null};organic:{views:number;reach:number;engagements:number;clicks:number;engagementRate:number|null}};
    platforms:Array<{connectionId:number;platform:string;accountName:string;metrics:Record<string,number|null>}>
    errors:string[];summary:{connectedAccounts:number;adsAccountsOk:number;organicAccountsOk:number}
  }|null>(null)
  const [analyticsLoading,setAnalyticsLoading]=useState(false)
  const [analyticsConnectionId,setAnalyticsConnectionId]=useState('all')

  const [posts,setPosts]=useState<SocialPost[]>([])
  const [postSearch,setPostSearch]=useState('')
  const [postStatusFilter,setPostStatusFilter]=useState('all')
  const [postListPlatformFilter,setPostListPlatformFilter]=useState('all')
  const [postPlatform,setPostPlatform]=useState('facebook')
  const [postConnectionId,setPostConnectionId]=useState<number|null>(null)
  const [postCaption,setPostCaption]=useState('')
  const [postMediaUrls,setPostMediaUrls]=useState('')
  const [postMediaFiles,setPostMediaFiles]=useState<File[]>([])
  const [postScheduledAt,setPostScheduledAt]=useState('')
  const [postSaving,setPostSaving]=useState(false)
  const [editingPostId,setEditingPostId]=useState<number|null>(null)
  const [calendarMode,setCalendarMode]=useState<'month'|'week'>('month')
  const [calendarAnchor,setCalendarAnchor]=useState(()=>new Date())
  const [activeTab,setActiveTab]=useState<'dashboard'|'accounts'|'performance'|'publications'|'reports'>('dashboard')

  const refresh=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      const response=await fetch('/api/social/projects',{cache:'no-store',credentials:'same-origin'})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Chargement impossible.')
      setProjects(Array.isArray(data.projects)?data.projects:[])
      setConnections(Array.isArray(data.connections)?data.connections:[])
      setSelectedProject((current:number|null)=>current&&data.projects?.some((p:Project)=>p.id===current)?current:(data.projects?.[0]?.id??null))
    }catch(e){setError(e instanceof Error?e.message:'Erreur de chargement.')}
    finally{setLoading(false)}
  },[])

  useEffect(()=>{void refresh()},[refresh])
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search)
    const result=params.get('social')
    const connectedProject=Number(params.get('project'))
    if(Number.isSafeInteger(connectedProject)&&connectedProject>0)setSelectedProject(connectedProject)
    if(result==='meta-connected'){setNotice('Meta est connecté. Les Pages, comptes Instagram professionnels et comptes publicitaires accessibles ont été importés.');void refresh()}
    if(result==='meta-error')setError('La connexion Meta n’a pas abouti. Vérifiez les autorisations et la configuration OAuth.')
    if(result){params.delete('social');params.delete('project');const query=params.toString();window.history.replaceState({},'',window.location.pathname+(query?'?'+query:''))}
  },[refresh])

  const activeProject=projects.find(p=>p.id===selectedProject)??null
  const projectConnections=useMemo(()=>connections,[connections])
  useEffect(()=>{const first=projectConnections.find(c=>['facebook','instagram','linkedin','tiktok'].includes(c.platform)&&c.status==='connected');setPostPlatform(first?.platform??'facebook');setPostConnectionId(null)},[selectedProject,projectConnections])

  const adAccounts=useMemo(()=>projectConnections.filter(c=>c.platform==='meta_ads'&&c.status==='connected'),[projectConnections])
  const accountPerformance=useMemo(()=>insights?.accounts??[],[insights])
  const maxAccountSpend=Math.max(1,...accountPerformance.map(account=>account.spend))
  const campaignStatusStats=useMemo(()=>{
    const counts=new Map<string,number>()
    for(const campaign of adCampaigns){
      const status=String(campaign.status||'UNKNOWN').toUpperCase()
      counts.set(status,(counts.get(status)??0)+1)
    }
    return Array.from(counts.entries()).sort((a,b)=>b[1]-a[1])
  },[adCampaigns])
  const maxCampaignStatusCount=Math.max(1,...campaignStatusStats.map(([,count])=>count))
  const filteredPosts=useMemo(()=>posts.filter(post=>{
    const query=postSearch.trim().toLocaleLowerCase('fr')
    const matchesQuery=!query||[post.caption,post.account_name,post.platform].some(value=>String(value??'').toLocaleLowerCase('fr').includes(query))
    return matchesQuery&&(postStatusFilter==='all'||post.status===postStatusFilter)&&(postListPlatformFilter==='all'||post.platform===postListPlatformFilter)
  }),[posts,postSearch,postStatusFilter,postListPlatformFilter])
  const calendarDays=useMemo(()=>{
    const anchor=new Date(calendarAnchor.getFullYear(),calendarAnchor.getMonth(),calendarAnchor.getDate())
    const mondayOffset=(anchor.getDay()+6)%7
    const start=calendarMode==='week' ? new Date(anchor.getFullYear(),anchor.getMonth(),anchor.getDate()-mondayOffset) : new Date(anchor.getFullYear(),anchor.getMonth(),1-((new Date(anchor.getFullYear(),anchor.getMonth(),1).getDay()+6)%7))
    const count=calendarMode==='week'?7:42
    return Array.from({length:count},(_,index)=>new Date(start.getFullYear(),start.getMonth(),start.getDate()+index))
  },[calendarAnchor,calendarMode])
  const calendarTitle=calendarMode==='month' ? calendarAnchor.toLocaleDateString('fr-FR',{month:'long',year:'numeric'}) : (calendarDays.length ? calendarDays[0].toLocaleDateString('fr-FR',{day:'numeric',month:'short'})+' – '+calendarDays[6].toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}) : '')
  const calendarPostDate=(post:SocialPost)=>post.status==='published'?(post.published_at||post.scheduled_at):(post.scheduled_at||post.published_at)
  const calendarPosts=filteredPosts.filter(post=>calendarPostDate(post))
  const calendarPostsByDay=useMemo(()=>{
    const grouped=new Map<string,SocialPost[]>()
    for(const post of filteredPosts){const value=calendarPostDate(post);if(!value)continue;const date=new Date(value);if(!Number.isFinite(date.getTime()))continue;const key=socialCalendarDateKey(date);grouped.set(key,[...(grouped.get(key)??[]),post])}
    return grouped
  },[filteredPosts])
  const postStats=useMemo(()=>{
    const total=posts.length
    const published=posts.filter(post=>post.status==='published').length
    const scheduled=posts.filter(post=>post.status==='scheduled').length
    const publishing=posts.filter(post=>post.status==='publishing').length
    const drafts=posts.filter(post=>post.status==='draft').length
    const failed=posts.filter(post=>post.status==='failed').length
    const byPlatform=['facebook','instagram','linkedin','tiktok'].map(platform=>({platform,label:platformMeta[platform]?.label||platform,count:posts.filter(post=>post.platform===platform).length,color:platformMeta[platform]?.color||'#64748b'}))
    return {total,published,scheduled,publishing,drafts,failed,byPlatform}
  },[posts])
  const connectedPlatformStats=useMemo(()=>['facebook','instagram','linkedin','tiktok','meta_ads'].map(platform=>({platform,label:platformMeta[platform]?.label||platform,count:projectConnections.filter(c=>c.platform===platform&&c.status==='connected').length,color:platformMeta[platform]?.color||'#64748b'})),[projectConnections])
  const filteredCampaigns=useMemo(()=>adCampaigns.filter(campaign=>{
    const query=campaignSearch.trim().toLocaleLowerCase('fr')
    const matchesQuery=!query||[campaign.name,campaign.accountName,campaign.objective,campaign.id].some(value=>String(value??'').toLocaleLowerCase('fr').includes(query))
    const matchesStatus=campaignStatusFilter==='all'||String(campaign.status).toUpperCase()===campaignStatusFilter
    return matchesQuery&&matchesStatus
  }),[adCampaigns,campaignSearch,campaignStatusFilter])
  const formatMetric=(value:number)=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2}).format(Number.isFinite(value)?value:0)
  const formatMetaBudget=(value?:string,currency?:string|null)=>{if(!value)return '—';const amount=Number(value);if(!Number.isFinite(amount))return '—';return currency?new Intl.NumberFormat('fr-FR',{style:'currency',currency,maximumFractionDigits:2}).format(amount/100):formatMetric(amount/100)+' (devise Meta)'}
  const formatMetaDate=(value?:string)=>value&&Number.isFinite(new Date(value).getTime())?new Date(value).toLocaleDateString('fr-FR'):'—'
  const dailyPerformance=insights?.daily??[]
  const dailyMax=Math.max(1,...dailyPerformance.map(point=>point.impressions))
  const dailyClickMax=Math.max(1,...dailyPerformance.map(point=>point.clicks))
  const maxDailyImpressions=Math.max(1,...dailyPerformance.map(point=>point.impressions))
  const maxDailySpend=Math.max(1,...dailyPerformance.map(point=>point.spend))
  const dailyLinePoints=dailyPerformance.map((point,index)=>`${dailyPerformance.length>1?index/(dailyPerformance.length-1)*700:350},${180-(point.impressions/maxDailyImpressions)*160}`).join(' ')

  useEffect(()=>{
    if(!selectedProject){setInsights(null);setAdCampaigns([]);return}
    let active=true;setAdLoading(true);setInsightsError('')
    Promise.all([
      fetch('/api/social/meta/insights?projectId='+selectedProject+'&range='+period,{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Insights indisponibles');return d}),
      fetch('/api/social/meta/campaigns?projectId='+selectedProject+'&range='+period,{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Campagnes indisponibles');return d}),
    ]).then(([i,a])=>{if(active){setInsights(i);setAdCampaigns(Array.isArray(a.campaigns)?a.campaigns:[]);setInsightsError(Array.isArray(i.errors)?i.errors.join(' · '):'');if(a.errors?.length)setInsightsError(current=>[current,...a.errors].filter(Boolean).join(' · '))}}).catch(e=>{if(active){setInsights(null);setInsightsError(e instanceof Error?e.message:'Chargement des données Meta impossible.')}}).finally(()=>{if(active)setAdLoading(false)})
    return()=>{active=false}
  },[selectedProject,projectConnections.length,period,performanceRefreshKey])

  useEffect(()=>{
    if(!selectedProject){setPosts([]);return}
    let active=true
    const loadPosts=()=>{
      fetch('/api/social/posts?projectId='+selectedProject,{cache:'no-store',credentials:'same-origin'})
        .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Publications indisponibles');return data})
        .then(data=>{if(active)setPosts(Array.isArray(data.posts)?data.posts:[])})
        .catch(e=>{if(active)setError(e instanceof Error?e.message:'Chargement des publications impossible.')})
    }
    loadPosts()
    const refreshTimer=window.setInterval(loadPosts,15000)
    return()=>{active=false;window.clearInterval(refreshTimer)}
  },[selectedProject])

  useEffect(()=>{
    const connection=selectedDetail?.kind==='connection'?selectedDetail.item:null
    if(!connection||!['facebook','instagram'].includes(connection.platform)){setPageInsights(null);setPageInsightsError('');setPageInsightsLoading(false);return}
    let active=true
    const endpoint=connection.platform==='instagram'?'/api/social/meta/instagram-insights':'/api/social/meta/page-insights'
    setPageInsights(null);setPageInsightsError('');setPageInsightsLoading(true)
    fetch(endpoint+'?connectionId='+connection.id+'&range='+period+'&refresh='+performanceRefreshKey,{cache:'no-store',credentials:'same-origin'})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Statistiques indisponibles.');return data})
      .then(data=>{if(active){setPageInsights(data);setPageInsightsError(Array.isArray(data.errors)?data.errors.join(' · '):'')}})
      .catch(error=>{if(active)setPageInsightsError(error instanceof Error?error.message:'Impossible de charger les statistiques du compte.')})
      .finally(()=>{if(active)setPageInsightsLoading(false)})
    return()=>{active=false}
  },[selectedDetail,period,performanceRefreshKey])

  useEffect(()=>{
    let active=true
    setAnalyticsLoading(true)
    fetch('/api/social/analytics?range='+period+(analyticsConnectionId!=='all'?'&connectionId='+encodeURIComponent(analyticsConnectionId):''),{cache:'no-store',credentials:'same-origin'})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Analyses unifiées indisponibles.');return data})
      .then(data=>{if(active)setUnifiedAnalytics(data)})
      .catch(()=>{if(active)setUnifiedAnalytics(null)})
      .finally(()=>{if(active)setAnalyticsLoading(false)})
    return()=>{active=false}
  },[period,performanceRefreshKey,projectConnections.length,analyticsConnectionId])

  function downloadReport(){
    if(!activeProject)return
    const rows:string[][]=[['Projet','Période','Type','Date','Élément','Indicateur / statut','Valeur','Source']]
    rows.push([activeProject.name,period,'Synthèse','', 'Comptes connectés','Total',String(projectConnections.filter(c=>c.status==='connected').length),'Base Social Media'])
    for(const item of [{platform:'facebook',label:'Pages Facebook'},{platform:'instagram',label:'Comptes Instagram'},{platform:'linkedin',label:'Comptes LinkedIn'},{platform:'tiktok',label:'Comptes TikTok'},{platform:'meta_ads',label:'Comptes publicitaires Meta'}])rows.push([activeProject.name,period,'Comptes','',item.label,'Connectés',String(projectConnections.filter(c=>c.platform===item.platform&&c.status==='connected').length),'Base Social Media'])
    if(unifiedAnalytics){
      const paid=unifiedAnalytics.totals.ads,organic=unifiedAnalytics.totals.organic
      for(const [label,value] of Object.entries(paid))rows.push([activeProject.name,period,'Synthèse payante','', 'Meta Ads',label,String(value??'N/D'),'Meta Marketing API'])
      for(const [label,value] of Object.entries(organic))rows.push([activeProject.name,period,'Synthèse organique','', 'Facebook & Instagram',label,String(value??'N/D'),'Meta Insights'])
      for(const account of unifiedAnalytics.platforms)for(const [label,value] of Object.entries(account.metrics))rows.push([activeProject.name,period,'Performance compte', '', account.accountName,label,String(value??'N/D'),account.platform])
    }
    if(insights){
      for(const [key,value] of Object.entries(insights.totals))rows.push([activeProject.name,period,'Performance Meta Ads','',key,'Total',String(value), 'Meta Marketing API'])
      for(const account of insights.accounts??[]){
        rows.push([activeProject.name,period,'Compte publicitaire','',account.accountName,'Impressions',String(account.impressions),'Meta Marketing API'],[activeProject.name,period,'Compte publicitaire','',account.accountName,'Couverture',String(account.reach),'Meta Marketing API'],[activeProject.name,period,'Compte publicitaire','',account.accountName,'Clics',String(account.clicks),'Meta Marketing API'],[activeProject.name,period,'Compte publicitaire','',account.accountName,'Dépenses',String(account.spend),insights.currency||'Devise Meta'],[activeProject.name,period,'Compte publicitaire','',account.accountName,'CTR (%)',String(account.ctr),'Meta Marketing API'],[activeProject.name,period,'Compte publicitaire','',account.accountName,'CPC',String(account.cpc),insights.currency||'Devise Meta'])
      }
      for(const point of insights.daily??[])rows.push([activeProject.name,period,'Performance quotidienne',point.date,'Tous les comptes','Impressions',String(point.impressions),'Meta Marketing API'],[activeProject.name,period,'Performance quotidienne',point.date,'Tous les comptes','Clics',String(point.clicks),'Meta Marketing API'],[activeProject.name,period,'Performance quotidienne',point.date,'Tous les comptes','Dépenses',String(point.spend),insights.currency||'Devise Meta'])
    }
    for(const campaign of adCampaigns){
      rows.push([activeProject.name,period,'Campagne Meta','',campaign.name,'Statut',campaign.status,'Meta Marketing API'],[activeProject.name,period,'Campagne Meta',campaign.start_time??'',campaign.name,'Objectif',campaign.objective,'Meta Marketing API'],[activeProject.name,period,'Campagne Meta',campaign.stop_time??'',campaign.name,'Compte',campaign.accountName,'Meta Marketing API'])
      if(campaign.daily_budget)rows.push([activeProject.name,period,'Campagne Meta','',campaign.name,'Budget quotidien',formatMetaBudget(campaign.daily_budget,campaign.currency),'Meta Marketing API'])
      if(campaign.lifetime_budget)rows.push([activeProject.name,period,'Campagne Meta','',campaign.name,'Budget total',formatMetaBudget(campaign.lifetime_budget,campaign.currency),'Meta Marketing API'])
      if(campaign.performance){const p=campaign.performance;for(const [label,value] of [['Impressions',p.impressions],['Couverture',p.reach],['Clics',p.clicks],['Dépenses',p.spend],['CTR (%)',p.ctr],['CPC',p.cpc],['CPM',p.cpm??null],['Résultats',p.results??null],['Coût par résultat',p.costPerResult??null]] as Array<[string,number|null]>)rows.push([activeProject.name,period,'Performance campagne','',campaign.name,label,String(value??'N/D'),campaign.currency||'Meta Marketing API'])}
    }
    for(const post of posts){
      const date=calendarPostDate(post)
      rows.push([activeProject.name,period,'Publication',date??'',post.account_name||post.platform,'Statut',post.status,'Social Media'],[activeProject.name,period,'Publication',date??'',post.account_name||post.platform,'Plateforme',post.platform,'Social Media'],[activeProject.name,period,'Publication',date??'',post.account_name||post.platform,'Texte',post.caption,'Social Media'],[activeProject.name,period,'Publication',date??'',post.account_name||post.platform,'Nombre de médias',String(post.media_urls?.length??0),'Social Media'])
    }
    const safeCsvCell = (value: unknown) => {
      const text = String(value ?? '')
      // Prevent spreadsheet formula execution when a report contains user-entered text.
      const trimmed = text.trimStart()
      const safe = (/^[=+@]/.test(trimmed) || trimmed.startsWith('-')) ? "'"+text : text
      return '"'+safe.replace(/"/g,'""')+'"'
    }
    const csv='\uFEFF'+rows.map(row=>row.map(safeCsvCell).join(';')).join('\r\n')
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='social-media-'+activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  async function saveSocialPost(){
    if(!selectedProject||!postConnectionId||!postCaption.trim())return
    setPostSaving(true);setError('')
    try{
      let uploadedUrls:string[]=[]
      if(postMediaFiles.length){
        const formData=new FormData()
        postMediaFiles.forEach(file=>formData.append('files',file))
        const uploadResponse=await fetch('/api/social/uploads?projectId='+selectedProject,{method:'POST',body:formData,credentials:'same-origin'})
        const uploadData=await uploadResponse.json()
        if(!uploadResponse.ok)throw new Error(uploadData.error||'Téléversement des médias impossible.')
        uploadedUrls=(uploadData.files??[]).map((file:{url:string})=>file.url)
      }
      const mediaUrls=[...postMediaUrls.split(/\n|,/).map(value=>value.trim()).filter(Boolean),...uploadedUrls]
      const response=await fetch('/api/social/posts',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({projectId:selectedProject,connectionId:postConnectionId,platform:postPlatform,caption:postCaption,mediaUrls,scheduledAt:postScheduledAt?new Date(postScheduledAt).toISOString():null})})
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Enregistrement impossible.')
      setNotice(data.message||'Publication enregistrée.');setPostCaption('');setPostMediaUrls('');setPostMediaFiles([]);setPostScheduledAt('')
      const list=await fetch('/api/social/posts?projectId='+selectedProject,{cache:'no-store'}).then(r=>r.json());setPosts(Array.isArray(list.posts)?list.posts:[])
    }catch(e){setError(e instanceof Error?e.message:'Enregistrement impossible.')}finally{setPostSaving(false)}
  }

  function startEditingSocialPost(post:SocialPost){
    if(!['draft','scheduled'].includes(post.status))return
    setEditingPostId(post.id)
    setPostPlatform(post.platform)
    setPostConnectionId(post.connection_id??null)
    setPostCaption(post.caption)
    setPostMediaUrls((post.media_urls??[]).join('\n'))
    setPostMediaFiles([])
    setPostScheduledAt(post.scheduled_at?new Date(new Date(post.scheduled_at).getTime()-new Date(post.scheduled_at).getTimezoneOffset()*60000).toISOString().slice(0,16):'')
    document.getElementById('social-publishing')?.scrollIntoView({behavior:'smooth',block:'start'})
  }

  function cancelEditingSocialPost(){
    setEditingPostId(null)
    setPostCaption('')
    setPostMediaUrls('')
    setPostMediaFiles([])
    setPostScheduledAt('')
    setPostConnectionId(null)
  }

  async function updateSocialPost(){
    if(!selectedProject||!editingPostId||!postCaption.trim())return
    setPostSaving(true);setError('')
    try{
      let uploadedUrls:string[]=[]
      if(postMediaFiles.length){
        const formData=new FormData()
        postMediaFiles.forEach(file=>formData.append('files',file))
        const uploadResponse=await fetch('/api/social/uploads?projectId='+selectedProject,{method:'POST',body:formData,credentials:'same-origin'})
        const uploadData=await uploadResponse.json()
        if(!uploadResponse.ok)throw new Error(uploadData.error||'Téléversement des médias impossible.')
        uploadedUrls=(uploadData.files??[]).map((file:{url:string})=>file.url)
      }
      const mediaUrls=[...postMediaUrls.split(/\n|,/).map(value=>value.trim()).filter(Boolean),...uploadedUrls]
      const response=await fetch('/api/social/posts',{method:'PATCH',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:editingPostId,projectId:selectedProject,caption:postCaption,mediaUrls,scheduledAt:postScheduledAt?new Date(postScheduledAt).toISOString():null})})
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Modification impossible.')
      setNotice(data.message||'Publication mise à jour.')
      cancelEditingSocialPost()
      const list=await fetch('/api/social/posts?projectId='+selectedProject,{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Actualisation impossible.');return d})
      setPosts(Array.isArray(list.posts)?list.posts:[])
    }catch(e){setError(e instanceof Error?e.message:'Modification impossible.')}finally{setPostSaving(false)}
  }

  async function deleteSocialPost(post:SocialPost){
    if(!selectedProject||!window.confirm('Supprimer définitivement ce brouillon / cette programmation ? Cette action ne peut pas être annulée.'))return
    setPostSaving(true);setError('')
    try{
      const response=await fetch('/api/social/posts',{method:'DELETE',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:post.id,projectId:selectedProject})})
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Suppression impossible.')
      setNotice(data.message||'Publication supprimée.')
      if(editingPostId===post.id)cancelEditingSocialPost()
      setPosts(current=>current.filter(item=>item.id!==post.id))
    }catch(e){setError(e instanceof Error?e.message:'Suppression impossible.')}finally{setPostSaving(false)}
  }

  async function createMetaCampaign(){
    if(!selectedProject||!adAccountId||!campaignName.trim())return
    setSaving(true);setError('')
    try{
      const response=await fetch('/api/social/meta/campaigns',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({projectId:selectedProject,connectionId:adAccountId,name:campaignName,objective:campaignObjective})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Création de campagne impossible.')
      setNotice('Campagne créée dans Meta et laissée en pause. Ajoutez ensuite un ensemble publicitaire et une création avant toute diffusion.')
      setCampaignName('')
      const list=await fetch('/api/social/meta/campaigns?projectId='+selectedProject+'&range='+period,{cache:'no-store'}).then(r=>r.json())
      setAdCampaigns(Array.isArray(list.campaigns)?list.campaigns:[])
    }catch(e){setError(e instanceof Error?e.message:'Création Meta impossible.')}
    finally{setSaving(false)}
  }

  async function updateMetaCampaign(campaign:AdCampaign,action:'pause'|'resume'|'archive'|'edit'){
    let name:string|undefined
    if(action==='pause'&&!window.confirm('Mettre cette campagne en pause dans Meta ?'))return
    if(action==='resume'&&!window.confirm('Réactiver cette campagne dans Meta ? La diffusion et les dépenses pourront reprendre.'))return
    if(action==='archive'&&!window.confirm('Archiver définitivement cette campagne dans Meta ?'))return
    if(action==='edit'){
      const value=window.prompt('Nouveau nom de campagne :',campaign.name)
      if(value===null)return
      name=value.trim()
      if(!name)return
    }
    setSaving(true);setError('')
    try{
      const response=await fetch('/api/social/meta/campaigns',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({action,connectionId:campaign.connectionId,campaignId:campaign.id,name})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Modification de campagne impossible.')
      setNotice(action==='pause'?'Campagne mise en pause dans Meta.':action==='resume'?'Campagne réactivée dans Meta.':action==='archive'?'Campagne archivée dans Meta.':'Nom de campagne modifié.')
      const list=await fetch('/api/social/meta/campaigns?range='+period,{cache:'no-store'}).then(r=>r.json())
      setAdCampaigns(Array.isArray(list.campaigns)?list.campaigns:[])
      setSelectedDetail(current=>current?.kind==='campaign'?{kind:'campaign',item:{...current.item,...(action==='edit'?{name}:{}),...(action!=='edit'?{status:data.status}:{})}}:current)
    }catch(e){setError(e instanceof Error?e.message:'Modification Meta impossible.')}
    finally{setSaving(false)}
  }

  function connectMeta(){
    window.location.assign('/api/social/meta/connect')
  }

  const renderConnectionGroup=(platform:string,sectionId:string,title:string,description:string)=>{
    const group=projectConnections.filter(connection=>connection.platform===platform)
    const meta=platformMeta[platform]??platformMeta.facebook
    const Icon=meta.icon
    return <section id={sectionId} key={platform} style={{marginTop:18,padding:18,border:'1px solid var(--border,#334155)',borderRadius:15,background:'var(--card,rgba(255,255,255,.015))',scrollMarginTop:90}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginBottom:14}}>
        <div style={{display:'flex',alignItems:'center',gap:10,minWidth:0}}>
          <span style={{width:38,height:38,display:'grid',placeItems:'center',borderRadius:11,background:meta.color+'18'}}><Icon size={21} color={meta.color}/></span>
          <div><h3 style={{margin:0,fontSize:17}}>{title}</h3><p style={{margin:'4px 0 0',fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{description}</p></div>
        </div>
        <span style={{fontSize:12,fontWeight:700,padding:'6px 10px',borderRadius:99,background:meta.color+'18',color:meta.color}}>{group.filter(c=>c.status==='connected').length} connecté(s)</span>
      </div>
      {group.length===0
        ? <div style={{padding:18,border:'1px dashed var(--border,#475569)',borderRadius:12,textAlign:'center',color:'var(--muted-foreground,#94a3b8)',fontSize:13}}>Aucun compte {title} connecté. Utilisez « Connecter Meta Business » pour importer vos comptes.</div>
        : <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,280px),1fr))',gap:10}}>
          {group.map(connection=><button type="button" key={connection.id} onClick={()=>setSelectedDetail({kind:'connection',item:connection})} aria-label={'Voir les détails du compte '+connection.account_name} style={{display:'flex',width:'100%',minWidth:0,textAlign:'left',alignItems:'center',justifyContent:'space-between',gap:12,padding:14,border:'1px solid var(--border,#334155)',borderRadius:12,background:'transparent',color:'inherit',cursor:'pointer'}}>
            <span style={{display:'flex',alignItems:'center',gap:11,minWidth:0}}>
              <span style={{width:36,height:36,flex:'0 0 36px',display:'grid',placeItems:'center',borderRadius:10,background:meta.color+'15'}}><Icon size={18} color={meta.color}/></span>
              <span style={{minWidth:0}}><strong style={{display:'block',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{connection.account_name}</strong><small style={{display:'block',marginTop:4,color:'var(--muted-foreground,#94a3b8)',overflowWrap:'anywhere'}}>{connection.provider_account_id}</small></span>
            </span>
            <span style={{fontSize:11,fontWeight:700,color:connection.status==='connected'?'#16a34a':'#d97706',whiteSpace:'nowrap'}}>{connection.status==='connected'?'Connecté':'À vérifier'}</span>
          </button>)}
        </div>}
    </section>
  }

  return <section className="workspace-section" style={{width:'100%',maxWidth:1540,marginInline:'auto',paddingInline:16,boxSizing:'border-box'}}>
    <div className="workspace-panel" style={{padding:24,marginBottom:20}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:16,alignItems:'center',flexWrap:'wrap'}}>
        <div><span className="settings-eyebrow">SOCIAL MEDIA & ADS MANAGER</span><h2 style={{margin:'8px 0 4px'}}>Tous vos réseaux, compte par compte</h2><p style={{margin:0,color:'var(--muted-foreground,#94a3b8)'}}>Connectez les vrais comptes sociaux et publicitaires via les API officielles.</p></div>
        <div style={{display:'flex',gap:8}}><button className="workspace-secondary" type="button" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={16}/> Actualiser</button></div>
      </div>
      {error&&<div role="alert" style={{marginTop:16,padding:12,borderRadius:12,background:'rgba(239,68,68,.09)',color:'#ef4444'}}><CircleAlert size={16} style={{display:'inline',marginRight:8}}/>{error}</div>}
      {notice&&<div role="status" style={{marginTop:16,padding:12,borderRadius:12,background:'rgba(34,197,94,.09)',color:'#16a34a'}}><CheckCircle2 size={16} style={{display:'inline',marginRight:8}}/>{notice}<button type="button" onClick={()=>setNotice('')} aria-label="Fermer" style={{float:'right',background:'none',border:0,cursor:'pointer'}}><X size={15}/></button></div>}
    </div>

    <div hidden={activeTab!=='accounts'} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(155px,1fr))',gap:10,marginBottom:16}}>
      {[{label:'Pages Facebook',platform:'facebook',color:'#1877f2'},{label:'Comptes Instagram',platform:'instagram',color:'#d9468f'},{label:'Comptes LinkedIn',platform:'linkedin',color:'#0a66c2'},{label:'Comptes TikTok',platform:'tiktok',color:'#64748b'},{label:'Comptes Meta Ads',platform:'meta_ads',color:'#6366f1'}].map(item=><div key={item.platform} className="workspace-panel" style={{padding:15,borderTop:'3px solid '+item.color}}><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{item.label}</span><strong style={{display:'block',fontSize:27,marginTop:6}}>{connections.filter(c=>c.platform===item.platform&&c.status==='connected').length}</strong><small style={{color:'var(--muted-foreground,#94a3b8)'}}>Vos comptes connectés</small></div>)}
    </div>
    {activeProject&&<nav className="social-suite-tabs" aria-label="Navigation Social Media">
      {([['dashboard','Vue d’ensemble',Activity],['accounts','Comptes connectés',Globe],['performance','Performance & Ads',BarChart3],['publications','Publications',CalendarDays],['reports','Rapports',FileDown]] as const).map(([id,label,Icon])=><button key={id} type="button" className={activeTab===id?'active':''} aria-current={activeTab===id?'page':undefined} onClick={()=>setActiveTab(id)}><Icon size={16}/><span>{label}</span>{id==='accounts'&&<small>{connections.filter(c=>c.status==='connected').length}</small>}{id==='publications'&&<small>{posts.length}</small>}</button>)}
    </nav>}
    {activeTab==='accounts'&&<div className="workspace-panel social-dashboard-panel" style={{marginBottom:16}}><div className="social-panel-heading"><div><span className="settings-eyebrow">ANALYSE DES COMPTES</span><h3>Répartition par plateforme</h3><p>Comptes actifs calculés depuis les connexions réelles.</p></div><span className="social-chart-total">{connections.filter(c=>c.status==='connected').length} connectés</span></div><div className="social-bars">{connectedPlatformStats.map(item=><div className="social-bar-row" key={item.platform}><span>{item.label}</span><div className="social-bar-track"><i style={{width:(item.count/Math.max(...connectedPlatformStats.map(x=>x.count),1)*100)+'%',background:item.color}}/></div><strong>{item.count}</strong></div>)}</div></div>}
    {activeTab==='dashboard'&&<section className="social-dashboard-grid" aria-label="Vue d’ensemble des statistiques">
      <div className="workspace-panel social-dashboard-panel"><div className="social-panel-heading"><div><span className="settings-eyebrow">RÉSUMÉ DES COMPTES</span><h3>Comptes connectés par plateforme</h3></div><span className="social-chart-total">{connections.filter(c=>c.status==='connected').length} actifs</span></div>
        <div className="social-bars">{connectedPlatformStats.map(item=><div className="social-bar-row" key={item.platform}><span>{item.label}</span><div className="social-bar-track"><i style={{width:(Math.max(...connectedPlatformStats.map(x=>x.count),1)>0?item.count/Math.max(...connectedPlatformStats.map(x=>x.count),1)*100:0)+'%',background:item.color}}/></div><strong>{item.count}</strong></div>)}</div>
      </div>
      <div className="workspace-panel social-dashboard-panel"><div className="social-panel-heading"><div><span className="settings-eyebrow">CONTENU SOCIAL</span><h3>État des publications</h3></div><span className="social-chart-total">{postStats.total} au total</span></div>
        <div className="social-status-grid">{[{label:'Publiées',value:postStats.published,color:'#16a34a'},{label:'Programmées',value:postStats.scheduled,color:'#6366f1'},{label:'En cours',value:postStats.publishing,color:'#0ea5e9'},{label:'Brouillons',value:postStats.drafts,color:'#d97706'},{label:'Échecs',value:postStats.failed,color:'#ef4444'}].map(item=><div key={item.label}><strong>{item.value}</strong><span>{item.label}</span><i style={{background:item.color,width:(postStats.total?item.value/postStats.total*100:0)+'%'}}/></div>)}</div>
        <div className="social-bars" style={{marginTop:16}}>{postStats.byPlatform.map(item=><div className="social-bar-row" key={item.platform}><span>{item.label}</span><div className="social-bar-track"><i style={{width:(postStats.total?item.count/postStats.total*100:0)+'%',background:item.color}}/></div><strong>{item.count}</strong></div>)}</div>
      </div>
      <div className="workspace-panel social-dashboard-panel social-dashboard-wide"><div className="social-panel-heading"><div><span className="settings-eyebrow">PERFORMANCE PUBLICITAIRE</span><h3>Évolution des impressions et des clics</h3><p>Valeurs quotidiennes récupérées depuis Meta Ads · période sélectionnée.</p></div><span className="social-chart-total">{dailyPerformance.length} jours</span></div>
        {dailyPerformance.length? <div className="social-daily-chart" role="img" aria-label="Graphique quotidien des impressions et clics">{dailyPerformance.map(point=><div className="social-daily-column" key={point.date} title={point.date+': '+formatMetric(point.impressions)+' impressions · '+formatMetric(point.clicks)+' clics'}><div className="social-daily-bars"><i style={{height:(point.impressions/dailyMax*100)+'%'}}/><b style={{height:(point.clicks/dailyClickMax*100)+'%'}}/></div><small>{new Date(point.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})}</small></div>)}</div>:<p className="social-chart-empty">Les données quotidiennes apparaîtront dès que Meta renverra des statistiques pour la période.</p>}
        <div className="social-chart-legend"><span><i/>Impressions</span><span><i/>Clics</span></div>
      </div>
    </section>}
    {loading?<div className="workspace-panel" style={{padding:24}}>Chargement des comptes…</div>:projects.length===0?<div className="workspace-panel" style={{padding:32,textAlign:'center'}}><Activity size={30} style={{margin:'0 auto 12px',opacity:.6}}/><h3>Aucun compte Social Media</h3><p style={{color:'var(--muted-foreground,#94a3b8)'}}>Aucun compte social n’est encore connecté. Utilisez « Connecter Meta Business » pour commencer.</p></div>:<>
      {activeProject&&<div hidden={activeTab!=='accounts'} className="workspace-panel" style={{padding:22}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'start',gap:12,flexWrap:'wrap'}}><div><span className="settings-eyebrow">ESPACE PERSONNEL</span><h2 style={{margin:'7px 0'}}>Mes comptes connectés</h2><p style={{margin:0,color:'var(--muted-foreground,#94a3b8)'}}>Connectez directement votre compte Meta Business. Vos pages et comptes publicitaires resteront associés à votre utilisateur.</p></div><button type="button" className="workspace-primary" onClick={connectMeta}><Globe size={16}/> Connecter Meta Business <ArrowUpRight size={15}/></button></div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12,marginTop:22}}>
          {['facebook','instagram','meta_ads','linkedin','tiktok'].map(platform=>{const meta=platformMeta[platform];const Icon=meta.icon;const count=projectConnections.filter(c=>c.platform===platform&&c.status==='connected').length;return <div key={platform} style={{padding:15,border:'1px solid var(--border,#334155)',borderRadius:13}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><span style={{display:'flex',gap:8,alignItems:'center'}}><Icon size={18} color={meta.color}/><strong>{meta.label}</strong></span><span style={{width:8,height:8,borderRadius:8,background:count?'#22c55e':'#94a3b8'}}/></div><p style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)',margin:'9px 0 0'}}>{count?count+' compte(s) connecté(s)':'Non connecté'}</p></div>})}
        </div>
        <div style={{marginTop:22}}>
          <div style={{marginBottom:12}}><h3 style={{margin:0}}>Comptes des réseaux sociaux</h3><p style={{margin:'5px 0 0',fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Chaque plateforme dispose de son propre espace pour faciliter la consultation et le suivi.</p></div>
          {renderConnectionGroup('facebook','social-facebook','Pages Facebook','Gérez les Pages Facebook que vous avez autorisées.')}
          {renderConnectionGroup('instagram','social-instagram','Comptes Instagram','Consultez les comptes Instagram professionnels et leurs connexions.')}
          <div id="social-other-accounts" style={{scrollMarginTop:90}}>
            <h3 style={{margin:'20px 0 10px',fontSize:16}}>Autres plateformes</h3>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,320px),1fr))',gap:12}}>
              {['linkedin','tiktok','meta_ads'].map(platform=>{
                const meta=platformMeta[platform];const Icon=meta.icon
                const group=projectConnections.filter(connection=>connection.platform===platform)
                return <section key={platform} style={{padding:15,border:'1px solid var(--border,#334155)',borderRadius:13}}>
                  <div style={{display:'flex',alignItems:'center',gap:9,marginBottom:10}}><Icon size={19} color={meta.color}/><strong>{meta.label}</strong><span style={{marginLeft:'auto',fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}>{group.length} compte(s)</span></div>
                  {group.length===0?<p style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)',margin:0}}>Aucun compte connecté.</p>:<div style={{display:'grid',gap:8}}>{group.map(connection=><button type="button" key={connection.id} onClick={()=>setSelectedDetail({kind:'connection',item:connection})} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,padding:10,border:'1px solid var(--border,#334155)',borderRadius:10,background:'transparent',color:'inherit',textAlign:'left',cursor:'pointer'}}><span style={{minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:13}}>{connection.account_name}</span><span style={{fontSize:11,color:connection.status==='connected'?'#16a34a':'#d97706'}}>{connection.status==='connected'?'Connecté':'À vérifier'}</span></button>)}</div>}
                </section>
              })}
            </div>
          </div>
        </div>
      </div>}
    </>}
    <div hidden={activeTab!=='performance'} id="social-performance" className="workspace-panel" style={{padding:22,marginTop:18}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><div style={{display:'flex',gap:10,alignItems:'center'}}><BarChart3 size={20}/><div><h3 style={{margin:0}}>Performance Meta Ads</h3><p style={{margin:'4px 0 0',fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Analyse des résultats de vos comptes publicitaires Meta</p></div></div><div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}><button type="button" className="workspace-secondary" onClick={()=>setPerformanceRefreshKey(value=>value+1)} disabled={adLoading}><RefreshCw size={15}/> {adLoading?'Synchronisation…':'Synchroniser'}</button><button type="button" className="workspace-secondary" onClick={downloadReport} disabled={!activeProject}><FileDown size={15}/> Exporter CSV</button><label style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Période <select value={period} onChange={e=>setPeriod(e.target.value as 'last_7d'|'last_30d'|'last_90d')} style={{marginLeft:7,padding:'8px 10px',borderRadius:9,border:'1px solid var(--border,#334155)',background:'var(--card,#111827)',color:'inherit'}}><option value="last_7d">7 derniers jours</option><option value="last_30d">30 derniers jours</option><option value="last_90d">90 derniers jours</option></select></label><label style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)',marginLeft:8}}>Compte <select value={analyticsConnectionId} onChange={e=>setAnalyticsConnectionId(e.target.value)} style={{marginLeft:7,padding:'8px 10px',borderRadius:9,border:'1px solid var(--border,#334155)',background:'var(--card,#111827)',color:'inherit',maxWidth:220}}><option value="all">Tous les comptes</option>{projectConnections.filter(c=>c.status==='connected'&&['facebook','instagram','meta_ads'].includes(c.platform)).map(c=><option key={c.id} value={String(c.id)}>{c.account_name} · {c.platform==='meta_ads'?'Meta Ads':c.platform}</option>)}</select></label><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{adLoading?'Synchronisation API…':insights?.successfulAccounts ? `${insights.successfulAccounts} compte(s) synchronisé(s) · Meta API` : adAccounts.length ? 'Compte connecté · données à vérifier' : 'En attente de compte publicitaire'}</span></div></div>
      <FacebookPagePerformance userId={userId} range={period} refreshKey={performanceRefreshKey} connectionsKey={projectConnections.filter(connection => connection.platform === "facebook" && connection.status === "connected").map(connection => connection.id).sort((a,b) => a-b).join(",")}/>
      {insightsError&&<div role="alert" style={{marginTop:16,padding:14,border:'1px solid rgba(245,158,11,.35)',borderRadius:12,background:'rgba(245,158,11,.08)',color:'var(--foreground)'}}><strong style={{display:'block',fontSize:13,marginBottom:5}}>Synchronisation Meta incomplète</strong><span style={{fontSize:12,lineHeight:1.6}}>{insightsError}</span><p style={{fontSize:12,margin:'8px 0 0',color:'var(--muted-foreground,#94a3b8)'}}>Vérifiez que le compte publicitaire autorise l’accès aux statistiques (ads_read) et que le jeton Meta est toujours valide.</p></div>}
      {insights?.comparison&&insights.comparison.successfulAccounts>0&&<section className="social-dashboard-panel" style={{marginTop:16}}><div className="social-panel-heading"><div><span className="settings-eyebrow">COMPARAISON DE PÉRIODES</span><h3>Évolution par rapport à la période précédente</h3><p>Comparaison de durées équivalentes · {insights.comparison.previousRange.since} au {insights.comparison.previousRange.until}</p></div><span className="social-chart-total">{insights.comparison.successfulAccounts} compte(s) comparé(s)</span></div><div className="social-status-grid">{([{label:'Impressions',key:'impressions'},{label:'Couverture',key:'reach'},{label:'Clics',key:'clicks'},{label:'Dépenses',key:'spend'}] as const).map(metric=>{const current=insights.totals[metric.key],previous=insights.comparison!.totals[metric.key],delta=previous===0?null:((current-previous)/previous)*100;return <div key={metric.key}><span>{metric.label}</span><strong>{formatMetric(current)}</strong><small style={{display:'block',marginTop:5,color:delta===null?'var(--muted-foreground,#94a3b8)':delta>=0?'#16a34a':'#ef4444'}}>{delta===null?'Base précédente nulle':(delta>0?'+':'')+formatMetric(delta)+'%'} vs période précédente</small></div>})}</div>{insights.comparison.failedAccounts>0&&<p style={{fontSize:11,color:'var(--muted-foreground,#94a3b8)',marginTop:10}}>Comparaison partielle : certaines données précédentes ne sont pas disponibles.</p>}</section>}
      {insights&&Number(insights.successfulAccounts??0)>0?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:10,marginTop:16}}>
        {[{label:'Impressions',value:insights.totals.impressions,icon:Eye},{label:'Couverture',value:insights.totals.reach,icon:Users},{label:'Clics',value:insights.totals.clicks,icon:MousePointerClick},{label:'Dépenses',value:insights.totals.spend.toFixed(2)+' '+(insights.currency||''),icon:Wallet},{label:'CTR',value:insights.totals.ctr.toFixed(2)+'%',icon:Activity},{label:'CPC',value:insights.totals.cpc.toFixed(2),icon:BarChart3}].map(item=>{const Icon=item.icon;return <div key={item.label} style={{padding:14,border:'1px solid var(--border,#334155)',borderRadius:12}}><span style={{display:'flex',justifyContent:'space-between',color:'var(--muted-foreground,#94a3b8)',fontSize:12}}>{item.label}<Icon size={15}/></span><strong style={{display:'block',fontSize:23,marginTop:8}}>{typeof item.value==='number'?new Intl.NumberFormat('fr-FR').format(item.value):item.value}</strong></div>})}
      </div>:<div style={{marginTop:14,padding:16,border:'1px dashed var(--border,#475569)',borderRadius:12}}><strong style={{fontSize:14}}>{adAccounts.length?'Aucune statistique récupérée':'Aucun compte publicitaire Meta connecté'}</strong><p style={{color:'var(--muted-foreground,#94a3b8)',fontSize:13,margin:'6px 0 0'}}>{adAccounts.length?'Le compte est bien enregistré, mais Meta ne retourne aucune donnée pour la période choisie. Vérifiez les autorisations et essayez une autre période.':'Connectez Meta Business puis autorisez l’accès aux comptes publicitaires pour afficher les performances.'}</p></div>}
      {insights&&insights.connectedAccounts>0&&<section aria-label="Évolution quotidienne des performances" style={{marginTop:16,padding:18,border:'1px solid var(--border,#334155)',borderRadius:15,background:'var(--card,rgba(255,255,255,.015))'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'start',gap:12,flexWrap:'wrap'}}><div><h4 style={{margin:0,fontSize:15}}>Évolution des performances</h4><p style={{margin:'5px 0 0',fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Impressions quotidiennes · source Meta Marketing API</p></div><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{dailyPerformance.length} jours de données</span></div>
        {dailyPerformance.length>0?<><div style={{marginTop:14,width:'100%',overflow:'hidden'}}><svg viewBox="0 0 700 200" role="img" aria-label="Courbe des impressions quotidiennes" style={{display:'block',width:'100%',height:'auto',minHeight:150}}><defs><linearGradient id="socialImpressionsFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#818cf8" stopOpacity=".28"/><stop offset="100%" stopColor="#818cf8" stopOpacity="0"/></linearGradient></defs>{[20,60,100,140,180].map(y=><line key={y} x1="0" x2="700" y1={y} y2={y} stroke="currentColor" opacity=".09" strokeDasharray="4 5"/>)}<polygon points={`0,180 ${dailyLinePoints} 700,180`} fill="url(#socialImpressionsFill)"/><polyline points={dailyLinePoints} fill="none" stroke="#818cf8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{dailyPerformance.map((point,index)=><circle key={point.date} cx={dailyPerformance.length>1?index/(dailyPerformance.length-1)*700:350} cy={180-(point.impressions/maxDailyImpressions)*160} r="3.5" fill="#a5b4fc"><title>{point.date}: {formatMetric(point.impressions)} impressions</title></circle>)}</svg></div><div style={{display:'flex',justifyContent:'space-between',fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}><span>{dailyPerformance[0]?.date}</span><span>{dailyPerformance[dailyPerformance.length-1]?.date}</span></div><div style={{display:'flex',gap:18,flexWrap:'wrap',marginTop:14,fontSize:12}}><span style={{display:'inline-flex',alignItems:'center',gap:7}}><span style={{width:18,height:3,borderRadius:9,background:'#818cf8'}}/>Impressions</span><span style={{color:'var(--muted-foreground,#94a3b8)'}}>Total : <strong style={{color:'inherit'}}>{formatMetric(insights.totals.impressions)}</strong></span><span style={{color:'var(--muted-foreground,#94a3b8)'}}>Clics : <strong style={{color:'inherit'}}>{formatMetric(insights.totals.clicks)}</strong></span></div>
        <div style={{marginTop:18,paddingTop:15,borderTop:'1px solid var(--border,#334155)'}}><div style={{display:'flex',justifyContent:'space-between',gap:10,marginBottom:10}}><strong style={{fontSize:13}}>Dépenses par jour</strong><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{insights.currency||'Devise Meta'}</span></div><div style={{display:'grid',gridTemplateColumns:`repeat(${dailyPerformance.length},minmax(2px,1fr))`,alignItems:'end',gap:3,height:76}}>{dailyPerformance.map(point=><div key={point.date} title={`${point.date} · ${formatMetric(point.spend)} ${insights.currency||''}`} style={{height:`${Math.max(4,(point.spend/maxDailySpend)*100)}%`,borderRadius:'4px 4px 1px 1px',background:'linear-gradient(180deg,#34d399,#059669)',opacity:.88,minWidth:2}}/>)}</div></div></>:<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)',marginTop:16}}>Aucune série quotidienne retournée par Meta pour cette période.</p>}
      </section>}
      {insights&&insights.connectedAccounts>0&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,320px),1fr))',gap:14,marginTop:16}}>
        <section aria-label="Dépenses par compte publicitaire" style={{padding:17,border:'1px solid var(--border,#334155)',borderRadius:14,background:'var(--card,rgba(255,255,255,.015))',minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:5}}><div><h4 style={{margin:0,fontSize:14}}>Dépenses par compte</h4><p style={{margin:'4px 0 0',fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Comparaison sur la période sélectionnée</p></div><Wallet size={18} style={{opacity:.65}}/></div>
          {accountPerformance.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Aucune donnée par compte disponible.</p>:<div style={{display:'grid',gap:14,marginTop:18}}>
            {accountPerformance.map(account=><div key={account.accountId} style={{minWidth:0}}>
              <div style={{display:'flex',justifyContent:'space-between',gap:10,fontSize:12,marginBottom:7}}><span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={account.accountName}>{account.accountName}</span><strong style={{whiteSpace:'nowrap'}}>{formatMetric(account.spend)} {insights.currency||''}</strong></div>
              <div role="img" aria-label={`Dépenses de ${account.accountName}: ${formatMetric(account.spend)} ${insights.currency||''}`} style={{height:9,background:'rgba(148,163,184,.14)',borderRadius:99,overflow:'hidden'}}><div style={{height:'100%',width:`${Math.max(0,Math.min(100,(account.spend/maxAccountSpend)*100))}%`,borderRadius:99,background:'linear-gradient(90deg,#6366f1,#a78bfa)',transition:'width .35s ease'}}/></div>
            </div>)}
          </div>}
        </section>
        <section aria-label="Répartition des campagnes par statut" style={{padding:17,border:'1px solid var(--border,#334155)',borderRadius:14,background:'var(--card,rgba(255,255,255,.015))',minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:5}}><div><h4 style={{margin:0,fontSize:14}}>Campagnes par statut</h4><p style={{margin:'4px 0 0',fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Vue d’ensemble des campagnes Meta</p></div><Megaphone size={18} style={{opacity:.65}}/></div>
          {campaignStatusStats.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)',marginTop:18}}>Aucune campagne à analyser pour vos comptes.</p>:<div style={{display:'grid',gap:14,marginTop:18}}>
            {campaignStatusStats.map(([status,count])=>{const color=status==='ACTIVE'?'#22c55e':status==='PAUSED'?'#f59e0b':status==='DELETED'||status==='ARCHIVED'?'#94a3b8':'#818cf8';return <div key={status}>
              <div style={{display:'flex',justifyContent:'space-between',gap:10,fontSize:12,marginBottom:7}}><span>{status==='ACTIVE'?'Actives':status==='PAUSED'?'En pause':status==='DELETED'?'Supprimées':status==='ARCHIVED'?'Archivées':status}</span><strong>{count}</strong></div>
              <div role="img" aria-label={`${count} campagne(s): ${status}`} style={{height:9,background:'rgba(148,163,184,.14)',borderRadius:99,overflow:'hidden'}}><div style={{height:'100%',width:`${(count/maxCampaignStatusCount)*100}%`,borderRadius:99,background:color,transition:'width .35s ease'}}/></div>
            </div>})}
          </div>}
          <div style={{display:'flex',justifyContent:'space-between',borderTop:'1px solid var(--border,#334155)',paddingTop:12,marginTop:16,fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}><span>Total des campagnes</span><strong style={{color:'inherit'}}>{adCampaigns.length}</strong></div>
        </section>
      </div>}
      {insights?.syncedAt&&<small style={{display:'block',marginTop:10,color:'var(--muted-foreground,#94a3b8)'}}>Dernière synchronisation : {new Date(insights.syncedAt).toLocaleString('fr-FR')} · {insights.successfulAccounts??0}/{insights.connectedAccounts??0} compte(s) OK</small>}
      <div style={{borderTop:'1px solid var(--border,#334155)',marginTop:22,paddingTop:20}}>
        <div style={{display:'flex',gap:10,alignItems:'center'}}><Megaphone size={19}/><h3 style={{margin:0}}>Créer une campagne Meta</h3></div>
        <p style={{color:'var(--muted-foreground,#94a3b8)',fontSize:13}}>La campagne sera créée directement dans le compte publicitaire et restera en pause par sécurité.</p>
        {adAccounts.length===0?<p style={{padding:12,borderRadius:10,background:'rgba(148,163,184,.07)',fontSize:13}}>Aucun compte publicitaire connecté. Connectez Meta Business pour importer vos comptes.</p>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:10,alignItems:'end'}}>
          <label className="settings-field"><span>Compte publicitaire</span><select value={adAccountId??''} onChange={e=>setAdAccountId(Number(e.target.value)||null)}><option value="">Sélectionner</option>{adAccounts.map(a=><option key={a.id} value={a.id}>{a.account_name}</option>)}</select></label>
          <label className="settings-field"><span>Nom de campagne</span><input value={campaignName} onChange={e=>setCampaignName(e.target.value)} placeholder="Ex. Campagne Leads Décembre" maxLength={240}/></label>
          <label className="settings-field"><span>Objectif</span><select value={campaignObjective} onChange={e=>setCampaignObjective(e.target.value)}><option value="OUTCOME_AWARENESS">Notoriété</option><option value="OUTCOME_TRAFFIC">Trafic</option><option value="OUTCOME_ENGAGEMENT">Interactions</option><option value="OUTCOME_LEADS">Prospects / Leads</option><option value="OUTCOME_SALES">Ventes</option><option value="OUTCOME_APP_PROMOTION">Promotion d’application</option></select></label>
          <button type="button" className="workspace-primary" onClick={()=>void createMetaCampaign()} disabled={saving||!adAccountId||!campaignName.trim()}><Plus size={15}/>{saving?'Création…':'Créer dans Meta (pause)'}</button>
        </div>}
        <div style={{marginTop:20}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:10}}><h4 style={{margin:0}}>Campagnes existantes <span style={{fontSize:12,fontWeight:500,color:'var(--muted-foreground,#94a3b8)'}}>({filteredCampaigns.length}/{adCampaigns.length})</span></h4><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input aria-label="Rechercher une campagne" value={campaignSearch} onChange={e=>setCampaignSearch(e.target.value)} placeholder="Rechercher une campagne…" style={{minWidth:190,padding:'8px 10px',borderRadius:9,border:'1px solid var(--border,#334155)',background:'var(--card,#111827)',color:'inherit'}}/><select aria-label="Filtrer par statut" value={campaignStatusFilter} onChange={e=>setCampaignStatusFilter(e.target.value)} style={{padding:'8px 10px',borderRadius:9,border:'1px solid var(--border,#334155)',background:'var(--card,#111827)',color:'inherit'}}><option value="all">Tous les statuts</option><option value="ACTIVE">Actives</option><option value="PAUSED">En pause</option><option value="ARCHIVED">Archivées</option></select></div></div>
          {adLoading?<p style={{fontSize:13}}>Chargement des campagnes…</p>:adCampaigns.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Aucune campagne récupérée depuis l’API Meta.</p>:filteredCampaigns.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Aucune campagne ne correspond à votre recherche.</p>:<div style={{display:'grid',gap:8}}>{filteredCampaigns.map(c=><div key={c.id} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:12,alignItems:'center',padding:12,border:'1px solid var(--border,#334155)',borderRadius:12}}><button type="button" onClick={()=>setSelectedDetail({kind:'campaign',item:c})} style={{display:'flex',minWidth:0,textAlign:'left',alignItems:'center',gap:10,border:0,padding:0,background:'transparent',color:'inherit',cursor:'pointer'}}><Megaphone size={18}/><span style={{minWidth:0}}><strong style={{display:'block',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{c.name}</strong><small style={{display:'block',color:'var(--muted-foreground,#94a3b8)'}}>{c.accountName} · {c.objective}</small><small style={{display:'block',marginTop:5,color:'var(--muted-foreground,#94a3b8)'}}>{c.performance?formatMetric(c.performance.spend)+' '+(c.currency||insights?.currency||'')+' dépensés · '+formatMetric(c.performance.clicks)+' clics · CTR '+formatMetric(c.performance.ctr)+'% · CPM '+formatMetric(c.performance.cpm??0):'Performance N/D pour cette période'}{(c.daily_budget||c.lifetime_budget)&&<span> · Budget {c.daily_budget?'quotidien '+formatMetaBudget(c.daily_budget,c.currency):'total '+formatMetaBudget(c.lifetime_budget,c.currency)}</span>}</small></span><ArrowUpRight size={14}/></button><span style={{display:'flex',alignItems:'center',gap:6,fontSize:12,flexWrap:'wrap',justifyContent:'flex-end'}}>{c.status}<button type="button" className="workspace-secondary" disabled={saving} onClick={()=>void updateMetaCampaign(c,'edit')} style={{padding:'6px 8px'}}>Modifier</button>{String(c.status).toUpperCase()==='PAUSED'?<button type="button" className="workspace-secondary" disabled={saving} onClick={()=>void updateMetaCampaign(c,'resume')} style={{padding:'6px 8px'}}>Reprendre</button>:String(c.status).toUpperCase()!=='ARCHIVED'&&<button type="button" className="workspace-secondary" disabled={saving} onClick={()=>void updateMetaCampaign(c,'pause')} style={{padding:'6px 8px'}}>Pause</button>}</span></div>)}</div>}
        </div>
      </div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:16,fontSize:12}}><span className="status-pill">Insights API</span><span className="status-pill">Meta Campaigns</span><span className="status-pill">Calendrier éditorial · prochaine étape</span><span className="status-pill">LinkedIn & TikTok · prochaine étape</span></div>
      <small style={{display:'block',marginTop:12,color:'var(--muted-foreground,#94a3b8)'}}><CalendarClock size={13} style={{display:'inline',verticalAlign:'middle'}}/> Une campagne seule ne diffuse aucune annonce : l’ensemble publicitaire, l’audience, le budget et la création restent à configurer avant publication.</small>
    </div>
    <section hidden={activeTab!=='publications'} id="social-publishing" className="workspace-panel" style={{padding:22,marginTop:18}}>
      <div className="social-status-grid" style={{marginBottom:20}}>{[{label:'Total',value:postStats.total,color:'#6366f1'},{label:'Publiées',value:postStats.published,color:'#16a34a'},{label:'Programmées',value:postStats.scheduled,color:'#6366f1'},{label:'Brouillons',value:postStats.drafts,color:'#d97706'},{label:'Échecs',value:postStats.failed,color:'#ef4444'}].map(item=><div key={item.label}><strong>{item.value}</strong><span>{item.label}</span><i style={{background:item.color,width:(postStats.total?item.value/postStats.total*100:0)+'%'}}/></div>)}</div>
      <div className="social-dashboard-panel" style={{marginBottom:20}}><div className="social-panel-heading"><div><span className="settings-eyebrow">RÉPARTITION ÉDITORIALE</span><h3>Publications par réseau</h3><p>Nombre de publications par plateforme, basé sur votre calendrier.</p></div></div><div className="social-bars">{postStats.byPlatform.map(item=><div className="social-bar-row" key={item.platform}><span>{item.label}</span><div className="social-bar-track"><i style={{width:(postStats.total?item.count/postStats.total*100:0)+'%',background:item.color}}/></div><strong>{item.count}</strong></div>)}</div></div>
      <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><span className="settings-eyebrow">CALENDRIER ÉDITORIAL</span><h3 style={{margin:'6px 0'}}>{editingPostId?'Modifier une publication':'Créer une publication'}</h3><p style={{margin:0,fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>{editingPostId?'Modifiez le texte, les médias ou la date de cette publication.':'Préparez un brouillon ou ajoutez-le au calendrier du projet sélectionné.'}</p></div><Send size={22}/></div>
      {projectConnections.filter(c=>['facebook','instagram','linkedin','tiktok'].includes(c.platform)&&c.status==='connected').length===0?<p style={{marginTop:16,padding:14,borderRadius:12,background:'rgba(148,163,184,.08)'}}>Aucun compte de publication disponible. Connectez d’abord une plateforme compatible.</p>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12,marginTop:16,alignItems:'end'}}>
        <label className="settings-field"><span>Plateforme</span><select value={postPlatform} disabled={Boolean(editingPostId)} onChange={e=>{setPostPlatform(e.target.value);setPostConnectionId(null)}}>{['facebook','instagram','linkedin','tiktok'].filter(platform=>projectConnections.some(c=>c.platform===platform&&c.status==='connected')).map(platform=><option key={platform} value={platform}>{platformMeta[platform]?.label||platform}</option>)}</select></label>
        <label className="settings-field"><span>Compte à utiliser</span><select value={postConnectionId??''} disabled={Boolean(editingPostId)} onChange={e=>setPostConnectionId(Number(e.target.value)||null)}><option value="">Sélectionner un compte</option>{projectConnections.filter(c=>c.platform===postPlatform&&c.status==='connected').map(c=><option key={c.id} value={c.id}>{c.account_name}</option>)}</select></label>
        <div style={{gridColumn:"1/-1",fontSize:12,color:"var(--muted-foreground,#94a3b8)"}}>En mode modification, la plateforme et le compte d’origine sont verrouillés pour éviter de déplacer une publication vers un autre compte.</div><label className="settings-field"><span>Date et heure (facultatif)</span><input type="datetime-local" value={postScheduledAt} min={new Date(Date.now()+60000).toISOString().slice(0,16)} onChange={e=>setPostScheduledAt(e.target.value)}/></label>
        <label className="settings-field" style={{gridColumn:'1/-1'}}><span>Texte de la publication</span><textarea value={postCaption} onChange={e=>setPostCaption(e.target.value)} rows={4} maxLength={5000} placeholder="Rédigez votre publication…" style={{width:'100%',resize:'vertical'}}/></label>
        <div style={{gridColumn:'1/-1',display:'grid',gap:10}}><label className="settings-field"><span>Ajouter des images ou vidéos / Reels</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" multiple onChange={e=>setPostMediaFiles(current=>[...current,...Array.from(e.target.files??[])].slice(0,10))}/><small style={{color:'var(--muted-foreground,#94a3b8)'}}>JPG, PNG, WEBP, GIF, MP4, MOV ou WEBM · 10 fichiers maximum · 100 Mo par fichier.</small></label>{postMediaFiles.length>0&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:10}}>{postMediaFiles.map((file,index)=><div key={file.name+file.lastModified+index} style={{minWidth:0,padding:8,border:'1px solid var(--border,#334155)',borderRadius:12}}><MediaFilePreview file={file}/><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:6,marginTop:8}}><span style={{minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:11}} title={file.name}>{file.name}</span><button type="button" className="workspace-secondary" onClick={()=>setPostMediaFiles(current=>current.filter((_,i)=>i!==index))} style={{padding:'5px 7px'}}>Retirer</button></div><small style={{fontSize:10,color:'var(--muted-foreground,#94a3b8)'}}>{(file.size/1024/1024).toFixed(1)} Mo</small></div>)}</div>}<label className="settings-field"><span>Ou URL(s) HTTPS des médias (facultatif)</span><textarea value={postMediaUrls} onChange={e=>setPostMediaUrls(e.target.value)} rows={2} placeholder="https://…" style={{width:'100%',resize:'vertical'}}/></label></div>
        <div className="social-post-preview" aria-live="polite" style={{gridColumn:'1/-1',marginTop:8,padding:16,border:'1px solid var(--border,#334155)',borderRadius:15,background:'var(--card,rgba(148,163,184,.035))'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:12}}><div><span className="settings-eyebrow">APERÇU EN DIRECT</span><h4 style={{margin:'4px 0 0'}}>Aperçu de la publication</h4></div><span style={{fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}>Simulation · non publiée</span></div>
          <div style={{width:'100%',maxWidth:520,margin:'0 auto',overflow:'hidden',border:'1px solid var(--border,#334155)',borderRadius:14,background:'var(--background,#fff)',color:'var(--foreground,#111827)',boxShadow:'0 8px 24px rgba(2,6,23,.08)'}}>
            <div style={{display:'flex',alignItems:'center',gap:10,padding:'12px 14px',borderBottom:'1px solid var(--border,#334155)'}}><span style={{display:'grid',placeItems:'center',width:36,height:36,borderRadius:11,background:(platformMeta[postPlatform]?.color||'#6366f1')+'18'}}>{(()=>{const Brand=platformMeta[postPlatform]?.icon||Globe;return <Brand size={20} color={platformMeta[postPlatform]?.color||'#6366f1'}/>})()}</span><span style={{minWidth:0,flex:1}}><strong style={{display:'block',fontSize:13}}>{projectConnections.find(c=>c.id===postConnectionId)?.account_name||'Votre compte'}</strong><small style={{color:'var(--muted-foreground,#94a3b8)'}}>{platformMeta[postPlatform]?.label||postPlatform} · {postScheduledAt?new Date(postScheduledAt).toLocaleString('fr-FR'):'Publication sans date'}</small></span><span style={{fontSize:10,fontWeight:700,padding:'5px 8px',borderRadius:20,background:'rgba(99,102,241,.1)',color:'#818cf8'}}>APERÇU</span></div>
            <div style={{padding:'14px 15px'}}><p style={{margin:0,minHeight:postCaption.trim()?0:42,fontSize:13,lineHeight:1.65,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{postCaption||'Le texte de votre publication apparaîtra ici…'}</p>
              {(postMediaFiles.length>0||postMediaUrls.split(/\n|,/).map(value=>value.trim()).filter(Boolean).length>0)&&<div className="social-post-preview-media" style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:5,marginTop:12}}>
                {postMediaFiles.map((file,index)=><div key={file.name+file.lastModified+index} style={{minWidth:0,overflow:'hidden',borderRadius:8,background:'#000'}}><MediaFilePreview file={file}/></div>)}
                {postMediaUrls.split(/\n|,/).map(value=>value.trim()).filter(value=>/^https:\/\//i.test(value)).slice(0,10).map((url,index)=><div key={url+index} style={{minWidth:0,overflow:'hidden',borderRadius:8,background:'rgba(148,163,184,.12)'}}>{/\.(mp4|mov|webm)(\?|$)/i.test(url)?<video src={url} controls muted playsInline style={{display:'block',width:'100%',height:145,objectFit:'cover'}}/>:<img src={url} alt="Aperçu du média" loading="lazy" style={{display:'block',width:'100%',height:145,objectFit:'cover'}}/>}</div>)}
              </div>}
              <div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',marginTop:12,paddingTop:10,borderTop:'1px solid var(--border,#334155)',fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}><span>{postCaption.length}/5000 caractères · {postMediaFiles.length+postMediaUrls.split(/\n|,/).map(value=>value.trim()).filter(Boolean).length} média(s)</span><span>{postScheduledAt?'Programmation prévue':'Brouillon'}</span></div>
            </div>
          </div>
        </div>
        <div style={{gridColumn:'1/-1',display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><button type="button" className="workspace-primary" onClick={()=>void(editingPostId?updateSocialPost():saveSocialPost())} disabled={postSaving||(!editingPostId&&!postConnectionId)||!postCaption.trim()}>{postSaving?'Enregistrement…':editingPostId?(postScheduledAt?'Enregistrer la reprogrammation':'Enregistrer les modifications'):(postScheduledAt?'Ajouter au calendrier':'Enregistrer le brouillon')}</button>{editingPostId&&<button type="button" className="workspace-secondary" onClick={cancelEditingSocialPost} disabled={postSaving}>Annuler</button>}<span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>La programmation est enregistrée dans le calendrier. L’envoi automatique nécessite toujours un worker de publication actif.</span></div>
      </div>}
      <div className="social-editorial-calendar" aria-label="Calendrier éditorial" style={{marginTop:22,paddingTop:18,borderTop:"1px solid var(--border,#334155)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:14}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}><CalendarDays size={19}/><div><h4 style={{margin:0}}>Calendrier éditorial</h4><small style={{color:"var(--muted-foreground,#94a3b8)"}}>{calendarPosts.length} publication(s) datée(s) · selon les filtres actifs</small></div></div>
          <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
            <div style={{display:"flex",gap:4}}><button type="button" className="workspace-secondary" aria-label="Période précédente" onClick={()=>setCalendarAnchor(date=>new Date(date.getFullYear(),date.getMonth()+(calendarMode==="month"?-1:0),calendarMode==="month"?1:date.getDate()-7))}><ChevronLeft size={16}/></button><button type="button" className="workspace-secondary" aria-label="Période suivante" onClick={()=>setCalendarAnchor(date=>new Date(date.getFullYear(),date.getMonth()+(calendarMode==="month"?1:0),calendarMode==="month"?1:date.getDate()+7))}><ChevronRight size={16}/></button></div>
            <button type="button" className="workspace-secondary" onClick={()=>setCalendarAnchor(new Date())}>Aujourd’hui</button>
            <div role="group" aria-label="Affichage du calendrier" style={{display:"flex",padding:3,gap:3,border:"1px solid var(--border,#334155)",borderRadius:10}}><button type="button" aria-pressed={calendarMode==="week"} onClick={()=>setCalendarMode("week")} className={calendarMode==="week"?"workspace-primary":"workspace-secondary"} style={{padding:"7px 10px"}}>Semaine</button><button type="button" aria-pressed={calendarMode==="month"} onClick={()=>setCalendarMode("month")} className={calendarMode==="month"?"workspace-primary":"workspace-secondary"} style={{padding:"7px 10px"}}>Mois</button></div>
          </div>
        </div>
        <div style={{display:"flex",justifyContent:"center",alignItems:"center",marginBottom:12}}><strong style={{fontSize:15,textTransform:"capitalize"}}>{calendarTitle}</strong></div>
        <div className="social-calendar-grid" style={{display:"grid",gridTemplateColumns:"repeat(7,minmax(0,1fr))",gap:5,minWidth:0}}>
          {["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"].map(day=><div key={day} style={{padding:"7px 4px",textAlign:"center",fontSize:11,fontWeight:750,color:"var(--muted-foreground,#94a3b8)"}}>{day}</div>)}
          {calendarDays.map(day=>{const key=socialCalendarDateKey(day);const dayPosts=calendarPostsByDay.get(key)??[];const inMonth=day.getMonth()===calendarAnchor.getMonth();const today=key===socialCalendarDateKey(new Date());const limit=calendarMode==="week"?5:2;return <div key={key} className="social-calendar-day" style={{minWidth:0,minHeight:calendarMode==="week"?150:112,padding:8,border:"1px solid "+(today?"rgba(99,102,241,.65)":"var(--border,#334155)"),borderRadius:10,background:today?"rgba(99,102,241,.07)":"var(--card,rgba(148,163,184,.025))",opacity:calendarMode==="month"&&!inMonth ? 0.48 : 1}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:4,marginBottom:7}}><strong style={{fontSize:12,color:today?"#818cf8":"inherit"}}>{day.getDate()}</strong>{dayPosts.length>0&&<span style={{fontSize:10,color:"var(--muted-foreground,#94a3b8)"}}>{dayPosts.length} post(s)</span>}</div>
            <div style={{display:"grid",gap:5}}>{dayPosts.slice(0,limit).map(post=><div key={post.id} title={post.caption} style={{padding:"5px 6px",minWidth:0,borderRadius:6,borderLeft:"3px solid "+(post.status==="published"?"#16a34a":post.status==="failed"?"#ef4444":"#818cf8"),background:"rgba(99,102,241,.09)",fontSize:10,lineHeight:1.35}}><strong style={{display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{platformMeta[post.platform]?.label||post.platform}</strong><span style={{display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",color:"var(--muted-foreground,#94a3b8)"}}>{post.caption}</span></div>)}{dayPosts.length>limit&&<small style={{color:"var(--muted-foreground,#94a3b8)"}}>+{dayPosts.length-limit} autre(s)</small>}</div>
          </div>})}
        </div>
        <div style={{display:"flex",gap:14,flexWrap:"wrap",marginTop:12,fontSize:11,color:"var(--muted-foreground,#94a3b8)"}}><span><i style={{display:"inline-block",width:8,height:8,borderRadius:8,background:"#818cf8",marginRight:6}}/>Programmée / brouillon daté</span><span><i style={{display:"inline-block",width:8,height:8,borderRadius:8,background:"#16a34a",marginRight:6}}/>Publiée</span><span><i style={{display:"inline-block",width:8,height:8,borderRadius:8,background:"#ef4444",marginRight:6}}/>Échec</span></div>
        {calendarPosts.length===0&&<p style={{fontSize:12,color:"var(--muted-foreground,#94a3b8)",margin:"12px 0 0"}}>Aucune publication datée à afficher. Les brouillons sans date restent visibles dans la liste ci-dessous.</p>}
      </div>
      <div style={{marginTop:22,borderTop:'1px solid var(--border,#334155)',paddingTop:16}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:12}}><div><h4 style={{margin:'0 0 4px'}}>Publications & calendrier</h4><small style={{color:'var(--muted-foreground,#94a3b8)'}}>{posts.filter(post=>post.status==='scheduled').length} programmée(s) · {posts.filter(post=>post.status==='draft').length} brouillon(s) · {posts.filter(post=>post.status==='published').length} publiée(s)</small></div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input aria-label="Rechercher une publication" value={postSearch} onChange={e=>setPostSearch(e.target.value)} placeholder="Rechercher…" style={{minWidth:150,padding:'8px 10px',borderRadius:9,border:'1px solid var(--border,#334155)',background:'var(--card,#111827)',color:'inherit'}}/><select aria-label="Filtrer les publications par plateforme" value={postListPlatformFilter} onChange={e=>setPostListPlatformFilter(e.target.value)} style={{padding:'8px 10px',borderRadius:9,border:'1px solid var(--border,#334155)',background:'var(--card,#111827)',color:'inherit'}}><option value="all">Toutes les plateformes</option>{['facebook','instagram','linkedin','tiktok'].map(platform=><option key={platform} value={platform}>{platformMeta[platform]?.label||platform}</option>)}</select><select aria-label="Filtrer les publications par statut" value={postStatusFilter} onChange={e=>setPostStatusFilter(e.target.value)} style={{padding:'8px 10px',borderRadius:9,border:'1px solid var(--border,#334155)',background:'var(--card,#111827)',color:'inherit'}}><option value="all">Tous les statuts</option><option value="scheduled">Programmées</option><option value="publishing">En cours</option><option value="draft">Brouillons</option><option value="published">Publiées</option><option value="failed">Échecs</option></select></div></div>{posts.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Aucun brouillon ou post programmé.</p>:filteredPosts.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Aucune publication ne correspond à votre recherche.</p>:<div style={{display:'grid',gap:8}}>{filteredPosts.map(post=><div key={post.id} style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',padding:12,border:'1px solid var(--border,#334155)',borderRadius:11}}><div style={{minWidth:0}}><strong>{platformMeta[post.platform]?.label||post.platform} · {post.account_name||'Compte'}</strong><p style={{margin:'5px 0',fontSize:13,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{post.caption}</p>{Array.isArray(post.media_urls)&&post.media_urls.length>0&&<div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'9px 0'}}>{post.media_urls.map((url,index)=>/\.(mp4|mov|webm)(\?|$)/i.test(url)?<video key={url+index} src={url} controls playsInline style={{width:150,height:105,objectFit:'cover',borderRadius:9,background:'#000'}}/>:<a key={url+index} href={url} target="_blank" rel="noreferrer" style={{display:'block',width:150,height:105}}><img src={url} alt="Média de la publication" loading="lazy" style={{width:'100%',height:'100%',objectFit:'cover',borderRadius:9,border:'1px solid var(--border,#334155)'}}/></a>)}</div>}<small style={{color:'var(--muted-foreground,#94a3b8)'}}>{post.scheduled_at?'Programmé : '+new Date(post.scheduled_at).toLocaleString('fr-FR'):'Sans programmation'} · {post.status}</small>{post.error_message&&<p role="alert" style={{margin:'6px 0 0',fontSize:12,color:'#ef4444',overflowWrap:'anywhere'}}>Détail : {post.error_message}</p>}</div><div style={{display:'flex',alignItems:'center',gap:7,flexWrap:'wrap',justifyContent:'flex-end'}}><span className="status-pill">{post.status==='scheduled'?'Programmé':post.status==='publishing'?'Publication en cours':post.status==='published'?'Publié':post.status==='failed'?'Échec':'Brouillon'}</span>{['draft','scheduled','failed'].includes(post.status)&&<><button type="button" className="workspace-secondary" onClick={()=>startEditingSocialPost(post)} disabled={postSaving} style={{padding:'7px 9px'}}>Modifier</button><button type="button" className="workspace-secondary" onClick={()=>void deleteSocialPost(post)} disabled={postSaving} style={{padding:'7px 9px',color:'#ef4444'}}>Supprimer</button></>}</div></div>)}</div>}</div>
    </section>
    <section hidden={activeTab!=='reports'} id="social-reports" className="workspace-panel" style={{padding:20,marginTop:18}}><div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 5px'}}>Rapports & export</h3><p style={{margin:0,fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Synthèse calculée à partir des données Meta et de votre calendrier éditorial.</p></div><button type="button" className="workspace-primary" onClick={downloadReport} disabled={!activeProject}><FileDown size={16}/> Télécharger le rapport CSV</button><button type="button" className="workspace-secondary" onClick={()=>window.print()}><FileDown size={16}/> Imprimer / PDF</button></div>
      <div style={{marginTop:18,padding:16,border:'1px solid var(--border,#334155)',borderRadius:14}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}><div><h4 style={{margin:'0 0 4px'}}>Vue unifiée · Publicité vs organique</h4><p style={{margin:0,fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Comparaison des données réellement retournées par les comptes Meta connectés.</p></div><span style={{fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}>{analyticsLoading?'Actualisation…':unifiedAnalytics?unifiedAnalytics.summary.connectedAccounts+' comptes analysés':'Données indisponibles'}</span></div>
        {unifiedAnalytics?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12,marginTop:14}}>
          <div style={{padding:14,borderRadius:11,background:'rgba(59,130,246,.07)',border:'1px solid rgba(59,130,246,.18)'}}><strong style={{fontSize:13}}>Meta Ads · Payant</strong><div style={{fontSize:22,fontWeight:800,marginTop:8}}>{formatMetric(unifiedAnalytics.totals.ads.spend)} <small style={{fontSize:11,fontWeight:500}}>{insights?.currency||'devise Meta'}</small></div><small style={{color:'var(--muted-foreground,#94a3b8)'}}>{formatMetric(unifiedAnalytics.totals.ads.impressions)} impressions · {formatMetric(unifiedAnalytics.totals.ads.clicks)} clics</small><div style={{display:'flex',gap:12,flexWrap:'wrap',fontSize:11,marginTop:10}}><span>CTR {formatMetric(unifiedAnalytics.totals.ads.ctr)}%</span><span>CPM {formatMetric(unifiedAnalytics.totals.ads.cpm)}</span><span>CPC {formatMetric(unifiedAnalytics.totals.ads.cpc)}</span><span>Résultats {formatMetric(unifiedAnalytics.totals.ads.results)}</span></div></div>
          <div style={{padding:14,borderRadius:11,background:'rgba(16,185,129,.07)',border:'1px solid rgba(16,185,129,.18)'}}><strong style={{fontSize:13}}>Facebook & Instagram · Organique</strong><div style={{fontSize:22,fontWeight:800,marginTop:8}}>{formatMetric(unifiedAnalytics.totals.organic.engagements)} <small style={{fontSize:11,fontWeight:500}}>interactions</small></div><small style={{color:'var(--muted-foreground,#94a3b8)'}}>{formatMetric(unifiedAnalytics.totals.organic.views)} vues · {formatMetric(unifiedAnalytics.totals.organic.reach)} couverture</small><div style={{display:'flex',gap:12,flexWrap:'wrap',fontSize:11,marginTop:10}}><span>Engagement {unifiedAnalytics.totals.organic.engagementRate===null?'N/D':formatMetric(unifiedAnalytics.totals.organic.engagementRate)+'%'}</span><span>{formatMetric(unifiedAnalytics.totals.organic.clicks)} clics / vues profil</span></div></div>
        </div>:<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)',marginTop:12}}>Connectez vos comptes Meta ou vérifiez les autorisations Insights pour afficher cette comparaison.</p>}
        {unifiedAnalytics && unifiedAnalytics.platforms && unifiedAnalytics.platforms.length>0 && <div style={{overflowX:'auto',marginTop:14}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}><thead><tr>{['Compte','Type','Vues / impressions','Couverture','Interactions / clics','Engagement'].map(label=><th key={label} style={{textAlign:'left',padding:'9px 8px',borderBottom:'1px solid var(--border,#334155)',color:'var(--muted-foreground,#94a3b8)'}}>{label}</th>)}</tr></thead><tbody>{unifiedAnalytics.platforms.map(account=><tr key={account.connectionId}><td style={{padding:'9px 8px',borderBottom:'1px solid var(--border,#334155)'}}>{account.accountName}</td><td style={{padding:'9px 8px',borderBottom:'1px solid var(--border,#334155)'}}>{account.platform==='meta_ads'?'Meta Ads':account.platform==='instagram'?'Instagram':'Facebook'}</td><td style={{padding:'9px 8px',borderBottom:'1px solid var(--border,#334155)'}}>{formatMetric(account.metrics.impressions??account.metrics.views??0)}</td><td style={{padding:'9px 8px',borderBottom:'1px solid var(--border,#334155)'}}>{formatMetric(account.metrics.reach??0)}</td><td style={{padding:'9px 8px',borderBottom:'1px solid var(--border,#334155)'}}>{formatMetric(account.metrics.clicks??account.metrics.engagements??0)}</td><td style={{padding:'9px 8px',borderBottom:'1px solid var(--border,#334155)'}}>{account.metrics.engagementRate===null||account.metrics.engagementRate===undefined?'N/D':formatMetric(account.metrics.engagementRate)+'%'}</td></tr>)}</tbody></table></div>}
        {unifiedAnalytics && unifiedAnalytics.errors && unifiedAnalytics.errors.length>0 && <details style={{marginTop:12,fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}><summary>{unifiedAnalytics.errors.length} avertissement(s) Meta · données partielles</summary><ul>{unifiedAnalytics.errors.map((message,index)=><li key={index}>{message}</li>)}</ul></details>}
      </div>
      <div style={{marginTop:18,padding:16,border:'1px solid var(--border,#334155)',borderRadius:14}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}><div><h4 style={{margin:'0 0 4px'}}>Campagnes les plus performantes</h4><p style={{margin:0,fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Classement selon les dépenses, clics et résultats retournés par Meta pour la période sélectionnée.</p></div><span style={{fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}>{adCampaigns.filter(c=>c.performance).length} campagnes avec statistiques</span></div>
        {adCampaigns.filter(c=>c.performance).length===0?<p style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)',marginTop:12}}>Aucune statistique de campagne disponible pour cette période.</p>:<div style={{display:'grid',gap:8,marginTop:12}}>{[...adCampaigns].filter(c=>c.performance).sort((a,b)=>(b.performance?.results??b.performance?.clicks??0)-(a.performance?.results??a.performance?.clicks??0)).slice(0,5).map((campaign,index)=><button key={campaign.connectionId+'-'+campaign.id} type="button" onClick={()=>setSelectedDetail({kind:'campaign',item:campaign})} style={{display:'grid',gridTemplateColumns:'26px minmax(0,1fr) auto',gap:10,alignItems:'center',padding:10,textAlign:'left',color:'inherit',background:'transparent',border:'1px solid var(--border,#334155)',borderRadius:10,cursor:'pointer'}}><strong style={{width:25,height:25,display:'grid',placeItems:'center',borderRadius:7,background:'rgba(59,130,246,.1)',fontSize:12}}>#{index+1}</strong><span style={{minWidth:0}}><strong style={{display:'block',fontSize:12,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{campaign.name}</strong><small style={{color:'var(--muted-foreground,#94a3b8)'}}>{campaign.accountName} · {campaign.status}</small></span><span style={{fontSize:11,textAlign:'right'}}><strong>{formatMetric(campaign.performance?.results??campaign.performance?.clicks??0)}</strong><small style={{display:'block',color:'var(--muted-foreground,#94a3b8)'}}>{campaign.performance?.results!==undefined?'Résultats':'Clics'} · {formatMetric(campaign.performance?.spend??0)} {campaign.currency||''}</small></span></button>)}</div>}
      </div>
      <SocialTopPosts range={period}/>
      <div className="social-status-grid" style={{marginTop:18}}>{[{label:'Impressions',value:formatMetric(insights?.totals.impressions??0)},{label:'Couverture',value:formatMetric(insights?.totals.reach??0)},{label:'Clics',value:formatMetric(insights?.totals.clicks??0)},{label:'CTR',value:(insights?.totals.ctr??0).toFixed(2)+'%'},{label:'Publications',value:String(postStats.total)},{label:'Campagnes',value:String(adCampaigns.length)}].map(item=><div key={item.label}><strong>{item.value}</strong><span>{item.label}</span><i style={{background:'#6366f1',width:'100%'}}/></div>)}</div>
      <div className="social-dashboard-panel" style={{marginTop:18}}><div className="social-panel-heading"><div><span className="settings-eyebrow">DÉPENSES QUOTIDIENNES</span><h3>Évolution des dépenses publicitaires</h3><p>Montants retournés par Meta Ads sur la période sélectionnée.</p></div><span className="social-chart-total">{dailyPerformance.length} jours</span></div>{dailyPerformance.length?<div className="social-daily-chart" role="img" aria-label="Évolution quotidienne des dépenses publicitaires">{dailyPerformance.map(point=><div className="social-daily-column" key={point.date} title={point.date+': '+formatMetric(point.spend)}><div className="social-daily-bars"><i style={{height:(point.spend/Math.max(maxDailySpend,0.01)*100)+'%',background:'#0ea5e9'}}/></div><small>{new Date(point.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})}</small></div>)}</div>:<p className="social-chart-empty">Aucune dépense quotidienne disponible pour cette période.</p>}</div>
      <p style={{marginTop:14,fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}>Les métriques indisponibles chez Meta ne sont pas estimées. Les compteurs utilisent uniquement les données réellement disponibles.</p></section>
    {selectedDetail&&<div className="email-activity-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setSelectedDetail(null)}}><section className="email-activity-dialog" role="dialog" aria-modal="true" aria-labelledby="social-detail-title"><div className="workspace-panel-header"><div><h2 id="social-detail-title">{selectedDetail.kind==='connection'?'Détails du compte':'Détails de la campagne'}</h2><span>{selectedDetail.kind==='connection'?'Informations du compte connecté':'Informations de la campagne Meta'}</span></div><button type="button" className="workspace-icon-button" onClick={()=>setSelectedDetail(null)} aria-label="Fermer"><X size={18}/></button></div>
    {selectedDetail.kind==='connection'?<div style={{paddingTop:18}}><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12}}>{[['Plateforme',platformMeta[selectedDetail.item.platform]?.label||selectedDetail.item.platform],['Nom du compte',selectedDetail.item.account_name],['Identifiant',selectedDetail.item.provider_account_id],['Statut',selectedDetail.item.status],['Dernière vérification',selectedDetail.item.last_checked_at?new Date(selectedDetail.item.last_checked_at).toLocaleString('fr-FR'):'Non disponible'],['Expiration du jeton',selectedDetail.item.token_expires_at?new Date(selectedDetail.item.token_expires_at).toLocaleString('fr-FR'):'Non communiquée']].map(([label,value])=><div key={label} style={{padding:13,border:'1px solid var(--border,#334155)',borderRadius:11}}><small style={{display:'block',color:'var(--muted-foreground,#94a3b8)',marginBottom:6}}>{label}</small><strong style={{fontSize:13,overflowWrap:'anywhere'}}>{value||'—'}</strong></div>)}{selectedDetail.item.account_url&&<a href={selectedDetail.item.account_url} target="_blank" rel="noreferrer" style={{gridColumn:'1/-1',color:'#818cf8'}}>Ouvrir le compte sur la plateforme <ArrowUpRight size={14} style={{display:'inline'}}/></a>}</div>{['facebook','instagram'].includes(selectedDetail.item.platform)&&<section style={{marginTop:20,padding:16,border:'1px solid var(--border,#334155)',borderRadius:13}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}><div><h3 style={{margin:0,fontSize:16}}>Performance {selectedDetail.item.platform==='instagram'?'de ce compte Instagram':'de cette Page Facebook'}</h3><p style={{margin:'5px 0 0',fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Données organiques Meta · {period==='last_7d'?'7 derniers jours':period==='last_90d'?'90 derniers jours':'30 derniers jours'}</p></div><button type="button" className="workspace-secondary" onClick={()=>setPerformanceRefreshKey(value=>value+1)} disabled={pageInsightsLoading}><RefreshCw size={14}/> Actualiser</button></div>{pageInsightsLoading?<p style={{marginTop:16,fontSize:13}}>Chargement des statistiques de la Page…</p>:null}{pageInsightsError&&<div role="alert" style={{marginTop:14,padding:12,borderRadius:10,background:'rgba(245,158,11,.08)',color:'var(--foreground)',fontSize:12}}>{pageInsightsError}<p style={{margin:'7px 0 0',color:'var(--muted-foreground,#94a3b8)'}}>Vérifiez l’autorisation read_insights et le rôle d’analyse sur cette Page. Les métriques indisponibles restent affichées N/D.</p></div>}{pageInsights&&<><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:9,marginTop:14}}>{[{label:selectedDetail.item.platform==='instagram'?'Vues':'Vues de contenu',value:pageInsights.metrics?.impressions,icon:Eye},{label:selectedDetail.item.platform==='instagram'?'Comptes touchés':'Spectateurs uniques',value:pageInsights.metrics?.reach,icon:Users},{label:selectedDetail.item.platform==='instagram'?'Vues du profil':'Clics CTA',value:pageInsights.metrics?.clicks,icon:MousePointerClick},{label:'Interactions',value:pageInsights.metrics?.engagements,icon:Activity}].map(metric=>{const Icon=metric.icon;return <div key={metric.label} style={{padding:12,border:'1px solid var(--border,#334155)',borderRadius:10}}><span style={{display:'flex',justifyContent:'space-between',fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}>{metric.label}<Icon size={14}/></span><strong style={{display:'block',fontSize:21,marginTop:7}}>{metric.value===null||metric.value===undefined?'N/D':new Intl.NumberFormat('fr-FR').format(metric.value)}</strong></div>})}</div>{pageInsights.daily?.length?<div style={{marginTop:16}}><h4 style={{fontSize:13,margin:'0 0 10px'}}>Évolution quotidienne · vues et interactions</h4><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(48px,1fr))',gap:7,alignItems:'end'}}>{pageInsights.daily.map(point=>{const max=Math.max(1,...pageInsights.daily!.map(day=>Math.max(day.impressions,day.engagements)));return <div key={point.date} title={point.date+' · '+formatMetric(point.impressions)+' vues · '+formatMetric(point.engagements)+' interactions'} style={{minWidth:0,textAlign:'center'}}><div style={{height:94,display:'flex',alignItems:'end',justifyContent:'center',gap:3,borderBottom:'1px solid var(--border,#334155)'}}><i style={{display:'block',width:9,height:Math.max(2,point.impressions/max*88),borderRadius:'4px 4px 0 0',background:'#6366f1'}}/><i style={{display:'block',width:9,height:Math.max(2,point.engagements/max*88),borderRadius:'4px 4px 0 0',background:'#0ea5e9'}}/></div><small style={{display:'block',fontSize:9,marginTop:5,color:'var(--muted-foreground,#94a3b8)'}}>{new Date(point.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})}</small></div>})}</div><div style={{display:'flex',gap:14,flexWrap:'wrap',marginTop:9,fontSize:11,color:'var(--muted-foreground,#94a3b8)'}}><span><i style={{display:'inline-block',width:8,height:8,borderRadius:8,background:'#6366f1',marginRight:5}}/>Vues</span><span><i style={{display:'inline-block',width:8,height:8,borderRadius:8,background:'#0ea5e9',marginRight:5}}/>Interactions</span></div></div>:<p style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)',marginTop:14}}>Aucune série quotidienne disponible pour cette période.</p>}<div style={{marginTop:12,padding:11,borderRadius:10,background:'rgba(59,130,246,.07)',fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{selectedDetail.item.platform==='instagram'?'Les statistiques Instagram organiques sont séparées des données publicitaires Meta Ads.':'Dépenses, CTR et CPC sont des indicateurs publicitaires, pas des statistiques organiques de Page. Consultez Performance Meta Ads pour les données des comptes publicitaires.'}</div>{pageInsights.syncedAt&&<small style={{display:'block',marginTop:10,color:'var(--muted-foreground,#94a3b8)'}}>Dernière synchronisation : {new Date(pageInsights.syncedAt).toLocaleString('fr-FR')}</small>}</>}</section>}</div>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12,paddingTop:18}}>{[['Nom',selectedDetail.item.name],['Identifiant Meta',selectedDetail.item.id],['Compte publicitaire',selectedDetail.item.accountName],['Objectif',selectedDetail.item.objective],['Statut',selectedDetail.item.status],['Budget quotidien',formatMetaBudget(selectedDetail.item.daily_budget,selectedDetail.item.currency)],['Budget total',formatMetaBudget(selectedDetail.item.lifetime_budget,selectedDetail.item.currency)],['Début',formatMetaDate(selectedDetail.item.start_time)],['Fin',formatMetaDate(selectedDetail.item.stop_time)],['Impressions',selectedDetail.item.performance?formatMetric(selectedDetail.item.performance.impressions):'N/D'],['Couverture',selectedDetail.item.performance?formatMetric(selectedDetail.item.performance.reach):'N/D'],['Clics',selectedDetail.item.performance?formatMetric(selectedDetail.item.performance.clicks):'N/D'],['Dépenses',selectedDetail.item.performance?formatMetric(selectedDetail.item.performance.spend)+' '+(insights?.currency||''):'N/D'],['CTR',selectedDetail.item.performance?formatMetric(selectedDetail.item.performance.ctr)+'%':'N/D'],['CPC',selectedDetail.item.performance?formatMetric(selectedDetail.item.performance.cpc)+' '+(insights?.currency||''):'N/D']].map(([label,value])=><div key={label} style={{padding:13,border:'1px solid var(--border,#334155)',borderRadius:11}}><small style={{display:'block',color:'var(--muted-foreground,#94a3b8)',marginBottom:6}}>{label}</small><strong style={{fontSize:13,overflowWrap:'anywhere'}}>{value||'—'}</strong></div>)}<MetaCampaignHierarchy connectionId={selectedDetail.item.connectionId} campaignId={selectedDetail.item.id}/></div>}</section></div>}
  </section>
}
