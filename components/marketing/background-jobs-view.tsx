'use client'

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, XCircle, RotateCcw, Activity, Clock, CheckCircle2, AlertCircle } from 'lucide-react'

type Job = {id:string;module:string;job_type:string;title:string;status:string;progress:number;processed_items:number;total_items:number|null;logs:any[];error_message:string|null;attempts:number;max_attempts:number;created_at:string;started_at:string|null;finished_at:string|null}
const label:Record<string,string>={queued:'En attente',processing:'En cours',completed:'Terminé',failed:'Échec',cancelled:'Annulé'}
const statusIcon:Record<string,any>={queued:Clock,processing:Activity,completed:CheckCircle2,failed:AlertCircle,cancelled:XCircle}
export function BackgroundJobsView(){
 const [jobs,setJobs]=useState<Job[]>([])
 const [busy,setBusy]=useState(false)
 const [filter,setFilter]=useState('all')
 const [error,setError]=useState('')
 const load=useCallback(async()=>{setBusy(true);try{const url='/api/jobs'+(filter==='all'?'':'?status='+encodeURIComponent(filter));const res=await fetch(url,{cache:'no-store'});const data=await res.json();if(!res.ok)throw new Error(data.error||'Chargement impossible');setJobs(data.jobs||[]);setError('')}catch(e){setError(e instanceof Error?e.message:'Erreur de chargement')}finally{setBusy(false)}},[filter])
 useEffect(()=>{void load();const timer=setInterval(()=>void load(),7000);return()=>clearInterval(timer)},[load])
 async function action(id:string,act:'cancel'|'retry'){const res=await fetch('/api/jobs',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action:act})});const data=await res.json();if(!res.ok){setError(data.error||'Action impossible');return}await load()}
 const counts=jobs.reduce((a,j)=>{a[j.status]=(a[j.status]||0)+1;return a},{ } as Record<string,number>)
 return <section style={{display:'grid',gap:16}}>
  <header style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}>
   <div><h2 style={{margin:0,fontSize:20,fontWeight:700}}>Tâches en arrière-plan</h2><p style={{margin:'6px 0 0',color:'var(--muted-foreground,#667085)'}}>Suivez les opérations lancées par le système et consultez leur progression.</p></div>
   <button onClick={()=>void load()} disabled={busy} className="workspace-secondary"><RefreshCw size={16}/> Actualiser</button>
  </header>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   {['all','queued','processing','completed','failed','cancelled'].map(s=><button key={s} onClick={()=>setFilter(s)} className={filter===s?'workspace-primary':'workspace-secondary'}>{s==='all'?'Tous':label[s]}{s!=='all'&&counts[s]!=null?' · '+counts[s]:''}</button>)}
  </div>
  {error&&<div role="alert" style={{padding:12,borderRadius:10,background:'#fff1f2',color:'#9f1239'}}>{error}</div>}
  {jobs.length===0&&!error&&<div style={{padding:30,textAlign:'center',border:'1px dashed #cbd5e1',borderRadius:12,color:'#667085'}}>Aucune tâche dans cette vue.</div>}
  <div style={{display:'grid',gap:12}}>
   {jobs.map(j=>{const Icon=statusIcon[j.status]||Clock;return <article key={j.id} style={{padding:16,border:'1px solid var(--border,#e5e7eb)',borderRadius:14,background:'var(--card,#fff)',display:'grid',gap:10}}>
    <div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><div style={{display:'flex',gap:10,alignItems:'flex-start'}}><Icon size={18}/><div><strong>{j.title}</strong><div style={{fontSize:12,color:'#667085',marginTop:4}}>{j.module} · {label[j.status]||j.status} · {new Date(j.created_at).toLocaleString()}</div></div></div><div style={{display:'flex',gap:8}}>{j.status==='failed'&&j.attempts<j.max_attempts&&<button className="workspace-secondary" onClick={()=>void action(j.id,'retry')}><RotateCcw size={14}/> Relancer</button>}{['queued','processing'].includes(j.status)&&<button className="workspace-secondary" onClick={()=>void action(j.id,'cancel')}><XCircle size={14}/> Annuler</button>}</div></div>
    <div><div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:5}}><span>Progression</span><strong>{j.progress||0}%</strong></div><div style={{height:8,background:'#e9edf4',borderRadius:999,overflow:'hidden'}}><div style={{height:'100%',width:(j.progress||0)+'%',background:j.status==='failed'?'#dc2626':'#7655d9',transition:'width .25s'}}/></div></div>
    {j.error_message&&<div style={{color:'#b42318',fontSize:13}}>{j.error_message}</div>}
    {!!j.logs?.length&&<details><summary style={{cursor:'pointer',fontSize:13,fontWeight:600}}>Logs ({j.logs.length})</summary><div style={{display:'grid',gap:5,marginTop:8,maxHeight:180,overflow:'auto'}}>{j.logs.slice(-20).map((l:any,i)=><div key={i} style={{fontSize:12,color:l.level==='error'?'#b42318':'#667085'}}>{l.at?new Date(l.at).toLocaleString()+' · ':''}{l.message||String(l)}</div>)}</div></details>}
   </article>})}
  </div>
 </section>
}
