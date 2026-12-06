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

export function SmsSenderView({ listes, contactListCounts }: SmsSenderViewProps) {
  const toast = useToast()
  const [connection, setConnection] = useState<ConnectionState | null>(null)
  const [checking, setChecking] = useState(false)
  const [individualPhone, setIndividualPhone] = useState('')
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
    setSending(true)
    try {
      const r = await fetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: individualPhone.trim(), body: individualMessage.trim() }),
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
    <section className="workspace-section email-suite email-sender-page" style={{ display: 'grid', gap: 18 }}>
      <header className="email-suite-heading">
        <div>
          <span className="email-suite-eyebrow">CENTRE DE MESSAGERIE</span>
          <h1>Marketing SMS</h1>
          <p>Envoi via le téléphone Android associé.</p>
        </div>
        <div className="email-suite-heading-meta">
          {connection?.connected ? <Wifi size={16} /> : <WifiOff size={16} />}
          <span>
            {connection ? (connection.connected ? 'Téléphone connecté' : 'Téléphone déconnecté') : 'Connexion non vérifiée'}
          </span>
        </div>
      </header>

      <div className="email-stats-grid">
        {tiles.map((tile, i) => (
          <div className="email-stat-card email-suite-stat" key={tile.label}>
            <span className={'email-stat-icon ' + ['blue', 'amber', 'red', 'violet'][i]}>
              <Activity size={19} />
            </span>
            <div><strong>{formatNumber(tile.value)}</strong><span>{tile.label}</span></div>
          </div>
        ))}
      </div>

      <div className="workspace-panel">
        <div className="workspace-panel-header">
          <h2><Smartphone aria-hidden="true" /> Connexion du téléphone</h2>
          {connection && <span className="workspace-muted">{connection.connected ? 'Connecté' : 'Déconnecté'}</span>}
        </div>
        <p className="workspace-muted">Vérifie que le téléphone Android associé communique avec le serveur.</p>
        <div className="workspace-import-actions" style={{ alignItems: 'center', gap: 12 }}>
          <button type="button" className="workspace-primary" onClick={() => void testConnection()} disabled={checking}>
            <Activity size={16} /> {checking ? 'Vérification…' : 'Test connexion'}
          </button>
          {connection && (
            <span className="workspace-muted">
              {connection.deviceName || 'Aucun appareil'}
              {connection.appVersion ? ' · v' + connection.appVersion : ''}
              {connection.lastSeenAt ? ' · Dernier signal : ' + new Date(connection.lastSeenAt).toLocaleString('fr-FR') : ''}
            </span>
          )}
        </div>
        {connection?.message && <p className="workspace-muted" style={{ marginTop: 12 }}>{connection.message}</p>}
      </div>

      <div className="workspace-panel">
        <div className="workspace-panel-header"><h2><MessageSquare aria-hidden="true" /> Envoi individuel</h2></div>
        <p className="workspace-muted">Le message sera ajouté à la file, puis envoyé par le téléphone.</p>
        <div className="form-grid">
          <label>
            <span>Numéro du destinataire</span>
            <input
              value={individualPhone}
              onChange={e => setIndividualPhone(e.target.value)}
              placeholder="+2126XXXXXXXX"
              autoComplete="tel"
              inputMode="tel"
            />
          </label>
          <label>
            <span>Message SMS</span>
            <input value={individualMessage.length + ' / 1000 caractères'} readOnly aria-label="Nombre de caractères" />
          </label>
          <label className="form-grid-full">
            <span>Contenu du message</span>
            <textarea
              rows={4}
              maxLength={1000}
              value={individualMessage}
              onChange={e => setIndividualMessage(e.target.value)}
              placeholder="Écris ton message…"
            />
          </label>
        </div>
        <div className="workspace-import-actions" style={{ marginTop: 14 }}>
          <button type="button" className="workspace-primary" onClick={() => void sendIndividual()} disabled={sending}>
            {sending ? 'Envoi…' : 'Envoyer'}
          </button>
        </div>
      </div>

      <div className="workspace-panel">
        <div className="workspace-panel-header"><h2><Users aria-hidden="true" /> Envoi par liste</h2></div>
        <p className="workspace-muted">Chaque contact recevra le message via le téléphone Android.</p>
        <div className="form-grid">
          <label>
            <span>Liste de contacts</span>
            <select value={listId} onChange={e => setListId(e.target.value)}>
              <option value="">— Sélectionner une liste —</option>
              {listes.map(l => (
                <option key={l.id} value={l.id}>
                  {l.nom} ({contactListCounts[l.id] ?? 0} contacts)
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Nombre de contacts</span>
            <input readOnly value={listId ? formatNumber(contactListCounts[Number(listId)] ?? 0) : '—'} />
          </label>
          <label className="form-grid-full">
            <span>Message SMS</span>
            <textarea
              rows={4}
              maxLength={1000}
              value={listMessage}
              onChange={e => setListMessage(e.target.value)}
              placeholder="Écris ton message…"
            />
          </label>
        </div>
        <div className="workspace-import-actions" style={{ marginTop: 14 }}>
          <button type="button" className="workspace-primary" onClick={() => void sendList()} disabled={sending}>
            {sending ? 'Envoi…' : 'Créer la campagne'}
          </button>
        </div>
      </div>
    </section>
  )
}