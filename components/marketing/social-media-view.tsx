'use client'

import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, CheckCircle2, Circle, Plus, AlertTriangle, Image as ImageIcon, Video, Share2, Instagram, Facebook, Linkedin, Music2, BarChart3, Send } from 'lucide-react'

type Member={id:number;prenom:string;nom:string;email:string}
type Project={id:number;name:string;description:string;platforms:{id:number;platform:string;account_name:string;account_url:string}[];members:{id:number;prenom:string;nom:string;email:string}[]}
type Task={id:number;project_id:number;user_id:number;task_date:string;title:string;description:string;content_type:string;status:string;prenom:string;nom:string;project_name:string}
type Issue={id:number;project_id:number;title:string;description:string;status:string;prenom:string;nom:string;project_name:string;created_at:string}
type Report={id:number;project_id:number|null;user_id:number;report_date:string;completed_text:string;incomplete_text:string;difficulties:string;prenom:string;nom:string;project_name:string|null}
type Payload={projects:Project[];members:Member[];tasks:Task[];issues:Issue[];reports:Report[];evaluations:any[]}
const platformNames:Record<string,string>={facebook:'Facebook',instagram:'Instagram',tiktok:'TikTok',linkedin:'LinkedIn',x:'X'}
const platformIcons:Record<string,any>={facebook:Facebook,instagram:Instagram,tiktok:Music2,linkedin:Linkedin,x:Share2}
const typeNames:Record<string,string>={image:'Image',video:'Vidéo',share:'Partage',other:'Autre'}
const typeIcons:Record<string,any>={image:ImageIcon,video:Video,share:Share2,other:Circle}
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Casablanca'})
const weekStart=(date:string)=>{const d=new Date(date+'T12:00:00');const day=(d.getDay()+6)%7;d.setDate(d.getDate()-day);return d.toLocaleDateString('en-CA')}
const addDays=(date:string,n:number)=>{const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+n);return d.toLocaleDateString('en-CA')}
const dateLabel=(date:string)=>new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'short'})

