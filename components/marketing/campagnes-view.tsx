'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertCircle, CheckCircle2, Clock3, Mail, MessageCircle, RefreshCw, Smartphone } from 'lucide-react'
import type { ListeContact, User } from '@/lib/storage'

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
export function CampagnesView({ user, listes, onNavigate }: { user: User; listes: ListeContact[]; onNavigate: (view: 'email' | 'whatsapp' | 'sms' | 'prospection') => void }) {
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
  return <section className="workspace-section campaign-tracking-page" style={{display:'grid',gap:18,width:'100%',maxWidth:1540,marginInline:'auto'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
      <div><span className="settings-eyebrow">CENTRE DE SUIVI MULTICANAL</span><h1 style={{margin:'5px 0'}}>Campagnes</h1><p style={{margin:0,color:'var(--muted-foreground,#667085)'}}>Suivez en temps réel toutes vos opérations d’envoi E-mail, WhatsApp et SMS.</p></div>
      <button type="button" className="workspace-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={16}/> Actualiser</button>
    </header>
    <section className="workspace-panel campaign-prospection-source" style={{display:'grid',gap:14,padding:18,borderRadius:14,border:'1px solid var(--border)',background:'var(--card)'}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <div><strong style={{fontSize:16}}>Sources de prospection</strong><p style={{margin:'4px 0 0',color:'var(--muted-foreground)'}}>Préparez un fichier de prospection puis retrouvez la liste enregistrée pour vos envois.</p></div>
        <button type="button" className="workspace-primary" onClick={()=>onNavigate('prospection')}> <Activity size={16}/> Préparation de fichier</button>
      </div>
      {listes.length===0?<div className="workspace-empty"><p>Aucune liste préparée pour le moment.</p><span>Lancez une préparation de fichier et enregistrez les contacts dans Listes & contacts.</span></div>:
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:10}}>
          {listes.slice(0,8).map(list=><article key={list.id} style={{padding:13,border:'1px solid var(--border)',borderRadius:10,display:'grid',gap:9}}>
            <strong>{list.nom}</strong>
            <small style={{color:'var(--muted-foreground)'}}>{list.description||'Liste CRM prête à être utilisée comme audience.'}</small>
            <div style={{display:'flex',gap:7,flexWrap:'wrap'}}>
              <button type="button" className="workspace-secondary" onClick={()=>onNavigate('email')}>E-mail</button>
              <button type="button" className="workspace-secondary" onClick={()=>onNavigate('whatsapp')}>WhatsApp</button>
              <button type="button" className="workspace-secondary" onClick={()=>onNavigate('sms')}>SMS</button>
            </div>
          </article>)}
        </div>}
      <small style={{color:'var(--muted-foreground)'}}>Les listes enregistrées dans Listes & contacts sont proposées comme audiences dans les modules d’envoi.</small>
    </section>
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
      <div className="campaign-tracking-table-wrap">
        <table className="campaign-tracking-table">
          <thead><tr>
            <th>Campagne</th><th>Canal</th><th>Statut</th><th>Progression</th><th>Envoyés</th><th>En attente</th><th>Échecs</th><th>Destinataires</th><th>Créée le</th><th>Action</th>
          </tr></thead>
          <tbody>
            {visible.map(item=>{
              const meta=channelMeta[item.channel]
              const Icon=meta.Icon
              const completed=['sent','completed'].includes(item.status)
              const progress=completed?100:Math.max(0,Math.min(100,item.progress))
              const destination=item.channel
              return <tr key={item.channel+':'+item.id} className="campaign-tracking-row" tabIndex={0}
                onClick={()=>onNavigate(destination)}
                onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onNavigate(destination)}}}
                title={`Ouvrir le module ${meta.label}`}>
                <td><strong>{item.name}</strong>{item.error&&<small className="campaign-tracking-error"><AlertCircle size={13}/>{item.error}</small>}</td>
                <td><span className="campaign-channel"><Icon size={16}/>{meta.label}</span></td>
                <td><span className={`campaign-status campaign-status-${item.failed?'failed':completed?'done':'active'}`}>{statusLabel[item.status]||item.status}</span></td>
                <td><div className="campaign-progress-cell"><strong>{progress}%</strong><div className="campaign-progress-track"><span style={{width:progress+'%'}}/></div></div></td>
                <td>{item.sent.toLocaleString('fr-FR')}</td>
                <td>{item.pending.toLocaleString('fr-FR')}</td>
                <td className={item.failed?'campaign-failed-count':''}>{item.failed.toLocaleString('fr-FR')}</td>
                <td>{item.total.toLocaleString('fr-FR')}</td>
                <td>{new Date(item.created_at).toLocaleString('fr-FR')}</td>
                <td><button type="button" className="campaign-open-button" onClick={event=>{event.stopPropagation();onNavigate(destination)}}>Ouvrir <span aria-hidden="true">→</span></button></td>
              </tr>
            })}
          </tbody>
        </table>
      </div>}
    <p style={{fontSize:12,color:'var(--muted-foreground,#667085)'}}>Actualisation automatique toutes les 4 secondes · Connecté : {user.prenom} {user.nom}</p>
  </section>
}
