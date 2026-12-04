'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, MessageSquare, Send, Smartphone, Users } from 'lucide-react'
import type { ListeContact } from '@/lib/storage'
import { useToast } from '@/components/ui/toast'
import { SmsIndividualSender } from './sms-individual-sender'
import { SmsHistoryView } from './sms-history-view'

type Device = { id:string; name:string; status:string; online:boolean }
type Campaign = { id:number; name:string; status:string; total_count:number; sent_count:number; failed_count:number; pending_count:number; device_name:string }
type Stats = Record<string,number>

interface SmsSenderViewProps {
  listes:ListeContact[]
  contactListCounts:Record<number,number>
  active?:boolean
  isAdmin?:boolean
}

const number=(value:unknown)=>new Intl.NumberFormat('fr-FR').format(Number(value??0)||0)

export function SmsSenderView({listes,contactListCounts,active=true,isAdmin=false}:SmsSenderViewProps){
  const toast=useToast()
  const [devices,setDevices]=useState<Device[]>([])
  const [campaigns,setCampaigns]=useState<Campaign[]>([])
  const [stats,setStats]=useState<Stats>({})
  const [listId,setListId]=useState('')
  const [deviceId,setDeviceId]=useState('')
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)

  const refresh=useCallback(async()=>{
    const [deviceResponse,campaignResponse,statsResponse]=await Promise.all([
      fetch('/api/sms/devices',{cache:'no-store'}),
      fetch('/api/sms/campaigns',{cache:'no-store'}),
      fetch('/api/sms/stats',{cache:'no-store'}),
    ])
    const [deviceData,campaignData,statsData]=await Promise.all([
      deviceResponse.json().catch(()=>({})),
      campaignResponse.json().catch(()=>({})),
      statsResponse.json().catch(()=>({})),
    ])
    if(!deviceResponse.ok)throw new Error(deviceData.error||'Téléphones indisponibles.')
    if(!campaignResponse.ok)throw new Error(campaignData.error||'Campagnes indisponibles.')
    if(!statsResponse.ok)throw new Error(statsData.error||'Statistiques indisponibles.')
    const nextDevices=Array.isArray(deviceData.devices)?deviceData.devices as Device[]:[]
    setDevices(nextDevices)
    setCampaigns(Array.isArray(campaignData.campaigns)?campaignData.campaigns:[])
    setStats(statsData.stats??{})
    setDeviceId(current=>nextDevices.some(device=>device.id===current&&device.online)
      ?current:nextDevices.find(device=>device.online)?.id??'')
  },[])

  useEffect(()=>{
    if(!active)return
    let mounted=true
    const load=async()=>{try{await refresh()}catch(error){if(mounted)toast.error('Erreur SMS',error instanceof Error?error.message:'Chargement impossible.')}finally{if(mounted)setLoading(false)}}
    void load()
    const timer=window.setInterval(()=>{void refresh().catch(()=>{})},15000)
    return()=>{mounted=false;window.clearInterval(timer)}
  },[active,refresh,toast])

  async function api(url:string,body:Record<string,unknown>,method='POST'){
    const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw new Error(data.error||'Opération impossible.')
    return data
  }

  async function sendToList(){
    if(!listId||!message.trim()||(isAdmin&&!deviceId)){
      toast.error('Formulaire incomplet','Choisis une liste, rédige le message'+(isAdmin?' et sélectionne un téléphone connecté.':'.'))
      return
    }
    setBusy(true)
    try{
      const result=await api('/api/sms/campaigns',{
        name:'Envoi SMS - '+new Date().toLocaleString('fr-FR'),
        message:message.trim(),
        listId:Number(listId),
        ...(isAdmin?{deviceId}:{}),
      })
      if(isAdmin){
        await api('/api/sms/campaigns',{id:result.campaignId,action:'start'},'PATCH')
      }
      await refresh()
      toast.success('Envoi lancé',number(result.eligible)+' destinataire(s) ajouté(s) à la file.')
      setMessage('')
    }catch(error){
      toast.error('Envoi impossible',error instanceof Error?error.message:'Erreur inconnue.')
    }finally{setBusy(false)}
  }

  const tiles=[
    ['SMS soumis',stats.total_submitted,'blue'],
    ['Non envoyés',Number(stats.failed??0)+Number(stats.rejected??0),'red'],
    ['En attente',stats.pending,'amber'],
    ['Campagnes actives',stats.active_campaigns,'green'],
    ['Téléphones connectés',stats.connected_devices,'violet'],
    ['SMS soumis aujourd’hui',stats.today_submitted,'blue'],
  ] as const

  return <section className="workspace-section email-suite email-sender-page" style={{display:'grid',gap:18}}>
    <header className="email-suite-heading">
      <div><span className="email-suite-eyebrow">CENTRE DE MESSAGERIE</span><h1>Marketing SMS</h1><p>Envoi individuel ou par liste, avec suivi des opérations.</p></div>
      <div className="email-suite-heading-meta"><span className="email-suite-live-dot"/><span>{devices.filter(device=>device.online).length} téléphone(s) connecté(s)</span><span className="email-suite-meta-divider"/><span>{campaigns.length} campagne(s)</span></div>
    </header>

    <div className="email-stats-grid">
      {tiles.map(([label,value,tone])=><div className="email-stat-card email-suite-stat" key={label}>
        <span className={'email-stat-icon '+tone}><Activity size={19}/></span>
        <div><strong>{loading?'—':number(value)}</strong><span>{label}</span></div>
      </div>)}
    </div>

    <SmsIndividualSender />

    <div className="workspace-panel">
      <div className="workspace-panel-header"><h2><Users aria-hidden="true"/> Envoi par liste</h2></div>
      <p className="workspace-muted">Sélectionne une liste enregistrée, rédige ton message et lance l’envoi.</p>
      <div className="form-grid">
        <label><span>Liste de contacts</span><select value={listId} onChange={event=>setListId(event.target.value)}>
          <option value="">— Sélectionner une liste —</option>
          {listes.map(list=><option key={list.id} value={list.id}>{list.nom} ({contactListCounts[list.id]??0} contacts)</option>)}
        </select></label>
        {isAdmin&&<label><span>Téléphone Android</span><select value={deviceId} onChange={event=>setDeviceId(event.target.value)}>
          <option value="">— Choisir un téléphone connecté —</option>
          {devices.map(device=><option key={device.id} value={device.id} disabled={!device.online}>{device.name}{device.online?' · Connecté':' · Déconnecté'}</option>)}
        </select></label>}
        <label className="form-grid-full"><span>Message SMS</span><textarea rows={4} maxLength={1000} value={message} onChange={event=>setMessage(event.target.value)} placeholder="Écris ton message…"/></label>
      </div>
      <div className="workspace-import-actions" style={{marginTop:14}}>
        <button type="button" className="workspace-primary" onClick={()=>void sendToList()} disabled={busy||!listId||!message.trim()||(isAdmin&&!devices.some(device=>device.id===deviceId&&device.online))}>
          <Send size={16}/>{busy?'Préparation…':'Envoyer à la liste'}
        </button>
      </div>
      <p className="workspace-muted">Les numéros sans consentement SMS valide ou inscrits sur STOP sont exclus automatiquement.</p>
    </div>

    <SmsHistoryView />
  </section>
}
