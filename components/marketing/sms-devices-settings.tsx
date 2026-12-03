'use client'

import { useCallback, useEffect, useState } from 'react'
import { Copy, Plus, RefreshCw, Smartphone } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Device = { id:string; name:string; phone_number:string|null; app_version:string|null; status:string; capacity_per_minute:number; last_seen_at:string|null; online:boolean }

export function SmsDevicesSettings({active=true}:{active?:boolean}) {
  const toast=useToast()
  const [devices,setDevices]=useState<Device[]>([])
  const [pairingCode,setPairingCode]=useState('')
  const [pairingExpiry,setPairingExpiry]=useState('')
  const [busy,setBusy]=useState(false)
  const refresh=useCallback(async()=>{
    const response=await fetch('/api/sms/devices',{cache:'no-store'})
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw new Error(data.error||'Chargement des appareils impossible.')
    setDevices(Array.isArray(data.devices)?data.devices:[])
  },[])
  useEffect(()=>{
    if(!active)return
    void refresh().catch(e=>toast.error('Erreur SMS',e instanceof Error?e.message:'Chargement impossible.'))
    const timer=window.setInterval(()=>{void refresh().catch(()=>{})},15000)
    return()=>window.clearInterval(timer)
  },[active,refresh,toast])
  async function generatePairing(){
    setBusy(true)
    try{
      const response=await fetch('/api/sms/devices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'pairing-code'})})
      const result=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(result.error||'Création du code impossible.')
      setPairingCode(result.pairingCode);setPairingExpiry(result.expiresAt)
      toast.success('Code créé','Le code est valable pendant 10 minutes et ne peut être utilisé qu’une fois.')
    }catch(e){toast.error('Appairage impossible',e instanceof Error?e.message:'Erreur inconnue.')}
    finally{setBusy(false)}
  }
  async function revokeDevice(id:string){
    if(!window.confirm('Révoquer cet appareil ? Il ne pourra plus récupérer de SMS.'))return
    try{
      const response=await fetch('/api/sms/devices',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:id})})
      const data=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(data.error||'Révocation impossible.')
      await refresh();toast.success('Appareil révoqué','Son jeton a été invalidé.')
    }catch(e){toast.error('Erreur',e instanceof Error?e.message:'Erreur inconnue.')}
  }
  return <section className="workspace-section">
    <div className="workspace-panel">
      <div className="workspace-panel-header"><h2><Smartphone aria-hidden="true"/> Appareils SMS</h2><button type="button" className="workspace-secondary" onClick={()=>void refresh()}><RefreshCw size={15}/> Actualiser</button></div>
      <p className="workspace-muted">Associe un téléphone Android. Les SMS sont envoyés depuis sa carte SIM, pas par un fournisseur externe. Actualisation automatique toutes les 15 secondes.</p>
      <div className="workspace-import-actions"><button type="button" className="workspace-primary" onClick={()=>void generatePairing()} disabled={busy}><Plus size={16}/> Générer un code d’appairage</button></div>
      {pairingCode&&<div className="workspace-note"><div><strong>Code à saisir dans l’application Android</strong><p style={{fontSize:22,fontWeight:800,letterSpacing:2,margin:'8px 0'}}>{pairingCode}</p><small>Expire : {new Date(pairingExpiry).toLocaleString('fr-FR')} · usage unique</small></div><button type="button" onClick={()=>void navigator.clipboard.writeText(pairingCode)}><Copy size={16}/> Copier</button></div>}
      <div className="workspace-list">
        {devices.length===0?<div className="workspace-empty"><Smartphone/><p>Aucun téléphone associé.</p></div>:devices.map(device=><div className="workspace-list-row" key={device.id}>
          <div><strong>{device.name}</strong><p>{device.phone_number||'SIM non renseignée'} · {device.app_version||'Version inconnue'}</p><small>{device.online?'Connecté':device.status==='revoked'?'Révoqué':'Déconnecté'} · Dernière activité : {device.last_seen_at?new Date(device.last_seen_at).toLocaleString('fr-FR'):'Jamais'} · Capacité indicative : {device.capacity_per_minute}/min</small></div>
          {device.status!=='revoked'&&<button type="button" onClick={()=>void revokeDevice(device.id)}>Révoquer</button>}
        </div>)}
      </div>
    </div>

  </section>
}
