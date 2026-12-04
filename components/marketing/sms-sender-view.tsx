'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, CheckCircle2, Pause, Play, Plus, ShieldCheck, StopCircle, Users, Wifi, WifiOff } from 'lucide-react'
import type { ListeContact } from '@/lib/storage'
import { useToast } from '@/components/ui/toast'
import { SmsIndividualSender } from './sms-individual-sender'
import { SmsHistoryView } from './sms-history-view'

type Device = { id:string; name:string; phone_number:string|null; app_version:string|null; status:string; capacity_per_minute:number; last_seen_at:string|null; online:boolean }
type SmsTemplate = { id:number; name:string; content:string }
type ConsentContact = { id:number; nom:string|null; prenom:string|null; phone:string; consent_status:string; consented_at:string|null; source:string|null; proof:string|null; suppressed:boolean }
type Campaign = { id:number; name:string; message:string; status:string; total_count:number; sent_count:number; failed_count:number; pending_count:number; device_name:string; device_status:string }

interface SmsSenderViewProps { listes:ListeContact[]; contactListCounts:Record<number,number>; active?:boolean; isAdmin?:boolean }

const statusLabel:Record<string,string>={draft:'Brouillon',queued:'En attente',sending:'En cours',paused:'En pause',completed:'Terminée',stopped:'Arrêtée',error:'Erreur'}

