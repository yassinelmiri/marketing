'use client'

import Link from 'next/link'
import { FormEvent, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type AuthMode = 'login' | 'register'
interface AuthPageProps { mode: AuthMode }

const highlights = [
  { icon: Mail, label: 'Campagnes e-mail' },
  { icon: MessageCircle, label: 'WhatsApp' },
  { icon: Smartphone, label: 'SMS' },
  { icon: BarChart3, label: 'Suivi des performances' },
]

function Brand() {
  return (
    <span className="landing-brand">
      <span className="landing-brand-symbol" aria-hidden="true"><i /><i /></span>
      <span className="landing-brand-name">anntel<span>marketing</span></span>
    </span>
  )
}

export function AuthPage({ mode }: AuthPageProps) {
  const isLogin = mode === 'login'
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !password) {
      const message = 'Veuillez renseigner votre e-mail et votre mot de passe.'
      setError(message)
      toast.error('Champs incomplets', message)
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: cleanEmail, password }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error ?? 'Connexion impossible.')

      toast.success('Connexion réussie', 'Bienvenue dans votre espace marketing.')
      window.location.assign('/workspace')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Erreur inattendue, veuillez réessayer.'
      setError(message)
      toast.error('Connexion échouée', message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-shell">
      <aside className="auth-aside" aria-hidden="true">
        <Link className="auth-brand-link" href="/" aria-label="Retour à l’accueil"><Brand /></Link>
        <div className="auth-aside-content">
          <span className="landing-eyebrow"><i /> PLATEFORME DE MARKETING MULTICANAL</span>
          <h1>Reprenez la main sur vos <span>campagnes.</span></h1>
          <p>Organisez vos campagnes e-mail, WhatsApp et SMS dans un espace unique, pensé pour votre équipe.</p>
          <ul className="auth-highlights">
            {highlights.map(({ icon: Icon, label }) => (
              <li key={label}><span className="auth-highlight-icon"><Icon aria-hidden="true" /></span><span>{label}</span></li>
            ))}
          </ul>
        </div>
        <div className="auth-aside-footer"><ShieldCheck aria-hidden="true" /><span>Vos données sont protégées par votre serveur PostgreSQL.</span></div>
      </aside>

      <main className="auth-main">
        <Link className="auth-back-link" href="/"><ArrowLeft aria-hidden="true" /> Retour à l’accueil</Link>
        <div className="auth-card">
          <header className="auth-card-header">
            <h2>Connexion</h2>
            <p>Accédez à votre espace de travail Anntel Marketing.</p>
          </header>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <label className="auth-field">
              <span>Adresse e-mail</span>
              <div className="auth-input">
                <Mail aria-hidden="true" />
                <input type="email" autoComplete="username" placeholder="vous@entreprise.com" value={email} onChange={(event) => setEmail(event.target.value)} disabled={loading} required />
              </div>
            </label>

            <label className="auth-field">
              <span>Mot de passe</span>
              <div className="auth-input">
                <Lock aria-hidden="true" />
                <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={password} onChange={(event) => setPassword(event.target.value)} disabled={loading} required />
                <button type="button" className="auth-toggle-password" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} tabIndex={-1}>
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              </div>
            </label>

            <div className="auth-row-between">
              <label className="auth-checkbox"><input type="checkbox" disabled={loading} /><span>Se souvenir de moi</span></label>
            </div>

            {error && <p className="auth-error" role="alert">{error}</p>}

            <button className="auth-submit" type="submit" disabled={loading}>
              {loading ? <><Loader2 aria-hidden="true" className="auth-spinner" /> Connexion…</> : <>Se connecter <ArrowRight aria-hidden="true" /></>}
            </button>
          </form>

          <footer className="auth-card-footer">
            <p>Les comptes sont créés exclusivement par l’administrateur. Contactez votre responsable pour obtenir un accès.</p>
          </footer>
        </div>
        <p className="auth-legal">L’accès est réservé aux utilisateurs autorisés par l’administrateur.</p>
      </main>
    </div>
  )
}
