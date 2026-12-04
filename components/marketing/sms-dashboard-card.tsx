'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertTriangle, Clock3, MessageSquare, Smartphone, TrendingUp } from 'lucide-react'

type Payload = {
  stats: Record<string,number>
  daily: {day:string;submitted:number}[]
  recent: {id:number;phone_display:string;status:string;occurred_at:string;operation:string;device_name:string|null}[]
  checkedAt: string
}

const number = (value: unknown) => new Intl.NumberFormat('fr-FR').format(Number(value ?? 0) || 0)

export function SmsDashboardCard({onOpen}:{onOpen:()=>void}) {
  const [data,setData] = useState<Payload|null>(null)
  const [error,setError] = useState('')

  const refresh = useCallback(async()=>{
    try{
      const response=await fetch('/api/sms/stats',{cache:'no-store'})
      const payload=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(payload.error||'Statistiques SMS indisponibles.')
      setData(payload as Payload);setError('')
    }catch(e){setError(e instanceof Error?e.message:'Erreur SMS')}
  },[])

  useEffect(()=>{void refresh();const timer=window.setInterval(()=>void refresh(),15000);return()=>window.clearInterval(timer)},[refresh])

  const stats=data?.stats??{}
  const tiles=[
    ['SMS soumis',stats.total_submitted,MessageSquare],
    ['En attente',stats.pending,Clock3],
    ['Échecs',stats.failed,AlertTriangle],
    ['Rejetés',stats.rejected,AlertTriangle],
    ['Campagnes actives',stats.active_campaigns,Activity],
    ['Téléphones connectés',stats.connected_devices,Smartphone],
  ] as const
  const max=Math.max(1,...(data?.daily??[]).map(day=>Number(day.submitted)||0))

  return <article className="kpi-module-card kpi-glass-card" style={{gridColumn:'1 / -1',cursor:'pointer'}} role="button" tabIndex={0} onClick={onOpen} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onOpen()}}}>
    <div className="kpi-module-heading"><span className="kpi-module-icon" style={{background:'rgba(139,92,246,.13)',color:'#8b5cf6'}}><MessageSquare/></span><span>SMS — Anntel Android</span><small>{data?'Données PostgreSQL':'Chargement'}</small></div>
    {error&&<p className="kpi-system-note">{error}</p>}
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:12,marginTop:16}}>
      {tiles.map(([label,value,Icon])=><div key={label} style={{padding:12,borderRadius:12,background:'rgba(127,127,127,.07)'}}><div style={{display:'flex',alignItems:'center',gap:7,fontSize:12,opacity:.8}}><Icon size={15}/>{label}</div><strong style={{display:'block',fontSize:25,marginTop:6}}>{number(value)}</strong></div>)}
    </div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12,marginTop:14}}>
      <div style={{padding:12,borderRadius:12,background:'rgba(127,127,127,.07)'}}><span style={{fontSize:12,opacity:.75}}>Soumis aujourd’hui</span><strong style={{display:'block',fontSize:22}}>{number(stats.today_submitted)}</strong></div>
      <div style={{padding:12,borderRadius:12,background:'rgba(127,127,127,.07)'}}><span style={{fontSize:12,opacity:.75}}>Soumis hier</span><strong style={{display:'block',fontSize:22}}>{number(stats.yesterday_submitted)}</strong></div>
    </div>
    <div style={{display:'grid',gridTemplateColumns:'minmax(0,1.4fr) minmax(220px,1fr)',gap:20,marginTop:18}}>
      <div><strong style={{fontSize:13}}>Évolution des SMS soumis — 7 jours</strong><div style={{display:'flex',alignItems:'end',gap:8,height:112,paddingTop:12}}>{(data?.daily??[]).map(day=><div key={day.day} title={day.day+': '+day.submitted+' soumis'} style={{flex:1,minWidth:0,textAlign:'center'}}><div style={{height:Math.max(4,(Number(day.submitted)||0)/max*78),borderRadius:'5px 5px 0 0',background:'linear-gradient(180deg,#a78bfa,#6d5ce8)'}}/><small style={{fontSize:10,opacity:.7}}>{day.day.slice(5)}</small></div>)}</div></div>
      <div><strong style={{fontSize:13}}>Dernières opérations</strong>{(data?.recent??[]).slice(0,5).map(item=><div key={item.id} style={{display:'flex',justifyContent:'space-between',gap:8,padding:'7px 0',borderBottom:'1px solid var(--border,rgba(127,127,127,.15))',fontSize:12}}><span>{item.phone_display} · {item.operation}<small style={{display:'block',opacity:.65,marginTop:2}}>{new Date(item.occurred_at).toLocaleString('fr-FR')} · {item.device_name || 'Téléphone inconnu'}</small></span><b>{item.status}</b></div>)}{!data?.recent?.length&&<p className="kpi-system-note">Aucune opération SMS.</p>}</div>
    </div>
    <p className="kpi-system-note" style={{marginTop:12}}><TrendingUp size={13} style={{display:'inline'}}/> Actualisation automatique · {data?.checkedAt?new Date(data.checkedAt).toLocaleTimeString('fr-FR'):'—'} · « Soumis » n’est pas une preuve de livraison opérateur.</p>
  </article>
}
