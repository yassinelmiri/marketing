'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, ArrowUpRight, BarChart3, CalendarClock, CheckCircle2, CircleAlert, Camera, BriefcaseBusiness, Globe, Plus, RefreshCw, ShieldCheck, Users, Video, X, Eye, MousePointerClick, Wallet, Megaphone } from 'lucide-react'

type Project = { id:number; name:string; description:string; color:string; is_active:boolean; member_count:number; connection_count:number }
type Member = { project_id:number; user_id:number }
type Connection = { id:number; project_id:number; platform:string; provider_account_id:string; account_name:string; account_url:string; status:string; connected_by?:number|null; token_expires_at:string|null; last_checked_at:string|null; metadata:Record<string,unknown> }
type User = { id:number; prenom:string; nom:string; email:string }
type Insights = { totals:{impressions:number;reach:number;clicks:number;spend:number;ctr:number;cpc:number}; errors:string[]; range:string; connectedAccounts:number; currency?:string|null }
type AdCampaign = { id:string; name:string; objective:string; status:string; connectionId:number; accountName:string }

const platformMeta:Record<string,{label:string;icon:typeof Globe;color:string}> = {
  facebook:{label:'Facebook Page',icon:Globe,color:'#1877f2'},
  instagram:{label:'Instagram',icon:Camera,color:'#d9468f'},
  meta_ads:{label:'Meta Ads',icon:BarChart3,color:'#1877f2'},
  linkedin:{label:'LinkedIn',icon:BriefcaseBusiness,color:'#0a66c2'},
  tiktok:{label:'TikTok',icon:Video,color:'#111827'},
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
  const [adCampaigns,setAdCampaigns]=useState<AdCampaign[]>([])
  const [adLoading,setAdLoading]=useState(false)
  const [campaignName,setCampaignName]=useState('')
  const [campaignObjective,setCampaignObjective]=useState('OUTCOME_TRAFFIC')
  const [adAccountId,setAdAccountId]=useState<number|null>(null)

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

  const adAccounts=useMemo(()=>projectConnections.filter(c=>c.platform==='meta_ads'&&c.status==='connected'),[projectConnections])
  useEffect(()=>{
    if(!selectedProject){setInsights(null);setAdCampaigns([]);return}
    let active=true;setAdLoading(true)
    Promise.all([
      fetch('/api/social/meta/insights?projectId='+selectedProject,{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Insights indisponibles');return d}),
      fetch('/api/social/meta/campaigns?projectId='+selectedProject,{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'Campagnes indisponibles');return d}),
    ]).then(([i,a])=>{if(active){setInsights(i);setAdCampaigns(Array.isArray(a.campaigns)?a.campaigns:[]);if(a.errors?.length)setError(a.errors.join(' · '))}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chargement des données Meta impossible.')}).finally(()=>{if(active)setAdLoading(false)})
    return()=>{active=false}
  },[selectedProject,projectConnections.length])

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

  return <section className="workspace-section">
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
        <div style={{marginTop:22}}><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,marginBottom:10}}><h3 style={{margin:0}}>Comptes connectés</h3><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{projectConnections.length} compte(s)</span></div>
          {projectConnections.length===0?<p style={{padding:18,borderRadius:12,background:'rgba(148,163,184,.07)',color:'var(--muted-foreground,#94a3b8)'}}>Aucun compte connecté. Utilisez « Connecter Meta Business » pour autoriser l’accès aux Pages, comptes Instagram professionnels et comptes publicitaires disponibles.</p>:<div style={{display:'grid',gap:8}}>{projectConnections.map(connection=>{const meta=platformMeta[connection.platform]??platformMeta.facebook;const Icon=meta.icon;return <div key={connection.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:12,border:'1px solid var(--border,#334155)',borderRadius:12}}><span style={{display:'flex',alignItems:'center',gap:10,minWidth:0}}><Icon size={18} color={meta.color}/><span style={{minWidth:0}}><strong style={{display:'block'}}>{connection.account_name}</strong><small style={{color:'var(--muted-foreground,#94a3b8)'}}>{meta.label} · {connection.provider_account_id}{isAdmin&&connection.connected_by?` · Responsable : ${users.find(u=>u.id===connection.connected_by)?.prenom??''} ${users.find(u=>u.id===connection.connected_by)?.nom??''}`:''}</small></span></span><span style={{fontSize:12,color:connection.status==='connected'?'#16a34a':'#d97706',whiteSpace:'nowrap'}}>{connection.status==='connected'?'Connecté':'À vérifier'}</span></div>})}</div>}
        </div>
        {isAdmin&&<div style={{marginTop:24,paddingTop:20,borderTop:'1px solid var(--border,#334155)'}}><h3 style={{margin:'0 0 10px'}}>Membres affectés au projet</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:8,maxHeight:230,overflow:'auto'}}>{users.map(member=><label key={member.id} style={{display:'flex',gap:9,alignItems:'center',padding:9,borderRadius:9,background:'rgba(148,163,184,.06)'}}><input type="checkbox" checked={selectedUsers.includes(member.id)} onChange={e=>setSelectedUsers(current=>e.target.checked?[...current,member.id]:current.filter(id=>id!==member.id))}/><span>{member.prenom} {member.nom}<small style={{display:'block',opacity:.65}}>{member.email}</small></span></label>)}</div><button type="button" className="workspace-primary" onClick={()=>void saveMembers()} disabled={saving} style={{marginTop:12}}>Enregistrer les membres</button></div>}
      </div>}
    </>}
    <div className="workspace-panel" style={{padding:22,marginTop:18}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><div style={{display:'flex',gap:10,alignItems:'center'}}><BarChart3 size={20}/><h3 style={{margin:0}}>Performance Meta Ads · 30 derniers jours</h3></div><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{adLoading?'Synchronisation API…':insights && insights.connectedAccounts > 0 ? 'Source : Meta Marketing API' : 'En attente de compte publicitaire'}</span></div>
      {insights&&insights.connectedAccounts>0?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:10,marginTop:16}}>
        {[{label:'Impressions',value:insights.totals.impressions,icon:Eye},{label:'Couverture',value:insights.totals.reach,icon:Users},{label:'Clics',value:insights.totals.clicks,icon:MousePointerClick},{label:'Dépenses',value:insights.totals.spend.toFixed(2)+' '+(insights.currency||''),icon:Wallet},{label:'CTR',value:insights.totals.ctr.toFixed(2)+'%',icon:Activity},{label:'CPC',value:insights.totals.cpc.toFixed(2),icon:BarChart3}].map(item=>{const Icon=item.icon;return <div key={item.label} style={{padding:14,border:'1px solid var(--border,#334155)',borderRadius:12}}><span style={{display:'flex',justifyContent:'space-between',color:'var(--muted-foreground,#94a3b8)',fontSize:12}}>{item.label}<Icon size={15}/></span><strong style={{display:'block',fontSize:23,marginTop:8}}>{typeof item.value==='number'?new Intl.NumberFormat('fr-FR').format(item.value):item.value}</strong></div>})}
      </div>:<p style={{color:'var(--muted-foreground,#94a3b8)',marginTop:14}}>{adAccounts.length?'Les statistiques seront affichées après la première synchronisation Meta.':'Connectez un compte publicitaire Meta pour afficher des chiffres réels.'}</p>}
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
        <div style={{marginTop:20}}><h4 style={{margin:'0 0 10px'}}>Campagnes existantes</h4>{adLoading?<p style={{fontSize:13}}>Chargement des campagnes…</p>:adCampaigns.length===0?<p style={{fontSize:13,color:'var(--muted-foreground,#94a3b8)'}}>Aucune campagne récupérée depuis l’API Meta.</p>:<div style={{display:'grid',gap:8}}>{adCampaigns.map(c=><div key={c.id} style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',padding:11,border:'1px solid var(--border,#334155)',borderRadius:10}}><span><strong>{c.name}</strong><small style={{display:'block',color:'var(--muted-foreground,#94a3b8)'}}>{c.accountName} · {c.objective}</small></span><span style={{display:'flex',alignItems:'center',gap:8,fontSize:12}}>{c.status}{String(c.status).toUpperCase()!=='PAUSED'&&<button type="button" className="workspace-secondary" disabled={saving} onClick={()=>void pauseMetaCampaign(c)} style={{padding:'6px 9px'}}>Pause</button>}</span></div>)}</div>}</div>
      </div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:16,fontSize:12}}><span className="status-pill">Insights API</span><span className="status-pill">Meta Campaigns</span><span className="status-pill">Calendrier éditorial · prochaine étape</span><span className="status-pill">LinkedIn & TikTok · prochaine étape</span></div>
      <small style={{display:'block',marginTop:12,color:'var(--muted-foreground,#94a3b8)'}}><CalendarClock size={13} style={{display:'inline',verticalAlign:'middle'}}/> Une campagne seule ne diffuse aucune annonce : l’ensemble publicitaire, l’audience, le budget et la création restent à configurer avant publication.</small>
    </div>
  </section>
}
