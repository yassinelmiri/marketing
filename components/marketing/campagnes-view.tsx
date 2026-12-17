'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertCircle, CheckCircle2, Clock3, Mail, MessageCircle, RefreshCw, Smartphone } from 'lucide-react'
import type { User } from '@/lib/storage'

type Channel = 'email' | 'whatsapp' | 'sms'
type Item = {
  id: string
  channel: Channel
  name: string
  status: string
  total: number
  sent: number
  failed: number
  skipped: number
  pending: number
  progress: number
  error: string | null
  created_at: string
  updated_at: string
}
const channelMeta = {
  email: { label: 'E-mail', Icon: Mail },
  whatsapp: { label: 'WhatsApp', Icon: MessageCircle },
  sms: { label: 'SMS', Icon: Smartphone },
}
const statusLabel: Record<string,string> = {
  pending: 'En attente', scheduled: 'Planifiée', sending: 'En cours', sent: 'Terminée',
  partial: 'Terminée avec erreurs', failed: 'Échec', paused: 'En pause',
  draft: 'Brouillon', queued: 'En attente', in_progress: 'En cours', completed: 'Terminée',
}
export function CampagnesView({ user }: { user: User }) {
  const [items,setItems] = useState<Item[]>([])
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  const [filter,setFilter] = useState<'all'|Channel>('all')
  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/campaign-tracking',{cache:'no-store',credentials:'same-origin'})
      const data = await response.json().catch(()=>({}))
      if(!response.ok) throw new Error(data.error || 'Impossible de charger le suivi des envois.')
      setItems(Array.isArray(data.items)?data.items:[])
      setError('')
    } catch(cause) {
      setError(cause instanceof Error?cause.message:'Erreur de chargement.')
    } finally { setLoading(false) }
  },[])
  useEffect(()=>{
    void load()
    const timer=window.setInterval(()=>void load(),4000)
    return ()=>window.clearInterval(timer)
  },[load])
  const visible=items.filter(item=>filter==='all'||item.channel===filter)
  const active=items.filter(item=>['pending','scheduled','sending','queued','in_progress','paused','draft'].includes(item.status))
  const totals=items.reduce((acc,item)=>{acc.sent+=item.sent;acc.failed+=item.failed;acc.pending+=item.pending;acc.total+=item.total;return acc},{sent:0,failed:0,pending:0,total:0})
  return <section className="workspace-section" className="campaign-tracking-page" style={{display:'grid',gap:18}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
      <div><span className="settings-eyebrow">CENTRE DE SUIVI MULTICANAL</span><h1 style={{margin:'5px 0'}}>Campagnes</h1><p style={{margin:0,color:'var(--muted-foreground,#667085)'}}>Suivez en temps réel toutes vos opérations d’envoi E-mail, WhatsApp et SMS.</p></div>
      <button type="button" className="workspace-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={16}/> Actualiser</button>
    </header>
    <div className="data-overview-grid">
      <article className="data-overview-card"><span>Messages envoyés</span><strong>{totals.sent.toLocaleString('fr-FR')}</strong><small>Tous les canaux</small></article>
      <article className="data-overview-card"><span>En attente</span><strong>{totals.pending.toLocaleString('fr-FR')}</strong><small>À traiter</small></article>
      <article className="data-overview-card"><span>Échecs</span><strong>{totals.failed.toLocaleString('fr-FR')}</strong><small>Avec erreur</small></article>
      <article className="data-overview-card"><span>Opérations actives</span><strong>{active.length}</strong><small>En attente ou en cours</small></article>
    </div>
    <nav style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      {(['all','email','whatsapp','sms'] as const).map(value=><button key={value} type="button" className={filter===value?'workspace-primary':'workspace-secondary'} onClick={()=>setFilter(value)}>{value==='all'?'Tous les canaux':channelMeta[value].label}</button>)}
    </nav>
    {error&&<div role="alert" style={{padding:12,borderRadius:10,background:'#fff1f2',color:'#9f1239'}}><AlertCircle size={16}/> {error}</div>}
    {loading&&items.length===0?<p>Chargement du suivi…</p>:visible.length===0?<div className="workspace-empty"><Activity/><p>Aucun envoi enregistré.</p><span>Les opérations apparaîtront ici dès leur lancement depuis E-mail, WhatsApp ou SMS.</span></div>:
      <div className="campaign-tracking-list" style={{display:'grid',gap:14}}>
        {visible.map(item=>{
          const meta=channelMeta[item.channel]
          const Icon=meta.Icon
          const completed=['sent','completed'].includes(item.status)
          const progress=completed?100:Math.max(0,Math.min(100,item.progress))
          return <article key={item.channel+':'+item.id} className="campaign-tracking-card" style={{display:'grid',gap:14,padding:20,border:'1px solid var(--border,#e5e7eb)',borderRadius:16}}>
            <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'flex-start',flexWrap:'wrap'}}>
              <div style={{display:'flex',gap:10,alignItems:'center'}}><span style={{width:38,height:38,borderRadius:10,display:'grid',placeItems:'center',background:'var(--muted,#f3f4f6)'}}><Icon size={19}/></span><div><strong>{item.name}</strong><div style={{fontSize:12,color:'var(--muted-foreground,#667085)',marginTop:3}}>{meta.label} · {new Date(item.created_at).toLocaleString('fr-FR')}</div></div></div>
              <span style={{fontSize:12,fontWeight:700,color:item.failed?'#b42318':completed?'#16834a':'#9a6700'}}>{statusLabel[item.status]||item.status}</span>
            </div>
            <div>
              <div style={{display:'flex',justifyContent:'space-between',fontSize:13,marginBottom:6}}><strong>Progression</strong><strong>{progress}%</strong></div>
              <div style={{height:9,borderRadius:99,overflow:'hidden',background:'var(--muted,#e9edf4)'}}><div style={{height:'100%',width:progress+'%',background:item.failed?'#dc4658':'#d97706',transition:'width .3s ease'}}/></div>
            </div>
            <div style={{display:'flex',gap:18,flexWrap:'wrap',fontSize:13}}>
              <span><strong>{item.sent.toLocaleString('fr-FR')}</strong> envoyés</span><span><strong>{item.pending.toLocaleString('fr-FR')}</strong> restants</span><span style={{color:item.failed?'#b42318':undefined}}><strong>{item.failed.toLocaleString('fr-FR')}</strong> erreurs</span>{item.skipped>0&&<span><strong>{item.skipped.toLocaleString('fr-FR')}</strong> ignorés</span>}<span><strong>{item.total.toLocaleString('fr-FR')}</strong> destinataires</span>
            </div>
            {item.error&&<div role="alert" style={{padding:10,borderRadius:8,background:'#fff1f2',color:'#9f1239',fontSize:13}}><AlertCircle size={14}/> {item.error}</div>}
            {completed&&item.failed===0&&item.skipped===0&&item.sent===item.total&&<div style={{display:'flex',alignItems:'center',gap:7,color:'#16834a',fontSize:13,fontWeight:700}}><CheckCircle2 size={16}/> Envoi terminé avec succès à 100 %.</div>}
            {(item.status==='partial'||(completed&&item.skipped>0))&&<div style={{color:'#9a6700',fontSize:13}}>Traitement terminé : certains destinataires ont échoué ou ont été ignorés.</div>}
          </article>
        })}
      </div>}
    <p style={{fontSize:12,color:'var(--muted-foreground,#667085)'}}>Actualisation automatique toutes les 4 secondes · Connecté : {user.prenom} {user.nom}</p>
  </section>
}
