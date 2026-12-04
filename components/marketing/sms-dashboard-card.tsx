'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertTriangle, Clock3, MessageSquare, Smartphone } from 'lucide-react'

type Payload = {
  stats: Record<string,number>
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
    ['En attente',stats.pending,Clock3],
    ['Échecs',stats.failed,AlertTriangle],
    ['Rejetés',stats.rejected,AlertTriangle],
    ['Téléphones connectés',stats.connected_devices,Smartphone],
  ] as const

  return <article className="kpi-module-card kpi-glass-card" role="button" tabIndex={0} aria-label="Ouvrir le module SMS" style={{cursor:'pointer'}} onClick={onOpen} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onOpen()}}}>
    <div className="kpi-module-heading"><span className="kpi-module-icon" style={{background:'rgba(139,92,246,.13)',color:'#8b5cf6'}}><MessageSquare/></span><span>SMS</span><small>{data?'Connecté':'Chargement'}</small></div>
    <strong className="kpi-module-value">{data?number(stats.total_submitted):'—'}</strong>
    <span className="kpi-module-caption">SMS soumis au total</span>
    <div className="kpi-module-pairs">
      {tiles.map(([label,value,Icon])=><div key={label}><b><Icon size={13} style={{display:'inline',marginRight:4,verticalAlign:'-2px'}}/>{data?number(value):'—'}</b><span>{label}</span></div>)}
    </div>
    {error&&<p className="kpi-system-note">{error}</p>}
    <p className="kpi-system-note" style={{marginTop:10}}><Activity size={13} style={{display:'inline'}}/> Aujourd’hui : {data?number(stats.today_submitted):'—'} · {data?.checkedAt?new Date(data.checkedAt).toLocaleTimeString('fr-FR'):'Actualisation…'}</p>
  </article>
}
