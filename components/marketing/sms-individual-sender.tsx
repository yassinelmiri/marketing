'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Clock3, MessageSquare, Send, ShieldCheck, Smartphone, WifiOff } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Device = { id: string; name: string; app_version: string | null; last_seen_at: string | null; online: boolean }
type Result = { id: string; status: string; created_at: string; submitted_at: string | null; occurred_at?: string }

const gsmBasic = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'
const gsmExtension = '^{}\\[~]|€'

function smsSegments(value: string) {
  if (!value) return { count: 0, segments: 0, encoding: 'GSM-7' }
  let gsmUnits = 0
  let isGsm = true
  for (const char of value) {
    if (gsmBasic.includes(char)) gsmUnits += 1
    else if (gsmExtension.includes(char)) gsmUnits += 2
    else { isGsm = false; break }
  }
  if (isGsm) return { count: [...value].length, segments: gsmUnits <= 160 ? 1 : Math.ceil(gsmUnits / 153), encoding: 'GSM-7' }
  const units = value.length
  return { count: [...value].length, segments: units <= 70 ? 1 : Math.ceil(units / 67), encoding: 'Unicode' }
}

const statusText: Record<string, string> = {
  pending: 'En attente du téléphone',
  processing: 'En cours de traitement',
  submitted: 'Soumis par Android',
  failed: 'Échec',
  rejected: 'Rejeté',
}

