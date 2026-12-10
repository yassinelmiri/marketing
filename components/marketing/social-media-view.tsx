'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, ArrowUpRight, BarChart3, CalendarClock, CheckCircle2, CircleAlert, Facebook, Instagram, Linkedin, Plus, RefreshCw, ShieldCheck, Users, Video, X } from 'lucide-react'

type Project = { id:number; name:string; description:string; color:string; is_active:boolean; member_count:number; connection_count:number }
type Member = { project_id:number; user_id:number }
type Connection = { id:number; project_id:number; platform:string; provider_account_id:string; account_name:string; account_url:string; status:string; token_expires_at:string|null; last_checked_at:string|null; metadata:Record<string,unknown> }
type User = { id:number; prenom:string; nom:string; email:string }

const platformMeta:Record<string,{label:string;icon:typeof Facebook;color:string}> = {
  facebook:{label:'Facebook Page',icon:Facebook,color:'#1877f2'},
  instagram:{label:'Instagram',icon:Instagram,color:'#d9468f'},
  meta_ads:{label:'Meta Ads',icon:BarChart3,color:'#1877f2'},
  linkedin:{label:'LinkedIn',icon:Linkedin,color:'#0a66c2'},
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
    if(result==='meta-connected'){setNotice('Meta est connecté. Les Pages, comptes Instagram professionnels et comptes publicitaires accessibles ont été importés.');void refresh()}
    if(result==='meta-error')setError('La connexion Meta n’a pas abouti. Vérifiez les autorisations et la configuration OAuth.')
    if(result){params.delete('social');params.delete('project');const query=params.toString();window.history.replaceState({},'',window.location.pathname+(query?'?'+query:''))}
  },[refresh])

  const activeProject=projects.find(p=>p.id===selectedProject)??null
  const projectConnections=useMemo(()=>connections.filter(c=>c.project_id===selectedProject),[connections,selectedProject])
  const projectMembers=useMemo(()=>members.filter(m=>m.project_id===selectedProject).map(m=>m.user_id),[members,selectedProject])

  useEffect(()=>{setSelectedUsers(projectMembers)},[selectedProject,projectMembers.join(',')])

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
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'start',gap:12,flexWrap:'wrap'}}><div><span className="settings-eyebrow">PROJET SÉLECTIONNÉ</span><h2 style={{margin:'7px 0'}}>{activeProject.name}</h2><p style={{margin:0,color:'var(--muted-foreground,#94a3b8)'}}>{activeProject.description||'Aucune description.'}</p></div><button type="button" className="workspace-primary" onClick={connectMeta}><Facebook size={16}/> Connecter Meta Business <ArrowUpRight size={15}/></button></div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12,marginTop:22}}>
          {['facebook','instagram','meta_ads','linkedin','tiktok'].map(platform=>{const meta=platformMeta[platform];const Icon=meta.icon;const count=projectConnections.filter(c=>c.platform===platform&&c.status==='connected').length;return <div key={platform} style={{padding:15,border:'1px solid var(--border,#334155)',borderRadius:13}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><span style={{display:'flex',gap:8,alignItems:'center'}}><Icon size={18} color={meta.color}/><strong>{meta.label}</strong></span><span style={{width:8,height:8,borderRadius:8,background:count?'#22c55e':'#94a3b8'}}/></div><p style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)',margin:'9px 0 0'}}>{count?count+' compte(s) connecté(s)':'Non connecté'}</p></div>})}
        </div>
        <div style={{marginTop:22}}><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,marginBottom:10}}><h3 style={{margin:0}}>Comptes connectés</h3><span style={{fontSize:12,color:'var(--muted-foreground,#94a3b8)'}}>{projectConnections.length} compte(s)</span></div>
          {projectConnections.length===0?<p style={{padding:18,borderRadius:12,background:'rgba(148,163,184,.07)',color:'var(--muted-foreground,#94a3b8)'}}>Aucun compte connecté. Utilisez « Connecter Meta Business » pour autoriser l’accès aux Pages, comptes Instagram professionnels et comptes publicitaires disponibles.</p>:<div style={{display:'grid',gap:8}}>{projectConnections.map(connection=>{const meta=platformMeta[connection.platform]??platformMeta.facebook;const Icon=meta.icon;return <div key={connection.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:12,border:'1px solid var(--border,#334155)',borderRadius:12}}><span style={{display:'flex',alignItems:'center',gap:10,minWidth:0}}><Icon size={18} color={meta.color}/><span style={{minWidth:0}}><strong style={{display:'block'}}>{connection.account_name}</strong><small style={{color:'var(--muted-foreground,#94a3b8)'}}>{meta.label} · {connection.provider_account_id}</small></span></span><span style={{fontSize:12,color:connection.status==='connected'?'#16a34a':'#d97706',whiteSpace:'nowrap'}}>{connection.status==='connected'?'Connecté':'À vérifier'}</span></div>})}</div>}
        </div>
        {isAdmin&&<div style={{marginTop:24,paddingTop:20,borderTop:'1px solid var(--border,#334155)'}}><h3 style={{margin:'0 0 10px'}}>Membres affectés au projet</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:8,maxHeight:230,overflow:'auto'}}>{users.map(member=><label key={member.id} style={{display:'flex',gap:9,alignItems:'center',padding:9,borderRadius:9,background:'rgba(148,163,184,.06)'}}><input type="checkbox" checked={selectedUsers.includes(member.id)} onChange={e=>setSelectedUsers(current=>e.target.checked?[...current,member.id]:current.filter(id=>id!==member.id))}/><span>{member.prenom} {member.nom}<small style={{display:'block',opacity:.65}}>{member.email}</small></span></label>)}</div><button type="button" className="workspace-primary" onClick={()=>void saveMembers()} disabled={saving} style={{marginTop:12}}>Enregistrer les membres</button></div>}
      </div>}
    </>}
    <div className="workspace-panel" style={{padding:22,marginTop:18}}>
      <div style={{display:'flex',gap:10,alignItems:'center'}}><BarChart3 size={20}/><h3 style={{margin:0}}>Dashboard & campagnes publicitaires</h3></div>
      <p style={{color:'var(--muted-foreground,#94a3b8)',marginBottom:0}}>La base est prête pour recevoir les statistiques officielles, la planification des publications et la structure Campagne → Ensemble de publicités → Publicité. Les chiffres ne seront affichés qu’après lecture réelle de l’API, sans inventer de performances.</p>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:14,fontSize:12}}><span className="status-pill">Insights API</span><span className="status-pill">Calendrier éditorial</span><span className="status-pill">Meta Ads Manager</span><span className="status-pill">LinkedIn & TikTok</span></div>
      <small style={{display:'block',marginTop:12,color:'var(--muted-foreground,#94a3b8)'}}><CalendarClock size={13} style={{display:'inline',verticalAlign:'middle'}}/> La création et la diffusion d’annonces seront activées après validation des permissions Marketing API de l’application Meta.</small>
    </div>
  </section>
}