export function SmsSenderView({listes,contactListCounts,active=true,isAdmin=false}:SmsSenderViewProps){
  const toast=useToast()
  const [devices,setDevices]=useState<Device[]>([])
  const [campaigns,setCampaigns]=useState<Campaign[]>([])
  const [templates,setTemplates]=useState<SmsTemplate[]>([])
  const [templateName,setTemplateName]=useState('')
  const [consentContacts,setConsentContacts]=useState<ConsentContact[]>([])
  const [name,setName]=useState('')
  const [message,setMessage]=useState('')
  const [listId,setListId]=useState('')
  const [deviceId,setDeviceId]=useState('')
  const [busy,setBusy]=useState(false)
  const [connectionBusy,setConnectionBusy]=useState(false)
  const [diagnosticBusy,setDiagnosticBusy]=useState(false)
  const [diagnostics,setDiagnostics]=useState<{total:number;valid_e164:number;local_moroccan_format:number;consent_active:number;suppressed:number;eligible:number}|null>(null)
  const [connectionResult,setConnectionResult]=useState<{ok:boolean;message:string;deviceName?:string;lastSeenAt?:string|null;appVersion?:string|null}|null>(null)
  const [consentContactId,setConsentContactId]=useState('')
  const [consentSource,setConsentSource]=useState('')
  const [consentProof,setConsentProof]=useState('')
  const [consentAction,setConsentAction]=useState<'grant'|'revoke'|'stop'>('grant')
  const selectedConsentContact=consentContacts.find(c=>String(c.id)===consentContactId)

  const refresh=useCallback(async()=>{
    const [d,c,t]=await Promise.all([fetch('/api/sms/devices',{cache:'no-store'}),fetch('/api/sms/campaigns',{cache:'no-store'}),fetch('/api/sms/templates',{cache:'no-store'})])
    const dd=await d.json().catch(()=>({})),cc=await c.json().catch(()=>({})),tt=await t.json().catch(()=>({}))
    if(!d.ok)throw new Error(dd.error||'Chargement des appareils impossible.')
    if(!c.ok)throw new Error(cc.error||'Chargement des campagnes impossible.')
    if(!t.ok)throw new Error(tt.error||'Chargement des modèles impossible.')
    setTemplates(Array.isArray(tt.templates)?tt.templates:[])
    setDevices(Array.isArray(dd.devices)?dd.devices:[])
    setCampaigns(Array.isArray(cc.campaigns)?cc.campaigns:[])
  },[])
  useEffect(()=>{if(!active)return;void refresh().catch(e=>toast.error('Erreur SMS',e.message));const timer=window.setInterval(()=>{void refresh().catch(()=>{})},15000);return()=>window.clearInterval(timer)},[active,refresh])
  useEffect(()=>{
    if(!isAdmin||!listId){setConsentContacts([]);setConsentContactId('');return}
    let active=true
    fetch('/api/sms/consent?listId='+encodeURIComponent(listId),{cache:'no-store'}).then(async response=>{
      const data=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(data.error||'Contacts indisponibles.')
      if(active)setConsentContacts(Array.isArray(data.contacts)?data.contacts:[])
    }).catch(error=>{if(active)console.error('[SMS consent contacts]',error)})
    return ()=>{active=false}
  },[listId,isAdmin])

  async function api(url:string,body:Record<string,unknown>,method='POST'){
    const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw new Error(data.error||'Opération impossible.')
    return data
  }
  async function diagnoseList(){
    if(!listId){toast.error('Liste requise','Sélectionne une liste pour analyser ses contacts.');return}
    setDiagnosticBusy(true);setDiagnostics(null)
    try{
      const response=await fetch('/api/sms/list-diagnostics?listId='+encodeURIComponent(listId),{cache:'no-store'})
      const data=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(data.error||'Analyse impossible.')
      setDiagnostics(data.diagnostics)
    }catch(e){toast.error('Analyse impossible',e instanceof Error?e.message:'Erreur inconnue.')}
    finally{setDiagnosticBusy(false)}
  }

  async function testConnection(){
    setConnectionBusy(true)
    setConnectionResult(null)
    try{
      const response=await fetch('/api/sms/connection-test',{cache:'no-store'})
      const data=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(data.error||'Test de connexion impossible.')
      const result={ok:Boolean(data.connected),message:String(data.message||''),deviceName:data.deviceName as string|undefined,lastSeenAt:data.lastSeenAt as string|null|undefined,appVersion:data.appVersion as string|null|undefined}
      setConnectionResult(result)
      if(result.ok)toast.success('Connexion opérationnelle',result.message)
      else toast.error('Application non connectée',result.message)
    }catch(e){
      const message=e instanceof Error?e.message:'Erreur inconnue.'
      setConnectionResult({ok:false,message})
      toast.error('Test impossible',message)
    }finally{setConnectionBusy(false)}
  }

  async function saveTemplate(){
    if(!templateName.trim()||!message.trim()){toast.error('Modèle incomplet','Saisis un nom et un message.');return}
    try{
      await api('/api/sms/templates',{name:templateName,content:message})
      setTemplateName('')
      await refresh()
      toast.success('Modèle enregistré','Tu peux le réutiliser dans une prochaine campagne.')
    }catch(e){toast.error('Enregistrement impossible',e instanceof Error?e.message:'Erreur inconnue.')}
  }
  async function createCampaign(){
    if((isAdmin&&!name.trim())||!message.trim()||!listId||(isAdmin&&!deviceId)){toast.error('Champs requis',isAdmin?'Renseigne le nom, le message, la liste et le téléphone.':'Choisis une liste et rédige ton message.');return}
    setBusy(true)
    try{
      const campaignName=isAdmin?name.trim():`Envoi SMS - ${new Date().toLocaleString('fr-FR')}`
      const result=await api('/api/sms/campaigns',{name:campaignName,message,listId:Number(listId),...(isAdmin?{deviceId}:{})})
      await refresh()
      toast.success(isAdmin?'Campagne créée':'Envoi lancé',`${result.eligible} contact(s) éligible(s). ${result.excludedWithoutConsent} exclu(s) sans consentement actif.`)
      setName('');setMessage('')
    }catch(e){toast.error('Création impossible',e instanceof Error?e.message:'Erreur inconnue.')}
    finally{setBusy(false)}
  }
  async function campaignAction(id:number,action:string){
    try{await api('/api/sms/campaigns',{id,action},'PATCH');await refresh();toast.success('Campagne mise à jour','Le statut a été actualisé.')}
    catch(e){toast.error('Action impossible',e instanceof Error?e.message:'Erreur inconnue.')}
  }
  async function updateConsent(){
    if(!consentContactId){toast.error('Contact requis','Saisis l’identifiant du contact.');return}
    try{
      await api('/api/sms/consent',{contactId:Number(consentContactId),action:consentAction,source:consentSource,proof:consentProof})
      if(listId){const response=await fetch('/api/sms/consent?listId='+encodeURIComponent(listId),{cache:'no-store'});const data=await response.json().catch(()=>({}));if(response.ok)setConsentContacts(Array.isArray(data.contacts)?data.contacts:[])}
      toast.success('Consentement mis à jour',consentAction==='grant'?'Le consentement est enregistré.':consentAction==='stop'?'La demande STOP est enregistrée et le numéro est bloqué.':'Le contact est désinscrit et ajouté à la liste de suppression.')
      setConsentProof('')
    }catch(e){toast.error('Consentement refusé',e instanceof Error?e.message:'Erreur inconnue.')}
  }

  return <section className="workspace-section">
    <div className="workspace-panel">
      <div className="workspace-panel-header"><h2><Wifi aria-hidden="true"/> Connexion site ↔ application</h2></div>
      <p className="workspace-muted">Vérifie que le site répond et que le téléphone Android partagé communique récemment avec le serveur. Aucun SMS ne sera envoyé pendant ce test.</p>
      <div className="workspace-import-actions">
        <button type="button" className="workspace-primary" onClick={()=>void testConnection()} disabled={connectionBusy}>
          <Activity size={16}/> {connectionBusy?'Vérification…':'Tester la connexion'}
        </button>
      </div>
      {connectionResult&&<div className="workspace-note" role="status">
        <strong>{connectionResult.ok?<><CheckCircle2 size={16} aria-hidden="true"/> Site et application connectés</>:<><WifiOff size={16} aria-hidden="true"/> Connexion incomplète</>}</strong>
        <p>{connectionResult.message}</p>
        {connectionResult.deviceName&&<p>Téléphone : {connectionResult.deviceName}{connectionResult.appVersion?' · Version '+connectionResult.appVersion:''}</p>}
        {connectionResult.lastSeenAt&&<p>Dernier signal : {new Date(connectionResult.lastSeenAt).toLocaleString('fr-FR')}</p>}
      </div>}
    </div>


    <SmsIndividualSender />

    {isAdmin && (
    <div className="workspace-panel">
      <div className="workspace-panel-header"><h2><ShieldCheck aria-hidden="true"/> Consentement SMS</h2></div>
      <p className="workspace-muted">Enregistre une preuve explicite. Un contact sans consentement valide ou ayant demandé STOP ne sera jamais ajouté à la campagne.</p>
      <div className="form-grid">
        <label><span>Liste de contacts</span><select value={listId} onChange={e=>setListId(e.target.value)}><option value="">— Sélectionner une liste —</option>{listes.map(l=><option key={l.id} value={l.id}>{l.nom}</option>)}</select></label>
        <label><span>Contact</span><select value={consentContactId} onChange={e=>setConsentContactId(e.target.value)} disabled={!listId}><option value="">— Choisir un contact —</option>{consentContacts.map(c=><option key={c.id} value={c.id}>{[c.prenom,c.nom].filter(Boolean).join(' ')||'Contact #'+c.id} · {c.phone||'Sans numéro'} · {c.consent_status}{c.suppressed?' · STOP / bloqué':''}</option>)}</select></label>
        {selectedConsentContact&&<div className="form-grid-full workspace-note"><strong>État : {selectedConsentContact.consent_status}{selectedConsentContact.suppressed?' · STOP / bloqué':''}</strong><p>Date : {selectedConsentContact.consented_at?new Date(selectedConsentContact.consented_at).toLocaleString('fr-FR'):'Non renseignée'}</p><p>Source : {selectedConsentContact.source||'Non renseignée'}</p><p>Preuve : {selectedConsentContact.proof||'Non renseignée'}</p></div>}
        <label><span>Action</span><select value={consentAction} onChange={e=>setConsentAction(e.target.value as 'grant'|'revoke'|'stop')}><option value="grant">Enregistrer le consentement</option><option value="revoke">Désinscrire manuellement</option><option value="stop">STOP reçu</option></select></label>
        <label><span>Source</span><input value={consentSource} onChange={e=>setConsentSource(e.target.value)} placeholder="Formulaire, papier, appel…"/></label>
        <label className="form-grid-full"><span>Preuve du consentement / demande STOP</span><textarea rows={2} value={consentProof} onChange={e=>setConsentProof(e.target.value)} placeholder="Référence, URL, note ou preuve vérifiable…"/></label>
      </div>
      <div className="workspace-import-actions"><button type="button" className="workspace-primary" onClick={()=>void updateConsent()}>Enregistrer</button></div>
    </div>
    )}



    {!isAdmin && (
      <div className="workspace-panel">
        <div className="workspace-panel-header"><h2><Plus aria-hidden="true"/> Envoyer un SMS</h2></div>
        <p className="workspace-muted">Choisis une liste et rédige ton message. Le téléphone partagé de l’équipe sera utilisé automatiquement.</p>
        <div className="form-grid">
          <label className="form-grid-full"><span>Liste de contacts</span><select value={listId} onChange={e=>setListId(e.target.value)}><option value="">— Sélectionner une liste —</option>{listes.map(l=><option key={l.id} value={l.id}>{l.nom} ({contactListCounts[l.id]??0})</option>)}</select></label>
          <label className="form-grid-full"><span>Message SMS</span><textarea rows={5} maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Écris ton message…"/></label>
        </div>
        <div className="workspace-import-actions"><button type="button" onClick={()=>void diagnoseList()} disabled={!listId||diagnosticBusy}><Activity size={16}/> {diagnosticBusy?'Analyse…':'Analyser la liste'}</button></div>
        {diagnostics&&<div className="workspace-note" role="status">
          <strong>Diagnostic des destinataires</strong>
          <p>Contacts dans la liste : {diagnostics.total}</p>
          <p>Numéros au format international (+…) : {diagnostics.valid_e164}</p>
          <p>Numéros marocains au format local (06/07/05…) : {diagnostics.local_moroccan_format}</p>
          <p>Consentements SMS actifs : {diagnostics.consent_active}</p>
          <p><strong>Destinataires éligibles : {diagnostics.eligible}</strong></p>
        </div>}
        <div className="workspace-import-actions"><button type="button" className="workspace-primary" onClick={()=>void createCampaign()} disabled={busy||!listId||!message.trim()}><Play size={16}/> {busy?'Envoi en cours…':'Envoyer SMS'}</button></div>
        <p className="workspace-muted">Les envois sont limités aux contacts autorisés à recevoir des SMS. Les préférences de désinscription sont respectées automatiquement.</p>
      </div>
    )}

    {isAdmin && (
    <div className="workspace-panel">
      <div className="workspace-panel-header"><h2><Plus aria-hidden="true"/> Nouvelle campagne SMS</h2></div>
      <div className="form-grid">
        <label className="form-grid-full"><span>Nom de la campagne</span><input value={name} onChange={e=>setName(e.target.value)} maxLength={160} placeholder="Ex. Offre décembre"/></label>
        <label><span>Liste de contacts</span><select value={listId} onChange={e=>setListId(e.target.value)}><option value="">— Sélectionner —</option>{listes.map(l=><option key={l.id} value={l.id}>{l.nom} ({contactListCounts[l.id]??0})</option>)}</select></label>
        <label><span>Téléphone expéditeur</span><select value={deviceId} onChange={e=>setDeviceId(e.target.value)}><option value="">— Choisir un appareil —</option>{devices.filter(d=>d.status==='active').map(d=><option key={d.id} value={d.id} disabled={!d.online}>{d.name}{d.online?' · Connecté':' · Déconnecté'}</option>)}</select></label>
        <label className="form-grid-full"><span>Modèle SMS</span><select defaultValue="" onChange={e=>{const selected=templates.find(t=>String(t.id)===e.target.value);if(selected)setMessage(selected.content)}}><option value="">— Aucun modèle —</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="form-grid-full"><span>Message SMS</span><textarea rows={4} maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Rédige ton message…"/></label>
        <label><span>Enregistrer le message comme modèle</span><input value={templateName} onChange={e=>setTemplateName(e.target.value)} maxLength={120} placeholder="Nom du modèle"/></label>
        <div className="workspace-import-actions"><button type="button" onClick={()=>void saveTemplate()} disabled={busy}>Enregistrer le modèle</button></div>
      </div>
      <div className="workspace-import-actions"><button type="button" className="workspace-primary" onClick={()=>void createCampaign()} disabled={busy}><Plus size={16}/> Créer la campagne</button></div>
      <p className="workspace-muted">La création ne démarre pas l’envoi. Le serveur ne sélectionne que les contacts avec consentement actif et hors liste STOP.</p>
    </div>
    )}


    {isAdmin && (
    <div className="workspace-panel">
      <div className="workspace-panel-header"><h2><Activity aria-hidden="true"/> Campagnes SMS</h2><span>{campaigns.length} campagne(s)</span></div>
      {campaigns.length===0?<div className="workspace-empty"><Users/><p>Aucune campagne pour le moment.</p></div>:<div className="workspace-list">{campaigns.map(c=><div className="workspace-list-row" key={c.id}>
        <div><strong>{c.name}</strong><p>{c.device_name} · {statusLabel[c.status]||c.status}</p><small>{c.sent_count} soumis · {c.pending_count} en attente · {c.failed_count} échec(s) · {c.total_count} destinataire(s) éligible(s)</small><p>{c.message}</p></div>
        <div className="workspace-import-actions">{c.status==='draft'||c.status==='paused'?<button type="button" onClick={()=>void campaignAction(c.id,c.status==='paused'?'resume':'start')}><Play size={14}/> {c.status==='paused'?'Reprendre':'Démarrer'}</button>:null}{c.status==='sending'?<button type="button" onClick={()=>void campaignAction(c.id,'pause')}><Pause size={14}/> Pause</button>:null}{!['completed','stopped'].includes(c.status)?<button type="button" onClick={()=>void campaignAction(c.id,'stop')}><StopCircle size={14}/> Arrêter</button>:<CheckCircle2 size={18}/>}</div>
      </div>)}</div>}
    </div>
    )}

    <SmsHistoryView />
  </section>
}
