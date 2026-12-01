'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, Mail, MapPin, Phone, Save, ShieldCheck, UserRound, Globe, LockKeyhole, Server, Eye, EyeOff } from 'lucide-react'
import type { User } from '@/lib/storage'
import { useToast } from '@/components/ui/toast'
import { ProspectionSqlSettings } from '@/components/marketing/prospection-sql-settings'

interface SettingsViewProps {
  user: User
  onSaved: () => void
  isAdmin?: boolean
}

export function SettingsView({ user, onSaved, isAdmin = false }: SettingsViewProps) {
  const toast = useToast()
  const [form, setForm] = useState({
    prenom: user.prenom,
    nom: user.nom,
    email: user.email,
    telephone: user.telephone,
    address: user.address,
    password: '',
    confirmPassword: '',
  })
  const [saving, setSaving] = useState(false)
  const [apiConfig, setApiConfig] = useState({ baseUrl: '', authType: 'bearer', authHeader: 'x-api-key', secret: '', secretConfigured: false, clearSecret: false, updatedAt: null as string | null })
  const [apiSaving, setApiSaving] = useState(false)
  const [apiLoadError, setApiLoadError] = useState<string | null>(null)
  const [showSecret, setShowSecret] = useState(false)

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    fetch('/api/admin/prospection-config', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Chargement impossible.')
        if (active) {
          setApiConfig((current) => ({ ...current, ...data.config, secret: '', clearSecret: false }))
          setApiLoadError(null)
        }
      })
      .catch((error) => {
        if (active) setApiLoadError(error instanceof Error ? error.message : 'Erreur de chargement de la configuration API.')
      })
    return () => { active = false }
  }, [isAdmin])

  async function saveApiConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setApiSaving(true)
    try {
      const response = await fetch('/api/admin/prospection-config', {
        method: 'PUT', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ baseUrl: apiConfig.baseUrl, authType: apiConfig.authType, authHeader: apiConfig.authHeader, secret: apiConfig.secret, clearSecret: apiConfig.clearSecret }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Enregistrement impossible.')
      setApiConfig((current) => ({ ...current, secret: '', secretConfigured: result.secretConfigured, clearSecret: false, updatedAt: new Date().toISOString() }))
      toast.success('Configuration enregistrée', 'Les paramètres API Prospection ont été mis à jour.')
    } catch (error) {
      toast.error('Enregistrement impossible', error instanceof Error ? error.message : 'Erreur serveur.')
    } finally {
      setApiSaving(false)
    }
  }

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form.prenom.trim() || !form.nom.trim() || !form.email.trim()) {
      toast.error('Informations manquantes', 'Le prénom, le nom et l’e-mail sont obligatoires.')
      return
    }
    if (form.password && form.password.length < 12) {
      toast.error('Mot de passe trop court', 'Choisissez au moins 12 caractères.')
      return
    }
    if (form.password !== form.confirmPassword) {
      toast.error('Confirmation incorrecte', 'Les deux mots de passe ne correspondent pas.')
      return
    }

    setSaving(true)
    try {
      const response = await fetch('/api/profile', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          prenom: form.prenom,
          nom: form.nom,
          email: form.email,
          telephone: form.telephone,
          address: form.address,
          password: form.password || undefined,
        }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error ?? 'Mise à jour impossible.')

      toast.success('Profil mis à jour', 'Vos informations personnelles ont été enregistrées.')
      setForm((current) => ({ ...current, password: '', confirmPassword: '' }))
      onSaved()
    } catch (error) {
      toast.error('Enregistrement impossible', error instanceof Error ? error.message : 'Une erreur est survenue.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="workspace-section settings-page">
      <div className="settings-hero">
        <div className="settings-hero-icon"><ShieldCheck aria-hidden="true" /></div>
        <div>
          <span className="settings-eyebrow">MON ESPACE</span>
          <h2>Paramètres personnels</h2>
          <p>Gérez vos coordonnées et sécurisez votre compte depuis un seul endroit.</p>
        </div>
      </div>

      <form className="workspace-panel settings-card" onSubmit={submit}>
        <div className="settings-section-heading">
          <span className="settings-heading-icon"><UserRound aria-hidden="true" /></span>
          <div>
            <h3>Informations personnelles</h3>
            <p>Ces informations sont utilisées dans votre espace de travail.</p>
          </div>
        </div>

        <div className="settings-fields">
          <label className="settings-field">
            <span>Prénom</span>
            <input autoComplete="given-name" value={form.prenom} onChange={(e) => update('prenom', e.target.value)} required maxLength={80} />
          </label>
          <label className="settings-field">
            <span>Nom</span>
            <input autoComplete="family-name" value={form.nom} onChange={(e) => update('nom', e.target.value)} required maxLength={80} />
          </label>
          <label className="settings-field settings-field-wide">
            <span>Adresse e-mail</span>
            <div className="settings-input-icon"><Mail aria-hidden="true" /><input type="email" autoComplete="email" value={form.email} onChange={(e) => update('email', e.target.value)} required maxLength={254} /></div>
          </label>
          <label className="settings-field">
            <span>Téléphone</span>
            <div className="settings-input-icon"><Phone aria-hidden="true" /><input autoComplete="tel" value={form.telephone} onChange={(e) => update('telephone', e.target.value)} maxLength={40} /></div>
          </label>
          <label className="settings-field">
            <span>Adresse</span>
            <div className="settings-input-icon"><MapPin aria-hidden="true" /><input autoComplete="street-address" value={form.address} onChange={(e) => update('address', e.target.value)} maxLength={240} /></div>
          </label>
        </div>

        <div className="settings-divider" />
        <div className="settings-section-heading">
          <span className="settings-heading-icon settings-heading-secure"><KeyRound aria-hidden="true" /></span>
          <div>
            <h3>Sécurité du compte</h3>
            <p>Laissez ces champs vides si vous ne souhaitez pas changer votre mot de passe.</p>
          </div>
        </div>
        <div className="settings-fields settings-password-fields">
          <label className="settings-field">
            <span>Nouveau mot de passe</span>
            <input type="password" autoComplete="new-password" value={form.password} onChange={(e) => update('password', e.target.value)} minLength={12} placeholder="12 caractères minimum" />
          </label>
          <label className="settings-field">
            <span>Confirmer le mot de passe</span>
            <input type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)} minLength={12} placeholder="Retapez le mot de passe" />
          </label>
        </div>

        <div className="settings-form-footer">
          <p><ShieldCheck aria-hidden="true" /> Vos informations sont enregistrées de manière sécurisée.</p>
          <button className="workspace-primary" type="submit" disabled={saving}>
            <Save aria-hidden="true" /> {saving ? 'Enregistrement…' : 'Enregistrer les modifications'}
          </button>
        </div>
      </form>
      {isAdmin && (
        <section className="workspace-panel settings-card prospection-api-settings">
          <div className="settings-section-heading">
            <span className="settings-heading-icon settings-heading-secure"><Server aria-hidden="true" /></span>
            <div><h3>Connexion API — Prospection</h3><p>Configuration technique réservée à l’administrateur. Les membres n’ont pas accès à ces paramètres.</p></div>
          </div>
          {apiLoadError && <div role="status" style={{ margin: '12px 0 18px', padding: '12px 14px', borderRadius: 10, background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', fontSize: 13, lineHeight: 1.55 }}>La configuration API n’est pas encore disponible. {apiLoadError} Appliquez la migration Supabase pour activer ces réglages. Cette alerte reste affichée ici et ne bloque pas les autres paramètres.</div>}
          <form onSubmit={saveApiConfig}>
            <div className="settings-fields">
              <label className="settings-field settings-field-wide"><span>URL de base de l’API</span><div className="settings-input-icon"><Globe aria-hidden="true" /><input type="url" placeholder="https://api.exemple.com/v1" value={apiConfig.baseUrl} onChange={(e) => setApiConfig((v) => ({ ...v, baseUrl: e.target.value }))} /></div></label>
              <label className="settings-field"><span>Type d’authentification</span><select value={apiConfig.authType} onChange={(e) => setApiConfig((v) => ({ ...v, authType: e.target.value }))}><option value="none">Aucune</option><option value="bearer">Bearer Token</option><option value="api_key">API Key (header)</option></select></label>
              {apiConfig.authType === 'api_key' && <label className="settings-field"><span>Nom de l’en-tête</span><input value={apiConfig.authHeader} onChange={(e) => setApiConfig((v) => ({ ...v, authHeader: e.target.value }))} placeholder="x-api-key" /></label>}
              {apiConfig.authType !== 'none' && <label className="settings-field settings-field-wide"><span>Clé secrète {apiConfig.secretConfigured ? '(déjà configurée — laisser vide pour conserver)' : ''}</span><div className="settings-input-icon"><LockKeyhole aria-hidden="true" /><input type={showSecret ? 'text' : 'password'} autoComplete="new-password" value={apiConfig.secret} onChange={(e) => setApiConfig((v) => ({ ...v, secret: e.target.value, clearSecret: false }))} placeholder={apiConfig.secretConfigured ? '••••••••••••' : 'Saisir le token API'} /><button type="button" className="settings-secret-toggle" onClick={() => setShowSecret((v) => !v)} aria-label={showSecret ? 'Masquer la clé' : 'Afficher la clé'}>{showSecret ? <EyeOff /> : <Eye />}</button></div></label>}
            </div>
            {apiConfig.secretConfigured && <label className="settings-api-clear"><input type="checkbox" checked={apiConfig.clearSecret} onChange={(e) => setApiConfig((v) => ({ ...v, clearSecret: e.target.checked, secret: '' }))} /> Supprimer la clé secrète enregistrée</label>}
            <div className="settings-form-footer"><p><ShieldCheck aria-hidden="true" /> Clé chiffrée côté serveur. Jamais renvoyée au navigateur.</p><button className="workspace-primary" type="submit" disabled={apiSaving}>{apiSaving ? 'Enregistrement…' : 'Enregistrer la configuration API'}</button></div>
          </form>
        </section>
      )}
      {isAdmin && <ProspectionSqlSettings />}
    </section>
  )
}
