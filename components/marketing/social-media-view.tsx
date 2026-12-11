'use client'

import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react'
import { Activity, ArrowUpRight, BarChart3, CalendarClock, CheckCircle2, CircleAlert, Music2, BriefcaseBusiness, Globe, Plus, RefreshCw, ShieldCheck, Users, X, Eye, MousePointerClick, Wallet, Megaphone, FileDown, Send } from 'lucide-react'

type BrandIconProps = {size?:number;color?:string}
const FacebookBrandIcon = ({size=18,color='#1877f2'}:BrandIconProps) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path fill={color} d="M13.4 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.2v3.2H10V21h3.4z"/></svg>
const InstagramBrandIcon = ({size=18,color='#d9468f'}:BrandIconProps) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" stroke={color} strokeWidth="2"/><circle cx="12" cy="12" r="4" stroke={color} strokeWidth="2"/><circle cx="17.5" cy="6.7" r="1.2" fill={color}/></svg>
const LinkedinBrandIcon = ({size=18,color='#0a66c2'}:BrandIconProps) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path fill={color} d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V8.99h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.26 2.37 4.26 5.46v6.29ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V8.99h3.56v11.46ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.44c.98 0 1.79-.77 1.79-1.73V1.73C24 .77 23.19 0 22.21 0h.01Z"/></svg>
type Project = { id:number; name:string; description:string; color:string; is_active:boolean; member_count:number; connection_count:number }
type Member = { project_id:number; user_id:number }
type Connection = { id:number; project_id:number; platform:string; provider_account_id:string; account_name:string; account_url:string; status:string; connected_by?:number|null; token_expires_at:string|null; last_checked_at:string|null; metadata:Record<string,unknown> }
type User = { id:number; prenom:string; nom:string; email:string }
type Insights = { totals:{impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number}; accounts?:Array<{accountId:string;accountName:string;impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number}>; daily?:Array<{date:string;impressions:number;clicks:number;spend:number}>; errors:string[]; range:string; connectedAccounts:number; currency?:string|null }
type AdCampaign = { id:string; name:string; objective:string; status:string; connectionId:number; accountName:string }
type SocialPost = { id:number; platform:string; caption:string; status:string; scheduled_at:string|null; published_at:string|null; account_name?:string|null; media_urls?:string[]|null; created_at:string }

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

