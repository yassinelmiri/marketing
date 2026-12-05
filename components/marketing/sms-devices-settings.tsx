'use client'

import { useCallback, useEffect, useState } from 'react'
import { Copy, Plus, RefreshCw, Smartphone, Trash2 } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Device = {
  id: string
  name: string
  phone_number: string | null
  app_version: string | null
  status: string
  capacity_per_minute: number
  last_seen_at: string | null
  online: boolean
}

export function SmsDevicesSettings({ active = true }: { active?: boolean }) {
  const toast = useToast()
  const [devices, setDevices] = useState<Device[]>([])
  const [pairingCode, setPairingCode] = useState('')
  const [pairingExpiry, setPairingExpiry] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const response = await fetch('/api/sms/devices', { cache: 'no-store' })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || 'Chargement des appareils impossible.')
    setDevices(Array.isArray(data.devices) ? data.devices : [])
  }, [])

  useEffect(() => {
    if (!active) return
    void refresh().catch(e => toast.error('Erreur SMS', e instanceof Error ? e.message : 'Chargement impossible.'))
    const timer = window.setInterval(() => { void refresh().catch(() => {}) }, 15000)
    return () => window.clearInterval(timer)
  }, [active, refresh, toast])

  async function generatePairing() {
    setBusy(true)
    try {
      const response = await fetch('/api/sms/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pairing-code' }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Création du code impossible.')
      setPairingCode(result.pairingCode)
      setPairingExpiry(result.expiresAt)
      toast.success('Code créé', 'Le code est valable pendant 10 minutes et ne peut être utilisé qu’une fois.')
    } catch (e) {
      toast.error('Appairage impossible', e instanceof Error ? e.message : 'Erreur inconnue.')
    } finally {
      setBusy(false)
    }
  }

  async function revokeDevice(id: string) {
    if (!window.confirm('Supprimer ce téléphone de la liste ? Son accès sera révoqué.')) return
    try {
      const response = await fetch('/api/sms/devices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: id }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Révocation impossible.')
      setDevices(cur => cur.filter(d => d.id !== id))
      toast.success('Téléphone supprimé', 'Son accès a été révoqué.')
    } catch (e) {
      toast.error('Erreur', e instanceof Error ? e.message : 'Erreur inconnue.')
    }
  }

  return (
    <section className="workspace-section sms-devices-settings">
      <div className="workspace-panel sms-devices-panel">
        <div className="sms-devices-heading">
          <div className="sms-devices-title">
            <span className="sms-devices-title-icon"><Smartphone aria-hidden="true" /></span>
            <div>
              <h2>Appareils SMS</h2>
              <p>Gérez le jumelage et la connexion des téléphones Android.</p>
            </div>
          </div>
          <button type="button" className="workspace-secondary sms-refresh-button" onClick={() => void refresh()}>
            <RefreshCw size={15} /> Actualiser
          </button>
        </div>
        <div className="sms-devices-intro">
          <span className="sms-devices-live-dot" />
          <p>Le téléphone envoie uniquement un signal de présence au serveur. Actualisation auto toutes les 15s.</p>
        </div>
        <div className="sms-devices-actions">
          <button type="button" className="workspace-primary" onClick={() => void generatePairing()} disabled={busy}>
            <Plus size={16} /> {busy ? 'Génération…' : 'Associer un téléphone'}
          </button>
          <span>Un code à usage unique sera généré pour l’application Android.</span>
        </div>
        {pairingCode && (
          <div className="sms-pairing-code">
            <div className="sms-pairing-copy">
              <strong>Code à saisir dans l’application Android</strong>
              <p>{pairingCode}</p>
              <small>Expire le {new Date(pairingExpiry).toLocaleString('fr-FR')} · usage unique</small>
            </div>
            <button type="button" className="workspace-secondary" onClick={() => void navigator.clipboard.writeText(pairingCode)}>
              <Copy size={16} /> Copier le code
            </button>
          </div>
        )}
        <div className="sms-devices-list-heading">
          <h3>Téléphones jumelés</h3>
          <span>{devices.length} appareil{devices.length > 1 ? 's' : ''}</span>
        </div>
        <div className="sms-devices-grid">
          {devices.length === 0 ? (
            <div className="sms-device-empty">
              <span><Smartphone /></span>
              <strong>Aucun téléphone associé</strong>
              <p>Associez un téléphone Android pour tester sa connexion au serveur.</p>
            </div>
          ) : devices.map(device => (
            <article className="sms-device-card" key={device.id}>
              <div className="sms-device-card-top">
                <span className="sms-device-icon"><Smartphone /></span>
                <span className={`sms-device-status ${device.status === 'revoked' ? 'is-revoked' : device.online ? 'is-online' : 'is-offline'}`}>
                  <i />{device.status === 'revoked' ? 'Révoqué' : device.online ? 'Connecté' : 'Déconnecté'}
                </span>
              </div>
              <h4>{device.name}</h4>
              <div className="sms-device-phone">{device.phone_number || 'Numéro SIM non renseigné'}</div>
              {!device.online && (
                <div className="workspace-note" role="status">
                  <strong>⚠ Téléphone sans communication récente</strong>
                  <p>Le serveur n’a reçu aucun signal depuis plus de 2 minutes.</p>
                </div>
              )}
              <div className="sms-device-details">
                <span>Application</span>
                <strong>G-Marketing · {device.app_version ? 'v' + device.app_version : 'version inconnue'}</strong>
                <span>Dernière activité</span>
                <strong>{device.last_seen_at ? new Date(device.last_seen_at).toLocaleString('fr-FR') : 'Jamais'}</strong>
                <span>État de connexion</span>
                <strong>{device.online ? 'Signal récent' : 'Aucun signal récent'}</strong>
              </div>
              {device.status !== 'revoked' && (
                <button type="button" className="sms-device-revoke" onClick={() => void revokeDevice(device.id)}>
                  <Trash2 size={15} /> Supprimer le téléphone
                </button>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}