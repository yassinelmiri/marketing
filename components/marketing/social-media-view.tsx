'use client'

import { useEffect, useMemo, useState } from 'react'
import './social-media-view.css'
import { CalendarDays, CheckCircle2, Circle, Plus, AlertTriangle, Image as ImageIcon, Video, Share2, Music2, BarChart3, Send } from 'lucide-react'

type Member={id:number;prenom:string;nom:string;email:string}
type Project={id:number;name:string;description:string;platforms:{id:number;platform:string;account_name:string;account_url:string}[];members:{id:number;prenom:string;nom:string;email:string}[]}
type Task={id:number;project_id:number;user_id:number;task_date:string;title:string;description:string;content_type:string;status:string;prenom:string;nom:string;project_name:string}
type Issue={id:number;project_id:number;title:string;description:string;status:string;prenom:string;nom:string;project_name:string;created_at:string}
type Report={id:number;project_id:number|null;user_id:number;report_date:string;completed_text:string;incomplete_text:string;difficulties:string;post_views:number;post_shares:number;followers:number;visitors:number;prenom:string;nom:string;project_name:string|null}
type MetricKey='post_views'|'post_shares'|'followers'|'visitors'
type DailyMetricPoint={date:string}&Record<MetricKey,number>
type Payload={projects:Project[];members:Member[];tasks:Task[];issues:Issue[];reports:Report[];evaluations:any[]}
const platformNames:Record<string,string>={facebook:'Facebook',instagram:'Instagram',tiktok:'TikTok',linkedin:'LinkedIn',x:'X'}
const platformIcons:Record<string,any>={facebook:Share2,instagram:Share2,tiktok:Music2,linkedin:Share2,x:Share2}
const typeNames:Record<string,string>={image:'Image',video:'Vidéo',share:'Partage',other:'Autre'}
const typeIcons:Record<string,any>={image:ImageIcon,video:Video,share:Share2,other:Circle}
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Casablanca'})
const weekStart=(date:string)=>{const d=new Date(date+'T12:00:00');const day=(d.getDay()+6)%7;d.setDate(d.getDate()-day);return d.toLocaleDateString('en-CA')}
const addDays=(date:string,n:number)=>{const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+n);return d.toLocaleDateString('en-CA')}
const dateLabel=(date:string)=>new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'short'})