export function SmsIndividualSender() {
  const toast = useToast()
  const [devices, setDevices] = useState<Device[]>([])
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [consentSource, setConsentSource] = useState('')
  const [consentProof, setConsentProof] = useState('')
  const [savingConsent, setSavingConsent] = useState(false)
  const [deviceId, setDeviceId] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [resultDetail, setResultDetail] = useState('')
  const [requestKey, setRequestKey] = useState('')
  const metrics = useMemo(() => smsSegments(message), [message])

  const loadDevices = useCallback(async () => {
    const response = await fetch('/api/sms/individual', { cache: 'no-store' })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || 'Chargement des téléphones impossible.')
    const list = Array.isArray(data.devices) ? data.devices as Device[] : []
    setDevices(list)
    setDeviceId(current => list.some(device => device.id === current && device.online) ? current : list.find(device => device.online)?.id ?? '')
  }, [])

  useEffect(() => {
    void loadDevices().catch(error => console.error('[SMS devices]', error))
    const timer = window.setInterval(() => { void loadDevices().catch(() => {}) }, 15000)
    return () => window.clearInterval(timer)
  }, [loadDevices])

  useEffect(() => {
    if (!result || ['submitted', 'failed', 'rejected'].includes(result.status)) return
    let active = true
    const refresh = async () => {
      try {
        const response = await fetch('/api/sms/history?recipientId=' + encodeURIComponent(result.id), { cache: 'no-store' })
        const data = await response.json()
        const found = (data.messages ?? []).find((item: { id: number | string }) => String(item.id) === result.id)
        if (active && found) {
          setResult(current => current ? { ...current, status: found.status, submitted_at: found.submitted_at, occurred_at: found.occurred_at } : current)
          setResultDetail(found.detail || '')
        }
      } catch { /* The queue remains authoritative; retry on the next poll. */ }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 3000)
    return () => { active = false; window.clearInterval(timer) }
  }, [result?.id, result?.status])

  async function savePhoneConsent() {
    const cleanPhone = phone.trim()
    if (!/^\\+?[0-9\\s().-]+$/.test(cleanPhone) || !consentSource.trim() || !consentProof.trim()) {
      toast.error('Preuve obligatoire', 'Renseigne le numéro, la source et la preuve réelle du consentement.')
      return
    }
    setSavingConsent(true)
    try {
      const response = await fetch('/api/sms/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, action: 'grant', source: consentSource.trim(), proof: consentProof.trim() }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Enregistrement du consentement impossible.')
      toast.success('Consentement enregistré', 'La preuve est associée à ce numéro. La liste STOP reste prioritaire.')
    } catch (error) {
      toast.error('Consentement non enregistré', error instanceof Error ? error.message : 'Erreur inconnue.')
    } finally {
      setSavingConsent(false)
    }
  }

  async function send() {
    const cleanPhone = phone.trim()
    if (!/^\+?[0-9\s().-]+$/.test(cleanPhone) || !message.trim() || !deviceId) {
      toast.error('Informations manquantes', 'Renseigne un numéro international, un message et un téléphone connecté.')
      return
    }
    const selected = devices.find(device => device.id === deviceId)
    if (!selected?.online) {
      toast.error('Téléphone déconnecté', 'Sélectionne un téléphone qui communique actuellement avec le serveur.')
      return
    }
    const confirmed = window.confirm(
      `Confirmer l’ajout à la file SMS ?\n\nDestinataire : ${cleanPhone}\nTéléphone : ${selected.name}\nSegments estimés : ${metrics.segments}\n\nLe serveur vérifiera le consentement explicite et la liste STOP avant d’accepter le message.`
    )
    if (!confirmed) return

    setBusy(true)
    setResult(null)
    setResultDetail('')
    const stableRequestKey = requestKey || crypto.randomUUID()
    setRequestKey(stableRequestKey)
    try {
      const response = await fetch('/api/sms/individual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, message: message.trim(), deviceId, requestKey: stableRequestKey }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Envoi refusé.')
      setResult(data.recipient as Result)
      setRequestKey('')
      toast.success(data.duplicate ? 'Demande déjà enregistrée' : 'SMS ajouté à la file', data.message || 'Le téléphone Android va récupérer le SMS.')
    } catch (error) {
      toast.error('Envoi non accepté', error instanceof Error ? error.message : 'Erreur inconnue.')
    } finally {
      setBusy(false)
    }
  }

  const selectedDevice = devices.find(device => device.id === deviceId)
  return <div className="workspace-panel">
    <div className="workspace-panel-header"><h2><MessageSquare aria-hidden="true"/> Envoyer un SMS à un numéro</h2></div>
    <p className="workspace-muted">Envoi individuel via la carte SIM Android. Le numéro n’a pas besoin d’exister dans le CRM ni dans une campagne. Un consentement SMS explicite avec preuve doit toutefois être enregistré pour ce numéro, et la liste STOP est toujours vérifiée.</p>
    <div className="form-grid">
      <label><span>Numéro de téléphone international</span><input value={phone} onChange={event => { setPhone(event.target.value); setRequestKey('') }} placeholder="+212612345678" autoComplete="tel" inputMode="tel"/></label>
      <label><span>Téléphone Android expéditeur</span><select value={deviceId} onChange={event => { setDeviceId(event.target.value); setRequestKey('') }}><option value="">— Choisir un téléphone connecté —</option>{devices.map(device => <option key={device.id} value={device.id} disabled={!device.online}>{device.name}{device.online ? ' · Connecté' : ' · Déconnecté'}</option>)}</select></label>
      <label className="form-grid-full"><span>Message SMS</span><textarea rows={4} maxLength={1000} value={message} onChange={event => { setMessage(event.target.value); setRequestKey('') }} placeholder="Écris ton message…"/></label>
      <label><span>Source du consentement (administrateur)</span><input value={consentSource} onChange={event => setConsentSource(event.target.value)} placeholder="Ex. formulaire web, contrat, email"/></label>
      <label className="form-grid-full"><span>Preuve réelle du consentement (administrateur)</span><textarea rows={2} value={consentProof} onChange={event => setConsentProof(event.target.value)} placeholder="Référence, date, texte accepté ou emplacement de la preuve…"/></label>
    </div>
    <div className="workspace-muted" style={{display:'flex',flexWrap:'wrap',gap:16,marginTop:10}}>
      <span>{metrics.count} caractère(s)</span><span>{metrics.segments} segment(s) estimé(s)</span><span>Encodage : {metrics.encoding}</span>
    </div>
    <div className="workspace-import-actions" style={{marginTop:14}}>
      <button type="button" onClick={() => void savePhoneConsent()} disabled={savingConsent || !phone.trim() || !consentSource.trim() || !consentProof.trim()}>{savingConsent ? 'Enregistrement…' : 'Enregistrer le consentement (admin)'}</button>
      <button type="button" className="workspace-primary" onClick={() => void send()} disabled={busy || !selectedDevice?.online || !phone.trim() || !message.trim()}><Send size={16}/>{busy ? 'Préparation…' : 'Envoyer'}</button>
      {!selectedDevice?.online && <span className="workspace-muted"><WifiOff size={15} style={{display:'inline'}}/> Aucun téléphone connecté disponible.</span>}
    </div>
    {result && <div className="workspace-note" role="status" style={{marginTop:14}}>
      <strong>{result.status === 'submitted' ? <><CheckCircle2 size={16}/> SMS soumis par Android</> : result.status === 'failed' || result.status === 'rejected' ? 'Échec / rejet du SMS' : <><Clock3 size={16}/> SMS dans la file Android</>}</strong>
      <p>Statut : {statusText[result.status] || result.status}</p>
      <p>Créé le : {new Date(result.created_at).toLocaleString('fr-FR')}</p>
      {result.submitted_at && <p>Soumis le : {new Date(result.submitted_at).toLocaleString('fr-FR')}</p>}{result.occurred_at && <p>Dernière mise à jour : {new Date(result.occurred_at).toLocaleString('fr-FR')}</p>}
      {selectedDevice && <p><Smartphone size={14} style={{display:'inline'}}/> Téléphone : {selectedDevice.name}</p>}
      {resultDetail && <p>Détail : {resultDetail}</p>}
      <p><ShieldCheck size={14} style={{display:'inline'}}/> « Soumis » signifie accepté par Android, pas livré par l’opérateur.</p>
    </div>}
  </div>
}
