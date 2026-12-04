'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Clock3, MessageSquare, Send, Smartphone, WifiOff } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Device = { id:string; name:string; app_version:string|null; last_seen_at:string|null; online:boolean }
type Result = { id:string; status:string; created_at:string; submitted_at:string|null; occurred_at?:string }

const gsmBasic='@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'
const gsmExtension='^{}\\[~]|€'

function smsSegments(value:string){
  if(!value)return{count:0,segments:0,encoding:'GSM-7'}
  let units=0,isGsm=true
  for(const char of value){if(gsmBasic.includes(char))units+=1;else if(gsmExtension.includes(char))units+=2;else{isGsm=false;break}}
  if(isGsm)return{count:[...value].length,segments:units<=160?1:Math.ceil(units/153),encoding:'GSM-7'}
  return{count:[...value].length,segments:value.length<=70?1:Math.ceil(value.length/67),encoding:'Unicode'}
}

const statusText:Record<string,string>={
  test:'Simulation réussie — aucun SMS envoyé',
  pending:'En attente du téléphone',
  processing:'En cours de traitement',
  submitted:'Soumis par Android',
  failed:'Échec',
  rejected:'Rejeté',
}

export function SmsIndividualSender(){
  const toast=useToast()
  const [devices,setDevices]=useState<Device[]>([])
  const [phone,setPhone]=useState('')
  const [message,setMessage]=useState('')
  const [deviceId,setDeviceId]=useState('')
  const [busy,setBusy]=useState(false)
  const [testMode,setTestMode]=useState(false)
  const [result,setResult]=useState<Result|null>(null)
  const [resultDetail,setResultDetail]=useState('')
  const [requestKey,setRequestKey]=useState('')
  const metrics=useMemo(()=>smsSegments(message),[message])

  const loadDevices=useCallback(async()=>{
    const response=await fetch('/api/sms/individual',{cache:'no-store'})
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw new Error(data.error||'Téléphones indisponibles.')
    const list=Array.isArray(data.devices)?data.devices as Device[]:[]
    setDevices(list)
    setDeviceId(current=>list.some(device=>device.id===current&&device.online)?current:list.find(device=>device.online)?.id??'')
  },[])

  useEffect(()=>{
    void loadDevices().catch(error=>console.error('[SMS devices]',error))
    const timer=window.setInterval(()=>void loadDevices().catch(()=>{}),15000)
    return()=>window.clearInterval(timer)
  },[loadDevices])

  useEffect(()=>{
    if(!result||['submitted','failed','rejected'].includes(result.status))return
    let active=true
    const refresh=async()=>{
      try{
        const response=await fetch('/api/sms/history?recipientId='+encodeURIComponent(result.id),{cache:'no-store'})
        const data=await response.json()
        const found=(data.messages??[]).find((item:{id:number|string})=>String(item.id)===result.id)
        if(active&&found){
          setResult(current=>current?{...current,status:found.status,submitted_at:found.submitted_at,occurred_at:found.occurred_at}:current)
          setResultDetail(found.detail||'')
        }
      }catch{/* Queue status is refreshed on the next poll. */}
    }
    void refresh()
    const timer=window.setInterval(()=>void refresh(),3000)
    return()=>{active=false;window.clearInterval(timer)}
  },[result?.id,result?.status])

  async function send(){
    const cleanPhone=phone.trim()
    const selected=devices.find(device=>device.id===deviceId)
    if(!cleanPhone||!message.trim()||!selected?.online){
      toast.error('Formulaire incomplet','Renseigne le numéro, le message et utilise un téléphone connecté.')
      return
    }
    setBusy(true);setResult(null);setResultDetail('')
    if(testMode){
      const now=new Date().toISOString()
      setResult({id:'TEST-'+crypto.randomUUID(),status:'test',created_at:now,submitted_at:null})
      setResultDetail('Mode test : la demande a été simulée dans cette interface. Aucun appel API, aucune file Android et aucun SMS réel.')
      setBusy(false)
      toast.success('Test terminé','Simulation locale réussie : aucun SMS n’a été envoyé.')
      return
    }
    const stableRequestKey=requestKey||crypto.randomUUID()
    setRequestKey(stableRequestKey)
    try{
      const response=await fetch('/api/sms/individual',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({phone:cleanPhone,message:message.trim(),deviceId,requestKey:stableRequestKey}),
      })
      const data=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(data.error||'Envoi refusé.')
      setResult(data.recipient as Result)
      setRequestKey('')
      toast.success(data.duplicate?'Demande déjà enregistrée':'SMS ajouté à la file',data.message||'Le téléphone Android va récupérer le SMS.')
    }catch(error){
      toast.error('Envoi impossible',error instanceof Error?error.message:'Erreur inconnue.')
    }finally{setBusy(false)}
  }

  const selectedDevice=devices.find(device=>device.id===deviceId)
  return <div className="workspace-panel">
    <div className="workspace-panel-header"><h2><MessageSquare aria-hidden="true"/> Envoi individuel</h2></div>
    <p className="workspace-muted">Envoie un SMS à un numéro sans devoir l’ajouter à une liste ou à une campagne.</p>
    <div className="form-grid">
      <label><span>Numéro du destinataire</span><input value={phone} onChange={event=>{setPhone(event.target.value);setRequestKey('')}} placeholder="+2126XXXXXXXX" autoComplete="tel" inputMode="tel"/></label>
      <label><span>Téléphone Android expéditeur</span><select value={deviceId} onChange={event=>{setDeviceId(event.target.value);setRequestKey('')}}>
        <option value="">— Choisir un téléphone connecté —</option>
        {devices.map(device=><option key={device.id} value={device.id} disabled={!device.online}>{device.name}{device.online?' · Connecté':' · Déconnecté'}</option>)}
      </select></label>
      <label className="form-grid-full"><span>Message SMS</span><textarea rows={4} maxLength={1000} value={message} onChange={event=>{setMessage(event.target.value);setRequestKey('')}} placeholder="Écris ton message…"/></label>
    </div>
    <div className="workspace-muted" style={{display:'flex',flexWrap:'wrap',gap:16,marginTop:10}}>
      <span>{metrics.count} caractère(s)</span><span>{metrics.segments} segment(s)</span><span>{metrics.encoding}</span>
    </div>
    <label style={{display:'flex',alignItems:'center',gap:8,marginTop:12}}>
      <input type="checkbox" checked={testMode} onChange={event=>{setTestMode(event.target.checked);setResult(null);setResultDetail('')}} />
      <span>Mode test — simuler l’envoi sans envoyer de vrai SMS</span>
    </label>
    <div className="workspace-import-actions" style={{marginTop:14}}>
      <button type="button" className="workspace-primary" onClick={()=>void send()} disabled={busy||!selectedDevice?.online||!phone.trim()||!message.trim()}>
        <Send size={16}/>{busy?'Préparation…':'Envoyer le SMS'}
      </button>
      {!selectedDevice?.online&&<span className="workspace-muted"><WifiOff size={15} style={{display:'inline'}}/> Aucun téléphone connecté.</span>}
    </div>
    {result&&<div className="workspace-note" role="status" style={{marginTop:14}}>
      <strong>{result.status==='test'?<><CheckCircle2 size={16}/> Simulation réussie — aucun SMS envoyé</>:result.status==='submitted'?<><CheckCircle2 size={16}/> SMS soumis par Android</>:result.status==='failed'||result.status==='rejected'?'Échec / rejet du SMS':<><Clock3 size={16}/> SMS en attente</>}</strong>
      <p>Statut : {statusText[result.status]||result.status}</p>
      <p>Créé le : {new Date(result.created_at).toLocaleString('fr-FR')}</p>
      {result.submitted_at&&<p>Soumis le : {new Date(result.submitted_at).toLocaleString('fr-FR')}</p>}
      {selectedDevice&&<p><Smartphone size={14} style={{display:'inline'}}/> {selectedDevice.name}</p>}
      {resultDetail&&<p>{resultDetail}</p>}
      <p>« Soumis » signifie accepté par Android, pas confirmé comme livré par l’opérateur.</p>
    </div>}
  </div>
}
