'use client'

import { useEffect, useState } from 'react'
import { Activity, MessageSquare, Smartphone, Users, Wifi, WifiOff } from 'lucide-react'
import type { ListeContact } from '@/lib/storage'
import { useToast } from '@/components/ui/toast'

interface SmsSenderViewProps {
  listes: ListeContact[]
  contactListCounts: Record<number, number>
  active?: boolean
  isAdmin?: boolean
}

type ConnectionState = {
  connected: boolean
  deviceName: string | null
  appVersion: string | null
  lastSeenAt: string | null
  message: string
}

const formatNumber = (v: number) => new Intl.NumberFormat('fr-FR').format(v)

const SMS_COUNTRIES = [
  { code: 'MA', name: 'Maroc', dialCode: '+212', flag: '🇲🇦' },
  { code: 'FR', name: 'France', dialCode: '+33', flag: '🇫🇷' },
  { code: 'BE', name: 'Belgique', dialCode: '+32', flag: '🇧🇪' },
  { code: 'ES', name: 'Espagne', dialCode: '+34', flag: '🇪🇸' },
  { code: 'GB', name: 'Royaume-Uni', dialCode: '+44', flag: '🇬🇧' },
  { code: 'DE', name: 'Allemagne', dialCode: '+49', flag: '🇩🇪' },
  { code: 'IT', name: 'Italie', dialCode: '+39', flag: '🇮🇹' },
  { code: 'NL', name: 'Pays-Bas', dialCode: '+31', flag: '🇳🇱' },
  { code: 'CH', name: 'Suisse', dialCode: '+41', flag: '🇨🇭' },
  { code: 'CA', name: 'Canada', dialCode: '+1', flag: '🇨🇦' },
  { code: 'US', name: 'États-Unis', dialCode: '+1', flag: '🇺🇸' },
  { code: 'DZ', name: 'Algérie', dialCode: '+213', flag: '🇩🇿' },
  { code: 'TN', name: 'Tunisie', dialCode: '+216', flag: '🇹🇳' },
  { code: 'SN', name: 'Sénégal', dialCode: '+221', flag: '🇸🇳' },
  { code: 'CI', name: "Côte d’Ivoire", dialCode: '+225', flag: '🇨🇮' },
  { code: 'TR', name: 'Turquie', dialCode: '+90', flag: '🇹🇷' },
  { code: 'AE', name: 'Émirats arabes unis', dialCode: '+971', flag: '🇦🇪' },
] as const

function normalizeSmsPhone(value: string, countryCode: string) {
  let raw = value.trim()
  if (!raw) return { normalized: '', error: 'Saisissez un numéro de téléphone.' }

  // Nettoyer les caractères invisibles et convertir les chiffres arabes.
  raw = raw
    .replace(/[\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\u061C]/g, '')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\\u00A0\\u202F]/g, ' ')

  if (!/^[+\\d\\s().-]+$/.test(raw)) {
    return { normalized: '', error: 'Utilisez uniquement les chiffres, le signe +, les espaces ou les tirets.' }
  }

  let digits = raw.replace(/[\\s().-]/g, '')
  if (digits.indexOf('+', 1) !== -1 || (digits.includes('+') && !digits.startsWith('+'))) {
    return { normalized: '', error: 'Le signe + doit être placé au début du numéro.' }
  }
  if (digits.startsWith('00')) digits = '+' + digits.slice(2)
  if (!digits.startsWith('+')) {
    digits = digits.replace(/^0+/, '')
    const dialDigits = countryCode.replace(/^\\+/, '')
    digits = '+' + (digits.startsWith(dialDigits) ? digits : dialDigits + digits)
  }
  const internationalDigits = digits.slice(1)
  if (!/^\\d{8,15}$/.test(internationalDigits)) {
    return { normalized: digits, error: 'Format invalide. Vérifiez le pays et le numéro saisi.' }
  }
  return { normalized: digits, error: '' }
}