export function SocialMediaView({userId,isAdmin}:{userId:number;isAdmin:boolean}){
 const [data,setData]=useState<Payload>({projects:[],members:[],tasks:[],issues:[],reports:[],evaluations:[]})
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[saving,setSaving]=useState(false)
 const [selectedProject,setSelectedProject]=useState<number|null>(null),[selectedMemberId,setSelectedMemberId]=useState<number|null>(null),[selectedDate,setSelectedDate]=useState(today())
 const [projectName,setProjectName]=useState(''),[projectDescription,setProjectDescription]=useState(''),[memberIds,setMemberIds]=useState<number[]>([]),[selectedPlatforms,setSelectedPlatforms]=useState<string[]>(['facebook','instagram']),[platformDetails,setPlatformDetails]=useState<Record<string,{account_name:string;account_url:string}>>({})
 const [editingProject,setEditingProject]=useState(false)
 const [taskTitle,setTaskTitle]=useState(''),[taskMember,setTaskMember]=useState(''),[taskType,setTaskType]=useState('image'),[taskDescription,setTaskDescription]=useState('')
 const [reportDone,setReportDone]=useState(''),[reportMissed,setReportMissed]=useState(''),[reportDifficulty,setReportDifficulty]=useState('')
 const [reportMetrics,setReportMetrics]=useState({post_views:'0',post_shares:'0',followers:'0',visitors:'0'})
 const [issueTitle,setIssueTitle]=useState(''),[issueDescription,setIssueDescription]=useState('')
 const [evaluationAnswers,setEvaluationAnswers]=useState({objectifs:'',points_forts:'',amelioration:''}),[evaluationPeriod,setEvaluationPeriod]=useState<'weekly'|'monthly'>('weekly')
 const [tab,setTab]=useState<'agenda'|'reports'|'issues'|'evaluation'>('agenda')
 const start=weekStart(selectedDate),end=addDays(start,6)
 async function load(){
  setLoading(true);setError('')
  try{const r=await fetch('/api/social-media?from='+start+'&to='+end,{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'Chargement impossible.');setData(d);if(!selectedProject&&d.projects[0])setSelectedProject(Number(d.projects[0].id))}
  catch(e){setError(e instanceof Error?e.message:'Erreur de chargement.')}finally{setLoading(false)}
 }
 useEffect(()=>{void load()},[userId,start,end])
 const visibleProjects=selectedMemberId===null?data.projects:data.projects.filter(p=>p.members.some(m=>Number(m.id)===selectedMemberId))
 const project=visibleProjects.find(p=>Number(p.id)===Number(selectedProject))??visibleProjects[0]??null
 const projectTasks=useMemo(()=>data.tasks.filter(t=>Number(t.project_id)===Number(project?.id)),[data.tasks,project?.id])
 const visibleTasks=isAdmin?projectTasks:projectTasks.filter(t=>Number(t.user_id)===userId)
 const done=visibleTasks.filter(t=>t.status==='done').length
 const completion=visibleTasks.length?Math.round(done/visibleTasks.length*100):0
 const assignedMembers=project?.members??[]
 const projectReports=data.reports.filter(r=>Number(r.project_id)===Number(project?.id))
 const projectIssues=data.issues.filter(i=>Number(i.project_id)===Number(project?.id))
 const projectEvaluations=data.evaluations.filter((e:any)=>assignedMembers.some(m=>Number(m.id)===Number(e.user_id)) || Number(e.user_id)===userId)
 const metricSeries=[{key:'post_views',label:'Vues'},{key:'post_shares',label:'Partages'},{key:'followers',label:'Abonnés'},{key:'visitors',label:'Visiteurs'}] as const
 const dailyMetricPoints:DailyMetricPoint[]=[...new Set(projectReports.map(r=>r.report_date))].sort().map(date=>{const rows=projectReports.filter(r=>r.report_date===date);return {date,...Object.fromEntries(metricSeries.map(metric=>[metric.key,rows.reduce((sum,row)=>sum+Number(row[metric.key]||0),0)]))} as DailyMetricPoint})
 const metricMax=(key:typeof metricSeries[number]['key'])=>Math.max(1,...dailyMetricPoints.map(point=>Number(point[key]||0)))
 const metricTrend=(key:typeof metricSeries[number]['key'])=>{if(dailyMetricPoints.length<2)return 0;const previous=Number(dailyMetricPoints[dailyMetricPoints.length-2][key]||0),current=Number(dailyMetricPoints[dailyMetricPoints.length-1][key]||0);return current-previous}
 useEffect(()=>{const ownReport=projectReports.find(r=>Number(r.user_id)===userId&&r.report_date===selectedDate);if(ownReport){setReportDone(ownReport.completed_text||'');setReportMissed(ownReport.incomplete_text||'');setReportDifficulty(ownReport.difficulties||'');setReportMetrics({post_views:String(ownReport.post_views||0),post_shares:String(ownReport.post_shares||0),followers:String(ownReport.followers||0),visitors:String(ownReport.visitors||0)})}else{setReportDone('');setReportMissed('');setReportDifficulty('');setReportMetrics({post_views:'0',post_shares:'0',followers:'0',visitors:'0'})}},[project?.id,selectedDate,data.reports,userId])
 async function post(body:Record<string,unknown>){
  setSaving(true);setError('')
  try{const r=await fetch('/api/social-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error||'Enregistrement impossible.');await load();return d}
  catch(e){setError(e instanceof Error?e.message:'Erreur.');return null}finally{setSaving(false)}
 }
 async function patch(body:Record<string,unknown>){
  setSaving(true);setError('')
  try{const r=await fetch('/api/social-media',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error||'Modification impossible.');await load()}
  catch(e){setError(e instanceof Error?e.message:'Erreur.')}finally{setSaving(false)}
 }
 async function createProject(){
  if(!projectName.trim())return
  const result=await post({action:'create_project',name:projectName,description:projectDescription,member_ids:memberIds,platforms:selectedPlatforms.map(platform=>({platform,...(platformDetails[platform]??{account_name:'',account_url:''})}))})
  if(result){setProjectName('');setProjectDescription('');setMemberIds([]);setPlatformDetails({});setSelectedMemberId(null);setSelectedProject(Number(result.project.id))}
 }
 async function startEditProject(){
  if(!project)return
  setProjectName(project.name);setProjectDescription(project.description||'')
  setMemberIds(project.members.map(m=>Number(m.id)))
  setSelectedPlatforms(project.platforms.map(p=>p.platform))
  setPlatformDetails(Object.fromEntries(project.platforms.map(p=>[p.platform,{account_name:p.account_name||'',account_url:p.account_url||''}])))
  setEditingProject(true)
 }
 async function saveProject(){
  if(!project||!projectName.trim())return
  setSaving(true);setError('')
  try{
   const r=await fetch('/api/social-media',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    action:'update_project',project_id:project.id,name:projectName,description:projectDescription,
    platforms:selectedPlatforms.map(platform=>({platform,...(platformDetails[platform]??{account_name:'',account_url:''})})),
    ...(isAdmin?{member_ids:memberIds}:{})
   })})
   const d=await r.json();if(!r.ok)throw new Error(d.error||'Modification impossible.')
   setEditingProject(false);await load()
  }catch(e){setError(e instanceof Error?e.message:'Erreur de modification.')}finally{setSaving(false)}
 }
 async function createTask(){
  if(!project||!taskTitle.trim()||!taskMember)return
  const result=await post({action:'create_task',project_id:project.id,user_id:Number(taskMember),task_date:selectedDate,title:taskTitle,description:taskDescription,content_type:taskType})
  if(result){setTaskTitle('');setTaskDescription('')}
 }
 async function submitReport(){if(!project)return;const result=await post({action:'daily_report',project_id:project.id,report_date:selectedDate,completed_text:reportDone,incomplete_text:reportMissed,difficulties:reportDifficulty,...Object.fromEntries(Object.entries(reportMetrics).map(([k,v])=>[k,Math.max(0,Number(v)||0)]))});if(result){setReportDone('');setReportMissed('');setReportDifficulty('');setReportMetrics({post_views:'0',post_shares:'0',followers:'0',visitors:'0'})}}
 async function submitIssue(){if(!project)return;const result=await post({action:'create_issue',project_id:project.id,title:issueTitle,description:issueDescription});if(result){setIssueTitle('');setIssueDescription('');setTab('issues')}}
 const evaluationStart=evaluationPeriod==='weekly'?start:selectedDate.slice(0,7)+'-01'
 const evaluationEnd=evaluationPeriod==='weekly'?end:new Date(Number(selectedDate.slice(0,4)),Number(selectedDate.slice(5,7)),0).toLocaleDateString('en-CA')
 async function submitEvaluation(){const result=await post({action:'evaluation',period_type:evaluationPeriod,period_start:evaluationStart,period_end:evaluationEnd,answers:evaluationAnswers});if(result)setEvaluationAnswers({objectifs:'',points_forts:'',amelioration:''})}
 return <section className="workspace-section social-page" aria-label="Gestion des réseaux sociaux">
  <header className="social-hero">
   <div className="social-hero-copy">
    <span className="social-eyebrow">ESPACE DE PILOTAGE · RÉSEAUX SOCIAUX</span>
    <h1>Social Media Management</h1>
    <p>Pilotez vos projets, planifiez les publications et suivez les résultats de votre équipe.</p>
   </div>
   <div className="social-hero-side">
    <span className="social-role"><span className="social-role-dot"/>{isAdmin?'Administration':'Espace membre'}</span>
    <span className="social-date">{new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Casablanca'})}</span>
   </div>
  </header>
  {error&&<div className="social-alert" role="alert"><AlertTriangle size={17}/><span>{error}</span></div>}
  {isAdmin&&<div className="social-admin-tools" aria-label="Membres de l’équipe">
   <div className="social-member-filter">
    {data.members.map(m=><button key={m.id} className={selectedMemberId===m.id?'is-active':''} onClick={()=>setSelectedMemberId(selectedMemberId===m.id?null:m.id)} aria-pressed={selectedMemberId===m.id}><span className="social-avatar">{(m.prenom?.[0]??'')+(m.nom?.[0]??'')}</span><span>{m.prenom} {m.nom}</span></button>)}
   </div>
  </div>}
  {isAdmin&&<details className="social-create" open={false}>
   <summary><span className="social-create-icon"><Plus size={19}/></span><span><strong>Créer un projet</strong><small>Ajouter un projet, ses réseaux sociaux et les membres responsables</small></span><span className="social-create-action">Nouveau projet <Plus size={15}/></span></summary>
   <div className="social-create-body">
    <div className="form-grid">
     <label><span>Nom du projet *</span><input value={projectName} onChange={e=>setProjectName(e.target.value)} placeholder="Ex. Nutridelta"/></label>
     <label><span>Description</span><input value={projectDescription} onChange={e=>setProjectDescription(e.target.value)} placeholder="Objectif et activité du projet"/></label>
     <div className="form-grid-full"><span>Réseaux sociaux associés</span><div className="social-platform-picker">{Object.entries(platformNames).map(([key,label])=><label key={key} className={selectedPlatforms.includes(key)?'selected':''}><input type="checkbox" checked={selectedPlatforms.includes(key)} onChange={()=>setSelectedPlatforms(v=>v.includes(key)?v.filter(x=>x!==key):[...v,key])}/><span>{label}</span></label>)}</div></div>
     {selectedPlatforms.map(platform=><div className="social-account-row" key={platform}><strong>{platformNames[platform]}</strong><label><span>Nom du compte</span><input value={platformDetails[platform]?.account_name??''} onChange={e=>setPlatformDetails(v=>({...v,[platform]:{...(v[platform]??{account_name:'',account_url:''}),account_name:e.target.value}}))} placeholder="Nom de la page"/></label><label><span>Lien du compte</span><input type="url" value={platformDetails[platform]?.account_url??''} onChange={e=>setPlatformDetails(v=>({...v,[platform]:{...(v[platform]??{account_name:'',account_url:''}),account_url:e.target.value}}))} placeholder="https://..."/></label></div>)}
     <div className="form-grid-full"><span>Membres affectés</span><div className="social-platform-picker">{data.members.map(m=><label key={m.id} className={memberIds.includes(m.id)?'selected':''}><input type="checkbox" checked={memberIds.includes(m.id)} onChange={()=>setMemberIds(v=>v.includes(m.id)?v.filter(x=>x!==m.id):[...v,m.id])}/><span>{m.prenom} {m.nom}</span></label>)}</div></div>
    </div>
    <div className="social-form-actions"><button className="workspace-primary" disabled={saving||!projectName.trim()} onClick={()=>void createProject()}>{saving?'Création…':<><Plus size={16}/>Créer le projet</>}</button></div>
   </div>
  </details>}
  {loading?<div className="social-loading"><span className="social-spinner"/><span>Chargement de vos projets…</span></div>:visibleProjects.length===0?<div className="social-empty"><span className="social-empty-icon"><Share2 size={28}/></span><h2>Aucun projet pour le moment</h2><p>{isAdmin?'Créez un projet et affectez les membres qui vont gérer ses réseaux sociaux.':'Aucun projet ne vous est encore affecté. Contactez votre responsable pour obtenir un accès.'}</p></div>:<>
   <div className="social-project-area">
    <div className="social-section-title"><div><span className="social-kicker">VOTRE ESPACE DE TRAVAIL</span><h2>Projets</h2></div><span className="social-count">{visibleProjects.length} projet{visibleProjects.length>1?'s':''}</span></div>
    <div className="social-project-grid">{visibleProjects.map(p=><button key={p.id} className={Number(project?.id)===Number(p.id)?'social-project-card is-active':'social-project-card'} onClick={()=>setSelectedProject(Number(p.id))}>
     <span className="social-project-mark">{p.name.trim().slice(0,1).toUpperCase()}</span><span className="social-project-info"><strong>{p.name}</strong><small>{p.members.length} membre{p.members.length>1?'s':''} · {p.platforms.length} réseau{p.platforms.length>1?'x':''}</small></span><span className="social-project-arrow">↗</span>
    </button>)}</div>
   </div>
   {project&&<>
    <div className="social-project-head">
     <div className="social-project-heading"><div><span className="social-kicker">PROJET SÉLECTIONNÉ</span><h2>{project.name}</h2><p>{project.description||'Suivi des publications et de la performance du projet.'}</p></div>
      <label className="social-date-picker"><CalendarDays size={17}/><span>Semaine du</span><input type="date" value={selectedDate} onChange={e=>setSelectedDate(e.target.value)}/></label>
     </div>
     <div className="social-project-edit-toolbar"><span>Paramètres du projet</span><button type="button" className="workspace-primary" onClick={()=>void startEditProject()}>Modifier le projet</button></div>
     {editingProject&&<div className="social-panel social-edit-project">
      <div className="social-panel-heading"><div><span className="social-kicker">PARAMÈTRES</span><h3>Modifier {project.name}</h3><p>{isAdmin?'Vous pouvez modifier le projet, ses réseaux et les membres affectés.':'Vous pouvez modifier les informations et les comptes sociaux de ce projet.'}</p></div><button type="button" className="social-cancel-edit" onClick={()=>setEditingProject(false)}>Fermer</button></div>
      <div className="form-grid">
       <label><span>Nom du projet *</span><input value={projectName} onChange={e=>setProjectName(e.target.value)}/></label>
       <label><span>Description</span><input value={projectDescription} onChange={e=>setProjectDescription(e.target.value)}/></label>
       <div className="form-grid-full"><span>Réseaux sociaux</span><div className="social-platform-picker">{Object.entries(platformNames).map(([key,label])=><label key={key} className={selectedPlatforms.includes(key)?'selected':''}><input type="checkbox" checked={selectedPlatforms.includes(key)} onChange={()=>setSelectedPlatforms(v=>v.includes(key)?v.filter(x=>x!==key):[...v,key])}/><span>{label}</span></label>)}</div></div>
       {selectedPlatforms.map(platform=><div className="social-account-row" key={platform}><strong>{platformNames[platform]}</strong><label><span>Nom du compte</span><input value={platformDetails[platform]?.account_name??''} onChange={e=>setPlatformDetails(v=>({...v,[platform]:{...(v[platform]??{account_name:'',account_url:''}),account_name:e.target.value}}))}/></label><label><span>Lien du compte</span><input type="url" value={platformDetails[platform]?.account_url??''} onChange={e=>setPlatformDetails(v=>({...v,[platform]:{...(v[platform]??{account_name:'',account_url:''}),account_url:e.target.value}}))} placeholder="https://..."/></label></div>)}
       {isAdmin&&<div className="form-grid-full"><span>Membres affectés</span><div className="social-platform-picker">{data.members.map(m=><label key={m.id} className={memberIds.includes(m.id)?'selected':''}><input type="checkbox" checked={memberIds.includes(m.id)} onChange={()=>setMemberIds(v=>v.includes(m.id)?v.filter(x=>x!==m.id):[...v,m.id])}/><span>{m.prenom} {m.nom}</span></label>)}</div></div>}
      </div>
      <div className="social-form-actions"><button type="button" className="workspace-primary" disabled={saving||!projectName.trim()} onClick={()=>void saveProject()}>{saving?'Enregistrement…':'Enregistrer les modifications'}</button></div>
     </div>}
     <div className="social-platform-links">{project.platforms.map(p=>{const Icon=platformIcons[p.platform]??Share2;const label=platformNames[p.platform]??p.platform;return p.account_url?<a key={p.id} href={p.account_url} target="_blank" rel="noreferrer"><Icon size={15}/><span>{p.account_name||label}</span><span className="social-external">↗</span></a>:<span key={p.id}><Icon size={15}/>{p.account_name||label}</span>})}</div>
     <div className="social-stats-grid">
      <article><span className="social-stat-icon stat-purple"><CalendarDays size={19}/></span><div><small>Tâches planifiées</small><strong>{visibleTasks.length}</strong><em>sur cette semaine</em></div></article>
      <article><span className="social-stat-icon stat-green"><CheckCircle2 size={19}/></span><div><small>Tâches terminées</small><strong>{done}</strong><em>{visibleTasks.length?Math.round(done/visibleTasks.length*100):0}% du planning</em></div></article>
      <article><span className="social-stat-icon stat-blue"><BarChart3 size={19}/></span><div><small>Taux de réalisation</small><strong>{completion}%</strong><em>objectif de la semaine</em></div></article>
      <article><span className="social-stat-icon stat-orange"><AlertTriangle size={19}/></span><div><small>Problèmes ouverts</small><strong>{data.issues.filter(i=>Number(i.project_id)===Number(project.id)&&i.status!=='resolved').length}</strong><em>à suivre</em></div></article>
     </div>
    </div>
    {isAdmin&&<div className="social-panel social-performance"><div className="social-section-title"><div><span className="social-kicker">SUIVI DE L’ÉQUIPE</span><h3>Performance par membre</h3></div><span className="social-count">{assignedMembers.length} affecté{assignedMembers.length>1?'s':''}</span></div>
     <div className="social-table-wrap"><table><thead><tr><th>Membre</th><th>Tâches</th><th>Terminées</th><th>Images</th><th>Vidéos</th><th>Partages</th><th>Avancement</th></tr></thead><tbody>{assignedMembers.map(m=>{const rows=projectTasks.filter(t=>Number(t.user_id)===Number(m.id));const count=(kind:string)=>rows.filter(t=>t.content_type===kind).length;const finished=rows.filter(t=>t.status==='done').length;const pct=rows.length?Math.round(finished/rows.length*100):0;return <tr key={m.id}><td><span className="social-table-member"><span className="social-avatar">{(m.prenom?.[0]??'')+(m.nom?.[0]??'')}</span><strong>{m.prenom} {m.nom}</strong></span></td><td>{rows.length}</td><td>{finished}</td><td>{count('image')}</td><td>{count('video')}</td><td>{count('share')}</td><td><span className="social-progress-cell"><strong>{pct}%</strong><span><i style={{width:pct+'%'}}/></span></span></td></tr>})}</tbody></table></div>
    </div>}
    <nav className="social-tabs" aria-label="Sections du projet">{([{key:'agenda',label:'Agenda',icon:CalendarDays},{key:'reports',label:'Rapports',icon:Send},{key:'issues',label:'Problèmes',icon:AlertTriangle},{key:'evaluation',label:'Évaluations',icon:BarChart3}] as const).map(item=>{const Icon=item.icon;return <button key={item.key} className={tab===item.key?'is-active':''} onClick={()=>setTab(item.key)}><Icon size={16}/>{item.label}{item.key==='issues'&&data.issues.filter(i=>Number(i.project_id)===Number(project.id)&&i.status!=='resolved').length>0?<span className="social-tab-badge">{data.issues.filter(i=>Number(i.project_id)===Number(project.id)&&i.status!=='resolved').length}</span>:null}</button>})}</nav>
    {tab==='agenda'&&<div className="social-panel">
     <div className="social-panel-heading"><div><span className="social-kicker">PLANIFICATION</span><h3>Agenda hebdomadaire</h3><p>{dateLabel(start)} – {dateLabel(end)}</p></div><div className="social-week-actions"><button onClick={()=>setSelectedDate(addDays(selectedDate,-7))}>← Précédente</button><button onClick={()=>setSelectedDate(today())}>Aujourd’hui</button><button onClick={()=>setSelectedDate(addDays(selectedDate,7))}>Suivante →</button></div></div>
     {!isAdmin&&<div className="social-panel social-member-daily-report"><div className="social-panel-heading"><div><span className="social-kicker">POINT DE LA JOURNÉE</span><h3>Votre rapport du {dateLabel(selectedDate)}</h3><p>Remplissez ce rapport pour signaler votre activité sur le projet.</p></div><span className={'social-report-state '+(projectReports.some(r=>Number(r.user_id)===userId&&r.report_date===selectedDate)?'is-sent':'is-pending')}>{projectReports.some(r=>Number(r.user_id)===userId&&r.report_date===selectedDate)?'Rapport envoyé':'En attente du rapport'}</span></div><div className="social-report-form"><label><span>Qu’avez-vous réalisé aujourd’hui ?</span><textarea rows={2} value={reportDone} onChange={e=>setReportDone(e.target.value)} placeholder="Publications préparées, posts publiés, réponses aux commentaires…"/></label><label><span>Que reste-t-il à faire ?</span><textarea rows={2} value={reportMissed} onChange={e=>setReportMissed(e.target.value)} placeholder="Tâches non terminées…"/></label><label><span>Difficultés rencontrées</span><textarea rows={2} value={reportDifficulty} onChange={e=>setReportDifficulty(e.target.value)} placeholder="Indiquez les blocages ou « Aucune »."/></label><div className="social-metric-inputs">{([{key:'post_views',label:'Vues des publications'},{key:'post_shares',label:'Partages'},{key:'followers',label:'Abonnés'},{key:'visitors',label:'Visiteurs'}] as const).map(item=><label key={item.key}><span>{item.label}</span><input type="number" min="0" value={reportMetrics[item.key]} onChange={e=>setReportMetrics(v=>({...v,[item.key]:e.target.value}))}/></label>)}</div><button className="workspace-primary" disabled={saving} onClick={()=>void submitReport()}><Send size={16}/>Envoyer mon rapport</button></div></div>}
     {isAdmin&&<div className="social-panel social-admin-overview"><div className="social-section-title"><div><span className="social-kicker">SUIVI DU PROJET</span><h3>Rapports et alertes</h3></div><span className="social-count">{projectReports.length} rapport(s)</span></div><div className="social-admin-overview-grid"><article><strong>{projectReports.length}</strong><span>Rapports reçus</span></article><article className="is-alert"><strong>{projectIssues.filter(i=>i.status!=='resolved').length}</strong><span>Problèmes à traiter</span></article><article><strong>{projectEvaluations.length}</strong><span>Évaluations reçues</span></article></div>{projectIssues.filter(i=>i.status!=='resolved').length>0&&<div className="social-agenda-alerts">{projectIssues.filter(i=>i.status!=='resolved').map(i=><article key={i.id}><AlertTriangle size={17}/><div><strong>{i.title}</strong><p>{i.description}</p><small>{i.prenom} {i.nom} · {i.status==='new'?'Nouveau':'En cours'}</small></div></article>)}</div>}<div className="social-subsection"><h3>Rapports récents</h3>{projectReports.length===0?<p className="social-muted">Aucun rapport pour cette période.</p>:projectReports.slice(0,5).map(r=><article key={r.id} className="social-report-card"><div className="social-report-meta"><strong>{r.prenom} {r.nom}</strong><span>{r.report_date}</span></div><p><b>Réalisé</b>{r.completed_text||'—'}</p><p><b>Restant</b>{r.incomplete_text||'—'}</p><div className="social-report-metric-line"><span>Vues : <b>{Number(r.post_views||0).toLocaleString('fr-FR')}</b></span><span>Partages : <b>{Number(r.post_shares||0).toLocaleString('fr-FR')}</b></span><span>Abonnés : <b>{Number(r.followers||0).toLocaleString('fr-FR')}</b></span><span>Visiteurs : <b>{Number(r.visitors||0).toLocaleString('fr-FR')}</b></span></div></article>)}</div><div className="social-subsection social-metrics-chart"><div className="social-section-title"><div><span className="social-kicker">ÉVOLUTION</span><h3>Statistiques des réseaux sociaux</h3></div><span className="social-count">{dailyMetricPoints.length} jour(s)</span></div>{dailyMetricPoints.length===0?<p className="social-muted">Les graphiques apparaîtront dès que les membres auront envoyé leurs rapports.</p>:metricSeries.map(metric=>{const trend=metricTrend(metric.key);return <div className="social-chart-row" key={metric.key}><div className="social-chart-label"><strong>{metric.label}</strong><span className={trend>0?'trend-up':trend<0?'trend-down':'trend-flat'}>{trend>0?'▲':trend<0?'▼':'—'} {trend===0?'Stable':Math.abs(trend).toLocaleString('fr-FR')}</span></div><div className="social-chart-bars">{dailyMetricPoints.map(point=><div className="social-chart-bar-wrap" key={point.date} title={point.date+' : '+Number(point[metric.key]||0).toLocaleString('fr-FR')}><i style={{height:Math.max(4,Number(point[metric.key]||0)/metricMax(metric.key)*100)+'%'}}/><small>{new Date(point.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})}</small></div>)}</div></div>})}</div><div className="social-subsection"><h3>Évaluations des membres</h3>{projectEvaluations.length===0?<p className="social-muted">Aucune évaluation reçue.</p>:projectEvaluations.slice(0,4).map((e:any)=><article key={e.id} className="social-report-card"><div className="social-report-meta"><strong>{e.prenom} {e.nom}</strong><span>{e.period_type==='weekly'?'Hebdomadaire':'Mensuelle'} · {e.period_start}</span></div><pre>{JSON.stringify(e.answers,null,2)}</pre></article>)}</div></div>}
     <div className="social-week-grid">{Array.from({length:7},(_,i)=>addDays(start,i)).map(date=>{const dayTasks=visibleTasks.filter(t=>t.task_date===date);const dayDone=dayTasks.filter(t=>t.status==='done').length;const dayDate=new Date(date+'T12:00:00');const isToday=date===today();return <article key={date} className={isToday?'social-day-card is-today':''}><div className="social-day-head"><div><span>{dayDate.toLocaleDateString('fr-FR',{weekday:'long'})}</span><strong>{dayDate.toLocaleDateString('fr-FR',{day:'2-digit',month:'short'})}</strong></div><small>{dayDone}/{dayTasks.length}</small></div><div className="social-day-tasks">{dayTasks.length===0?<span className="social-no-task">Aucune tâche</span>:dayTasks.map(t=>{const Icon=typeIcons[t.content_type]??Circle;return <label key={t.id} className={t.status==='done'?'social-task is-done':'social-task'}><input type="checkbox" checked={t.status==='done'} onChange={e=>void patch({action:'toggle_task',id:t.id,status:e.target.checked?'done':'todo'})}/><span className="social-task-type"><Icon size={14}/></span><span className="social-task-copy"><strong>{t.title}</strong><small>{typeNames[t.content_type]||'Autre'}{isAdmin?' · '+t.prenom+' '+t.nom:''}</small></span></label>})}</div></article>})}</div>
     {isAdmin&&<details className="social-add-task"><summary><Plus size={17}/>Ajouter une tâche à l’agenda</summary><div className="social-add-task-body"><div className="form-grid"><label><span>Intitulé de la tâche</span><input value={taskTitle} onChange={e=>setTaskTitle(e.target.value)} placeholder="Ex. Publier une vidéo Instagram"/></label><label><span>Membre responsable</span><select value={taskMember} onChange={e=>setTaskMember(e.target.value)}><option value="">Sélectionner un membre</option>{assignedMembers.map(m=><option key={m.id} value={m.id}>{m.prenom} {m.nom}</option>)}</select></label><label><span>Type de contenu</span><select value={taskType} onChange={e=>setTaskType(e.target.value)}>{Object.entries(typeNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label><span>Notes / consignes</span><input value={taskDescription} onChange={e=>setTaskDescription(e.target.value)} placeholder="Précisions pour le membre"/></label></div><button className="workspace-primary" disabled={saving||!taskTitle.trim()||!taskMember} onClick={()=>void createTask()}><Plus size={16}/>Planifier la tâche</button></div></details>}
    </div>}
    {tab==='reports'&&<div className="social-panel"><div className="social-panel-heading"><div><span className="social-kicker">SUIVI QUOTIDIEN</span><h3>Rapport de fin de journée</h3><p>Faites le point sur le travail réalisé et les éventuels blocages.</p></div></div><div className="social-report-form"><label><span>Travail réalisé</span><textarea rows={3} value={reportDone} onChange={e=>setReportDone(e.target.value)} placeholder="Publications, images, vidéos, partages…"/></label><label><span>Travail restant</span><textarea rows={3} value={reportMissed} onChange={e=>setReportMissed(e.target.value)} placeholder="Quelles tâches n’ont pas pu être terminées ?"/></label><label><span>Difficultés rencontrées</span><textarea rows={3} value={reportDifficulty} onChange={e=>setReportDifficulty(e.target.value)} placeholder="Décrivez les difficultés ou indiquez « Aucune »."/></label><button className="workspace-primary" disabled={saving} onClick={()=>void submitReport()}><Send size={16}/>Envoyer le rapport</button></div><div className="social-subsection"><h3>Rapports récents</h3>{projectReports.length===0?<p className="social-muted">Aucun rapport pour ce projet sur la période chargée.</p>:projectReports.map(r=><article key={r.id} className="social-report-card"><div className="social-report-meta"><strong>{r.prenom} {r.nom}</strong><span>{r.report_date}</span></div><p><b>Réalisé</b>{r.completed_text||'—'}</p><p><b>Restant</b>{r.incomplete_text||'—'}</p><p><b>Difficultés</b>{r.difficulties||'—'}</p><div className="social-report-metric-line"><span>Vues : <b>{Number(r.post_views||0).toLocaleString('fr-FR')}</b></span><span>Partages : <b>{Number(r.post_shares||0).toLocaleString('fr-FR')}</b></span><span>Abonnés : <b>{Number(r.followers||0).toLocaleString('fr-FR')}</b></span><span>Visiteurs : <b>{Number(r.visitors||0).toLocaleString('fr-FR')}</b></span></div></article>)}</div></div>}
    {tab==='issues'&&<div className="social-panel"><div className="social-panel-heading"><div><span className="social-kicker">CENTRE DE SUIVI</span><h3>Signalement des problèmes</h3><p>Signalez un blocage pour que les responsables puissent intervenir.</p></div></div><div className="social-issue-form"><label><span>Objet du problème</span><input value={issueTitle} onChange={e=>setIssueTitle(e.target.value)} placeholder="Ex. Accès impossible à la page Facebook"/></label><label><span>Description détaillée</span><textarea rows={3} value={issueDescription} onChange={e=>setIssueDescription(e.target.value)} placeholder="Expliquez ce qui s’est passé…"/></label><button className="workspace-primary" disabled={saving||!issueTitle.trim()||!issueDescription.trim()} onClick={()=>void submitIssue()}><AlertTriangle size={16}/>Envoyer le signalement</button></div><div className="social-subsection"><h3>Problèmes du projet</h3>{data.issues.filter(i=>Number(i.project_id)===Number(project.id)).length===0?<p className="social-muted">Aucun problème signalé pour ce projet.</p>:data.issues.filter(i=>Number(i.project_id)===Number(project.id)).map(i=><article key={i.id} className="social-issue-card"><div><strong>{i.title}</strong><p>{i.description}</p><small>{i.project_name} · {i.prenom} {i.nom} · {new Date(i.created_at).toLocaleDateString('fr-FR')}</small></div>{isAdmin?<select aria-label="Statut du problème" value={i.status} onChange={e=>void patch({action:'issue_status',id:i.id,status:e.target.value})}><option value="new">Nouveau</option><option value="in_progress">En cours</option><option value="resolved">Résolu</option></select>:<span className={'social-issue-status status-'+i.status}>{i.status==='new'?'Nouveau':i.status==='in_progress'?'En cours':'Résolu'}</span>}</article>)}</div></div>}
    {tab==='evaluation'&&<div className="social-panel"><div className="social-panel-heading"><div><span className="social-kicker">BILAN & PROGRESSION</span><h3>Évaluation de performance</h3><p>Analysez vos résultats et identifiez les axes de progression.</p></div></div><div className="social-evaluation-period"><label><span>Période d’évaluation</span><select value={evaluationPeriod} onChange={e=>setEvaluationPeriod(e.target.value as 'weekly'|'monthly')}><option value="weekly">Hebdomadaire</option><option value="monthly">Mensuelle</option></select></label><span>{evaluationStart} — {evaluationEnd}</span></div><div className="social-report-form"><label><span>Quels objectifs avez-vous atteints ?</span><textarea rows={3} value={evaluationAnswers.objectifs} onChange={e=>setEvaluationAnswers(v=>({...v,objectifs:e.target.value}))} placeholder="Présentez les objectifs réalisés…"/></label><label><span>Quels sont vos points forts ?</span><textarea rows={3} value={evaluationAnswers.points_forts} onChange={e=>setEvaluationAnswers(v=>({...v,points_forts:e.target.value}))} placeholder="Vos réussites et points forts…"/></label><label><span>Quels points souhaitez-vous améliorer ?</span><textarea rows={3} value={evaluationAnswers.amelioration} onChange={e=>setEvaluationAnswers(v=>({...v,amelioration:e.target.value}))} placeholder="Vos axes d’amélioration…"/></label><button className="workspace-primary" disabled={saving} onClick={()=>void submitEvaluation()}><Send size={16}/>Soumettre l’évaluation</button></div>{isAdmin&&<div className="social-subsection"><h3>Évaluations reçues</h3>{data.evaluations.map((e:any)=><article key={e.id} className="social-report-card"><div className="social-report-meta"><strong>{e.prenom} {e.nom}</strong><span>{e.period_type==='weekly'?'Hebdomadaire':'Mensuelle'} · {e.period_start}</span></div><pre>{JSON.stringify(e.answers,null,2)}</pre></article>)}</div>}</div>}
   </>}
  </>}
 </section>
}