export function SocialMediaView({userId,isAdmin}:{userId:number;isAdmin:boolean}){
 const [data,setData]=useState<Payload>({projects:[],members:[],tasks:[],issues:[],reports:[],evaluations:[]})
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[saving,setSaving]=useState(false)
 const [selectedProject,setSelectedProject]=useState<number|null>(null),[selectedDate,setSelectedDate]=useState(today())
 const [projectName,setProjectName]=useState(''),[projectDescription,setProjectDescription]=useState(''),[memberIds,setMemberIds]=useState<number[]>([]),[selectedPlatforms,setSelectedPlatforms]=useState<string[]>(['facebook','instagram'])
 const [taskTitle,setTaskTitle]=useState(''),[taskMember,setTaskMember]=useState(''),[taskType,setTaskType]=useState('image'),[taskDescription,setTaskDescription]=useState('')
 const [reportDone,setReportDone]=useState(''),[reportMissed,setReportMissed]=useState(''),[reportDifficulty,setReportDifficulty]=useState('')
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
 const project=data.projects.find(p=>Number(p.id)===Number(selectedProject))??data.projects[0]??null
 const projectTasks=useMemo(()=>data.tasks.filter(t=>Number(t.project_id)===Number(project?.id)),[data.tasks,project?.id])
 const visibleTasks=isAdmin?projectTasks:projectTasks.filter(t=>Number(t.user_id)===userId)
 const done=visibleTasks.filter(t=>t.status==='done').length
 const completion=visibleTasks.length?Math.round(done/visibleTasks.length*100):0
 const assignedMembers=project?.members??[]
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
  const result=await post({action:'create_project',name:projectName,description:projectDescription,member_ids:memberIds,platforms:selectedPlatforms})
  if(result){setProjectName('');setProjectDescription('');setMemberIds([]);setSelectedProject(Number(result.project.id))}
 }
 async function createTask(){
  if(!project||!taskTitle.trim()||!taskMember)return
  const result=await post({action:'create_task',project_id:project.id,user_id:Number(taskMember),task_date:selectedDate,title:taskTitle,description:taskDescription,content_type:taskType})
  if(result){setTaskTitle('');setTaskDescription('')}
 }
 async function submitReport(){if(!project)return;const result=await post({action:'daily_report',project_id:project.id,report_date:selectedDate,completed_text:reportDone,incomplete_text:reportMissed,difficulties:reportDifficulty});if(result){setReportDone('');setReportMissed('');setReportDifficulty('')}}
 async function submitIssue(){if(!project)return;const result=await post({action:'create_issue',project_id:project.id,title:issueTitle,description:issueDescription});if(result){setIssueTitle('');setIssueDescription('');setTab('issues')}}
 const evaluationStart=evaluationPeriod==='weekly'?start:selectedDate.slice(0,7)+'-01'
 const evaluationEnd=evaluationPeriod==='weekly'?end:new Date(Number(selectedDate.slice(0,4)),Number(selectedDate.slice(5,7)),0).toLocaleDateString('en-CA')
 async function submitEvaluation(){const result=await post({action:'evaluation',period_type:evaluationPeriod,period_start:evaluationStart,period_end:evaluationEnd,answers:evaluationAnswers});if(result)setEvaluationAnswers({objectifs:'',points_forts:'',amelioration:''})}
 return <section className="workspace-section">
  <div className="taskz-heading"><div><span className="settings-eyebrow">CONTENU · ÉQUIPE · PERFORMANCE</span><h2>Social Media Management</h2><p>Organisez les publications, les agendas et le suivi de chaque projet.</p></div><div className="taskz-actions"><span className="taskz-status taskz-status-done">{isAdmin?'Administration':'Espace membre'}</span></div></div>
  {error&&<div className="taskz-error">{error}</div>}
  {isAdmin&&<div className="workspace-panel" style={{padding:18,marginBottom:18}}>
   <h3 style={{marginTop:0}}>Créer un projet</h3><div className="form-grid">
    <label><span>Nom du projet *</span><input value={projectName} onChange={e=>setProjectName(e.target.value)} placeholder="Ex. Nutridelta"/></label>
    <label><span>Description</span><input value={projectDescription} onChange={e=>setProjectDescription(e.target.value)} placeholder="Objectif du projet"/></label>
    <div className="form-grid-full"><span>Plateformes</span><div className="taskz-member-picker">{Object.entries(platformNames).map(([key,label])=><label key={key} className={selectedPlatforms.includes(key)?'selected':''}><input type="checkbox" checked={selectedPlatforms.includes(key)} onChange={()=>setSelectedPlatforms(v=>v.includes(key)?v.filter(x=>x!==key):[...v,key])}/><span>{label}</span></label>)}</div></div>
    <div className="form-grid-full"><span>Membres affectés</span><div className="taskz-member-picker">{data.members.map(m=><label key={m.id} className={memberIds.includes(m.id)?'selected':''}><input type="checkbox" checked={memberIds.includes(m.id)} onChange={()=>setMemberIds(v=>v.includes(m.id)?v.filter(x=>x!==m.id):[...v,m.id])}/><span>{m.prenom} {m.nom}</span></label>)}</div></div>
   </div><button className="workspace-primary" disabled={saving||!projectName.trim()} onClick={()=>void createProject()}><Plus size={16}/>Créer le projet</button>
  </div>}
  {loading?<div className="workspace-empty">Chargement des projets…</div>:data.projects.length===0?<div className="taskz-empty"><Share2 size={34}/><strong>Aucun projet disponible</strong><p>{isAdmin?'Créez votre premier projet et affectez les membres.':'Vous n’avez pas encore de projet affecté.'}</p></div>:<>
   <div className="taskz-toolbar" style={{marginBottom:16}}><div style={{display:'flex',gap:8,flexWrap:'wrap',flex:1}}>{data.projects.map(p=><button key={p.id} className={Number(project?.id)===Number(p.id)?'workspace-primary':'workspace-secondary'} onClick={()=>setSelectedProject(Number(p.id))}>{p.name}</button>)}</div><label style={{display:'flex',alignItems:'center',gap:8}}>Semaine du <input type="date" value={selectedDate} onChange={e=>setSelectedDate(e.target.value)}/></label></div>
   {project&&<>
    <div className="workspace-panel" style={{padding:18,marginBottom:16}}><div style={{display:'flex',justifyContent:'space-between',gap:16,flexWrap:'wrap'}}><div><span className="settings-eyebrow">PROJET SÉLECTIONNÉ</span><h3 style={{margin:'5px 0'}}>{project.name}</h3><p>{project.description}</p><div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}}>{project.platforms.map(p=>{const Icon=platformIcons[p.platform]??Share2;return <span key={p.id} className="taskz-status taskz-status-done"><Icon size={14}/>{platformNames[p.platform]??p.platform}</span>})}</div></div><div className="taskz-stats" style={{margin:0,flex:1,minWidth:260}}><article><span className="taskz-stat-icon"><CalendarDays/></span><div><small>Tâches prévues</small><strong>{visibleTasks.length}</strong></div></article><article><span className="taskz-stat-icon taskz-green"><CheckCircle2/></span><div><small>Terminées</small><strong>{done}</strong></div></article><article><span className="taskz-stat-icon taskz-blue"><BarChart3/></span><div><small>Avancement</small><strong>{completion}%</strong></div></article></div></div></div>
    {isAdmin&&<div className="workspace-panel" style={{padding:18,marginBottom:16}}><h3 style={{marginTop:0}}>Performance par membre · cette semaine</h3><div style={{overflowX:'auto'}}><table className="workspace-table"><thead><tr><th>Membre</th><th>Tâches</th><th>Terminées</th><th>Images</th><th>Vidéos</th><th>Partages</th><th>Résultat</th></tr></thead><tbody>{assignedMembers.map(m=>{const rows=projectTasks.filter(t=>Number(t.user_id)===Number(m.id));const count=(kind:string)=>rows.filter(t=>t.content_type===kind).length;const finished=rows.filter(t=>t.status==='done').length;const pct=rows.length?Math.round(finished/rows.length*100):0;return <tr key={m.id}><td>{m.prenom} {m.nom}</td><td>{rows.length}</td><td>{finished}</td><td>{count('image')}</td><td>{count('video')}</td><td>{count('share')}</td><td><strong>{pct}%</strong></td></tr>})}</tbody></table></div></div>}
    <div className="taskz-view-toggle" style={{marginBottom:16,display:'flex',gap:6,flexWrap:'wrap'}}>{(['agenda','reports','issues','evaluation'] as const).map(key=><button key={key} className={tab===key?'active':''} onClick={()=>setTab(key)}>{({agenda:'Agenda',reports:'Rapports journaliers',issues:'Problèmes',evaluation:'Évaluation'})[key]}</button>)}</div>
    {tab==='agenda'&&<div className="workspace-panel" style={{padding:18}}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><div><h3 style={{margin:0}}>Agenda hebdomadaire</h3><p>{dateLabel(start)} – {dateLabel(end)}</p></div><div style={{display:'flex',gap:8}}><button className="workspace-secondary" onClick={()=>setSelectedDate(addDays(selectedDate,-7))}>← Semaine précédente</button><button className="workspace-secondary" onClick={()=>setSelectedDate(addDays(selectedDate,7))}>Semaine suivante →</button></div></div>
     <div className="taskz-list">{Array.from({length:7},(_,i)=>addDays(start,i)).map(date=><div key={date} style={{borderBottom:'1px solid var(--border,#e5e7eb)',padding:'12px 0'}}><strong>{dateLabel(date)}</strong>{visibleTasks.filter(t=>t.task_date===date).length===0?<p style={{color:'var(--muted-foreground)'}}>Aucune tâche prévue.</p>:visibleTasks.filter(t=>t.task_date===date).map(t=><label key={t.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 0'}}><input type="checkbox" checked={t.status==='done'} onChange={e=>void patch({action:'toggle_task',id:t.id,status:e.target.checked?'done':'todo'})}/><span style={{textDecoration:t.status==='done'?'line-through':'none',flex:1}}>{t.title}<small style={{display:'block',color:'var(--muted-foreground)'}}>{typeNames[t.content_type]} · {t.prenom} {t.nom}</small></span><span className="taskz-status">{t.status==='done'?'Terminé':'À faire'}</span></label>)}</div>)}</div>
     {isAdmin&&<div style={{marginTop:20,paddingTop:16,borderTop:'1px solid var(--border,#e5e7eb)'}}><h4>Ajouter une tâche à l’agenda</h4><div className="form-grid"><label><span>Tâche</span><input value={taskTitle} onChange={e=>setTaskTitle(e.target.value)} placeholder="Ex. Publier une vidéo"/></label><label><span>Membre</span><select value={taskMember} onChange={e=>setTaskMember(e.target.value)}><option value="">Sélectionner</option>{assignedMembers.map(m=><option key={m.id} value={m.id}>{m.prenom} {m.nom}</option>)}</select></label><label><span>Type de contenu</span><select value={taskType} onChange={e=>setTaskType(e.target.value)}>{Object.entries(typeNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label><span>Description</span><input value={taskDescription} onChange={e=>setTaskDescription(e.target.value)}/></label></div><button className="workspace-primary" disabled={saving||!taskTitle.trim()||!taskMember} onClick={()=>void createTask()}><Plus size={16}/>Ajouter la tâche pour le {dateLabel(selectedDate)}</button></div>}
    </div>}
    {tab==='reports'&&<div className="workspace-panel" style={{padding:18}}><h3>Rapport de fin de journée</h3><p>Décrivez le travail réalisé, ce qui reste à faire et les difficultés rencontrées.</p><div className="form-grid"><label className="form-grid-full"><span>Tâches réalisées</span><textarea rows={3} value={reportDone} onChange={e=>setReportDone(e.target.value)} placeholder="Publications, images, vidéos, partages…"/></label><label className="form-grid-full"><span>Tâches non réalisées</span><textarea rows={3} value={reportMissed} onChange={e=>setReportMissed(e.target.value)}/></label><label className="form-grid-full"><span>Difficultés rencontrées</span><textarea rows={3} value={reportDifficulty} onChange={e=>setReportDifficulty(e.target.value)}/></label></div><button className="workspace-primary" disabled={saving} onClick={()=>void submitReport()}><Send size={16}/>Envoyer mon rapport</button><h3 style={{marginTop:24}}>Rapports récents</h3>{data.reports.filter(r=>Number(r.project_id)===Number(project.id)).map(r=><article key={r.id} className="taskz-card"><strong>{r.prenom} {r.nom} · {r.report_date}</strong><p><b>Réalisé :</b> {r.completed_text||'—'}</p><p><b>Non réalisé :</b> {r.incomplete_text||'—'}</p><p><b>Difficultés :</b> {r.difficulties||'—'}</p></article>)}</div>}
    {tab==='issues'&&<div className="workspace-panel" style={{padding:18}}><h3><AlertTriangle size={18}/> Signaler un problème</h3><div className="form-grid"><label><span>Titre</span><input value={issueTitle} onChange={e=>setIssueTitle(e.target.value)} placeholder="Décrivez brièvement le problème"/></label><label><span>Description</span><textarea rows={2} value={issueDescription} onChange={e=>setIssueDescription(e.target.value)}/></label></div><button className="workspace-primary" disabled={saving||!issueTitle.trim()||!issueDescription.trim()} onClick={()=>void submitIssue()}>Envoyer le signalement</button><h3 style={{marginTop:24}}>Suivi des problèmes</h3>{data.issues.filter(i=>Number(i.project_id)===Number(project.id)).map(i=><article key={i.id} className="taskz-card"><div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><div><strong>{i.title}</strong><p>{i.description}</p><small>{i.project_name} · {i.prenom} {i.nom}</small></div>{isAdmin?<select value={i.status} onChange={e=>void patch({action:'issue_status',id:i.id,status:e.target.value})}><option value="new">Nouveau</option><option value="in_progress">En cours</option><option value="resolved">Résolu</option></select>:<span className="taskz-status">{i.status==='new'?'Nouveau':i.status==='in_progress'?'En cours':'Résolu'}</span>}</div></article>)}</div>}
    {tab==='evaluation'&&<div className="workspace-panel" style={{padding:18}}><h3>Évaluation de performance</h3><label style={{display:'flex',alignItems:'center',gap:8,margin:'12px 0'}}><span>Type d’évaluation</span><select value={evaluationPeriod} onChange={e=>setEvaluationPeriod(e.target.value as 'weekly'|'monthly')}><option value="weekly">Hebdomadaire</option><option value="monthly">Mensuelle</option></select></label><p>Période : {evaluationStart} – {evaluationEnd}</p><div className="form-grid"><label className="form-grid-full"><span>Quels objectifs avez-vous atteints ?</span><textarea rows={3} value={evaluationAnswers.objectifs} onChange={e=>setEvaluationAnswers(v=>({...v,objectifs:e.target.value}))}/></label><label className="form-grid-full"><span>Quels sont vos points forts cette semaine ?</span><textarea rows={3} value={evaluationAnswers.points_forts} onChange={e=>setEvaluationAnswers(v=>({...v,points_forts:e.target.value}))}/></label><label className="form-grid-full"><span>Quels points souhaitez-vous améliorer ?</span><textarea rows={3} value={evaluationAnswers.amelioration} onChange={e=>setEvaluationAnswers(v=>({...v,amelioration:e.target.value}))}/></label></div><button className="workspace-primary" disabled={saving} onClick={()=>void submitEvaluation()}>Soumettre l’évaluation</button>{isAdmin&&<><h3 style={{marginTop:24}}>Évaluations reçues</h3>{data.evaluations.map((e:any)=><article key={e.id} className="taskz-card"><strong>{e.prenom} {e.nom} · {e.period_type} · {e.period_start}</strong><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(e.answers,null,2)}</pre></article>)}</>}</div>}
   </>}
  </>}
 </section>
}
