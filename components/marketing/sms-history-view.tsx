'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, Filter, RefreshCw } from 'lucide-react'

type SmsHistoryItem = {
  id: number
  phone_display: string
  preview: string
  operation: string
  device_name: string | null
  status: string
  occurred_at: string
  detail: string
}

const labels: Record<string,string> = {
  pending: 'En attente',
  processing: 'En cours',
  submitted: 'Soumis',
  failed: 'Échec',
  rejected: 'Rejeté',
}

export function SmsHistoryView() {
  const [items,setItems] = useState<SmsHistoryItem[]>([])
  const [from,setFrom] = useState('')
  const [to,setTo] = useState('')
  const [phone,setPhone] = useState('')
  const [campaign,setCampaign] = useState('')
  const [status,setStatus] = useState('')
  const [busy,setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setBusy(true)
    try {
      const params = new URLSearchParams()
      if(from) params.set('from',from)
      if(to) params.set('to',to)
      if(phone) params.set('phone',phone)
      if(campaign) params.set('campaign',campaign)
      if(status) params.set('status',status)
      const response = await fetch('/api/sms/history?' + params.toString(),{cache:'no-store'})
      const data = await response.json().catch(()=>({}))
      if(!response.ok) throw new Error(data.error || 'Historique indisponible.')
      setItems(Array.isArray(data.messages) ? data.messages : [])
    } finally { setBusy(false) }
  },[from,to,phone,campaign,status])

  useEffect(()=>{void refresh().catch(()=>{});const timer=window.setInterval(()=>void refresh().catch(()=>{}),5000);return()=>window.clearInterval(timer)},[refresh])

  return <div className="workspace-panel">
    <div className="workspace-panel-header"><h2><Activity aria-hidden="true"/> Historique détaillé des SMS</h2><button type="button" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={14}/> Actualiser</button></div>
    <div className="form-grid">
      <label><span>Date de début</span><input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label>
      <label><span>Date de fin</span><input type="date" value={to} onChange={event=>setTo(event.target.value)}/></label>
      <label><span>Numéro</span><input value={phone} onChange={event=>setPhone(event.target.value)} placeholder="Rechercher un numéro"/></label>
      <label><span>Campagne / opération</span><input value={campaign} onChange={event=>setCampaign(event.target.value)} placeholder="Nom ou ID de campagne"/></label>
      <label><span>Statut</span><select value={status} onChange={event=>setStatus(event.target.value)}><option value="">Tous les statuts</option>{Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    </div>
    <div style={{overflowX:'auto',marginTop:14}}>
      <table className="workspace-table" style={{width:'100%',borderCollapse:'collapse',minWidth:850}}>
        <thead><tr>{['Date / heure','Destinataire','Message','Téléphone','Campagne / type','Statut','Détail'].map(label=><th key={label} style={{textAlign:'left',padding:10}}>{label}</th>)}</tr></thead>
        <tbody>{items.map(item=><tr key={item.id}>
          <td style={{padding:10,whiteSpace:'nowrap'}}>{new Date(item.occurred_at).toLocaleString('fr-FR')}</td>
          <td style={{padding:10}}>{item.phone_display}</td>
          <td style={{padding:10,maxWidth:220}}>{item.preview || '—'}</td>
          <td style={{padding:10}}>{item.device_name || 'Appareil indisponible'}</td>
          <td style={{padding:10}}>{item.operation}</td>
          <td style={{padding:10}}>{labels[item.status] || item.status}</td>
          <td style={{padding:10,maxWidth:220}}>{item.status==='failed'||item.status==='rejected'?item.detail:'—'}</td>
        </tr>)}</tbody>
      </table>
      {!items.length && <p className="workspace-empty">Aucun SMS ne correspond aux filtres.</p>}
    </div>
    <p className="workspace-muted">Actualisation automatique toutes les 5 secondes. « Soumis » indique une soumission Android, pas une confirmation de livraison opérateur.</p>
  </div>
}
