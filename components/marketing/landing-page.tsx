'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { LandingCursorGlow } from './landing-cursor-glow'
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Mail,
  MessageCircle,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
  UsersRound,
  X,
  Zap,
} from 'lucide-react'

/* ============================================================
   Illustrations 3D — SVG inline animés
   ============================================================ */

function HeroIllustration() {
  return (
    <div className="hero-photo-composition">
      <div className="hero-photo-main">
        <img
          src="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1400&q=90"
          alt="Équipe marketing en pleine collaboration dans un bureau moderne"
          fetchPriority="high"
        />
        <div className="hero-photo-caption">
          <span className="hero-photo-live-dot" />
          <span>Les outils de votre espace marketing.</span>
        </div>
      </div>
      <div className="hero-photo-float hero-photo-float-top">
        <span className="hero-photo-float-icon"><Mail /></span>
        <span><strong>E-mail</strong><small>Gestion des campagnes</small></span>
      </div>
      <div className="hero-photo-float hero-photo-float-bottom">
        <span className="hero-photo-float-icon is-green"><MessageCircle /></span>
        <span><strong>WhatsApp et SMS</strong><small>Modules de communication</small></span>
      </div>
      <div className="hero-photo-orbit" aria-hidden="true" />
    </div>
  )
}

function Feature3DIcon({ tone }: { tone: string }) {
  const palettes: Record<string, { bg: string; fg: string; hi: string }> = {
    'feature-teal': { bg: '#0d9488', fg: '#5eead4', hi: '#ccfbf1' },
    'feature-blue': { bg: '#2563eb', fg: '#93c5fd', hi: '#dbeafe' },
    'feature-green': { bg: '#16a34a', fg: '#86efac', hi: '#dcfce7' },
    'feature-amber': { bg: '#f59e0b', fg: '#fde68a', hi: '#fffbeb' },
    'feature-lilac': { bg: '#7c3aed', fg: '#c4b5fd', hi: '#ede9fe' },
    'feature-slate': { bg: '#334155', fg: '#cbd5e1', hi: '#f1f5f9' },
  }
  const c = palettes[tone] ?? palettes['feature-blue']
  return (
    <span className={`landing-feature-icon ${tone}`} aria-hidden="true">
      <svg viewBox="0 0 48 48" width="24" height="24">
        <defs>
          <linearGradient id={`grad-${tone}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={c.fg} />
            <stop offset="100%" stopColor={c.bg} />
          </linearGradient>
        </defs>
        <rect x="6" y="6" width="36" height="36" rx="10" fill={`url(#grad-${tone})`} />
        <rect x="12" y="12" width="14" height="6" rx="3" fill="#ffffff" opacity="0.9" />
        <rect x="12" y="22" width="24" height="4" rx="2" fill="#ffffff" opacity="0.6" />
        <rect x="12" y="30" width="18" height="4" rx="2" fill="#ffffff" opacity="0.4" />
        <circle cx="34" cy="14" r="3" fill={c.hi} />
      </svg>
    </span>
  )
}

/* ============================================================
   FAQ — données
   ============================================================ */
const faqs = [
  { q: 'Quels modules sont disponibles ?', a: 'La plateforme comprend le tableau de bord, la prospection, les listes et contacts, le suivi des campagnes, les modules E-mail, WhatsApp et SMS, Social Media & Ads, la gestion des tâches et les paramètres d’administration.' },
  { q: 'Comment fonctionne le module WhatsApp ?', a: 'Le module permet de préparer les contacts et les messages et de gérer les envois via WhatsApp Web. Il ne s’agit pas d’une API officielle WhatsApp Business.' },
  { q: 'Comment fonctionne l’envoi SMS ?', a: 'Les campagnes SMS sont gérées depuis la plateforme avec des appareils Android connectés et un envoi via carte SIM.' },
  { q: 'Quels réseaux sociaux puis-je connecter ?', a: 'Le module Social Media & Ads propose la connexion et le suivi des comptes et pages pris en charge. Les données visibles dépendent des autorisations accordées aux comptes connectés.' },
  { q: 'Puis-je importer mes contacts ?', a: 'Oui. Le module Listes & contacts permet d’importer des fichiers, de mapper les colonnes et d’organiser les contacts dans des listes.' },
  { q: 'Puis-je contrôler les accès des membres ?', a: 'Les administrateurs peuvent gérer les utilisateurs, les rôles et les autorisations d’accès aux différents modules.' },
]

/* ============================================================
   Sous-composants
   ============================================================ */
function Brand() {
  return (
    <span className="landing-brand">
      <img className="landing-brand-logo" src="/g-marketing.svg" alt="G-Marketing" />
    </span>
  )
}

const features = [
  { title: 'Tableau de bord', description: 'Consultez les indicateurs de campagnes, les opérations actives et les activités à suivre.', details: "Une vue centrale pour garder un œil sur votre activité marketing et retrouver rapidement les informations essentielles.", points: ["Vue synthétique de votre activité","Indicateurs et statistiques disponibles","Accès rapide aux opérations à suivre"], tone: 'feature-blue', icon: BarChart3 },
  { title: 'Prospection', description: 'Recherchez des prospects avec des critères, filtrez les résultats et créez des listes ciblées.', details: "Identifiez de nouveaux contacts, affinez vos recherches et préparez des listes adaptées à vos actions commerciales.", points: ["Recherche de prospects selon des critères","Filtrage et sélection des résultats","Organisation des prospects en listes"], tone: 'feature-teal', icon: TrendingUp },
  { title: 'Listes & contacts', description: 'Importez vos fichiers, organisez vos listes et gérez les fiches contacts.', details: "Centralisez vos fichiers et gardez vos contacts organisés dans des listes faciles à gérer.", points: ["Import de fichiers et correspondance des colonnes","Création et organisation des listes","Consultation et gestion des fiches contacts"], tone: 'feature-green', icon: UsersRound },
  { title: 'Campagnes multicanales', description: 'Retrouvez le suivi des campagnes E-mail, WhatsApp et SMS : progression, envois et erreurs.', details: "Suivez vos opérations de communication depuis un espace commun, quel que soit le canal utilisé.", points: ["Suivi des campagnes E-mail, WhatsApp et SMS","Progression et volume des envois","Consultation des erreurs et des statuts"], tone: 'feature-amber', icon: Zap },
  { title: 'E-mail', description: 'Gérez vos expéditeurs, préparez vos campagnes et consultez leur historique.', details: "Préparez vos communications e-mail et retrouvez les informations de suivi de vos campagnes.", points: ["Gestion des expéditeurs","Préparation des campagnes e-mail","Historique et suivi des envois"], tone: 'feature-blue', icon: Mail },
  { title: 'WhatsApp', description: 'Préparez vos contacts et messages, puis gérez les envois via WhatsApp Web.', details: "Organisez vos destinataires et vos messages, puis pilotez les envois à travers la session WhatsApp Web connectée.", points: ["Préparation des contacts et messages","Gestion des envois via WhatsApp Web","Suivi des opérations depuis la plateforme"], tone: 'feature-green', icon: MessageCircle },
  { title: 'SMS', description: 'Connectez vos appareils Android et gérez les envois SMS via carte SIM.', details: "Utilisez un appareil Android connecté pour gérer vos campagnes SMS avec une carte SIM.", points: ["Connexion d’appareils Android","Envoi des SMS via carte SIM","Suivi des campagnes et de leur progression"], tone: 'feature-amber', icon: Smartphone },
  { title: 'Social Media & Ads', description: 'Connectez vos comptes sociaux et consultez les publications et performances disponibles.', details: "Regroupez les comptes et pages pris en charge pour consulter les publications et les données accessibles selon les autorisations Meta.", points: ["Connexion des comptes et pages pris en charge","Consultation des publications","Lecture des statistiques et performances disponibles"], tone: 'feature-lilac', icon: TrendingUp },
  { title: 'Gestion des tâches', description: 'Créez des tâches, attribuez-les aux membres et suivez leur avancement.', details: "Structurez le travail de votre équipe et visualisez l’avancement des tâches au quotidien.", points: ["Création et organisation des tâches","Attribution aux membres de l’équipe","Suivi de l’avancement"], tone: 'feature-slate', icon: CheckCircle2 },
  { title: 'Administration & accès', description: 'Gérez les utilisateurs, les rôles et les autorisations selon les modules.', details: "L’administration permet de gérer les membres de votre espace et de définir les accès en fonction des rôles.", points: ["Gestion des utilisateurs","Attribution des rôles","Contrôle des autorisations par module"], tone: 'feature-slate', icon: ShieldCheck },
]

/* ============================================================
   Page
   ============================================================ */
export function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [selectedFeature, setSelectedFeature] = useState<(typeof features)[number] | null>(null)

  useEffect(() => {
    if (!selectedFeature) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedFeature(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedFeature])

  return (
    <div className="landing-shell">
      <LandingCursorGlow />
      {/* Header */}
      <header className="landing-header">
        <Link className="landing-brand-link" href="/" aria-label="G-Marketing, accueil">
          <Brand />
        </Link>
        <nav aria-label="Navigation du site" className="landing-nav">
          <a href="#fonctionnalites">Fonctionnalités</a>
          <a href="#comment-ca-marche">Comment ça marche</a>
          <a href="#temoignages">Témoignages</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="landing-auth-actions">
          <div className="landing-auth-buttons">
            <Link className="landing-primary-link" href="/login">Se connecter <ArrowRight aria-hidden="true" /></Link>
          </div>
        </div>
      </header>

      <main>
        {/* HERO */}
        <section className="landing-hero" id="accueil">
          <div className="landing-hero-copy">
            <span className="landing-eyebrow">
              <i /> VOTRE ESPACE DE GESTION MARKETING
            </span>
            <h1>
              Pilotez vos opérations marketing <span>depuis un seul espace.</span>
            </h1>
            <p className="landing-hero-description">
              Gérez la prospection, les contacts, les campagnes E-mail, WhatsApp et SMS, les réseaux sociaux et les tâches depuis votre espace de travail.
            </p>
            <div className="landing-hero-actions">
              <Link className="landing-primary-link" href="/register">
                Démarrer gratuitement <ArrowRight aria-hidden="true" />
              </Link>
              <Link className="landing-secondary-link" href="/workspace">
                Explorer l’aperçu
              </Link>
            </div>
          </div>
          <div className="landing-hero-visual">
            <HeroIllustration />
          </div>
        </section>

        {/* MODULES */}
        <section className="landing-logos" aria-label="Modules disponibles">
          <span className="landing-logos-label">LES MODULES DISPONIBLES</span>
          <div className="landing-logos-row">
            <span>CRM &amp; Prospection</span><span>E-mail</span><span>WhatsApp</span>
            <span>SMS</span><span>Social Media &amp; Ads</span><span>Tâches</span>
          </div>
        </section>

        {/* FEATURES */}
        <section aria-labelledby="features-heading" className="landing-features" id="fonctionnalites">
          <div className="landing-section-heading">
            <div>
              <span className="landing-section-eyebrow">LES FONCTIONNALITÉS DE LA PLATEFORME</span>
              <h2 id="features-heading">Découvrez les modules disponibles dans G-Marketing.</h2>
            </div>
            <p>
              Des outils concrets pour gérer vos contacts, vos communications et votre activité.
            </p>
          </div>

          <div className="landing-feature-grid">
            {features.map(({ title, description, tone }) => (
              <article className="landing-feature-card" key={title}>
                <Feature3DIcon tone={tone} />
                <h3>{title}</h3>
                <p>{description}</p>
                <button type="button" className="landing-feature-link landing-feature-more" onClick={() => setSelectedFeature(features.find((feature) => feature.title === title) ?? null)} aria-haspopup="dialog">
                  En savoir plus <ArrowRight aria-hidden="true" />
                </button>
              </article>
            ))}
          </div>
          {selectedFeature && (
            <div className="landing-module-modal-backdrop" onClick={() => setSelectedFeature(null)}>
              <section
                className="landing-module-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="landing-module-modal-title"
                onClick={(event) => event.stopPropagation()}
              >
                <button type="button" className="landing-module-modal-close" onClick={() => setSelectedFeature(null)} aria-label="Fermer la présentation">
                  <X aria-hidden="true" />
                </button>
                <div className="landing-module-modal-kicker"><span /> PRÉSENTATION DU MODULE</div>
                <div className="landing-module-modal-heading">
                  <Feature3DIcon tone={selectedFeature.tone} />
                  <div>
                    <span className="landing-module-modal-label">G-MARKETING · MODULE</span>
                    <h3 id="landing-module-modal-title">{selectedFeature.title}</h3>
                  </div>
                </div>
                <p className="landing-module-modal-description">{selectedFeature.details}</p>
                <div className="landing-module-modal-divider" />
                <h4>Ce que vous pouvez faire</h4>
                <ul className="landing-module-modal-points">
                  {selectedFeature.points.map((point) => (
                    <li key={point}><CheckCircle2 aria-hidden="true" /> <span>{point}</span></li>
                  ))}
                </ul>
                <div className="landing-module-modal-footer">
                  <span>Les fonctionnalités accessibles dépendent de votre compte.</span>
                  <Link className="landing-primary-link" href="/login">Accéder au module <ArrowRight aria-hidden="true" /></Link>
                </div>
              </section>
            </div>
          )}
        </section>

        {/* WORKSPACE OVERVIEW */}
        <section className="landing-steps" id="comment-ca-marche" aria-labelledby="steps-heading">
          <div className="landing-section-heading landing-section-heading-center">
            <div>
              <span className="landing-section-eyebrow">UN FLUX DE TRAVAIL CENTRALISÉ</span>
              <h2 id="steps-heading">De la donnée au suivi de vos campagnes.</h2>
            </div>
            <p>Retrouvez les principales étapes de gestion dans un même espace.</p>
          </div>
          <div className="landing-steps-grid">
            <article className="landing-step-card"><div className="landing-step-top"><span className="landing-step-number">01</span><span className="landing-step-icon"><UsersRound /></span></div><h3>Préparez vos contacts</h3><p>Recherchez des prospects, importez vos fichiers et organisez vos listes.</p></article>
            <article className="landing-step-card"><div className="landing-step-top"><span className="landing-step-number">02</span><span className="landing-step-icon"><MessageCircle /></span></div><h3>Gérez vos communications</h3><p>Utilisez les modules E-mail, WhatsApp et SMS selon vos canaux disponibles.</p></article>
            <article className="landing-step-card"><div className="landing-step-top"><span className="landing-step-number">03</span><span className="landing-step-icon"><BarChart3 /></span></div><h3>Suivez l’activité</h3><p>Consultez le statut des campagnes, les performances disponibles et les tâches.</p></article>
          </div>
          <div className="landing-steps-cta">
            <span className="landing-steps-cta-icon" aria-hidden="true"><Sparkles /></span>
            <div><strong>Découvrez votre espace de travail</strong><span>Connectez-vous pour accéder aux modules autorisés pour votre compte.</span></div>
            <Link className="landing-primary-link" href="/login">Se connecter <ArrowRight aria-hidden="true" /></Link>
          </div>
        </section>

        {/* FAQ */}
        <section className="landing-faq" id="faq" aria-labelledby="faq-heading">
          <div className="landing-faq-intro">
            <span className="landing-section-eyebrow">QUESTIONS FRÉQUENTES</span>
            <h2 id="faq-heading">Comprendre les modules G-Marketing.</h2>
            <p>Quelques précisions sur les fonctionnalités et les canaux pris en charge.</p>
            <Link className="landing-faq-contact" href="/login"><MessageCircle aria-hidden="true" /><span>Accéder à mon espace</span><ArrowRight aria-hidden="true" /></Link>
          </div>
          <div className="landing-faq-list">
            {faqs.map((item, i) => {
              const open = openFaq === i
              return <div key={item.q} className={`landing-faq-item${open ? ' is-open' : ''}`}>
                <button type="button" className="landing-faq-question" aria-expanded={open} onClick={() => setOpenFaq(open ? null : i)}>
                  <span>{item.q}</span><ChevronDown aria-hidden="true" />
                </button>
                <div className="landing-faq-answer" hidden={!open}><p>{item.a}</p></div>
              </div>
            })}
          </div>
        </section>

        {/* CTA FINAL */}
        <section className="landing-final-cta">
          <div className="landing-final-cta-glow" aria-hidden="true" />
          <div className="landing-final-cta-content">
            <span className="landing-eyebrow landing-eyebrow-onDark">
              <i /> PRÊT À DÉMARRER ?
            </span>
            <h2>Tous vos outils marketing dans un même espace.</h2>
            <p>
              Retrouvez vos modules de prospection, contacts, campagnes, réseaux sociaux et gestion d’équipe.
            </p>
            <div className="landing-final-cta-actions">
              <Link className="landing-primary-link landing-primary-link-onDark" href="/login">
                Accéder à G-Marketing <ArrowRight aria-hidden="true" />
              </Link>
            </div>
            <div className="landing-final-cta-points">
              <span><CheckCircle2 aria-hidden="true" /> Modules selon vos autorisations</span>
              <span><CheckCircle2 aria-hidden="true" /> Suivi des campagnes</span>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="landing-footer landing-footer-rich">
        <div className="landing-footer-grid">
          <div className="landing-footer-brand">
            <Link className="landing-brand-link" href="/" aria-label="G-Marketing, accueil">
              <Brand />
            </Link>
            <p>
              Plateforme de marketing multicanal conçue pour les équipes qui veulent
              garder une vision claire de leurs campagnes.
            </p>
          </div>

          <div className="landing-footer-col">
            <strong>Produit</strong>
            <a href="#fonctionnalites">Fonctionnalités</a>
            <a href="#comment-ca-marche">Comment ça marche</a>
            <a href="#faq">FAQ</a>
          </div>

          <div className="landing-footer-col">
            <strong>Ressources</strong>
            <a href="#faq">Centre d’aide</a>
            <a href="/login">Se connecter</a>
            <a href="/register">Créer un compte</a>
          </div>

          <div className="landing-footer-col">
            <strong>Entreprise</strong>
            <a href="#">À propos</a>
            <a href="#">Confidentialité</a>
            <a href="#">Conditions</a>
            <a href="#">Contact</a>
          </div>
        </div>

        <div className="landing-footer-bottom">
          <span>© 2026 G-Marketing. Tous droits réservés.</span>
          <span className="landing-footer-status"><i /> Espace de gestion marketing</span>
        </div>
      </footer>
    </div>
  )
}