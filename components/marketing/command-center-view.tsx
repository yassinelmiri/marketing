'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, AlertCircle, CheckCircle2, Clock3, Mail, MessageCircle, RefreshCw, Search, ShieldCheck, Timer, ListTodo } from 'lucide-react'

type ActivityLog = {
  id: number
  user_id: number | null
  user_name?: string
  action: string
  description: string
  entity_type: string | null
  entity_id: string | null
  created_at: string
}
type EmailCampaign = { id: number; subject: string; status: string; created_at: string; sent_count: number; failed_count: number }
type WhatsappCampaign = { id: number; name: string; status: string; updated_at: string; total_recipients: number }
type Snapshot = {
  logs: ActivityLog[]
  operations: {
    activeTasks: number
    inProgressTasks: number
    waitingTasks: number
    emailCampaigns: EmailCampaign[]
    whatsappCampaigns: WhatsappCampaign[]
    activeWhatsapp: number
  }
}

const ACTION_LABELS: Record<string, string> = {
  page_view: 'Navigation',
  logout: 'Déconnexion',
  campaign_created: 'Campagne créée',
  campaign_updated: 'Campagne modifiée',
  campaign_deleted: 'Campagne supprimée',
  campaign_members_updated: 'Équipe affectée',
  campaign_lists_updated: 'Listes associées',
  campaign_comment_added: 'Commentaire ajouté',
  task_created: 'Tâche créée',
  task_updated: 'Tâche modifiée',
  task_completed: 'Tâche terminée',
  task_deleted: 'Tâche supprimée',
}
const dateLabel = (value: string) => new Date(value).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

export function CommandCenterView() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/command-center', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Chargement impossible.')
      setSnapshot(data as Snapshot)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Erreur inconnue.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const logs = useMemo(() => {
    const rows = snapshot?.logs ?? []
    const term = query.trim().toLocaleLowerCase('fr')
    return rows.filter((row) => {
      const matchesText = !term || [row.description, row.action, row.entity_type, row.entity_id]
        .some((value) => String(value ?? '').toLocaleLowerCase('fr').includes(term))
      const matchesFilter = filter === 'all' || (filter === 'campaign' ? row.action.startsWith('campaign_') : filter === 'task' ? row.action.startsWith('task_') : row.action === filter)
      return matchesText && matchesFilter
    })
  }, [snapshot, query, filter])

  const operations = snapshot?.operations
  const runningEmails = operations?.emailCampaigns.filter((item) => ['pending', 'scheduled', 'sending'].includes(item.status)) ?? []

  return (
    <section className="workspace-section command-center-page">
      <header className="command-center-heading">
        <div>
          <span className="command-center-eyebrow"><ShieldCheck size={14} /> PILOTAGE ADMINISTRATEUR</span>
          <h2>Centre de commandes</h2>
          <p>Surveillez les opérations en cours et consultez les actions réalisées dans votre espace.</p>
        </div>
        <button type="button" className="workspace-secondary" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'command-center-spin' : ''} /> Actualiser
        </button>
      </header>

      {error && <div className="workspace-note command-center-error"><AlertCircle size={17} />{error}</div>}

      <div className="command-center-stats">
        <article><span className="command-center-stat-icon"><ListTodo size={18} /></span><div><strong>{operations?.activeTasks ?? '—'}</strong><small>Tâches non terminées</small><span>{operations?.inProgressTasks ?? 0} en cours · {operations?.waitingTasks ?? 0} en attente</span></div></article>
        <article><span className="command-center-stat-icon is-blue"><Mail size={18} /></span><div><strong>{runningEmails.length}</strong><small>Campagnes e-mail actives</small><span>Sur les 30 dernières campagnes</span></div></article>
        <article><span className="command-center-stat-icon is-green"><MessageCircle size={18} /></span><div><strong>{operations?.activeWhatsapp ?? '—'}</strong><small>Campagnes WhatsApp actives</small><span>{operations?.whatsappCampaigns.length ?? 0} actives ou en pause</span></div></article>
        <article><span className="command-center-stat-icon is-violet"><Activity size={18} /></span><div><strong>{snapshot?.logs.length ?? '—'}</strong><small>Actions enregistrées</small><span>100 événements récents maximum</span></div></article>
      </div>

      <div className="command-center-grid">
        <section className="workspace-panel command-center-panel">
          <div className="workspace-panel-header"><h3><Timer size={18} /> Opérations e-mail</h3><span>{runningEmails.length} en attente / en cours</span></div>
          {loading && !snapshot ? <p className="workspace-note">Chargement…</p> : runningEmails.length ? (
            <div className="command-center-operation-list">{runningEmails.map((item) => <div className="command-center-operation" key={item.id}><span className="command-center-pulse" /><div><strong>{item.subject}</strong><small>Créée le {dateLabel(item.created_at)}</small></div><span className="command-center-status">{item.status === 'scheduled' ? 'Planifiée' : item.status === 'pending' ? 'En attente' : 'En cours'}</span></div>)}</div>
          ) : <p className="command-center-empty"><CheckCircle2 size={17} /> Aucune campagne e-mail en cours selon les statuts enregistrés.</p>}
        </section>
        <section className="workspace-panel command-center-panel">
          <div className="workspace-panel-header"><h3><MessageCircle size={18} /> Opérations WhatsApp</h3><span>{operations?.whatsappCampaigns.length ?? 0} campagne(s)</span></div>
          {operations?.whatsappCampaigns.length ? <div className="command-center-operation-list">{operations.whatsappCampaigns.map((item) => <div className="command-center-operation" key={item.id}><span className={item.status === 'in_progress' ? 'command-center-pulse' : 'command-center-pause'} /><div><strong>{item.name}</strong><small>{item.total_recipients} destinataire(s) · {dateLabel(item.updated_at)}</small></div><span className="command-center-status">{item.status === 'paused' ? 'En pause' : 'En cours'}</span></div>)}</div> : <p className="command-center-empty"><CheckCircle2 size={17} /> Aucune campagne WhatsApp active ou en pause.</p>}
        </section>
      </div>

      <section className="workspace-panel command-center-history">
        <div className="workspace-panel-header"><div><h3><Clock3 size={18} /> Historique des actions</h3><span>{logs.length} événement(s) affiché(s)</span></div></div>
        <div className="command-center-toolbar">
          <label><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une action…" /></label>
          <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filtrer les actions">
            <option value="all">Toutes les actions</option>
            <option value="campaign">Campagnes</option>
            <option value="task">Tâches</option>
            <option value="page_view">Navigation</option>
            <option value="logout">Déconnexions</option>
          </select>
        </div>
        {loading && !snapshot ? <p className="workspace-note">Chargement de l’historique…</p> : logs.length ? (
          <div className="command-center-log-list">{logs.map((item) => <article className="command-center-log" key={item.id}><span className="command-center-log-icon"><Activity size={16} /></span><div><strong>{ACTION_LABELS[item.action] ?? item.action}</strong><p>{item.description}</p><small>{dateLabel(item.created_at)} · {item.user_name ?? 'Utilisateur'}{item.entity_type ? ' · ' + item.entity_type + (item.entity_id ? ' #' + item.entity_id : '') : ''}</small></div></article>)}</div>
        ) : <p className="command-center-empty">Aucune action ne correspond à votre recherche.</p>}
      </section>
    </section>
  )
}