export function SmsSenderView({ listes, contactListCounts }: SmsSenderViewProps) {
  const toast = useToast()
  const [connection, setConnection] = useState<ConnectionState | null>(null)
  const [checking, setChecking] = useState(false)
  const [individualPhone, setIndividualPhone] = useState('')
  const [countryCode, setCountryCode] = useState('+212')
  const phoneCheck = normalizeSmsPhone(individualPhone, countryCode)
  const [individualMessage, setIndividualMessage] = useState('')
  const [listId, setListId] = useState('')
  const [listMessage, setListMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [stats, setStats] = useState({ sent: 0, pending: 0, failed: 0 })

  async function testConnection() {
    setChecking(true)
    try {
      const r = await fetch('/api/sms/connection-test', { cache: 'no-store' })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.error || 'Test de connexion impossible.')
      setConnection({
        connected: Boolean(data.connected),
        deviceName: data.deviceName ?? null,
        appVersion: data.appVersion ?? null,
        lastSeenAt: data.lastSeenAt ?? null,
        message: data.message ?? '',
      })
      if (data.connected) toast.success('Téléphone connecté', data.deviceName || 'Le téléphone Android répond.')
      else toast.error('Téléphone non connecté', data.message || 'Aucun téléphone Android actif.')
    } catch (e) {
      toast.error('Test de connexion', e instanceof Error ? e.message : 'Erreur inconnue.')
    } finally {
      setChecking(false)
    }
  }

  async function refreshStats() {
    try {
      const r = await fetch('/api/sms/stats', { cache: 'no-store' })
      if (!r.ok) return
      const data = await r.json()
      setStats({
        sent: Number(data.sent ?? 0),
        pending: Number(data.pending ?? 0),
        failed: Number(data.failed ?? 0),
      })
    } catch { /* ignore */ }
  }

  useEffect(() => {
    void refreshStats()
    const timer = window.setInterval(() => { void refreshStats() }, 5000)
    return () => window.clearInterval(timer)
  }, [])

  async function sendIndividual() {
    if (!individualPhone.trim() || !individualMessage.trim()) {
      toast.error('Formulaire incomplet', 'Renseigne le numéro et le message.')
      return
    }
    if (phoneCheck.error) {
      toast.error('Numéro invalide', phoneCheck.error)
      return
    }
    setSending(true)
    try {
      const r = await fetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: phoneCheck.normalized, body: individualMessage.trim() }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.error || 'Envoi impossible.')
      toast.success('SMS ajouté à la file', 'Le téléphone Android le prendra dans quelques secondes.')
      setIndividualMessage('')
      void refreshStats()
    } catch (e) {
      toast.error('Envoi impossible', e instanceof Error ? e.message : 'Erreur inconnue.')
    } finally {
      setSending(false)
    }
  }

  async function sendList() {
    if (!listId || !listMessage.trim()) {
      toast.error('Formulaire incomplet', 'Sélectionne une liste et rédige le message.')
      return
    }
    setSending(true)
    try {
      const r = await fetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listId: Number(listId), body: listMessage.trim() }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.error || 'Envoi impossible.')
      toast.success('Campagne créée', `${data.total ?? 0} messages en file d’attente.`)
      setListMessage('')
      void refreshStats()
    } catch (e) {
      toast.error('Envoi impossible', e instanceof Error ? e.message : 'Erreur inconnue.')
    } finally {
      setSending(false)
    }
  }

  const tiles = [
    { label: 'Transmis au téléphone', value: stats.sent },
    { label: 'En attente', value: stats.pending },
    { label: 'Échecs', value: stats.failed },
    { label: 'Téléphone connecté', value: connection?.connected ? 1 : 0 },
  ]

  return (
    <section className="workspace-section wa-campaign sms-campaign">
      <div className="wa-hero">
        <div className="wa-hero-icon sms-hero-icon"><Smartphone aria-hidden="true" /></div>
        <div className="wa-hero-copy">
          <span className="wa-eyebrow">MESSAGERIE · ENVOI VIA SIM</span>
          <h2>Envoi SMS</h2>
          <p>Envoyez vos messages individuellement ou à une liste de contacts depuis le téléphone Android associé.</p>
        </div>
        <span className="wa-mode-pill"><span className={connection?.connected ? 'is-connected' : ''} />{connection ? (connection.connected ? 'Téléphone connecté' : 'Téléphone hors ligne') : 'Connexion à vérifier'}</span>
      </div>

      <div className="sms-stats-grid">
        {tiles.map((tile, i) => (
          <div className="workspace-panel wa-panel sms-stat-card" key={tile.label}>
            <span className={'sms-stat-icon sms-stat-icon-' + i}>
              {i === 0 ? <Activity /> : i === 1 ? <Wifi /> : i === 2 ? <WifiOff /> : <Smartphone />}
            </span>
            <div><strong>{formatNumber(tile.value)}</strong><span>{tile.label}</span></div>
          </div>
        ))}
      </div>

      <div className="workspace-panel wa-panel wa-connection-panel">
        <div className="wa-panel-heading">
          <div><span className="wa-step">01</span><div><h3>Connexion du téléphone</h3><p>Vérifiez que le téléphone Android communique avec le serveur.</p></div></div>
          <Smartphone aria-hidden="true" />
        </div>
        <div className="wa-connect-row">
          <div>
            <strong>{connection?.deviceName || 'Téléphone Android'}</strong>
            <span>
              {connection
                ? connection.connected
                  ? 'Téléphone connecté et prêt à recevoir les messages.'
                  : connection.message || 'Aucun téléphone Android actif pour le moment.'
                : 'Lancez un test pour vérifier la connexion avec votre téléphone.'}
              {connection?.appVersion ? ' · Version ' + connection.appVersion : ''}
              {connection?.lastSeenAt ? ' · Dernier signal : ' + new Date(connection.lastSeenAt).toLocaleString('fr-FR') : ''}
            </span>
          </div>
          <button type="button" className="workspace-primary wa-action-button sms-test-button" onClick={() => void testConnection()} disabled={checking}>
            <Activity size={16} /> {checking ? 'Vérification…' : 'Tester la connexion'}
          </button>
        </div>
      </div>

      <div className="wa-grid sms-forms-grid">
        <div className="workspace-panel wa-panel sms-form-panel">
          <div className="wa-panel-heading">
            <div><span className="wa-step">02</span><div><h3>Envoi individuel</h3><p>Envoyez un SMS à un seul destinataire.</p></div></div>
            <MessageSquare aria-hidden="true" />
          </div>
          <div className="form-grid">
            <label>
              <span>Pays / indicatif téléphonique</span>
              <select value={countryCode} onChange={e => setCountryCode(e.target.value)}>
                {SMS_COUNTRIES.map(country => (
                  <option key={country.code} value={country.dialCode}>
                    {country.flag} {country.name} ({country.dialCode})
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Numéro du destinataire</span>
              <input value={individualPhone} onChange={e => setIndividualPhone(e.target.value)} placeholder="Numéro local ou international" autoComplete="tel" inputMode="tel" aria-invalid={Boolean(individualPhone && phoneCheck.error)} />
              {individualPhone.trim() ? (
                <small className={phoneCheck.error ? 'sms-phone-error' : 'sms-phone-valid'}>
                  {phoneCheck.error || 'Numéro reconnu : ' + phoneCheck.normalized}
                </small>
              ) : (
                <small>Choisissez le pays, puis saisissez le numéro local. Les espaces et tirets sont supprimés automatiquement.</small>
              )}
            </label>
            <label>
              <span>Nombre de caractères</span>
              <input value={individualMessage.length + ' / 1000 caractères'} readOnly aria-label="Nombre de caractères" />
            </label>
            <label className="form-grid-full">
              <span>Contenu du message</span>
              <textarea rows={4} maxLength={1000} value={individualMessage} onChange={e => setIndividualMessage(e.target.value)} placeholder="Écrivez votre message…" />
            </label>
          </div>
          <div className="sms-form-actions">
            <button type="button" className="workspace-primary wa-action-button" onClick={() => void sendIndividual()} disabled={sending}>
              {sending ? 'Ajout en cours…' : 'Envoyer le SMS'}
            </button>
          </div>
        </div>

        <div className="workspace-panel wa-panel sms-form-panel">
          <div className="wa-panel-heading">
            <div><span className="wa-step">03</span><div><h3>Envoi par liste</h3><p>Préparez une campagne SMS à partir d’une liste CRM.</p></div></div>
            <Users aria-hidden="true" />
          </div>
          <div className="form-grid">
            <label>
              <span>Liste de contacts</span>
              <select value={listId} onChange={e => setListId(e.target.value)}>
                <option value="">— Sélectionner une liste —</option>
                {listes.map(l => <option key={l.id} value={l.id}>{l.nom} ({contactListCounts[l.id] ?? 0} contacts)</option>)}
              </select>
            </label>
            <label>
              <span>Nombre de contacts</span>
              <input readOnly value={listId ? formatNumber(contactListCounts[Number(listId)] ?? 0) : '—'} />
            </label>
            <label className="form-grid-full">
              <span>Contenu du message</span>
              <textarea rows={4} maxLength={1000} value={listMessage} onChange={e => setListMessage(e.target.value)} placeholder="Écrivez votre message…" />
            </label>
          </div>
          <div className="sms-form-actions">
            <button type="button" className="workspace-primary wa-action-button" onClick={() => void sendList()} disabled={sending}>
              {sending ? 'Création en cours…' : 'Créer la campagne SMS'}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
