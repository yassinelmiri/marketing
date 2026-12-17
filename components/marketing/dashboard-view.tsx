'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  BarChart3,
  CalendarDays,
  Clock,
  MessageCircle,
  X,
  UsersRound,
  Activity,
  TrendingUp,
  Mail,
  ListTodo,
  AlertCircle,
  Smartphone,
  Trophy,
} from 'lucide-react'
import {
  type Campagne,
  type Commentaire,
  type User,
  type Role,
  type TypeCampagne,
} from '@/lib/storage'
import { formatDate, STATUS_COLORS, STATUS_LABELS } from './shared'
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
  teamUsers,
  teamRoles,
  onlineUserIds,
  onNavigate,
}: DashboardViewProps) {
  const currentRoleName = teamRoles.find((role) => role.id === user.role_id)?.nom?.trim().toLocaleLowerCase('fr-FR') ?? ''
  const isAdmin = Number(user.role_id) === 1 || ['admin', 'administrateur', 'manager', 'gestionnaire'].includes(currentRoleName.normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''))
  const { moduleStats, moduleError, lastUpdated } = useDashboardModuleStats(isAdmin, user.id)
  const { systemHealth, healthLoading, speedHistory } = useDashboardHealth(isAdmin, user.id)

  type SendingCampaign = { id: string; channel: 'email' | 'whatsapp' | 'sms'; name: string; status: string; total: number; sent: number; failed: number; pending: number; created_at: string; updated_at: string }
  const [sendingCampaigns, setSendingCampaigns] = useState<SendingCampaign[]>([])
  const [sendingCampaignsLoaded, setSendingCampaignsLoaded] = useState(false)

  type TopSocialPage = { connectionId: number; pageName: string; engagements: number | null; engagementRate: number | null; reach: number | null }
  const [topSocialPages, setTopSocialPages] = useState<TopSocialPage[]>([])
  const [topSocialPagesLoaded, setTopSocialPagesLoaded] = useState(false)
  type MemberTask = { id: number; status: string; due_date: string | null }
  const [memberTasks, setMemberTasks] = useState<MemberTask[]>([])
  const [memberTasksLoaded, setMemberTasksLoaded] = useState(false)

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

  useEffect(() => {
    if (isAdmin) return
    let active = true
    const loadTopSocialPages = async () => {
      try {
        const response = await fetch('/api/social/meta/pages-performance?range=last_30d', { cache: 'no-store', credentials: 'same-origin' })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || 'Classement social indisponible.')
        const pages = Array.isArray(data.pages) ? data.pages as TopSocialPage[] : []
        if (active) {
          setTopSocialPages(pages.filter(page => page.engagements !== null || page.engagementRate !== null).slice(0, 3))
          setTopSocialPagesLoaded(true)
        }
      } catch (error) {
        console.warn('[Dashboard] Top social pages unavailable:', error)
        if (active) setTopSocialPagesLoaded(true)
      }
    }
    void loadTopSocialPages()
    const timer = window.setInterval(() => void loadTopSocialPages(), 5 * 60_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [isAdmin, user.id])

  useEffect(() => {
    if (isAdmin) return
    let active = true
    const loadMemberTasks = async () => {
      try {
        const response = await fetch('/api/tasks', { cache: 'no-store', credentials: 'same-origin' })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          if (response.status === 403) {
            if (active) { setMemberTasks([]); setMemberTasksLoaded(true) }
            return
          }
          throw new Error(data.error || 'Statistiques des tâches indisponibles.')
        }
        if (active) {
          setMemberTasks(Array.isArray(data.tasks) ? data.tasks : [])
          setMemberTasksLoaded(true)
        }
      } catch (error) {
        console.warn('[Dashboard] Member tasks unavailable:', error)
        if (active) setMemberTasksLoaded(true)
      }
    }
    void loadMemberTasks()
    const timer = window.setInterval(() => void loadMemberTasks(), 60_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [isAdmin, user.id])

  const memberTaskStats = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    return memberTasks.reduce((totals, task) => {
      totals.total++
      if (task.status === 'done') totals.done++
      else {
        totals.open++
        if (task.due_date && String(task.due_date).slice(0, 10) < today) totals.late++
      }
      return totals
    }, { total: 0, done: 0, open: 0, late: 0 })
  }, [memberTasks])

  const campaignActivityByDay = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date()
      date.setHours(0, 0, 0, 0)
      date.setDate(date.getDate() - (6 - index))
      const key = date.toISOString().slice(0, 10)
      return { key, label: date.toLocaleDateString('fr-FR', { weekday: 'short' }), count: 0 }
    })
    const byDate = new Map(days.map(day => [day.key, day]))
    for (const campaign of sendingCampaigns) {
      const day = byDate.get(String(campaign.created_at || '').slice(0, 10))
      if (day) day.count++
    }
    return days
  }, [sendingCampaigns])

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



  const [selectedSendingCampaignId, setSelectedSendingCampaignId] = useState<string | null>(null)
  const selectedSendingCampaign = sendingCampaigns.find((item) => item.id === selectedSendingCampaignId) ?? null
  const recentSendingCampaigns = useMemo(() => [...sendingCampaigns].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)).slice(0, 5), [sendingCampaigns])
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
  const teamRoleNameById = useMemo(() => new Map(teamRoles.map((role) => [role.id, role.nom])), [teamRoles])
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
              { label: 'Envois en échec', value: sendingCampaignStats.failed, warning: sendingCampaignStats.failed > 0 },
              { label: 'Messages en attente', value: sendingCampaignStats.pending, warning: sendingCampaignStats.pending > 0 },
              { label: 'Tâches en retard', value: moduleStats.tasks.late, warning: moduleStats.tasks.late > 0 },
            ].map((item) => <div className="kpi-alert-row" key={item.label}><span className={item.warning ? 'warning' : 'ok'}/><span>{item.label}</span><strong><AnimatedDashboardValue value={item.value}/></strong></div>)}
            <div className="kpi-alert-foot">{!sendingCampaignsLoaded ? 'Chargement des alertes de campagne…' : sendingCampaignStats.failed > 0 ? 'Des envois ont échoué : consultez le suivi des campagnes pour identifier les causes.' : sendingCampaignStats.pending > 0 ? 'Des messages sont encore en attente de traitement.' : 'Aucun échec ou message en attente signalé dans les campagnes.'}</div>
          </article>
          <article className="kpi-main-panel kpi-recent-panel" role="button" tabIndex={0} aria-label="Ouvrir les campagnes récentes" style={{ cursor: 'pointer' }} onClick={() => onNavigate('campagnes')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNavigate('campagnes') } }}>
            <div className="kpi-panel-title"><div><strong>Dernières campagnes</strong><span>Dernières opérations Email, WhatsApp et SMS</span></div><Clock/></div>
            {recentSendingCampaigns.slice(0,4).map((item) => <div className="kpi-recent-row" key={item.id}><div><strong>{item.name}</strong><span>{item.channel.toUpperCase()} · {formatDate(item.updated_at)}</span></div><span className="status-pill">{item.sent}/{item.total} envoyés</span></div>)}
            {sendingCampaignsLoaded && recentSendingCampaigns.length === 0 && <p className="kpi-no-data">Aucune opération d’envoi enregistrée.</p>}
            {!sendingCampaignsLoaded && <p className="kpi-no-data">Chargement des campagnes…</p>}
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
      </section> : <>
        <section className="dashboard-member-overview">
          <div className="dashboard-member-card"><span>Mes opérations d’envoi</span><strong><AnimatedDashboardValue value={sendingCampaignStats.campaigns}/></strong><small>Email, WhatsApp et SMS</small></div>
          <div className="dashboard-member-card"><span>Messages envoyés</span><strong><AnimatedDashboardValue value={sendingCampaignStats.sent}/></strong><small>Statuts réels enregistrés</small></div>
          <div className="dashboard-member-card"><span>En attente</span><strong><AnimatedDashboardValue value={sendingCampaignStats.pending}/></strong><small>Messages à traiter</small></div>
          <div className="dashboard-member-card"><span>Échecs</span><strong><AnimatedDashboardValue value={sendingCampaignStats.failed}/></strong><small>Messages non envoyés</small></div>
        </section>
        <section className="workspace-panel dashboard-member-social-top">
          <div className="workspace-panel-header"><h2><Trophy size={18}/> Top 3 de mes Pages Facebook</h2><span>Engagement · 30 derniers jours</span></div>
          {!topSocialPagesLoaded ? <div className="workspace-empty"><Trophy aria-hidden="true"/><p>Chargement des performances Meta…</p></div> :
            topSocialPages.length === 0 ? <div className="workspace-empty"><Trophy aria-hidden="true"/><p>Aucune statistique de Page disponible.</p><span>Connectez une Page Facebook et vérifiez que Meta retourne ses statistiques.</span></div> :
            <ol className="dashboard-social-ranking">
              {topSocialPages.map((page,index) => <li key={page.connectionId}>
                <span className="dashboard-social-rank">{index+1}</span>
                <div className="dashboard-social-page"><strong>{page.pageName}</strong><small>{page.reach === null ? 'Portée indisponible' : new Intl.NumberFormat('fr-FR').format(page.reach)+' personnes touchées'}</small></div>
                <div className="dashboard-social-metric"><strong>{page.engagements === null ? '—' : new Intl.NumberFormat('fr-FR').format(page.engagements)}</strong><small>Interactions</small></div>
                <div className="dashboard-social-metric"><strong>{page.engagementRate === null ? '—' : page.engagementRate.toLocaleString('fr-FR')+'%'}</strong><small>Taux d’engagement</small></div>
              </li>)}
            </ol>}
        </section>
        <section className="dashboard-member-overview dashboard-member-activity">
          <div className="dashboard-member-card"><span>Mes contacts</span><strong><AnimatedDashboardValue value={stats.contacts}/></strong><small>{stats.listes} liste(s) personnelle(s)</small></div>
          <div className="dashboard-member-card"><span>Tâches terminées</span><strong><AnimatedDashboardValue value={memberTaskStats.done}/></strong><small>{memberTasksLoaded ? 'Tâches qui me sont affectées' : 'Chargement…'}</small></div>
          <div className="dashboard-member-card"><span>Tâches ouvertes</span><strong><AnimatedDashboardValue value={memberTaskStats.open}/></strong><small>{memberTaskStats.late} en retard</small></div>
          <div className="dashboard-member-card"><span>Progression des tâches</span><strong>{memberTasksLoaded && memberTaskStats.total ? Math.round(memberTaskStats.done / memberTaskStats.total * 100) : 0}%</strong><small>{memberTaskStats.done} / {memberTaskStats.total} terminées</small></div>
        </section>
        <section className="workspace-panel dashboard-member-activity-panel">
          <div className="workspace-panel-header"><h2><Activity size={18}/> Activité de mes campagnes</h2><span>7 derniers jours · opérations créées</span></div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(7,minmax(0,1fr))',gap:12,alignItems:'end',minHeight:150,padding:'12px 4px'}}>
            {campaignActivityByDay.map(day => {
              const maximum = Math.max(1, ...campaignActivityByDay.map(item => item.count))
              return <div key={day.key} style={{display:'grid',gridTemplateRows:'110px auto auto',gap:6,textAlign:'center',minWidth:0}}>
                <div style={{height:110,display:'flex',alignItems:'end',justifyContent:'center',background:'rgba(148,163,184,.08)',borderRadius:8,overflow:'hidden'}}>
                  <div title={day.count + ' opération(s)'} style={{width:'62%',height:Math.max(day.count ? 8 : 2, day.count / maximum * 100) + '%',background:'linear-gradient(180deg,#fb923c,#ea580c)',borderRadius:'6px 6px 0 0'}}/>
                </div>
                <strong style={{fontSize:13}}>{day.count}</strong><small style={{color:'var(--muted-foreground,#94a3b8)',textTransform:'capitalize'}}>{day.label}</small>
              </div>
            })}
          </div>
        </section>
        <section className="workspace-panel dashboard-member-alerts">
          <div className="workspace-panel-header"><h2><AlertCircle size={18}/> Points à surveiller</h2><span>État actuel de mon espace</span></div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>
            {memberTaskStats.late > 0 ? <button type="button" onClick={() => onNavigate('tasks')} style={{textAlign:'left',border:'1px solid rgba(239,68,68,.35)',background:'rgba(239,68,68,.08)',color:'inherit',borderRadius:10,padding:14,cursor:'pointer'}}>
              <strong style={{display:'block',marginBottom:5}}>{memberTaskStats.late} tâche(s) en retard</strong><small>Consultez vos échéances et mettez à jour leur statut.</small>
            </button> : <div style={{border:'1px solid rgba(34,197,94,.25)',background:'rgba(34,197,94,.06)',borderRadius:10,padding:14}}>
              <strong style={{display:'block',marginBottom:5}}>Aucun retard de tâche</strong><small>Vos tâches affectées ne présentent pas de retard.</small>
            </div>}
            {sendingCampaignStats.failed > 0 ? <button type="button" onClick={() => onNavigate('campagnes')} style={{textAlign:'left',border:'1px solid rgba(239,68,68,.35)',background:'rgba(239,68,68,.08)',color:'inherit',borderRadius:10,padding:14,cursor:'pointer'}}>
              <strong style={{display:'block',marginBottom:5}}>{new Intl.NumberFormat('fr-FR').format(sendingCampaignStats.failed)} message(s) en échec</strong><small>Ouvrez Campagnes pour consulter les opérations concernées.</small>
            </button> : <div style={{border:'1px solid rgba(34,197,94,.25)',background:'rgba(34,197,94,.06)',borderRadius:10,padding:14}}>
              <strong style={{display:'block',marginBottom:5}}>Aucun échec enregistré</strong><small>Aucun message en échec dans les opérations chargées.</small>
            </div>}
            {topSocialPagesLoaded && topSocialPages.length === 0 ? <button type="button" onClick={() => onNavigate('social-media')} style={{textAlign:'left',border:'1px solid rgba(234,88,12,.3)',background:'rgba(234,88,12,.07)',color:'inherit',borderRadius:10,padding:14,cursor:'pointer'}}>
              <strong style={{display:'block',marginBottom:5}}>Statistiques Meta indisponibles</strong><small>Vérifiez vos comptes et les autorisations des Pages Facebook.</small>
            </button> : <div style={{border:'1px solid rgba(148,163,184,.22)',background:'rgba(148,163,184,.05)',borderRadius:10,padding:14}}>
              <strong style={{display:'block',marginBottom:5}}>Suivi Social Media</strong><small>{topSocialPagesLoaded ? 'Les statistiques des Pages sont chargées.' : 'Chargement des statistiques Meta…'}</small>
            </div>}
          </div>
        </section>
        <section className="workspace-panel dashboard-member-channel-summary">
          <div className="workspace-panel-header"><h2>Mes campagnes par canal</h2><span>{sendingCampaignStats.campaigns} opérations</span></div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:12}}>
            {[
              {label:'Email',count:sendingCampaignStats.email,icon:'✉'},
              {label:'WhatsApp',count:sendingCampaignStats.whatsapp,icon:'◉'},
              {label:'SMS',count:sendingCampaignStats.sms,icon:'▣'},
            ].map(channel => <div key={channel.label} style={{border:'1px solid var(--border,rgba(148,163,184,.22))',borderRadius:10,padding:14,display:'flex',alignItems:'center',justifyContent:'space-between',gap:10}}>
              <span style={{display:'flex',alignItems:'center',gap:9}}><span aria-hidden="true">{channel.icon}</span><strong>{channel.label}</strong></span>
              <strong style={{fontSize:22}}>{new Intl.NumberFormat('fr-FR').format(channel.count)}</strong>
            </div>)}
          </div>
          <small style={{display:'block',marginTop:10,color:'var(--muted-foreground,#94a3b8)'}}>Comptage des opérations visibles pour votre compte, selon vos autorisations.</small>
        </section>
        <section className="workspace-panel dashboard-member-shortcuts">
          <div className="workspace-panel-header"><h2>Accès rapides</h2><span>Mes outils marketing</span></div>
          <div style={{display:'flex',flexWrap:'wrap',gap:10}}>
            {[
              {label:'Ajouter des contacts',view:'listes'},
              {label:'Préparer un fichier',view:'prospection'},
              {label:'Créer un envoi Email',view:'email'},
              {label:'Envoyer WhatsApp',view:'whatsapp'},
              {label:'Envoyer SMS',view:'sms'},
              {label:'Réseaux sociaux',view:'social-media'},
              {label:'Mes tâches',view:'tasks'},
            ].map(item => <button key={item.view} type="button" onClick={() => onNavigate(item.view)} style={{border:'1px solid rgba(234,88,12,.35)',background:'rgba(234,88,12,.08)',color:'inherit',borderRadius:10,padding:'10px 14px',fontWeight:600,cursor:'pointer'}}>{item.label}</button>)}
          </div>
        </section>
      </>}

      <div className="workspace-panels">
        <div className="workspace-panel">
          <div className="workspace-panel-header"><h2>Campagnes récentes</h2><span>{sendingCampaignStats.campaigns} opérations</span></div>
          {!sendingCampaignsLoaded ? (
            <div className="workspace-empty"><BarChart3 aria-hidden="true"/><p>Chargement des campagnes…</p></div>
          ) : recentSendingCampaigns.length === 0 ? (
            <div className="workspace-empty"><BarChart3 aria-hidden="true"/><p>Aucune campagne d’envoi pour le moment.</p><span>Les campagnes Email, WhatsApp et SMS apparaîtront ici après leur création.</span></div>
          ) : (
            <ul className="campagne-list">
              {recentSendingCampaigns.map((item) => (
                <li key={item.id}>
                  <button type="button" className="campagne-list-item" onClick={() => setSelectedSendingCampaignId(item.id)}>
                    <div><strong>{item.name}</strong><span>{item.channel.toUpperCase()} · {item.sent} envoyé(s) · {item.failed} échec(s)</span></div>
                    <span className="status-pill">{item.pending > 0 ? `${item.pending} en attente` : item.failed > 0 ? 'Avec erreurs' : 'Traité'}</span>
                    <span className="campagne-list-date"><CalendarDays aria-hidden="true"/> {formatDate(item.updated_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="workspace-panel">
          <div className="workspace-panel-header">
            <h2>Détail de la campagne</h2>
            {selectedSendingCampaign && <button type="button" className="workspace-icon-button" onClick={() => setSelectedSendingCampaignId(null)} aria-label="Fermer le détail"><X aria-hidden="true"/></button>}
          </div>
          {!selectedSendingCampaign ? (
            <div className="workspace-empty"><MessageCircle aria-hidden="true"/><p>Sélectionnez une campagne.</p><span>Consultez le canal, les volumes envoyés, les messages en attente et les échecs.</span></div>
          ) : (
            <div className="campagne-detail">
              <div className="campagne-detail-head"><h3>{selectedSendingCampaign.name}</h3><span className="status-pill">{selectedSendingCampaign.status}</span></div>
              <dl className="campagne-detail-grid">
                <div><dt>Canal</dt><dd>{selectedSendingCampaign.channel.toUpperCase()}</dd></div>
                <div><dt>Total destinataires</dt><dd>{selectedSendingCampaign.total}</dd></div>
                <div><dt>Envoyés</dt><dd>{selectedSendingCampaign.sent}</dd></div>
                <div><dt>En attente</dt><dd>{selectedSendingCampaign.pending}</dd></div>
                <div><dt>Échecs</dt><dd>{selectedSendingCampaign.failed}</dd></div>
                <div><dt>Dernière activité</dt><dd>{formatDate(selectedSendingCampaign.updated_at)}</dd></div>
              </dl>
              <div className="campagne-comments"><h4>Progression</h4><div className="kpi-bars"><div className="kpi-bar-row"><span>Traitement</span><div><i className="green" style={{width: `${selectedSendingCampaign.total ? Math.min(100, Math.round((selectedSendingCampaign.sent + selectedSendingCampaign.failed) / selectedSendingCampaign.total * 100)) : 0}%`}}/></div><strong>{selectedSendingCampaign.total ? Math.min(100, Math.round((selectedSendingCampaign.sent + selectedSendingCampaign.failed) / selectedSendingCampaign.total * 100)) : 0}%</strong></div></div></div>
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