export function SocialMediaView({userId,isAdmin}:{userId:number;isAdmin:boolean}) {
  const [projects,setProjects]=useState<Project[]>([])
  const [members,setMembers]=useState<Member[]>([])
  const [connections,setConnections]=useState<Connection[]>([])
  const [users,setUsers]=useState<User[]>([])
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [name,setName]=useState('')
  const [description,setDescription]=useState('')
  const [selectedProject,setSelectedProject]=useState<number|null>(null)
  const [selectedUsers,setSelectedUsers]=useState<number[]>([])
  const [showCreate,setShowCreate]=useState(false)
  const [insights,setInsights]=useState<Insights|null>(null)
  const [period,setPeriod]=useState<'last_7d'|'last_30d'|'last_90d'>('last_30d')
  const [adCampaigns,setAdCampaigns]=useState<AdCampaign[]>([])
  const [adLoading,setAdLoading]=useState(false)
  const [campaignName,setCampaignName]=useState('')
  const [campaignObjective,setCampaignObjective]=useState('OUTCOME_TRAFFIC')
  const [adAccountId,setAdAccountId]=useState<number|null>(null)
  const [selectedDetail,setSelectedDetail]=useState<{kind:'connection';item:Connection}|{kind:'campaign';item:AdCampaign}|null>(null)
  const [posts,setPosts]=useState<SocialPost[]>([])
  const [postPlatform,setPostPlatform]=useState('facebook')
  const [postConnectionId,setPostConnectionId]=useState<number|null>(null)
  const [postCaption,setPostCaption]=useState('')
  const [postMediaUrls,setPostMediaUrls]=useState('')
  const [postMediaFiles,setPostMediaFiles]=useState<File[]>([])
  const [postScheduledAt,setPostScheduledAt]=useState('')
  const [postSaving,setPostSaving]=useState(false)

  const refresh=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      const response=await fetch('/api/social/projects',{cache:'no-store',credentials:'same-origin'})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Chargement impossible.')
      setProjects(Array.isArray(data.projects)?data.projects:[])
      setMembers(Array.isArray(data.members)?data.members:[])
      setConnections(Array.isArray(data.connections)?data.connections:[])
      setUsers(Array.isArray(data.users)?data.users:[])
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
  const projectConnections=useMemo(()=>connections.filter(c=>c.project_id===selectedProject),[connections,selectedProject])
  const projectMembers=useMemo(()=>members.filter(m=>m.project_id===selectedProject).map(m=>m.user_id),[members,selectedProject])

  useEffect(()=>{setSelectedUsers(projectMembers)},[selectedProject,projectMembers.join(',')])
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
  const formatMetric=(value:number)=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2}).format(Number.isFinite(value)?value:0)
  const dailyPerformance=insights?.daily??[]
  const maxDailyImpressions=Math.max(1,...dailyPerformance.map(point=>point.impressions))
  const maxDailySpend=Math.max(1,...dailyPerformance.map(point=>point.spend))
  const dailyLinePoints=dailyPerformance.map((point,index)=>`${dailyPerformance.length>1?index/(dailyPerformance.length-1)*700:350},${180-(point.impressions/maxDailyImpressions)*160}`).join(' ')

  useEffect(()=>{
    if(!selectedProject){setInsights(null);setAdCampaigns([]);return}
    let active=true;setAdLoading(true)
    Promise.all([
      fetch('/api/social/meta/insights?projectId='+selectedProject+'&range='+period,{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Insights indisponibles');return d}),
      fetch('/api/social/meta/campaigns?projectId='+selectedProject,{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Campagnes indisponibles');return d}),
    ]).then(([i,a])=>{if(active){setInsights(i);setAdCampaigns(Array.isArray(a.campaigns)?a.campaigns:[]);if(a.errors?.length)setError(a.errors.join(' · '))}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chargement des données Meta impossible.')}).finally(()=>{if(active)setAdLoading(false)})
    return()=>{active=false}
  },[selectedProject,projectConnections.length,period])

  useEffect(()=>{
    if(!selectedProject){setPosts([]);return}
    let active=true
    fetch('/api/social/posts?projectId='+selectedProject,{cache:'no-store'}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Publications indisponibles');return data}).then(data=>{if(active)setPosts(Array.isArray(data.posts)?data.posts:[])}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chargement des publications impossible.')})
    return()=>{active=false}
  },[selectedProject])

  function downloadReport(){
    if(!activeProject)return
    const rows:string[][]=[['Projet','Période','Indicateur','Valeur','Source'],[activeProject.name,period,'Comptes connectés',String(projectConnections.filter(c=>c.status==='connected').length),'Base Social Media']]
    for(const item of [{platform:'facebook',label:'Pages Facebook'},{platform:'instagram',label:'Comptes Instagram'},{platform:'linkedin',label:'Comptes LinkedIn'},{platform:'tiktok',label:'Comptes TikTok'},{platform:'meta_ads',label:'Comptes publicitaires Meta'}])rows.push([activeProject.name,period,item.label,String(projectConnections.filter(c=>c.platform===item.platform&&c.status==='connected').length),'Base Social Media'])
    if(insights){for(const [key,value] of Object.entries(insights.totals))rows.push([activeProject.name,period,key,String(value),'Meta Marketing API']);for(const account of insights.accounts??[])rows.push([activeProject.name,period,'Dépenses · '+account.accountName,String(account.spend),insights.currency||'Meta']);for(const point of insights.daily??[])rows.push([activeProject.name,point.date,'Impressions',String(point.impressions),'Meta Marketing API'],[activeProject.name,point.date,'Clics',String(point.clicks),'Meta Marketing API'],[activeProject.name,point.date,'Dépenses',String(point.spend),insights.currency||'Meta'])}
    const csv='\uFEFF'+rows.map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(';')).join('\r\n')
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='social-media-'+activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url)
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

  async function createProject(){
    if(!name.trim())return
    setSaving(true);setError('')
    try{
      const response=await fetch('/api/social/projects',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({action:'create',name,description})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Création impossible.')
      setName('');setDescription('');setShowCreate(false);await refresh();setSelectedProject(Number(data.project.id))
    }catch(e){setError(e instanceof Error?e.message:'Création impossible.')}
    finally{setSaving(false)}
  }

  async function saveMembers(){
    if(!selectedProject)return
    setSaving(true);setError('')
    try{
      const response=await fetch('/api/social/projects',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({action:'assign',projectId:selectedProject,userIds:selectedUsers})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Affectation impossible.')
      setNotice('Les membres du projet ont été mis à jour.');await refresh()
    }catch(e){setError(e instanceof Error?e.message:'Affectation impossible.')}
    finally{setSaving(false)}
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
      const list=await fetch('/api/social/meta/campaigns?projectId='+selectedProject,{cache:'no-store'}).then(r=>r.json())
      setAdCampaigns(Array.isArray(list.campaigns)?list.campaigns:[])
    }catch(e){setError(e instanceof Error?e.message:'Création Meta impossible.')}
    finally{setSaving(false)}
  }

  async function pauseMetaCampaign(campaign:AdCampaign){
    if(!selectedProject||!window.confirm('Mettre cette campagne en pause dans Meta ?'))return
    setSaving(true);setError('')
    try{
      const response=await fetch('/api/social/meta/campaigns',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({action:'pause',projectId:selectedProject,connectionId:campaign.connectionId,campaignId:campaign.id})})
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Mise en pause impossible.')
      setNotice('Campagne mise en pause dans Meta.')
      const list=await fetch('/api/social/meta/campaigns?projectId='+selectedProject,{cache:'no-store'}).then(r=>r.json());setAdCampaigns(Array.isArray(list.campaigns)?list.campaigns:[])
    }catch(e){setError(e instanceof Error?e.message:'Mise en pause impossible.')}finally{setSaving(false)}
  }

  function connectMeta(){
    if(!selectedProject)return
    window.location.assign('/api/social/meta/connect?projectId='+selectedProject)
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
        ? <div style={{padding:18,border:'1px dashed var(--border,#475569)',borderRadius:12,textAlign:'center',color:'var(--muted-foreground,#94a3b8)',fontSize:13}}>Aucun compte {title} associé à ce projet. Utilisez « Connecter Meta Business » pour importer les comptes disponibles.</div>
        : <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,280px),1fr))',gap:10}}>
          {group.map(connection=><button type="button" key={connection.id} onClick={()=>setSelectedDetail({kind:'connection',item:connection})} aria-label={'Voir les détails du compte '+connection.account_name} style={{display:'flex',width:'100%',minWidth:0,textAlign:'left',alignItems:'center',justifyContent:'space-between',gap:12,padding:14,border:'1px solid var(--border,#334155)',borderRadius:12,background:'transparent',color:'inherit',cursor:'pointer'}}>
            <span style={{display:'flex',alignItems:'center',gap:11,minWidth:0}}>
              <span style={{width:36,height:36,flex:'0 0 36px',display:'grid',placeItems:'center',borderRadius:10,background:meta.color+'15'}}><Icon size={18} color={meta.color}/></span>
              <span style={{minWidth:0}}><strong style={{display:'block',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{connection.account_name}</strong><small style={{display:'block',marginTop:4,color:'var(--muted-foreground,#94a3b8)',overflowWrap:'anywhere'}}>{connection.provider_account_id}{isAdmin&&connection.connected_by?(' · Responsable : '+(users.find(u=>u.id===connection.connected_by)?.prenom??'')+' '+(users.find(u=>u.id===connection.connected_by)?.nom??'')):''}</small></span>
            </span>
            <span style={{fontSize:11,fontWeight:700,color:connection.status==='connected'?'#16a34a':'#d97706',whiteSpace:'nowrap'}}>{connection.status==='connected'?'Connecté':'À vérifier'}</span>
          </button>)}
        </div>}
    </section>
  }

  return <section className="workspace-section" style={{width:'100%',maxWidth:1540,marginInline:'auto',paddingInline:16,boxSizing:'border-box'}}>
    <div className="workspace-panel" style={{padding:24,marginBottom:20}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:16,alignItems:'center',flexWrap:'wrap'}}>
        <div><span className="settings-eyebrow">SOCIAL MEDIA & ADS MANAGER</span><h2 style={{margin:'8px 0 4px'}}>Tous vos réseaux, projet par projet</h2><p style={{margin:0,color:'var(--muted-foreground,#94a3b8)'}}>Connectez les vrais comptes sociaux et publicitaires via les API officielles.</p></div>
        <div style={{display:'flex',gap:8}}><button className="workspace-secondary" type="button" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={16}/> Actualiser</button>{isAdmin&&<button className="workspace-primary" type="button" onClick={()=>setShowCreate(v=>!v)}><Plus size={16}/> Nouveau projet</button>}</div>
      </div>
      {error&&<div role="alert" style={{marginTop:16,padding:12,borderRadius:12,background:'rgba(239,68,68,.09)',color:'#ef4444'}}><CircleAlert size={16} style={{display:'inline',marginRight:8}}/>{error}</div>}
      {notice&&<div role="status" style={{marginTop:16,padding:12,borderRadius:12,background:'rgba(34,197,94,.09)',color:'#16a34a'}}><CheckCircle2 size={16} style={{display:'inline',marginRight:8}}/>{notice}<button type="button" onClick={()=>setNotice('')} aria-label="Fermer" style={{float:'right',background:'none',border:0,cursor:'pointer'}}><X size={15}/></button></div>}
      {showCreate&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12,marginTop:20,padding:16,border:'1px solid var(--border,#334155)',borderRadius:14}}>
        <label className="settings-field"><span>Nom du projet</span><input value={name} onChange={e=>setName(e.target.value)} placeholder="Ex. Nutridelta" maxLength={160}/></label>
        <label className="settings-field"><span>Description</span><input value={description} onChange={e=>setDescription(e.target.value)} placeholder="Description du projet" maxLength={3000}/></label>
        <div style={{display:'flex',alignItems:'end',gap:8}}><button type="button" className="workspace-primary" onClick={()=>void createProject()} disabled={saving||!name.trim()}>{saving?'Création…':'Créer le projet'}</button><button type="button" className="workspace-secondary" onClick={()=>setShowCreate(false)}>Annuler</button></div>
      </div>}
    </div>

    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(155px,1fr))',gap:10,marginBottom:16}}>
      {[{label:'Pages Facebook',platform:'facebook',color:'#1877f2'},{label:'Comptes Instagram',platform:'instagram',color:'#d9468f'},{label:'Comptes LinkedIn',platform:'linkedin',color:'#0a66c2'},{label:'Comptes TikTok',platform:'tiktok',color:'#64748b'},{label:'Comptes Meta Ads',platform:'meta_ads',color:'#6366f1'}].map(item=><div key={item.platform} className="workspace-panel" style={{padding:15,borderTop:'3px solid '+item.color}}><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{item.label}</span><strong style={{display:'block',fontSize:27,marginTop:6}}>{connections.filter(c=>c.platform===item.platform&&c.status==='connected').length}</strong><small style={{color:'var(--muted-foreground,#94a3b8)'}}>Tous les projets accessibles</small></div>)}
    </div>
    {activeProject&&<nav aria-label="Navigation du projet sélectionné" style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',padding:'8px 10px',marginBottom:16,borderBottom:'1px solid var(--border,#334155)',background:'var(--card,rgba(15,23,42,.94))',borderRadius:'12px 12px 0 0'}}>
      {[['#social-facebook','Facebook'],['#social-instagram','Instagram'],['#social-other-accounts','Autres comptes'],['#social-performance','Statistiques & Ads'],['#social-publishing','Publications'],['#social-reports','Rapports']].map(([href,label])=><a key={href} href={href} style={{whiteSpace:'nowrap',textDecoration:'none',padding:'10px 14px',borderRadius:9,fontSize:13,fontWeight:650,color:'var(--foreground)',background:'rgba(148,163,184,.09)',border:'1px solid var(--border,#334155)',transition:'background .2s ease'}}>{label}</a>)}
    </nav>}
    {loading?<div className="workspace-panel" style={{padding:24}}>Chargement des projets…</div>:projects.length===0?<div className="workspace-panel" style={{padding:32,textAlign:'center'}}><Activity size={30} style={{margin:'0 auto 12px',opacity:.6}}/><h3>Aucun projet Social Media</h3><p style={{color:'var(--muted-foreground,#94a3b8)'}}>{isAdmin?'Créez votre premier projet pour commencer à connecter ses comptes.':'Aucun projet ne vous a encore été attribué.'}</p></div>:<>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:12,marginBottom:18}}>
        {projects.map(project=><button type="button" key={project.id} onClick={()=>setSelectedProject(project.id)} style={{textAlign:'left',padding:17,borderRadius:15,border:selectedProject===project.id?'1px solid #8b5cf6':'1px solid var(--border,#334155)',background:selectedProject===project.id?'rgba(139,92,246,.10)':'var(--card,rgba(255,255,255,.02))',color:'inherit',cursor:'pointer'}}>
          <span style={{display:'block',width:9,height:9,borderRadius:9,background:project.color,marginBottom:12}}/><strong>{project.name}</strong><span style={{display:'flex',gap:14,marginTop:10,fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}><span><Users size={13} style={{display:'inline',verticalAlign:'middle'}}/> {project.member_count} membres</span><span><ShieldCheck size={13} style={{display:'inline',verticalAlign:'middle'}}/> {project.connection_count} connexions</span></span>
        </button>)}
      </div>
      {activeProject&&<div className="workspace-panel" style={{padding:22}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'start',gap:12,flexWrap:'wrap'}}><div><span className="settings-eyebrow">PROJET SÉLECTIONNÉ</span><h2 style={{margin:'7px 0'}}>{activeProject.name}</h2><p style={{margin:0,color:'var(--muted-foreground,#94a3b8)'}}>{activeProject.description||'Aucune description.'}</p></div><button type="button" className="workspace-primary" onClick={connectMeta}><Globe size={16}/> Connecter Meta Business <ArrowUpRight size={15}/></button></div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12,marginTop:22}}>
          {['facebook','instagram','meta_ads','linkedin','tiktok'].map(platform=>{const meta=platformMeta[platform];const Icon=meta.icon;const count=projectConnections.filter(c=>c.platform===platform&&c.status==='connected').length;return <div key={platform} style={{padding:15,border:'1px solid var(--border,#334155)',borderRadius:13}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><span style={{display:'flex',gap:8,alignItems:'center'}}><Icon size={18} color={meta.color}/><strong>{meta.label}</strong></span><span style={{width:8,height:8,borderRadius:8,background:count?'#22c55e':'#94a3b8'}}/></div><p style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)',margin:'9px 0 0'}}>{count?count+' compte(s) connecté(s)':'Non connecté'}</p></div>})}
        </div>
        <div style={{marginTop:22}}>
          <div style={{marginBottom:12}}><h3 style={{margin:0}}>Comptes des réseaux sociaux</h3><p style={{margin:'5px 0 0',fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Chaque plateforme dispose de son propre espace pour faciliter la consultation et le suivi.</p></div>
          {renderConnectionGroup('facebook','social-facebook','Pages Facebook','Gérez séparément les Pages Facebook de ce projet.')}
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
        </div>        {isAdmin&&<div style={{marginTop:24,paddingTop:20,borderTop:'1px solid var(--border,#334155)'}}><h3 style={{margin:'0 0 10px'}}>Membres affectés au projet</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:8,maxHeight:230,overflow:'auto'}}>{users.map(member=><label key={member.id} style={{display:'flex',gap:9,alignItems:'center',padding:9,borderRadius:9,background:'rgba(148,163,184,.06)'}}><input type="checkbox" checked={selectedUsers.includes(member.id)} onChange={e=>setSelectedUsers(current=>e.target.checked?[...current,member.id]:current.filter(id=>id!==member.id))}/><span>{member.prenom} {member.nom}<small style={{display:'block',opacity:.65}}>{member.email}</small></span></label>)}</div><button type="button" className="workspace-primary" onClick={()=>void saveMembers()} disabled={saving} style={{marginTop:12}}>Enregistrer les membres</button></div>}
      </div>}
    </>}
    <div id="social-performance" className="workspace-panel" style={{padding:22,marginTop:18}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><div style={{display:'flex',gap:10,alignItems:'center'}}><BarChart3 size={20}/><div><h3 style={{margin:0}}>Performance Meta Ads</h3><p style={{margin:'4px 0 0',fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Analyse des résultats publicitaires du projet</p></div></div><div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}><button type="button" className="workspace-secondary" onClick={downloadReport} disabled={!activeProject}><FileDown size={15}/> Exporter CSV</button><label style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>Période <select value={period} onChange={e=>setPeriod(e.target.value as 'last_7d'|'last_30d'|'last_90d')} style={{marginLeft:7,padding:'8px 10px',borderRadius:9,border:'1px solid var(--border,#334155)',background:'var(--card,#111827)',color:'inherit'}}><option value="last_7d">7 derniers jours</option><option value="last_30d">30 derniers jours</option><option value="last_90d">90 derniers jours</option></select></label><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{adLoading?'Synchronisation API…':insights && insights.connectedAccounts > 0 ? 'Données réelles · Meta API' : 'En attente de compte publicitaire'}</span></div></div>
      {insights&&insights.connectedAccounts>0?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:10,marginTop:16}}>
        {[{label:'Impressions',value:insights.totals.impressions,icon:Eye},{label:'Couverture',value:insights.totals.reach,icon:Users},{label:'Clics',value:insights.totals.clicks,icon:MousePointerClick},{label:'Dépenses',value:insights.totals.spend.toFixed(2)+' '+(insights.currency||''),icon:Wallet},{label:'CTR',value:insights.totals.ctr.toFixed(2)+'%',icon:Activity},{label:'CPC',value:insights.totals.cpc.toFixed(2),icon:BarChart3}].map(item=>{const Icon=item.icon;return <div key={item.label} style={{padding:14,border:'1px solid var(--border,#334155)',borderRadius:12}}><span style={{display:'flex',justifyContent:'space-between',color:'var(--muted-foreground,#94a3b8)',fontSize:12}}>{item.label}<Icon size={15}/></span><strong style={{display:'block',fontSize:23,marginTop:8}}>{typeof item.value==='number'?new Intl.NumberFormat('fr-FR').format(item.value):item.value}</strong></div>})}
      </div>:<p style={{color:'var(--muted-foreground,#94a3b8)',marginTop:14}}>{adAccounts.length?'Les statistiques seront affichées après la première synchronisation Meta.':'Connectez un compte publicitaire Meta pour afficher des chiffres réels.'}</p>}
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
          {campaignStatusStats.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)',marginTop:18}}>Aucune campagne à analyser pour ce projet.</p>:<div style={{display:'grid',gap:14,marginTop:18}}>
            {campaignStatusStats.map(([status,count])=>{const color=status==='ACTIVE'?'#22c55e':status==='PAUSED'?'#f59e0b':status==='DELETED'||status==='ARCHIVED'?'#94a3b8':'#818cf8';return <div key={status}>
              <div style={{display:'flex',justifyContent:'space-between',gap:10,fontSize:12,marginBottom:7}}><span>{status==='ACTIVE'?'Actives':status==='PAUSED'?'En pause':status==='DELETED'?'Supprimées':status==='ARCHIVED'?'Archivées':status}</span><strong>{count}</strong></div>
              <div role="img" aria-label={`${count} campagne(s): ${status}`} style={{height:9,background:'rgba(148,163,184,.14)',borderRadius:99,overflow:'hidden'}}><div style={{height:'100%',width:`${(count/maxCampaignStatusCount)*100}%`,borderRadius:99,background:color,transition:'width .35s ease'}}/></div>
            </div>})}
          </div>}
          <div style={{display:'flex',justifyContent:'space-between',borderTop:'1px solid var(--border,#334155)',paddingTop:12,marginTop:16,fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}><span>Total des campagnes</span><strong style={{color:'inherit'}}>{adCampaigns.length}</strong></div>
        </section>
      </div>}
      {insights && insights.errors.length > 0 && <p style={{color:'#d97706',fontSize:12,marginTop:10}}>{insights.errors.join(' · ')}</p>}
      <div style={{borderTop:'1px solid var(--border,#334155)',marginTop:22,paddingTop:20}}>
        <div style={{display:'flex',gap:10,alignItems:'center'}}><Megaphone size={19}/><h3 style={{margin:0}}>Créer une campagne Meta</h3></div>
        <p style={{color:'var(--muted-foreground,#94a3b8)',fontSize:13}}>La campagne sera créée directement dans le compte publicitaire et restera en pause par sécurité.</p>
        {adAccounts.length===0?<p style={{padding:12,borderRadius:10,background:'rgba(148,163,184,.07)',fontSize:13}}>Aucun compte publicitaire connecté à ce projet. Connectez Meta Business pour importer vos comptes.</p>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:10,alignItems:'end'}}>
          <label className="settings-field"><span>Compte publicitaire</span><select value={adAccountId??''} onChange={e=>setAdAccountId(Number(e.target.value)||null)}><option value="">Sélectionner</option>{adAccounts.map(a=><option key={a.id} value={a.id}>{a.account_name}</option>)}</select></label>
          <label className="settings-field"><span>Nom de campagne</span><input value={campaignName} onChange={e=>setCampaignName(e.target.value)} placeholder="Ex. Campagne Leads Décembre" maxLength={240}/></label>
          <label className="settings-field"><span>Objectif</span><select value={campaignObjective} onChange={e=>setCampaignObjective(e.target.value)}><option value="OUTCOME_AWARENESS">Notoriété</option><option value="OUTCOME_TRAFFIC">Trafic</option><option value="OUTCOME_ENGAGEMENT">Interactions</option><option value="OUTCOME_LEADS">Prospects / Leads</option><option value="OUTCOME_SALES">Ventes</option><option value="OUTCOME_APP_PROMOTION">Promotion d’application</option></select></label>
          <button type="button" className="workspace-primary" onClick={()=>void createMetaCampaign()} disabled={saving||!adAccountId||!campaignName.trim()}><Plus size={15}/>{saving?'Création…':'Créer dans Meta (pause)'}</button>
        </div>}
        <div style={{marginTop:20}}><h4 style={{margin:'0 0 10px'}}>Campagnes existantes</h4>{adLoading?<p style={{fontSize:13}}>Chargement des campagnes…</p>:adCampaigns.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Aucune campagne récupérée depuis l’API Meta.</p>:<div style={{display:'grid',gap:8}}>{adCampaigns.map(c=><div key={c.id} style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',padding:11,border:'1px solid var(--border,#334155)',borderRadius:10}}><button type="button" onClick={()=>setSelectedDetail({kind:'campaign',item:c})} style={{display:'flex',flex:1,minWidth:0,textAlign:'left',alignItems:'center',gap:10,border:0,padding:0,background:'transparent',color:'inherit',cursor:'pointer'}}><Megaphone size={18}/><span><strong>{c.name}</strong><small style={{display:'block',color:'var(--muted-foreground,#94a3b8)'}}>{c.accountName} · {c.objective}</small></span><ArrowUpRight size={14}/></button><span style={{display:'flex',alignItems:'center',gap:8,fontSize:12}}>{c.status}{String(c.status).toUpperCase()!=='PAUSED'&&<button type="button" className="workspace-secondary" disabled={saving} onClick={()=>void pauseMetaCampaign(c)} style={{padding:'6px 9px'}}>Pause</button>}</span></div>)}</div>}</div>
      </div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:16,fontSize:12}}><span className="status-pill">Insights API</span><span className="status-pill">Meta Campaigns</span><span className="status-pill">Calendrier éditorial · prochaine étape</span><span className="status-pill">LinkedIn & TikTok · prochaine étape</span></div>
      <small style={{display:'block',marginTop:12,color:'var(--muted-foreground,#94a3b8)'}}><CalendarClock size={13} style={{display:'inline',verticalAlign:'middle'}}/> Une campagne seule ne diffuse aucune annonce : l’ensemble publicitaire, l’audience, le budget et la création restent à configurer avant publication.</small>
    </div>
    <section id="social-publishing" className="workspace-panel" style={{padding:22,marginTop:18}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><span className="settings-eyebrow">CALENDRIER ÉDITORIAL</span><h3 style={{margin:'6px 0'}}>Créer une publication</h3><p style={{margin:0,fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Préparez un brouillon ou ajoutez-le au calendrier du projet sélectionné.</p></div><Send size={22}/></div>
      {projectConnections.filter(c=>['facebook','instagram','linkedin','tiktok'].includes(c.platform)&&c.status==='connected').length===0?<p style={{marginTop:16,padding:14,borderRadius:12,background:'rgba(148,163,184,.08)'}}>Aucun compte de publication disponible pour ce projet. Connectez d’abord une plateforme compatible.</p>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12,marginTop:16,alignItems:'end'}}>
        <label className="settings-field"><span>Plateforme</span><select value={postPlatform} onChange={e=>{setPostPlatform(e.target.value);setPostConnectionId(null)}}>{['facebook','instagram','linkedin','tiktok'].filter(platform=>projectConnections.some(c=>c.platform===platform&&c.status==='connected')).map(platform=><option key={platform} value={platform}>{platformMeta[platform]?.label||platform}</option>)}</select></label>
        <label className="settings-field"><span>Compte à utiliser</span><select value={postConnectionId??''} onChange={e=>setPostConnectionId(Number(e.target.value)||null)}><option value="">Sélectionner un compte</option>{projectConnections.filter(c=>c.platform===postPlatform&&c.status==='connected').map(c=><option key={c.id} value={c.id}>{c.account_name}</option>)}</select></label>
        <label className="settings-field"><span>Date et heure (facultatif)</span><input type="datetime-local" value={postScheduledAt} min={new Date(Date.now()+60000).toISOString().slice(0,16)} onChange={e=>setPostScheduledAt(e.target.value)}/></label>
        <label className="settings-field" style={{gridColumn:'1/-1'}}><span>Texte de la publication</span><textarea value={postCaption} onChange={e=>setPostCaption(e.target.value)} rows={4} maxLength={5000} placeholder="Rédigez votre publication…" style={{width:'100%',resize:'vertical'}}/></label>
        <div style={{gridColumn:'1/-1',display:'grid',gap:10}}><label className="settings-field"><span>Ajouter des images ou vidéos / Reels</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" multiple onChange={e=>setPostMediaFiles(current=>[...current,...Array.from(e.target.files??[])].slice(0,10))}/><small style={{color:'var(--muted-foreground,#94a3b8)'}}>JPG, PNG, WEBP, GIF, MP4, MOV ou WEBM · 10 fichiers maximum · 100 Mo par fichier.</small></label>{postMediaFiles.length>0&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:10}}>{postMediaFiles.map((file,index)=><div key={file.name+file.lastModified+index} style={{minWidth:0,padding:8,border:'1px solid var(--border,#334155)',borderRadius:12}}><MediaFilePreview file={file}/><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:6,marginTop:8}}><span style={{minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:11}} title={file.name}>{file.name}</span><button type="button" className="workspace-secondary" onClick={()=>setPostMediaFiles(current=>current.filter((_,i)=>i!==index))} style={{padding:'5px 7px'}}>Retirer</button></div><small style={{fontSize:10,color:'var(--muted-foreground,#94a3b8)'}}>{(file.size/1024/1024).toFixed(1)} Mo</small></div>)}</div>}<label className="settings-field"><span>Ou URL(s) HTTPS des médias (facultatif)</span><textarea value={postMediaUrls} onChange={e=>setPostMediaUrls(e.target.value)} rows={2} placeholder="https://…" style={{width:'100%',resize:'vertical'}}/></label></div>
        <div style={{gridColumn:'1/-1',display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><button type="button" className="workspace-primary" onClick={()=>void saveSocialPost()} disabled={postSaving||!postConnectionId||!postCaption.trim()}>{postSaving?'Enregistrement…':postScheduledAt?'Ajouter au calendrier':'Enregistrer le brouillon'}</button><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>La publication automatique et l’envoi réel nécessitent un worker et les autorisations API de la plateforme. Cette étape enregistre le brouillon ou la programmation.</span></div>
      </div>}
      <div style={{marginTop:22,borderTop:'1px solid var(--border,#334155)',paddingTop:16}}><h4 style={{margin:'0 0 10px'}}>Publications du projet</h4>{posts.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Aucun brouillon ou post programmé.</p>:<div style={{display:'grid',gap:8}}>{posts.map(post=><div key={post.id} style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',padding:12,border:'1px solid var(--border,#334155)',borderRadius:11}}><div style={{minWidth:0}}><strong>{platformMeta[post.platform]?.label||post.platform} · {post.account_name||'Compte'}</strong><p style={{margin:'5px 0',fontSize:13,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{post.caption}</p>{Array.isArray(post.media_urls)&&post.media_urls.length>0&&<div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'9px 0'}}>{post.media_urls.map((url,index)=>/\.(mp4|mov|webm)(\?|$)/i.test(url)?<video key={url+index} src={url} controls playsInline style={{width:150,height:105,objectFit:'cover',borderRadius:9,background:'#000'}}/>:<a key={url+index} href={url} target="_blank" rel="noreferrer" style={{display:'block',width:150,height:105}}><img src={url} alt="Média de la publication" loading="lazy" style={{width:'100%',height:'100%',objectFit:'cover',borderRadius:9,border:'1px solid var(--border,#334155)'}}/></a>)}</div>}<small style={{color:'var(--muted-foreground,#94a3b8)'}}>{post.scheduled_at?'Programmé : '+new Date(post.scheduled_at).toLocaleString('fr-FR'):'Brouillon'} · {post.status}</small></div><span className="status-pill">{post.status==='scheduled'?'Programmé':post.status==='published'?'Publié':post.status==='failed'?'Échec':'Brouillon'}</span></div>)}</div>}</div>
    </section>
    <section id="social-reports" className="workspace-panel" style={{padding:20,marginTop:18}}><div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 5px'}}>Rapports & export</h3><p style={{margin:0,fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Téléchargez les comptes du projet et les métriques Meta disponibles pour la période sélectionnée.</p></div><button type="button" className="workspace-primary" onClick={downloadReport} disabled={!activeProject}><FileDown size={16}/> Télécharger le rapport CSV</button></div></section>
    {selectedDetail&&<div className="email-activity-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setSelectedDetail(null)}}><section className="email-activity-dialog" role="dialog" aria-modal="true" aria-labelledby="social-detail-title"><div className="workspace-panel-header"><div><h2 id="social-detail-title">{selectedDetail.kind==='connection'?'Détails du compte':'Détails de la campagne'}</h2><span>{selectedDetail.kind==='connection'?'Informations du compte connecté':'Informations de la campagne Meta'}</span></div><button type="button" className="workspace-icon-button" onClick={()=>setSelectedDetail(null)} aria-label="Fermer"><X size={18}/></button></div>
    {selectedDetail.kind==='connection'?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12,paddingTop:18}}>{[['Plateforme',platformMeta[selectedDetail.item.platform]?.label||selectedDetail.item.platform],['Nom du compte',selectedDetail.item.account_name],['Identifiant',selectedDetail.item.provider_account_id],['Statut',selectedDetail.item.status],['Dernière vérification',selectedDetail.item.last_checked_at?new Date(selectedDetail.item.last_checked_at).toLocaleString('fr-FR'):'Non disponible'],['Expiration du jeton',selectedDetail.item.token_expires_at?new Date(selectedDetail.item.token_expires_at).toLocaleString('fr-FR'):'Non communiquée']].map(([label,value])=><div key={label} style={{padding:13,border:'1px solid var(--border,#334155)',borderRadius:11}}><small style={{display:'block',color:'var(--muted-foreground,#94a3b8)',marginBottom:6}}>{label}</small><strong style={{fontSize:13,overflowWrap:'anywhere'}}>{value||'—'}</strong></div>)}{selectedDetail.item.account_url&&<a href={selectedDetail.item.account_url} target="_blank" rel="noreferrer" style={{gridColumn:'1/-1',color:'#818cf8'}}>Ouvrir le compte sur la plateforme <ArrowUpRight size={14} style={{display:'inline'}}/></a>}</div>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12,paddingTop:18}}>{[['Nom',selectedDetail.item.name],['Identifiant Meta',selectedDetail.item.id],['Compte publicitaire',selectedDetail.item.accountName],['Objectif',selectedDetail.item.objective],['Statut',selectedDetail.item.status]].map(([label,value])=><div key={label} style={{padding:13,border:'1px solid var(--border,#334155)',borderRadius:11}}><small style={{display:'block',color:'var(--muted-foreground,#94a3b8)',marginBottom:6}}>{label}</small><strong style={{fontSize:13,overflowWrap:'anywhere'}}>{value||'—'}</strong></div>)}</div>}</section></div>}
  </section>
}
