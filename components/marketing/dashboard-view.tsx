'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useToast } from '@/components/ui/toast'
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock,
  MessageCircle,
  Pencil,
  X,
  UsersRound,
  ListChecks,
  Activity,
  TrendingUp,
  Target,
  Sparkles,
  Mail,
  ListTodo,
  AlertCircle,
  Smartphone,
} from 'lucide-react'
import {
  type Campagne,
  type Commentaire,
  type User,
  type Role,
  type TypeCampagne,
} from '@/lib/storage'
import { formatDate, STATUS_COLORS, STATUS_LABELS } from './shared'
import { buildCampaignDiagnostic } from '@/lib/dashboard/view-utils'
import { useDashboardHealth } from '@/hooks/use-dashboard-health'
import { useDashboardModuleStats } from '@/hooks/use-dashboard-module-stats'


function AnimatedDashboardValue({ value }: { value: number }) {
  const [displayValue, setDisplayValue] = useState(0)

  useEffect(() => {
    const target = Math.max(0, Number(value) || 0)
    let frame = 0
    let startTime = 0
    const duration = 900
    setDisplayValue(0)

    const animate = (now: number) => {
      if (!startTime) startTime = now
      const progress = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayValue(Math.round(target * eased))
      if (progress < 1) frame = window.requestAnimationFrame(animate)
    }

    frame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(frame)
  }, [value])

  return <>{new Intl.NumberFormat('fr-FR').format(displayValue)}</>
}

interface DashboardViewProps {
  user: User
  stats: { total: number; enCours: number; terminees: number; brouillons: number; listes: number; contacts: number; membres: number }
  campagnes: Campagne[]
  campagneMembres: { id: number; campagne_id: number; user_id: number }[]
  commentaires: Commentaire[]
  typesCampagnes: TypeCampagne[]
  teamUsers: User[]
  teamRoles: Role[]
  onlineUserIds: number[]
  onAddComment: (campagneId: number, contenu: string) => void
  onNavigate: (view: string) => void
}

