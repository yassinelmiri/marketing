'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, RefreshCw, Save, ShieldCheck } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type MetaSettings = {
  appId: string
  redirectUri: string
  graphApiVersion: string
  secretConfigured: boolean
  updatedAt?: string
}

export function SocialMetaSettings() {
  const toast = useToast()
  const [settings, setSettings] = useState<MetaSettings>({
    appId: '',
    redirectUri: '',
    graphApiVersion: 'v27.0',
    secretConfigured: false,
  })
  const [appSecret, setAppSecret] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')

  async function load() {
    setLoading(true)
    setLoadError('')
    try {
      const response = await fetch('/api/social/meta/settings', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Chargement impossible.')
      if (data.settings) {
        setSettings({
          appId: data.settings.appId || '',
          redirectUri: data.settings.redirectUri || `${window.location.origin}/api/social/meta/callback`,
          graphApiVersion: data.settings.graphApiVersion || 'v27.0',
          secretConfigured: Boolean(data.settings.secretConfigured),
          updatedAt: data.settings.updatedAt,
        })
      } else {
        setSettings((current) => ({
          ...current,
          redirectUri: `${window.location.origin}/api/social/meta/callback`,
        }))
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Impossible de charger vos paramètres.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  function update(field: 'appId' | 'redirectUri' | 'graphApiVersion', value: string) {
    setSettings((current) => ({ ...current, [field]: value }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    try {
      const response = await fetch('/api/social/meta/settings', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          appId: settings.appId,
          appSecret,
          redirectUri: settings.redirectUri,
          graphApiVersion: settings.graphApiVersion,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Enregistrement impossible.')
      setAppSecret('')
      setSettings((current) => ({ ...current, secretConfigured: true, updatedAt: new Date().toISOString() }))
      toast.success('Configuration Meta enregistrée', 'Vos prochaines connexions utiliseront votre application Meta personnelle.')
    } catch (error) {
      toast.error('Enregistrement impossible', error instanceof Error ? error.message : 'Une erreur est survenue.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="workspace-panel social-meta-settings">
      <div className="social-meta-settings__header">
        <span className="social-meta-settings__icon"><KeyRound aria-hidden="true" /></span>
        <div className="social-meta-settings__heading">
          <span className="social-meta-settings__eyebrow">CONFIGURATION PERSONNELLE · SOCIAL MEDIA & ADS</span>
          <h3>Mon application Meta</h3>
          <p>Chaque membre configure son propre Meta App ID et Meta App Secret. Vos identifiants ne sont jamais partagés avec les autres collaborateurs.</p>
        </div>
        <button type="button" className="social-meta-settings__refresh" onClick={() => void load()} disabled={loading || saving} aria-label="Actualiser">
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </div>

      {loading ? (
        <p className="social-meta-settings__status">Chargement de votre configuration…</p>
      ) : loadError ? (
        <div className="social-meta-settings__error">{loadError}</div>
      ) : (
        <form onSubmit={submit}>
          <div className="social-meta-settings__fields">
            <label className="social-meta-settings__field">
              <span>Votre Meta App ID</span>
              <input value={settings.appId} onChange={(event) => update('appId', event.target.value)} inputMode="numeric" autoComplete="off" required placeholder="Identifiant de votre application Meta" />
            </label>
            <label className="social-meta-settings__field">
              <span>Votre Meta App Secret</span>
              <input type="password" value={appSecret} onChange={(event) => setAppSecret(event.target.value)} autoComplete="new-password" placeholder={settings.secretConfigured ? 'Déjà enregistré · vide = inchangé' : 'Saisir votre secret Meta'} required={!settings.secretConfigured} />
              <small>{settings.secretConfigured ? 'Votre secret est chiffré en base et ne sera jamais réaffiché.' : 'Obligatoire pour votre première configuration.'}</small>
            </label>
            <label className="social-meta-settings__field social-meta-settings__field--wide">
              <span>URI de redirection OAuth</span>
              <input type="url" value={settings.redirectUri} onChange={(event) => update('redirectUri', event.target.value)} autoComplete="url" required placeholder="https://votre-domaine/api/social/meta/callback" />
              <small>Ajoutez exactement cette adresse dans les URI de redirection OAuth autorisées de votre application Meta.</small>
            </label>
            <label className="social-meta-settings__field">
              <span>Version Graph API</span>
              <input value={settings.graphApiVersion} onChange={(event) => update('graphApiVersion', event.target.value)} autoComplete="off" required pattern="v[0-9]+\.0" placeholder="v27.0" />
            </label>
          </div>
          <div className="social-meta-settings__footer">
            <div className="social-meta-settings__security">
              <ShieldCheck size={17} aria-hidden="true" />
              <span>Secret chiffré AES-256-GCM côté serveur. Seul votre compte peut lire ou modifier cette configuration.</span>
            </div>
            <button type="submit" className="workspace-primary" disabled={saving}>
              <Save size={16} aria-hidden="true" /> {saving ? 'Enregistrement…' : 'Enregistrer ma configuration'}
            </button>
          </div>
          {settings.updatedAt && <p className="social-meta-settings__updated">Dernière mise à jour : {new Date(settings.updatedAt).toLocaleString('fr-FR')}</p>}
        </form>
      )}
    </section>
  )
}
