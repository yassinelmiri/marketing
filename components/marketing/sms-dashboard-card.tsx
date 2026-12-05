'use client'

import { useEffect, useState } from 'react'
import { Activity, MessageSquare, Smartphone, WifiOff } from 'lucide-react'

type ConnectionPayload = {
  connected: boolean
  deviceName: string | null
  message: string
}

export function SmsDashboardCard({ onOpen }: { onOpen: () => void }) {
  const [connection, setConnection] = useState<ConnectionPayload | null>(null)

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const response = await fetch('/api/sms/connection-test', { cache: 'no-store' })
        const payload = await response.json().catch(() => ({}))
        if (active && response.ok) {
          setConnection({
            connected: Boolean(payload.connected),
            deviceName: payload.deviceName ?? null,
            message: payload.message ?? '',
          })
        }
      } catch {
        if (active) setConnection(null)
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 15000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  return (
    <article
      className="kpi-module-card kpi-glass-card"
      role="button"
      tabIndex={0}
      aria-label="Ouvrir le module SMS"
      style={{ cursor: 'pointer' }}
      onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } }}
    >
      <div className="kpi-module-heading">
        <span className="kpi-module-icon" style={{ background: 'rgba(139,92,246,.13)', color: '#8b5cf6' }}>
          <MessageSquare />
        </span>
        <span>SMS</span>
        <small>{connection?.connected ? 'Téléphone connecté' : 'Interface uniquement'}</small>
      </div>
      <strong className="kpi-module-value">0</strong>
      <span className="kpi-module-caption">Formulaires de préparation · envoi désactivé</span>
      <div className="kpi-module-pairs">
        <div>
          <b><Activity size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: '-2px' }} />0</b>
          <span>En attente</span>
        </div>
        <div>
          <b>
            {connection?.connected
              ? <Smartphone size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: '-2px' }} />
              : <WifiOff size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: '-2px' }} />}
            {connection?.connected ? '1' : '0'}
          </b>
          <span>Téléphone connecté</span>
        </div>
      </div>
      <p className="kpi-system-note" style={{ marginTop: 10 }}>
        {connection?.connected ? connection.deviceName || 'Android connecté' : 'Aucun téléphone connecté ou connexion non vérifiée'}
      </p>
    </article>
  )
}