export function DashboardView({
  user,
  stats,
  campagnes,
  campagneMembres,
  commentaires,
  typesCampagnes,
  teamUsers,
  teamRoles,
  onlineUserIds,
  onAddComment,
  onNavigate,
}: DashboardViewProps) {
  const toast = useToast()
  const isAdmin = Number(user.role_id) === 1
  const [selectedCampagneId, setSelectedCampagneId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const { moduleStats, moduleError, lastUpdated } = useDashboardModuleStats(isAdmin, user.id)
  const { systemHealth, healthLoading, speedHistory } = useDashboardHealth(isAdmin, user.id)

  type SendingCampaign = { id: string; channel: 'email' | 'whatsapp' | 'sms'; name: string; status: string; total: number; sent: number; failed: number; pending: number; created_at: string; updated_at: string }
  const [sendingCampaigns, setSendingCampaigns] = useState<SendingCampaign[]>([])
  const [sendingCampaignsLoaded, setSendingCampaignsLoaded] = useState(false)

  useEffect(() => {
    let active = true
    const loadSendingCampaigns = async () => {
      try {
        const response = await fetch('/api/campaign-tracking', { cache: 'no-store', credentials: 'same-origin' })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || 'Statistiques des campagnes indisponibles.')
        if (active) {
          setSendingCampaigns(Array.isArray(data.items) ? data.items : [])
          setSendingCampaignsLoaded(true)
        }
      } catch (error) {
        console.warn('[Dashboard] Campaign tracking unavailable:', error)
      }
    }
    void loadSendingCampaigns()
    const timer = window.setInterval(() => void loadSendingCampaigns(), 30_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  const sendingCampaignStats = useMemo(() => {
    const totals = { campaigns: sendingCampaigns.length, sent: 0, pending: 0, failed: 0, email: 0, whatsapp: 0, sms: 0, active: 0 }
    for (const item of sendingCampaigns) {
      totals.sent += Number(item.sent || 0)
      totals.pending += Number(item.pending || 0)
      totals.failed += Number(item.failed || 0)
      totals[item.channel] += 1
      if (['pending', 'scheduled', 'sending', 'queued', 'in_progress', 'paused'].includes(item.status)) totals.active += 1
    }
    return totals
  }, [sendingCampaigns])


  const selectedCampagne = campagnes.find((c) => c.id === selectedCampagneId) ?? null
  const averageResponseMs = useMemo(
    () => speedHistory.length ? Math.round(speedHistory.reduce((sum, point) => sum + point.ms, 0) / speedHistory.length) : null,
    [speedHistory],
  )
  const assignedCampaignIds = useMemo(() => {
    const ids = new Set<number>()
    for (const link of campagneMembres) {
      if (link.user_id === user.id) ids.add(link.campagne_id)
    }
    return ids
  }, [campagneMembres, user.id])
  const typeNameById = useMemo(() => new Map(typesCampagnes.map((type) => [type.id, type.nom])), [typesCampagnes])
  const teamRoleNameById = useMemo(() => new Map(teamRoles.map((role) => [role.id, role.nom])), [teamRoles])
  const teamUserById = useMemo(() => new Map(teamUsers.map((member) => [member.id, member])), [teamUsers])
  const campaignStatusCounts = useMemo(() => campagnes.reduce((counts, campaign) => {
    if (campaign.status === 'en_cours') counts.inProgress++
    else if (campaign.status === 'terminee') counts.completed++
    else if (campaign.status === 'brouillon') counts.drafts++
    else if (campaign.status === 'archivee') counts.archived++
    return counts
  }, { inProgress: 0, completed: 0, drafts: 0, archived: 0 }), [campagnes])
  const teamPerformance = useMemo(() => {
    const performance = new Map<number, { owned: number; assigned: number; inProgress: number; completed: number }>()
    for (const member of teamUsers) performance.set(member.id, { owned: 0, assigned: 0, inProgress: 0, completed: 0 })
    for (const campaign of campagnes) {
      const stats = performance.get(campaign.user_id)
      if (!stats) continue
      stats.owned++
      if (campaign.status === 'en_cours') stats.inProgress++
      else if (campaign.status === 'terminee') stats.completed++
    }
    for (const assignment of campagneMembres) {
      const stats = performance.get(assignment.user_id)
      if (stats) stats.assigned++
    }
    return performance
  }, [teamUsers, campagnes, campagneMembres])
  const associatedCampaigns = useMemo(
    () => campagnes.filter((campaign) => assignedCampaignIds.has(campaign.id)),
    [campagnes, assignedCampaignIds],
  )
  const diagnostic = useMemo(
    () => buildCampaignDiagnostic(campagnes, commentaires.length, stats.contacts, stats.listes),
    [campagnes, commentaires.length, stats.contacts, stats.listes],
  )

  const dashboardCampaigns = useMemo(
    () => isAdmin ? campagnes : campagnes.filter((campaign) => campaign.user_id === user.id || assignedCampaignIds.has(campaign.id)),
    [campagnes, isAdmin, user.id, assignedCampaignIds],
  )
  const dashboardStatusCounts = useMemo(() => dashboardCampaigns.reduce((counts, campaign) => {
    if (campaign.status === 'en_cours') counts.inProgress++
    else if (campaign.status === 'terminee') counts.completed++
    else if (campaign.status === 'brouillon') counts.drafts++
    return counts
  }, { inProgress: 0, completed: 0, drafts: 0 }), [dashboardCampaigns])

  const selectedComments = useMemo(
    () => commentaires.filter((comment) => comment.campagne_id === selectedCampagneId),
    [commentaires, selectedCampagneId],
  )

  const recent = useMemo(
    () =>
      [...dashboardCampaigns]
        .sort((a, b) => (a.date_modification < b.date_modification ? 1 : -1))
        .slice(0, 5),
    [dashboardCampaigns],
  )

  return (
    <section className="workspace-section dashboard-page">
      <div className="dashboard-welcome">
        <div>
          <span className="settings-eyebrow">VOTRE ESPACE DE PILOTAGE</span>
          <h2>Bonjour {user.prenom} 👋</h2>
          <p>{isAdmin ? 'Vue d’ensemble de toutes les équipes et de tous les canaux marketing.' : 'Votre espace personnel pour préparer, analyser et suivre vos campagnes.'}</p>
        </div>
        <div className="dashboard-date-chip"><CalendarDays aria-hidden="true" /> Espace de travail</div>
      </div>

      {isAdmin ? <section className="kpi-command-center">
        <div className="kpi-command-header">
          <div><span className="settings-eyebrow">CENTRE DE PILOTAGE</span><h2>Performance globale du projet</h2><p>Vue consolidée des modules Marketing, mise à jour automatiquement.</p></div>
          <div className="kpi-refresh-label"><span className="kpi-pulse-dot"/>{lastUpdated ? `Actualisé à ${lastUpdated.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}` : 'Chargement des modules…'}</div>
        </div>
        {moduleError && <div className="kpi-module-notice"><AlertCircle size={15}/>{moduleError}</div>}
        <div className="kpi-main-grid">
          <article className="kpi-main-panel kpi-campaign-activity" role="button" tabIndex={0} aria-label="Ouvrir les campagnes" style={{ cursor: 'pointer' }} onClick={() => onNavigate('campagnes')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNavigate('campagnes') } }}>
            <div className="kpi-panel-title"><div><strong>Campagnes Marketing</strong><span>Suivi réel des envois depuis PostgreSQL</span></div><BarChart3/></div>
            <div className="kpi-chart-total"><strong><AnimatedDashboardValue value={sendingCampaignStats.campaigns}/></strong><span>opérations d’envoi enregistrées</span></div>
            <div className="kpi-bars">
              {[
                { label: 'Messages envoyés', value: sendingCampaignStats.sent, color: 'green' },
                { label: 'En attente', value: sendingCampaignStats.pending, color: 'cyan' },
                { label: 'Échecs', value: sendingCampaignStats.failed, color: 'violet' },
                { label: 'Opérations actives', value: sendingCampaignStats.active, color: 'slate' },
              ].map((item) => <div className="kpi-bar-row" key={item.label}><span>{item.label}</span><div><i className={item.color} style={{width: `${Math.max(sendingCampaignStats.sent, sendingCampaignStats.pending, sendingCampaignStats.failed, sendingCampaignStats.active, 1) ? Math.max(3, item.value / Math.max(sendingCampaignStats.sent, sendingCampaignStats.pending, sendingCampaignStats.failed, sendingCampaignStats.active, 1) * 100) : 0}%`}}/></div><strong><AnimatedDashboardValue value={item.value}/></strong></div>)}
            </div>
            <div className="kpi-module-pairs">
              <div><b><AnimatedDashboardValue value={sendingCampaignStats.email}/></b><span>E-mail</span></div>
              <div><b><AnimatedDashboardValue value={sendingCampaignStats.whatsapp}/></b><span>WhatsApp</span></div>
              <div><b><AnimatedDashboardValue value={sendingCampaignStats.sms}/></b><span>SMS</span></div>
              <div><b>{sendingCampaignsLoaded ? 'Live' : '…'}</b><span>Base de données</span></div>
            </div>
          </article>
          <article className="kpi-main-panel kpi-alert-panel">
            <div className="kpi-panel-title"><div><strong>Points à surveiller</strong><span>Diagnostic opérationnel</span></div><Activity/></div>
            {[
              { label: 'Campagnes en brouillon', value: diagnostic.drafts, warning: diagnostic.drafts > 0 },
              { label: 'Tâches en retard', value: moduleStats.tasks.late, warning: moduleStats.tasks.late > 0 },
              { label: 'Échecs e-mail', value: moduleStats.email.failed, warning: moduleStats.email.failed > 0 },
            ].map((item) => <div className="kpi-alert-row" key={item.label}><span className={item.warning ? 'warning' : 'ok'}/><span>{item.label}</span><strong><AnimatedDashboardValue value={item.value}/></strong></div>)}
            <div className="kpi-alert-foot">{diagnostic.health >= 70 ? 'Votre organisation est globalement bien suivie.' : 'Consultez les alertes et recommandations pour améliorer le suivi.'}</div>
          </article>
          <article className="kpi-main-panel kpi-recent-panel" role="button" tabIndex={0} aria-label="Ouvrir les campagnes récentes" style={{ cursor: 'pointer' }} onClick={() => onNavigate('campagnes')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNavigate('campagnes') } }}>
            <div className="kpi-panel-title"><div><strong>Dernières campagnes</strong><span>Activité récente du CRM</span></div><Clock/></div>
            {recent.slice(0,4).map((item) => <div className="kpi-recent-row" key={item.id}><div><strong>{item.titre}</strong><span>{formatDate(item.date_modification)}</span></div><span className={`status-pill ${STATUS_COLORS[item.status]}`}>{STATUS_LABELS[item.status]}</span></div>)}
            {recent.length === 0 && <p className="kpi-no-data">Aucune campagne enregistrée.</p>}
          </article>
        </div>
        <div className="kpi-module-grid">
          <article className="kpi-module-card kpi-glass-card" role="button" tabIndex={0} aria-label="Ouvrir le module Email" style={{ cursor: 'pointer' }} onClick={() => onNavigate('email')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNavigate('email') } }}><div className="kpi-module-heading"><span className="kpi-module-icon email"><Mail/></span><span>Email</span><small>{moduleStats.email.loaded ? 'Connecté' : 'Indisponible'}</small></div><strong className="kpi-module-value"><AnimatedDashboardValue value={moduleStats.email.sent}/></strong><span className="kpi-module-caption">Emails envoyés au total</span><div className="kpi-daily-comparison"><div><span>Aujourd’hui</span><strong><AnimatedDashboardValue value={moduleStats.email.todaySent}/></strong></div><div><span>Hier</span><strong><AnimatedDashboardValue value={moduleStats.email.yesterdaySent}/></strong></div><span className={moduleStats.email.todaySent > moduleStats.email.yesterdaySent ? 'kpi-trend positive' : moduleStats.email.todaySent < moduleStats.email.yesterdaySent ? 'kpi-trend negative' : 'kpi-trend neutral'}><TrendingUp size={14}/>{moduleStats.email.yesterdaySent > 0 ? ((moduleStats.email.todaySent >= moduleStats.email.yesterdaySent ? '+' : '') + Math.round(((moduleStats.email.todaySent - moduleStats.email.yesterdaySent) / moduleStats.email.yesterdaySent) * 100) + '%') : (moduleStats.email.todaySent > 0 ? 'Nouveau' : '—')}</span></div><div className="kpi-module-pairs"><div><b><AnimatedDashboardValue value={moduleStats.email.campaigns}/></b><span>Campagnes</span></div><div><b><AnimatedDashboardValue value={moduleStats.email.opened}/></b><span>Ouvertures</span></div><div><b><AnimatedDashboardValue value={moduleStats.email.clicked}/></b><span>Clics</span></div><div><b><AnimatedDashboardValue value={moduleStats.email.failed}/></b><span>Échecs</span></div></div></article>
          <article className="kpi-module-card kpi-glass-card" role="button" tabIndex={0} aria-label="Ouvrir le module WhatsApp" style={{ cursor: 'pointer' }} onClick={() => onNavigate('whatsapp')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNavigate('whatsapp') } }}><div className="kpi-module-heading"><span className="kpi-module-icon whatsapp"><MessageCircle/></span><span>WhatsApp</span><small>{moduleStats.whatsapp.loaded ? 'Connecté' : 'Indisponible'}</small></div><strong className="kpi-module-value"><AnimatedDashboardValue value={moduleStats.whatsapp.recipients}/></strong><span className="kpi-module-caption">Destinataires préparés</span><div className="kpi-daily-comparison"><div><span>Aujourd’hui</span><strong><AnimatedDashboardValue value={moduleStats.whatsapp.todaySent}/></strong></div><div><span>Hier</span><strong><AnimatedDashboardValue value={moduleStats.whatsapp.yesterdaySent}/></strong></div><span className={moduleStats.whatsapp.todaySent > moduleStats.whatsapp.yesterdaySent ? 'kpi-trend positive' : moduleStats.whatsapp.todaySent < moduleStats.whatsapp.yesterdaySent ? 'kpi-trend negative' : 'kpi-trend neutral'}><TrendingUp size={14}/>{moduleStats.whatsapp.yesterdaySent > 0 ? ((moduleStats.whatsapp.todaySent >= moduleStats.whatsapp.yesterdaySent ? '+' : '') + Math.round(((moduleStats.whatsapp.todaySent - moduleStats.whatsapp.yesterdaySent) / moduleStats.whatsapp.yesterdaySent) * 100) + '%') : (moduleStats.whatsapp.todaySent > 0 ? 'Nouveau' : '—')}</span></div><div className="kpi-module-pairs"><div><b><AnimatedDashboardValue value={moduleStats.whatsapp.campaigns}/></b><span>Campagnes</span></div><div><b><AnimatedDashboardValue value={moduleStats.whatsapp.running}/></b><span>En cours</span></div><div><b><AnimatedDashboardValue value={moduleStats.whatsapp.sent}/></b><span>Envoyés au total</span></div><div><b><AnimatedDashboardValue value={moduleStats.whatsapp.failed}/></b><span>Échecs</span></div></div></article>
          <article className="kpi-module-card" role="button" tabIndex={0} aria-label="Ouvrir le module Tasks" style={{ cursor: 'pointer' }} onClick={() => onNavigate('tasks')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNavigate('tasks') } }}><div className="kpi-module-heading"><span className="kpi-module-icon tasks"><ListTodo/></span><span>Tasks</span><small>{moduleStats.tasks.loaded ? 'Connecté' : 'Indisponible'}</small></div><strong className="kpi-module-value"><AnimatedDashboardValue value={moduleStats.tasks.open}/></strong><span className="kpi-module-caption">Tâches à suivre</span><div className="kpi-module-pairs"><div><b><AnimatedDashboardValue value={moduleStats.tasks.total}/></b><span>Total</span></div><div><b><AnimatedDashboardValue value={moduleStats.tasks.done}/></b><span>Terminées</span></div><div><b><AnimatedDashboardValue value={moduleStats.tasks.late}/></b><span>En retard</span></div><div><b><AnimatedDashboardValue value={teamUsers.length}/></b><span>Membres</span></div></div></article>
          <article className="kpi-module-card" role="button" tabIndex={0} aria-label="Ouvrir le module SMS" style={{ cursor: 'pointer' }} onClick={() => onNavigate('sms')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNavigate('sms') } }}>
            <div className="kpi-module-heading"><span className="kpi-module-icon"><Smartphone /></span><span>SMS</span><small>{moduleStats.sms.loaded ? 'Connecté' : 'Indisponible'}</small></div>
            <strong className="kpi-module-value"><AnimatedDashboardValue value={moduleStats.sms.total}/></strong>
            <span className="kpi-module-caption">SMS enregistrés dans la passerelle</span>
            <div className="kpi-module-pairs"><div><b><AnimatedDashboardValue value={moduleStats.sms.sent}/></b><span>Envoyés</span></div><div><b><AnimatedDashboardValue value={moduleStats.sms.pending}/></b><span>En attente</span></div><div><b><AnimatedDashboardValue value={moduleStats.sms.failed}/></b><span>Échecs</span></div><div><b><AnimatedDashboardValue value={moduleStats.sms.total}/></b><span>Total</span></div></div>
          </article>
          <article className="kpi-module-card" role="button" tabIndex={0} aria-label="Ouvrir le module Contacts et listes" style={{ cursor: 'pointer' }} onClick={() => onNavigate('listes')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNavigate('listes') } }}><div className="kpi-module-heading"><span className="kpi-module-icon database"><UsersRound/></span><span>Contacts & listes</span><small>CRM</small></div><strong className="kpi-module-value"><AnimatedDashboardValue value={stats.contacts}/></strong><span className="kpi-module-caption">Contacts enregistrés</span><div className="kpi-module-pairs"><div><b><AnimatedDashboardValue value={stats.listes}/></b><span>Listes</span></div><div><b><AnimatedDashboardValue value={teamUsers.length}/></b><span>Membres</span></div><div><b><AnimatedDashboardValue value={commentaires.length}/></b><span>Commentaires</span></div><div><b><AnimatedDashboardValue value={campagneMembres.length}/></b><span>Affectations</span></div></div></article>
        </div>
        <p className="kpi-footnote">* Le suivi détaillé des statuts destinataires WhatsApp n’est pas encore exposé par le tableau de bord global. Les statistiques SMS proviennent des statuts enregistrés dans PostgreSQL.</p>
        <section className="workspace-panel dashboard-team-overview">
          <div className="workspace-panel-header"><h2>Performance des membres et des équipes</h2><span>{teamUsers.length} membre(s)</span></div>
          {teamUsers.length === 0 ? <p className="kpi-no-data">Aucun membre disponible.</p> : <div className="dashboard-team-table-wrap"><table className="dashboard-team-table"><thead><tr><th>Membre</th><th>Présence</th><th>Équipe / rôle</th><th>Campagnes créées</th><th>Campagnes affectées</th><th>En cours</th><th>Terminées</th></tr></thead><tbody>{teamUsers.map((member) => { const performance = teamPerformance.get(member.id); return <tr key={member.id}><td><strong>{`${member.prenom} ${member.nom}`.trim() || member.email}</strong></td><td><span className={`dashboard-presence ${onlineUserIds.includes(member.id) ? 'is-online' : 'is-offline'}`}><i aria-hidden="true" />{onlineUserIds.includes(member.id) ? 'En ligne' : 'Hors ligne'}</span></td><td>{teamRoleNameById.get(member.role_id) ?? '—'}</td><td>{performance?.owned ?? 0}</td><td>{performance?.assigned ?? 0}</td><td>{performance?.inProgress ?? 0}</td><td>{performance?.completed ?? 0}</td></tr> })}</tbody></table></div>}
        </section>
      </section> : <section className="dashboard-member-overview">
        <div className="dashboard-member-card"><span>Mes campagnes</span><strong><AnimatedDashboardValue value={dashboardCampaigns.length}/></strong><small>Créées ou affectées à votre compte</small></div>
        <div className="dashboard-member-card"><span>En cours</span><strong><AnimatedDashboardValue value={dashboardStatusCounts.inProgress}/></strong><small>Campagnes actives</small></div>
        <div className="dashboard-member-card"><span>Terminées</span><strong><AnimatedDashboardValue value={dashboardStatusCounts.completed}/></strong><small>Campagnes finalisées</small></div>
        <div className="dashboard-member-card"><span>À préparer</span><strong><AnimatedDashboardValue value={dashboardStatusCounts.drafts}/></strong><small>Brouillons à lancer</small></div>
      </section>}

      <div className="workspace-panels">
        <div className="workspace-panel">
          <div className="workspace-panel-header">
            <h2>Campagnes récentes</h2>
            <span>{dashboardCampaigns.length} au total</span>
          </div>
          {recent.length === 0 ? (
            <div className="workspace-empty">
              <BarChart3 aria-hidden="true" />
              <p>Aucune campagne pour le moment.</p>
              <span>{isAdmin ? 'Les campagnes créées par les équipes apparaîtront ici.' : 'Créez votre première campagne depuis l’onglet « Campagnes ».'}</span>
            </div>
          ) : (
            <ul className="campagne-list">
              {recent.map((c) => {
                const typeName = typeNameById.get(c.type_campagne_id)
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="campagne-list-item"
                      onClick={() => setSelectedCampagneId(c.id)}
                    >
                      <div>
                        <strong>{c.titre}</strong>
                        <span>
                          {typeName ?? '—'}
                          {c.note ? ` · ${c.note}` : ''}
                        </span>
                      </div>
                      <span className={`status-pill ${STATUS_COLORS[c.status]}`}>
                        {STATUS_LABELS[c.status]}
                      </span>
                      <span className="campagne-list-date">
                        <CalendarDays aria-hidden="true" /> {formatDate(c.date_modification)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="workspace-panel">
          <div className="workspace-panel-header">
            <h2>{selectedCampagne ? 'Commentaires' : 'Détail de la campagne'}</h2>
            {selectedCampagne && (
              <button
                type="button"
                className="workspace-icon-button"
                onClick={() => setSelectedCampagneId(null)}
                aria-label="Fermer le détail"
              >
                <X aria-hidden="true" />
              </button>
            )}
          </div>
          {!selectedCampagne ? (
            <div className="workspace-empty">
              <MessageCircle aria-hidden="true" />
              <p>Sélectionnez une campagne.</p>
              <span>Vous pourrez consulter ses détails et y ajouter des commentaires.</span>
            </div>
          ) : (
            <div className="campagne-detail">
              <div className="campagne-detail-head">
                <h3>{selectedCampagne.titre}</h3>
                <span className={`status-pill ${STATUS_COLORS[selectedCampagne.status]}`}>
                  {STATUS_LABELS[selectedCampagne.status]}
                </span>
              </div>
              <dl className="campagne-detail-grid">
                <div>
                  <dt>Type</dt>
                  <dd>{typeNameById.get(selectedCampagne.type_campagne_id) ?? '—'}</dd>
                </div>
                <div><dt>Créée le</dt><dd>{formatDate(selectedCampagne.date_creation)}</dd></div>
                <div><dt>Cible</dt><dd>{selectedCampagne.cible || '—'}</dd></div>
                <div><dt>Note</dt><dd>{selectedCampagne.note || '—'}</dd></div>
              </dl>

              <div className="campagne-comments">
                <h4>Commentaires ({selectedComments.length})</h4>
                {selectedComments.length === 0 ? (
                  <p className="campagne-comments-empty">Aucun commentaire pour le moment.</p>
                ) : (
                  <ul>
                    {selectedComments.map((cm) => {
                      const author = teamUserById.get(cm.user_id)
                      return (
                        <li key={cm.id}>
                          <div className="comment-meta">
                            <strong>{author ? `${author.prenom} ${author.nom}` : 'Utilisateur'}</strong>
                            <span>{formatDate(cm.date_creation)}</span>
                          </div>
                          <p>{cm.contenu}</p>
                        </li>
                      )
                    })}
                  </ul>
                )}
                <form
                  className="comment-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!draft.trim()) {
                      toast.error('Commentaire vide', 'Écrivez un message avant de publier.')
                      return
                    }
                    onAddComment(selectedCampagne.id, draft.trim())
                    toast.success('Commentaire ajouté', 'Votre message a été publié.')
                    setDraft('')
                  }}
                >
                  <textarea
                    placeholder="Ajouter un commentaire…"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={2}
                  />
                  <button type="submit" disabled={!draft.trim()}>
                    <MessageCircle aria-hidden="true" /> Publier
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
        {isAdmin && <section className="kpi-system-grid">
          <article className="kpi-system-card kpi-system-speed">
            <div className="kpi-panel-title"><div><strong>Vitesse du site</strong><span>Évolution du temps de réponse — mesures réelles chaque minute</span></div><Activity /></div>
            <div className="kpi-speed-chart-summary">
              <div><strong>{systemHealth.website?.responseMs != null ? systemHealth.website.responseMs.toLocaleString('fr-FR') : '—'}<small> ms</small></strong><span>Dernière mesure</span></div>
              <div><strong>{averageResponseMs != null ? averageResponseMs.toLocaleString('fr-FR') : '—'}<small> ms</small></strong><span>Moyenne de la session</span></div>
              <div className="kpi-system-status"><span className={systemHealth.website?.status === 'online' ? 'good' : systemHealth.website?.status === 'slow' ? 'warn' : 'bad'} />{systemHealth.website?.status === 'online' ? 'Site opérationnel' : systemHealth.website?.status === 'slow' ? 'Réponse lente' : systemHealth.website?.status === 'offline' ? 'Site inaccessible' : 'En attente'}</div>
            </div>
            <div className="kpi-speed-chart-wrap">
              {speedHistory.length > 1 ? (() => {
                const values = speedHistory.map((point) => point.ms)
                const min = Math.max(0, Math.min(...values) - 100)
                const max = Math.max(min + 200, ...values) + 100
                const coords = speedHistory.map((point, index) => ({
                  x: 36 + (index / Math.max(1, speedHistory.length - 1)) * 688,
                  y: 184 - ((point.ms - min) / (max - min)) * 150,
                  ...point,
                }))
                return <svg viewBox="0 0 760 230" role="img" aria-label="Graphique de l'évolution du temps de réponse du site">
                  {[34, 84, 134, 184].map((y) => <line key={y} x1="36" x2="724" y1={y} y2={y} className="kpi-speed-gridline" />)}
                  <text x="4" y="38" className="kpi-speed-axis">{Math.round(max)} ms</text>
                  <text x="4" y="188" className="kpi-speed-axis">{Math.round(min)} ms</text>
                  <polygon points={`36,184 ${coords.map((point) => `${point.x},${point.y}`).join(' ')} 724,184`} className="kpi-speed-area" />
                  <polyline points={coords.map((point) => `${point.x},${point.y}`).join(' ')} className="kpi-speed-line" />
                  {coords.map((point, index) => <g key={index}><circle cx={point.x} cy={point.y} r="4" className="kpi-speed-dot"><title>{point.time} — {point.ms} ms</title></circle></g>)}
                  <text x="36" y="218" className="kpi-speed-axis">{coords[0].time}</text>
                  <text x="724" y="218" textAnchor="end" className="kpi-speed-axis">{coords[coords.length - 1].time}</text>
                </svg>
              })() : <div className="kpi-speed-empty"><Activity size={22}/><span>{speedHistory.length === 1 ? 'Première mesure enregistrée. Le graphique se dessinera avec les prochaines mesures.' : 'En attente des premières mesures réelles…'}</span></div>}
            </div>
            <p className="kpi-system-note">{healthLoading ? 'Vérification en cours…' : 'Historique conservé pendant cette session du Dashboard (30 dernières mesures). La mesure correspond au temps de réponse serveur, pas aux Core Web Vitals.'}</p>
          </article>
          <article className="kpi-system-card kpi-system-database">
            <div className="kpi-panel-title"><div><strong>Stockage du serveur & base de données</strong><span>Mesures réelles du disque et de PostgreSQL</span></div><UsersRound /></div>
            {systemHealth.database?.serverDisk ? <>
              <div className="kpi-db-gauge-row">
                <div className="kpi-db-gauge" style={{ '--db-usage': `${systemHealth.database.serverDisk.usagePercent ?? 0}%` } as CSSProperties}>
                  <div className="kpi-db-gauge-inner">
                    <strong>{systemHealth.database.serverDisk.usagePercent ?? '—'}{systemHealth.database.serverDisk.usagePercent != null ? '%' : ''}</strong>
                    <span>disque utilisé</span>
                  </div>
                </div>
                <div className="kpi-db-size">
                  <strong>{(systemHealth.database.serverDisk.availableBytes / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} <small>GB</small></strong>
                  <span>disponibles sur {(systemHealth.database.serverDisk.totalBytes / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} GB</span>
                </div>
              </div>
              <div className="kpi-db-progress"><i style={{ width: `${systemHealth.database.serverDisk.usagePercent ?? 0}%` }} /></div>
              <div className="kpi-db-capacity-labels">
                <span>Utilisé : {(systemHealth.database.serverDisk.usedBytes / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} GB</span>
                <span>Libre : {(systemHealth.database.serverDisk.availableBytes / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} GB</span>
              </div>
            </> : <p className="kpi-system-note">Mesure du stockage serveur indisponible.</p>}
            <div className="kpi-db-capacity-labels" style={{ marginTop: 16 }}>
              <strong>Base connectée : {systemHealth.database?.name ?? '—'}</strong>
              <strong>{systemHealth.database?.sizeBytes != null ? (systemHealth.database.sizeBytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' MB' : '—'}</strong>
            </div>
            <p className="kpi-system-note">Taille réelle de chaque base PostgreSQL :</p>
            <div className="kpi-db-capacity-labels" style={{ display: 'grid', gap: 6 }}>
              {(systemHealth.database?.databases ?? []).map((database) => <span key={database.name}>{database.name} — {(database.sizeBytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} MB</span>)}
            </div>
            <p className="kpi-system-note">{healthLoading ? 'Actualisation des mesures…' : systemHealth.database?.checkedAt ? `Dernière vérification : ${new Date(systemHealth.database.checkedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Espace libre calculé sur le système de fichiers /.` : 'En attente des mesures du serveur.'}</p>
          </article>
        </section>}
    </section>
  )
}