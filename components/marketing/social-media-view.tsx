'use client'

import { useEffect, useMemo, useState } from 'react'
import './social-media-view.css'
import {
  CalendarDays,
  Plus,
  AlertTriangle,
  Share2,
  BarChart3,
  Send,
  X,
  Music2,
  Pencil,
  Trash2,
  Eye,
  TrendingUp,
  TrendingDown,
  Minus,
  Search,
  Filter,
  FolderKanban,
  Users,
  ClipboardList,
} from 'lucide-react'

type Member = { id: number; prenom: string; nom: string; email: string }
type Platform = { id: number; platform: string; account_name: string; account_url: string }
type Project = {
  id: number
  name: string
  description: string
  platforms: Platform[]
  members: Member[]
}
type Issue = {
  id: number
  project_id: number
  reported_by: number
  title: string
  description: string
  status: string
  prenom: string
  nom: string
  project_name: string
  created_at: string
}
type Report = {
  id: number
  project_id: number | null
  user_id: number
  report_date: string
  completed_text: string
  incomplete_text: string
  difficulties: string
  post_views: number
  post_shares: number
  followers: number
  visitors: number
  prenom: string
  nom: string
  project_name: string | null
}
type MetricKey = 'post_views' | 'post_shares' | 'followers' | 'visitors'
type DailyMetricPoint = { date: string } & Record<MetricKey, number>
type AgendaTask = {
  id: number
  project_id: number
  user_id: number
  task_date: string
  title: string
  description: string
  content_type: string
  status: string
  prenom?: string
  nom?: string
  project_name?: string
}
type Payload = {
  projects: Project[]
  members: Member[]
  tasks: AgendaTask[]
  issues: Issue[]
  reports: Report[]
  evaluations: any[]
}

const platformNames: Record<string, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  x: 'X',
}
const platformIcons: Record<string, any> = {
  facebook: Share2,
  instagram: Share2,
  tiktok: Music2,
  linkedin: Share2,
  x: Share2,
}

const today = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' })

const weekStart = (date: string) => {
  const d = new Date(date + 'T12:00:00')
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  return d.toLocaleDateString('en-CA')
}
const addDays = (date: string, n: number) => {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('en-CA')
}
const dateLabel = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })
const shortDate = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
  })
const dateKey = (value: string | null | undefined) => (value ? String(value).slice(0, 10) : '')

export function SocialMediaView({ userId, isAdmin }: { userId: number; isAdmin: boolean }) {
  // ------------ state ------------
  const [data, setData] = useState<Payload>({
    projects: [],
    members: [],
    tasks: [],
    issues: [],
    reports: [],
    evaluations: [],
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const [selectedProject, setSelectedProject] = useState<number | null>(null)
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null)
  const [selectedDate, setSelectedDate] = useState(today())

  const [projectName, setProjectName] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [memberIds, setMemberIds] = useState<number[]>([])
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['facebook', 'instagram'])
  const [platformDetails, setPlatformDetails] = useState<
    Record<string, { account_name: string; account_url: string }>
  >({})
  const [editingProject, setEditingProject] = useState(false)
  const [projectPopupOpen, setProjectPopupOpen] = useState(false)

  const [reportDone, setReportDone] = useState('')
  const [reportMissed, setReportMissed] = useState('')
  const [reportDifficulty, setReportDifficulty] = useState('')
  const [reportMetrics, setReportMetrics] = useState({
    post_views: '0',
    post_shares: '0',
    followers: '0',
    visitors: '0',
  })
  const [issueTitle, setIssueTitle] = useState('')
  const [issueDescription, setIssueDescription] = useState('')
  const [evaluationAnswers, setEvaluationAnswers] = useState({
    objectifs: '',
    points_forts: '',
    amelioration: '',
  })
  const [evaluationPeriod, setEvaluationPeriod] = useState<'weekly' | 'monthly'>('weekly')

  const [tab, setTab] = useState<'agenda' | 'reports' | 'issues' | 'evaluation' | 'stats'>('agenda')
  const [activePopup, setActivePopup] = useState<'reports' | 'issues' | 'evaluation' | null>(null)
  const [editingRecord, setEditingRecord] = useState<{
    type: 'report' | 'issue' | 'evaluation'
    id: number
  } | null>(null)

  const [selectedAgendaTask, setSelectedAgendaTask] = useState<AgendaTask | null>(null)
  const [selectedAgendaCategory, setSelectedAgendaCategory] = useState<
    'reports' | 'issues' | 'evaluations' | null
  >(null)
  const [memberSearch, setMemberSearch] = useState('')
  const [statsMetric, setStatsMetric] = useState<MetricKey>('post_views')
  const [agendaMemberFilter, setAgendaMemberFilter] = useState<number | 'all'>('all')

  // ------------ helpers / derived ------------
  const start = weekStart(selectedDate)
  const end = addDays(start, 6)
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(start, index)),
    [start]
  )

  // Projets visibles selon le rôle
  const visibleProjects = useMemo(() => {
    if (isAdmin) {
      return selectedMemberId === null
        ? data.projects
        : data.projects.filter((p) =>
            p.members.some((m) => String(m.id) === String(selectedMemberId))
          )
    }
    return data.projects.filter((p) => p.members.some((m) => Number(m.id) === userId))
  }, [data.projects, isAdmin, selectedMemberId, userId])

  const project = useMemo(() => {
    if (selectedProject === null) return null
    return visibleProjects.find((p) => Number(p.id) === selectedProject) ?? null
  }, [visibleProjects, selectedProject])

  const projectId = project ? Number(project.id) : null

  // ------------ Data scoping ------------
  // Admin voit TOUT (avec filtres), Membre voit UNIQUEMENT ses données
  const scopedReports = useMemo(() => {
    if (isAdmin) {
      return data.reports.filter((r) => {
        if (selectedMemberId !== null && Number(r.user_id) !== selectedMemberId) return false
        if (projectId !== null) {
          return r.project_id === null || Number(r.project_id) === projectId
        }
        return true
      })
    }
    return data.reports.filter(
      (r) =>
        Number(r.user_id) === userId &&
        (projectId === null || r.project_id === null || Number(r.project_id) === projectId)
    )
  }, [data.reports, isAdmin, selectedMemberId, projectId, userId])

  const scopedIssues = useMemo(() => {
    if (isAdmin) {
      return data.issues.filter((i) => {
        if (selectedMemberId !== null && Number(i.reported_by) !== selectedMemberId) return false
        if (projectId !== null) return Number(i.project_id) === projectId
        return true
      })
    }
    return data.issues.filter(
      (i) =>
        Number(i.reported_by) === userId &&
        (projectId === null || Number(i.project_id) === projectId)
    )
  }, [data.issues, isAdmin, selectedMemberId, projectId, userId])

  const scopedEvaluations = useMemo(() => {
    if (isAdmin) {
      return data.evaluations.filter((e: any) => {
        if (selectedMemberId !== null && Number(e.user_id) !== selectedMemberId) return false
        if (projectId !== null) return Number(e.project_id) === projectId
        return true
      })
    }
    return data.evaluations.filter(
      (e: any) =>
        Number(e.user_id) === userId &&
        (projectId === null || Number(e.project_id) === projectId)
    )
  }, [data.evaluations, isAdmin, selectedMemberId, projectId, userId])

  const scopedTasks = useMemo(() => {
    if (isAdmin) {
      return data.tasks.filter((t) => {
        if (agendaMemberFilter !== 'all' && Number(t.user_id) !== agendaMemberFilter) return false
        if (projectId !== null) return Number(t.project_id) === projectId
        return true
      })
    }
    return data.tasks.filter(
      (t) =>
        Number(t.user_id) === userId &&
        (projectId === null || Number(t.project_id) === projectId)
    )
  }, [data.tasks, isAdmin, agendaMemberFilter, projectId, userId])

  const unassignedEvaluations = useMemo(
    () =>
      data.evaluations.filter(
        (e: any) =>
          e.project_id == null &&
          (!isAdmin || Number(e.user_id) === userId) &&
          (isAdmin
            ? true
            : (project?.members ?? []).some((m) => Number(m.id) === Number(e.user_id)))
      ),
    [data.evaluations, isAdmin, project, userId]
  )

  // ------------ Day views ------------
  const dayReports = useMemo(
    () => scopedReports.filter((r) => dateKey(r.report_date) === selectedDate),
    [scopedReports, selectedDate]
  )
  const dayIssues = useMemo(
    () => scopedIssues.filter((i) => dateKey(i.created_at) === selectedDate),
    [scopedIssues, selectedDate]
  )
  const dayEvaluations = useMemo(
    () => scopedEvaluations.filter((e: any) => dateKey(e.submitted_at) === selectedDate),
    [scopedEvaluations, selectedDate]
  )
  const dayTasks = useMemo(
    () => scopedTasks.filter((t) => dateKey(t.task_date) === selectedDate),
    [scopedTasks, selectedDate]
  )

  // ------------ Stats ------------
  const metricSeries = [
    { key: 'post_views', label: 'Vues' },
    { key: 'post_shares', label: 'Partages' },
    { key: 'followers', label: 'Abonnés' },
    { key: 'visitors', label: 'Visiteurs' },
  ] as const

  const dailyMetricPoints: DailyMetricPoint[] = useMemo(() => {
    return [...new Set(scopedReports.map((r) => dateKey(r.report_date)))]
      .filter(Boolean)
      .sort()
      .map((date): DailyMetricPoint => {
        const rows = scopedReports.filter((r) => dateKey(r.report_date) === date)
        return {
          date,
          post_views: rows.reduce((sum, r) => sum + Number(r.post_views || 0), 0),
          post_shares: rows.reduce((sum, r) => sum + Number(r.post_shares || 0), 0),
          followers: rows.reduce((sum, r) => sum + Number(r.followers || 0), 0),
          visitors: rows.reduce((sum, r) => sum + Number(r.visitors || 0), 0),
        }
      })
  }, [scopedReports])

  const metricMax = (key: MetricKey) =>
    Math.max(1, ...dailyMetricPoints.map((p) => Number(p[key] || 0)))
  const metricTrend = (key: MetricKey) => {
    if (dailyMetricPoints.length < 2) return 0
    const prev = Number(dailyMetricPoints[dailyMetricPoints.length - 2][key] || 0)
    const cur = Number(dailyMetricPoints[dailyMetricPoints.length - 1][key] || 0)
    return cur - prev
  }
  const metricTotal = (key: MetricKey) =>
    dailyMetricPoints.reduce((s, p) => s + Number(p[key] || 0), 0)
  const trendClass = (v: number) => (v > 0 ? 'trend-up' : v < 0 ? 'trend-down' : 'trend-flat')
  const trendIcon = (v: number) =>
    v > 0 ? <TrendingUp size={13} /> : v < 0 ? <TrendingDown size={13} /> : <Minus size={13} />

  // ------------ Compteurs par projet (admin dashboard) ------------
  const projectCounters = useMemo(() => {
    const map = new Map<
      number,
      { members: number; openIssues: number; todayReports: number; reports: number }
    >()
    for (const p of data.projects) {
      const pid = Number(p.id)
      map.set(pid, {
        members: p.members.length,
        openIssues: data.issues.filter(
          (i) => Number(i.project_id) === pid && i.status !== 'resolved'
        ).length,
        todayReports: data.reports.filter(
          (r) => Number(r.project_id) === pid && dateKey(r.report_date) === today()
        ).length,
        reports: data.reports.filter((r) => Number(r.project_id) === pid).length,
      })
    }
    return map
  }, [data.projects, data.issues, data.reports])

  // ------------ Effects ------------
  async function load() {
    setLoading(true)
    setError('')
    try {
      const r = await fetch('/api/social-media?from=' + start + '&to=' + end, {
        cache: 'no-store',
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Chargement impossible.')
      setData(d)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [userId, start, end])

  useEffect(() => {
    if (editingRecord?.type === 'report') return
    if (!project) return
    const ownReport = data.reports.find(
      (r) =>
        Number(r.user_id) === userId &&
        Number(r.project_id) === Number(project.id) &&
        dateKey(r.report_date) === selectedDate
    )
    if (ownReport) {
      setReportDone(ownReport.completed_text || '')
      setReportMissed(ownReport.incomplete_text || '')
      setReportDifficulty(ownReport.difficulties || '')
      setReportMetrics({
        post_views: String(ownReport.post_views || 0),
        post_shares: String(ownReport.post_shares || 0),
        followers: String(ownReport.followers || 0),
        visitors: String(ownReport.visitors || 0),
      })
    } else {
      setReportDone('')
      setReportMissed('')
      setReportDifficulty('')
      setReportMetrics({ post_views: '0', post_shares: '0', followers: '0', visitors: '0' })
    }
  }, [project, selectedDate, data.reports, userId, editingRecord])

  // ------------ API helpers ------------
  async function post(body: Record<string, unknown>) {
    setSaving(true)
    setError('')
    try {
      const r = await fetch('/api/social-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Enregistrement impossible.')
      await load()
      return d
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur.')
      return null
    } finally {
      setSaving(false)
    }
  }
  async function patch(body: Record<string, unknown>) {
    setSaving(true)
    setError('')
    try {
      const r = await fetch('/api/social-media', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Modification impossible.')
      await load()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur.')
      return false
    } finally {
      setSaving(false)
    }
  }
  async function removeRecord(type: 'report' | 'issue' | 'evaluation', id: number) {
    const label =
      type === 'report' ? 'ce rapport' : type === 'issue' ? 'ce problème' : 'cette évaluation'
    if (!window.confirm('Voulez-vous vraiment supprimer ' + label + ' ?')) return
    setSaving(true)
    setError('')
    try {
      const r = await fetch('/api/social-media', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_' + type, id }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Suppression impossible.')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de suppression.')
    } finally {
      setSaving(false)
    }
  }

  // ------------ Editing helpers ------------
  function editReport(r: Report) {
    if (r.project_id !== null) setSelectedProject(Number(r.project_id))
    setEditingRecord({ type: 'report', id: r.id })
    setSelectedDate(dateKey(r.report_date))
    setReportDone(r.completed_text || '')
    setReportMissed(r.incomplete_text || '')
    setReportDifficulty(r.difficulties || '')
    setReportMetrics({
      post_views: String(r.post_views || 0),
      post_shares: String(r.post_shares || 0),
      followers: String(r.followers || 0),
      visitors: String(r.visitors || 0),
    })
    setActivePopup('reports')
  }
  function editIssue(i: Issue) {
    setSelectedProject(Number(i.project_id))
    setEditingRecord({ type: 'issue', id: i.id })
    setIssueTitle(i.title)
    setIssueDescription(i.description)
    setActivePopup('issues')
  }
  function editEvaluation(e: any) {
    if (e.project_id != null) setSelectedProject(Number(e.project_id))
    setSelectedDate(dateKey(e.period_start))
    let answers = e.answers ?? {}
    if (typeof answers === 'string') {
      try {
        answers = JSON.parse(answers)
      } catch {
        answers = {}
      }
    }
    setEditingRecord({ type: 'evaluation', id: Number(e.id) })
    setEvaluationPeriod(e.period_type === 'monthly' ? 'monthly' : 'weekly')
    setEvaluationAnswers({
      objectifs: String(answers.objectifs ?? ''),
      points_forts: String(answers.points_forts ?? ''),
      amelioration: String(answers.amelioration ?? ''),
    })
    setActivePopup('evaluation')
  }

  async function createProject() {
    if (!projectName.trim()) return
    const result = await post({
      action: 'create_project',
      name: projectName,
      description: projectDescription,
      member_ids: memberIds,
      platforms: selectedPlatforms.map((platform) => ({
        platform,
        ...(platformDetails[platform] ?? { account_name: '', account_url: '' }),
      })),
    })
    if (result) {
      setProjectName('')
      setProjectDescription('')
      setMemberIds([])
      setPlatformDetails({})
      setProjectPopupOpen(false)
      setSelectedProject(Number(result.project.id))
    }
  }
  async function startEditProject() {
    if (!project) return
    setProjectName(project.name)
    setProjectDescription(project.description || '')
    setMemberIds(project.members.map((m) => Number(m.id)))
    setSelectedPlatforms(project.platforms.map((p) => p.platform))
    setPlatformDetails(
      Object.fromEntries(
        project.platforms.map((p) => [
          p.platform,
          { account_name: p.account_name || '', account_url: p.account_url || '' },
        ])
      )
    )
    setEditingProject(true)
    setProjectPopupOpen(true)
  }
  async function saveProject() {
    if (!project || !projectName.trim()) return
    setSaving(true)
    setError('')
    try {
      const r = await fetch('/api/social-media', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_project',
          project_id: project.id,
          name: projectName,
          description: projectDescription,
          platforms: selectedPlatforms.map((platform) => ({
            platform,
            ...(platformDetails[platform] ?? { account_name: '', account_url: '' }),
          })),
          ...(isAdmin ? { member_ids: memberIds } : {}),
        }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Modification impossible.')
      setEditingProject(false)
      setProjectPopupOpen(false)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de modification.')
    } finally {
      setSaving(false)
    }
  }

  async function submitReport() {
    if (!project) return
    const body = {
      ...(editingRecord?.type === 'report'
        ? { action: 'update_report', id: editingRecord.id }
        : { action: 'daily_report', project_id: project.id, report_date: selectedDate }),
      completed_text: reportDone,
      incomplete_text: reportMissed,
      difficulties: reportDifficulty,
      ...Object.fromEntries(
        Object.entries(reportMetrics).map(([k, v]) => [k, Math.max(0, Number(v) || 0)])
      ),
    }
    const ok = editingRecord?.type === 'report' ? await patch(body) : Boolean(await post(body))
    if (ok) {
      setEditingRecord(null)
      setActivePopup(null)
      setTab('agenda')
      setSelectedAgendaCategory('reports')
    }
  }
  async function submitIssue() {
    if (!project) return
    const body =
      editingRecord?.type === 'issue'
        ? {
            action: 'update_issue',
            id: editingRecord.id,
            title: issueTitle,
            description: issueDescription,
          }
        : {
            action: 'create_issue',
            project_id: project.id,
            title: issueTitle,
            description: issueDescription,
          }
    const ok = editingRecord?.type === 'issue' ? await patch(body) : Boolean(await post(body))
    if (ok) {
      setEditingRecord(null)
      setIssueTitle('')
      setIssueDescription('')
      setActivePopup(null)
      setTab('agenda')
    }
  }

  const evaluationStart = evaluationPeriod === 'weekly' ? start : selectedDate.slice(0, 7) + '-01'
  const evaluationEnd =
    evaluationPeriod === 'weekly'
      ? end
      : new Date(
          Number(selectedDate.slice(0, 4)),
          Number(selectedDate.slice(5, 7)),
          0
        ).toLocaleDateString('en-CA')

  async function submitEvaluation() {
    const body =
      editingRecord?.type === 'evaluation'
        ? {
            action: 'update_evaluation',
            id: editingRecord.id,
            project_id: project?.id,
            period_type: evaluationPeriod,
            period_start: evaluationStart,
            period_end: evaluationEnd,
            answers: evaluationAnswers,
          }
        : {
            action: 'evaluation',
            project_id: project?.id,
            period_type: evaluationPeriod,
            period_start: evaluationStart,
            period_end: evaluationEnd,
            answers: evaluationAnswers,
          }
    const ok = editingRecord?.type === 'evaluation' ? await patch(body) : Boolean(await post(body))
    if (ok) {
      setEditingRecord(null)
      setEvaluationAnswers({ objectifs: '', points_forts: '', amelioration: '' })
      setActivePopup(null)
    }
  }

  // ------------ RENDER ------------
  return (
    <section className="workspace-section social-page" aria-label="Gestion des réseaux sociaux">
      <header className="social-hero">
        <div className="social-hero-copy">
          <span className="social-eyebrow">ESPACE DE PILOTAGE · RÉSEAUX SOCIAUX</span>
          <h1>Social Media Management</h1>
          <p>
            {isAdmin
              ? 'Vue globale sur tous les projets, membres, rapports et statistiques.'
              : 'Vos projets, votre agenda et vos suivis.'}
          </p>
        </div>
        <div className="social-hero-side">
          <span className="social-role">
            <span className="social-role-dot" />
            {isAdmin ? 'Administration' : 'Espace membre'}
          </span>
          <span className="social-date">
            {new Date().toLocaleDateString('fr-FR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'Africa/Casablanca',
            })}
          </span>
        </div>
      </header>

      {error && (
        <div className="social-alert" role="alert">
          <AlertTriangle size={17} />
          <span>{error}</span>
        </div>
      )}

      {/* ========================= BARRE FILTRES ADMIN ========================= */}
      {isAdmin && (
        <div className="social-admin-toolbar">
          <div className="social-admin-toolbar-row">
            <label className="social-filter-select">
              <Filter size={14} />
              <span>Membre</span>
              <select
                value={selectedMemberId ?? ''}
                onChange={(e) =>
                  setSelectedMemberId(e.target.value === '' ? null : Number(e.target.value))
                }
              >
                <option value="">Tous les membres</option>
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.prenom} {m.nom}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="workspace-primary"
              onClick={() => {
                setEditingProject(false)
                setProjectName('')
                setProjectDescription('')
                setMemberIds([])
                setSelectedPlatforms(['facebook', 'instagram'])
                setPlatformDetails({})
                setProjectPopupOpen(true)
              }}
            >
              <Plus size={15} /> Nouveau projet
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="social-loading">
          <span className="social-spinner" />
          <span>Chargement de vos données…</span>
        </div>
      ) : visibleProjects.length === 0 ? (
        <div className="social-empty">
          <span className="social-empty-icon">
            <Share2 size={28} />
          </span>
          <h2>{isAdmin ? 'Aucun projet créé' : 'Aucun projet pour le moment'}</h2>
          <p>
            {isAdmin
              ? 'Créez votre premier projet et affectez les membres qui géreront ses réseaux sociaux.'
              : "Aucun projet ne vous est encore affecté. Contactez votre responsable pour obtenir un accès."}
          </p>
        </div>
      ) : (
        <>
          {/* ========================= GRILLE DES PROJETS ========================= */}
          <div className="social-project-area">
            <div className="social-section-title">
              <div>
                <span className="social-kicker">
                  {isAdmin ? 'TOUS LES PROJETS' : 'VOS PROJETS'}
                </span>
                <h2>{isAdmin ? 'Projets de la plateforme' : 'Projets attribués'}</h2>
              </div>
              <span className="social-count">
                {visibleProjects.length} projet{visibleProjects.length > 1 ? 's' : ''}
              </span>
            </div>

            <div className="social-project-grid">
              {visibleProjects.map((p) => {
                const counters = projectCounters.get(Number(p.id))
                const isActive = projectId === Number(p.id)
                return (
                  <button
                    key={p.id}
                    className={'social-project-card' + (isActive ? ' is-active' : '')}
                    onClick={() => setSelectedProject(Number(p.id))}
                  >
                    <span className="social-project-mark">
                      {p.name.trim().slice(0, 1).toUpperCase()}
                    </span>
                    <span className="social-project-info">
                      <strong>{p.name}</strong>
                      <small>
                        {p.members.length} membre{p.members.length > 1 ? 's' : ''} ·{' '}
                        {p.platforms.length} réseau{p.platforms.length > 1 ? 'x' : ''}
                      </small>
                      {isAdmin && counters && (
                        <span className="social-project-card-counters">
                          {counters.openIssues > 0 && (
                            <span className="social-project-counter is-alert">
                              <AlertTriangle size={10} />
                              {counters.openIssues}
                            </span>
                          )}
                          {counters.reports > 0 && (
                            <span className="social-project-counter">
                              <ClipboardList size={10} />
                              {counters.reports}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    <span className="social-project-arrow">↗</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* ========================= DETAIL PROJET ========================= */}
          {project && (
            <>
              <div className="social-project-head">
                <div className="social-project-heading">
                  <div>
                    <span className="social-kicker">PROJET SÉLECTIONNÉ</span>
                    <h2>{project.name}</h2>
                    <p>
                      {project.description || 'Suivi des publications et de la performance du projet.'}
                    </p>
                  </div>
                  <label className="social-date-picker">
                    <CalendarDays size={17} />
                    <span>Semaine du</span>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                    />
                  </label>
                </div>
                <div className="social-project-edit-toolbar">
                  <span>Paramètres du projet</span>
                  <button
                    type="button"
                    className="workspace-primary"
                    onClick={() => void startEditProject()}
                  >
                    <Pencil size={15} /> Modifier le projet
                  </button>
                </div>
                <div className="social-platform-links">
                  {project.platforms.map((p) => {
                    const Icon = platformIcons[p.platform] ?? Share2
                    const label = platformNames[p.platform] ?? p.platform
                    return p.account_url ? (
                      <a key={p.id} href={p.account_url} target="_blank" rel="noreferrer">
                        <Icon size={15} />
                        <span>{p.account_name || label}</span>
                        <span className="social-external">↗</span>
                      </a>
                    ) : (
                      <span key={p.id}>
                        <Icon size={15} />
                        {p.account_name || label}
                      </span>
                    )
                  })}
                </div>

                <nav className="social-tabs" aria-label="Sections du projet">
                  {(
                    [
                      { key: 'agenda', label: 'Agenda', icon: CalendarDays },
                      { key: 'reports', label: 'Rapports', icon: Send },
                      { key: 'issues', label: 'Problèmes', icon: AlertTriangle },
                      { key: 'evaluation', label: 'Évaluations', icon: BarChart3 },
                      ...(isAdmin
                        ? [{ key: 'stats', label: 'Statistiques', icon: TrendingUp }]
                        : []),
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon
                    const openIssues = data.issues.filter(
                      (i) => Number(i.project_id) === projectId && i.status !== 'resolved'
                    ).length
                    return (
                      <button
                        key={item.key}
                        className={tab === item.key ? 'is-active' : ''}
                        onClick={() => {
                          setEditingRecord(null)
                          setTab(item.key as any)
                          if (!isAdmin && item.key !== 'agenda') setActivePopup(item.key as any)
                        }}
                      >
                        <Icon size={16} />
                        {item.label}
                        {item.key === 'issues' && openIssues > 0 ? (
                          <span className="social-tab-badge">{openIssues}</span>
                        ) : null}
                      </button>
                    )
                  })}
                </nav>

                {/* ============ TASK DETAIL MODAL ============ */}
                {selectedAgendaTask && (
                  <div
                    className="social-modal-backdrop"
                    role="presentation"
                    onMouseDown={(event) => {
                      if (event.target === event.currentTarget) setSelectedAgendaTask(null)
                    }}
                  >
                    <section
                      className="social-modal social-task-detail-modal"
                      role="dialog"
                      aria-modal="true"
                      aria-labelledby="social-task-detail-title"
                    >
                      <header className="social-modal-header">
                        <div>
                          <span className="social-kicker">DÉTAIL DE LA PUBLICATION</span>
                          <h2 id="social-task-detail-title">{selectedAgendaTask.title}</h2>
                          <p>{dateLabel(dateKey(selectedAgendaTask.task_date))}</p>
                        </div>
                        <button
                          type="button"
                          className="social-modal-close"
                          onClick={() => setSelectedAgendaTask(null)}
                          aria-label="Fermer"
                        >
                          <X size={19} />
                        </button>
                      </header>
                      <div className="social-task-detail-body">
                        <div>
                          <span className="social-task-detail-label">Type</span>
                          <p>
                            {selectedAgendaTask.content_type === 'video'
                              ? 'Vidéo'
                              : selectedAgendaTask.content_type === 'image'
                              ? 'Image'
                              : selectedAgendaTask.content_type === 'share'
                              ? 'Partage'
                              : 'Autre'}
                          </p>
                        </div>
                        <div>
                          <span className="social-task-detail-label">Responsable</span>
                          <p>
                            {[selectedAgendaTask.prenom, selectedAgendaTask.nom]
                              .filter(Boolean)
                              .join(' ') || '—'}
                          </p>
                        </div>
                        <div>
                          <span className="social-task-detail-label">Statut</span>
                          <p>{selectedAgendaTask.status === 'done' ? 'Terminée' : 'À faire'}</p>
                        </div>
                        <div className="social-task-detail-desc">
                          <span className="social-task-detail-label">Description</span>
                          <p>{selectedAgendaTask.description || 'Aucune description.'}</p>
                        </div>
                      </div>
                      <footer className="social-modal-actions">
                        <button
                          type="button"
                          className="social-cancel-edit"
                          onClick={() => setSelectedAgendaTask(null)}
                        >
                          Fermer
                        </button>
                      </footer>
                    </section>
                  </div>
                )}

                {/* ============ MAIN POPUPS ============ */}
                {activePopup && project && (
                  <div
                    className="social-modal-backdrop"
                    role="presentation"
                    onMouseDown={(e) => {
                      if (e.target === e.currentTarget) {
                        setActivePopup(null)
                        setEditingRecord(null)
                      }
                    }}
                  >
                    <section
                      className="social-modal"
                      role="dialog"
                      aria-modal="true"
                      aria-labelledby="social-modal-title"
                    >
                      <header className="social-modal-header">
                        <div>
                          <span className="social-kicker">
                            {activePopup === 'reports'
                              ? 'SUIVI QUOTIDIEN'
                              : activePopup === 'issues'
                              ? 'CENTRE DE SUIVI'
                              : 'BILAN & PROGRESSION'}
                          </span>
                          <h2 id="social-modal-title">
                            {editingRecord ? 'Modifier ' : ''}
                            {activePopup === 'reports'
                              ? 'Rapport de fin de journée'
                              : activePopup === 'issues'
                              ? 'Signaler un problème'
                              : 'Évaluation de performance'}
                          </h2>
                          <p>
                            {project.name} · {dateLabel(selectedDate)}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="social-modal-close"
                          onClick={() => {
                            setActivePopup(null)
                            setEditingRecord(null)
                          }}
                          aria-label="Fermer"
                        >
                          <X size={19} />
                        </button>
                      </header>

                      {activePopup === 'reports' && (
                        <div className="social-modal-form">
                          <div className="social-report-form">
                            <label>
                              <span>Travail réalisé</span>
                              <textarea
                                rows={3}
                                value={reportDone}
                                onChange={(e) => setReportDone(e.target.value)}
                                placeholder="Publications, images, vidéos, partages…"
                              />
                            </label>
                            <label>
                              <span>Travail restant</span>
                              <textarea
                                rows={3}
                                value={reportMissed}
                                onChange={(e) => setReportMissed(e.target.value)}
                                placeholder="Quelles tâches n'ont pas pu être terminées ?"
                              />
                            </label>
                            <label>
                              <span>Difficultés rencontrées</span>
                              <textarea
                                rows={3}
                                value={reportDifficulty}
                                onChange={(e) => setReportDifficulty(e.target.value)}
                                placeholder="Décrivez les difficultés ou indiquez « Aucune »."
                              />
                            </label>
                          </div>
                          <div className="social-metric-inputs">
                            {(
                              [
                                { key: 'post_views', label: 'Vues des publications' },
                                { key: 'post_shares', label: 'Partages' },
                                { key: 'followers', label: 'Abonnés' },
                                { key: 'visitors', label: 'Visiteurs' },
                              ] as const
                            ).map((item) => (
                              <label key={item.key}>
                                <span>{item.label}</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={reportMetrics[item.key]}
                                  onChange={(e) =>
                                    setReportMetrics((v) => ({ ...v, [item.key]: e.target.value }))
                                  }
                                />
                              </label>
                            ))}
                          </div>
                          <footer className="social-modal-actions">
                            <button
                              type="button"
                              className="social-cancel-edit"
                              onClick={() => {
                                setActivePopup(null)
                                setEditingRecord(null)
                              }}
                            >
                              Annuler
                            </button>
                            <button
                              className="workspace-primary"
                              disabled={saving}
                              onClick={() => void submitReport()}
                            >
                              <Send size={16} />
                              {editingRecord?.type === 'report'
                                ? 'Enregistrer les modifications'
                                : 'Envoyer le rapport'}
                            </button>
                          </footer>
                        </div>
                      )}

                      {activePopup === 'issues' && (
                        <div className="social-modal-form">
                          <div className="social-issue-form">
                            <label>
                              <span>Objet du problème</span>
                              <input
                                value={issueTitle}
                                onChange={(e) => setIssueTitle(e.target.value)}
                                placeholder="Ex. Accès impossible à la page Facebook"
                              />
                            </label>
                            <label>
                              <span>Description détaillée</span>
                              <textarea
                                rows={4}
                                value={issueDescription}
                                onChange={(e) => setIssueDescription(e.target.value)}
                                placeholder="Expliquez ce qui s'est passé…"
                              />
                            </label>
                          </div>
                          <footer className="social-modal-actions">
                            <button
                              type="button"
                              className="social-cancel-edit"
                              onClick={() => {
                                setActivePopup(null)
                                setEditingRecord(null)
                              }}
                            >
                              Annuler
                            </button>
                            <button
                              className="workspace-primary"
                              disabled={saving || !issueTitle.trim() || !issueDescription.trim()}
                              onClick={() => void submitIssue()}
                            >
                              <AlertTriangle size={16} />
                              {editingRecord?.type === 'issue'
                                ? 'Enregistrer les modifications'
                                : 'Envoyer le signalement'}
                            </button>
                          </footer>
                        </div>
                      )}

                      {activePopup === 'evaluation' && (
                        <div className="social-modal-form">
                          <div className="social-evaluation-period">
                            <label>
                              <span>Période d'évaluation</span>
                              <select
                                value={evaluationPeriod}
                                onChange={(e) =>
                                  setEvaluationPeriod(e.target.value as 'weekly' | 'monthly')
                                }
                              >
                                <option value="weekly">Hebdomadaire</option>
                                <option value="monthly">Mensuelle</option>
                              </select>
                            </label>
                            <span>
                              {evaluationStart} — {evaluationEnd}
                            </span>
                          </div>
                          <div className="social-report-form">
                            <label>
                              <span>Quels objectifs avez-vous atteints ?</span>
                              <textarea
                                rows={3}
                                value={evaluationAnswers.objectifs}
                                onChange={(e) =>
                                  setEvaluationAnswers((v) => ({ ...v, objectifs: e.target.value }))
                                }
                                placeholder="Présentez les objectifs réalisés…"
                              />
                            </label>
                            <label>
                              <span>Quels sont vos points forts ?</span>
                              <textarea
                                rows={3}
                                value={evaluationAnswers.points_forts}
                                onChange={(e) =>
                                  setEvaluationAnswers((v) => ({
                                    ...v,
                                    points_forts: e.target.value,
                                  }))
                                }
                                placeholder="Vos réussites et points forts…"
                              />
                            </label>
                            <label>
                              <span>Quels points souhaitez-vous améliorer ?</span>
                              <textarea
                                rows={3}
                                value={evaluationAnswers.amelioration}
                                onChange={(e) =>
                                  setEvaluationAnswers((v) => ({
                                    ...v,
                                    amelioration: e.target.value,
                                  }))
                                }
                                placeholder="Vos axes d'amélioration…"
                              />
                            </label>
                          </div>
                          <footer className="social-modal-actions">
                            <button
                              type="button"
                              className="social-cancel-edit"
                              onClick={() => {
                                setActivePopup(null)
                                setEditingRecord(null)
                              }}
                            >
                              Annuler
                            </button>
                            <button
                              className="workspace-primary"
                              disabled={saving}
                              onClick={() => void submitEvaluation()}
                            >
                              <Send size={16} />
                              {editingRecord?.type === 'evaluation'
                                ? 'Enregistrer les modifications'
                                : "Soumettre l'évaluation"}
                            </button>
                          </footer>
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {/* ============ AGENDA ============ */}
                {tab === 'agenda' && (
                  <div className="social-panel">
                    <div className="social-panel-heading">
                      <div>
                        <span className="social-kicker">PLANIFICATION</span>
                        <h3>Agenda hebdomadaire</h3>
                        <p>
                          {dateLabel(start)} – {dateLabel(end)}
                        </p>
                      </div>
                      <div className="social-week-actions">
                        <button onClick={() => setSelectedDate(addDays(selectedDate, -7))}>
                          ← Précédente
                        </button>
                        <button onClick={() => setSelectedDate(today())}>Aujourd'hui</button>
                        <button onClick={() => setSelectedDate(addDays(selectedDate, 7))}>
                          Suivante →
                        </button>
                      </div>
                    </div>

                    {/* Filtre membre agenda (admin only) */}
                    {isAdmin && project.members.length > 0 && (
                      <div className="social-agenda-member-filter">
                        <Users size={14} />
                        <span>Filtrer l'agenda par membre :</span>
                        <button
                          className={agendaMemberFilter === 'all' ? 'is-active' : ''}
                          onClick={() => setAgendaMemberFilter('all')}
                        >
                          Tous
                        </button>
                        {project.members.map((m) => (
                          <button
                            key={m.id}
                            className={agendaMemberFilter === Number(m.id) ? 'is-active' : ''}
                            onClick={() => setAgendaMemberFilter(Number(m.id))}
                          >
                            <span className="social-avatar">
                              {(m.prenom?.[0] ?? '') + (m.nom?.[0] ?? '')}
                            </span>
                            {m.prenom}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="social-calendar-grid" aria-label="Calendrier hebdomadaire">
                      {weekDays.map((day) => {
                        const tasksForDay = scopedTasks.filter(
                          (t) => dateKey(t.task_date) === day
                        )
                        const reportsForDay = scopedReports.filter(
                          (r) => dateKey(r.report_date) === day
                        )
                        const issuesForDay = scopedIssues.filter(
                          (i) => dateKey(i.created_at) === day
                        )
                        const evaluationsForDay = scopedEvaluations.filter(
                          (e: any) => dateKey(e.submitted_at) === day
                        )
                        const totalRecords =
                          reportsForDay.length + issuesForDay.length + evaluationsForDay.length

                        return (
                          <button
                            type="button"
                            key={day}
                            className={
                              'social-calendar-day' +
                              (day === selectedDate ? ' is-selected' : '') +
                              (day === today() ? ' is-today' : '')
                            }
                            onClick={() => setSelectedDate(day)}
                          >
                            <span className="social-calendar-date">
                              {new Date(day + 'T12:00:00').toLocaleDateString('fr-FR', {
                                weekday: 'short',
                                day: '2-digit',
                                month: 'short',
                              })}
                            </span>
                            {tasksForDay.length > 0 && (
                              <strong>
                                {tasksForDay.length} publication
                                {tasksForDay.length > 1 ? 's' : ''}
                              </strong>
                            )}
                            {totalRecords > 0 && (
                              <small className="social-calendar-record-counts">
                                {reportsForDay.length
                                  ? reportsForDay.length + ' rapport(s) · '
                                  : ''}
                                {issuesForDay.length
                                  ? issuesForDay.length + ' problème(s) · '
                                  : ''}
                                {evaluationsForDay.length
                                  ? evaluationsForDay.length + ' évaluation(s)'
                                  : ''}
                              </small>
                            )}
                            <span className="social-calendar-mini-list">
                              {tasksForDay.slice(0, 2).map((task) => (
                                <span
                                  key={task.id}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    setSelectedAgendaTask(task)
                                  }}
                                >
                                  {task.title}
                                </span>
                              ))}
                              {tasksForDay.length > 2 && (
                                <small>+{tasksForDay.length - 2} autres</small>
                              )}
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    {/* Daily records */}
                    <div className="social-agenda-records">
                      <div className="social-section-title">
                        <div>
                          <span className="social-kicker">SUIVI QUOTIDIEN</span>
                          <h4>Activité du {dateLabel(selectedDate)}</h4>
                          <p>
                            {isAdmin
                              ? 'Choisissez une catégorie pour consulter les informations détaillées.'
                              : 'Vos rapports, problèmes et évaluations du jour.'}
                          </p>
                        </div>
                        <span className="social-count">
                          {dayReports.length + dayIssues.length + dayEvaluations.length} élément(s)
                        </span>
                      </div>

                      <div className="social-agenda-category-grid">
                        <button
                          type="button"
                          className={
                            'social-agenda-category-card reports' +
                            (selectedAgendaCategory === 'reports' ? ' is-active' : '')
                          }
                          onClick={() =>
                            setSelectedAgendaCategory(
                              selectedAgendaCategory === 'reports' ? null : 'reports'
                            )
                          }
                        >
                          <span className="social-agenda-category-icon">
                            <Send size={17} />
                          </span>
                          <span className="social-agenda-category-copy">
                            <strong>
                              {isAdmin ? 'Rapports quotidiens' : 'Mes rapports'}
                            </strong>
                            <small>
                              {isAdmin
                                ? 'Rapports transmis par les membres'
                                : 'Vos rapports de la journée'}
                            </small>
                          </span>
                          <b>{dayReports.length}</b>
                          <span className="social-agenda-category-open">
                            {selectedAgendaCategory === 'reports' ? 'Masquer' : 'Voir'} ↗
                          </span>
                        </button>
                        <button
                          type="button"
                          className={
                            'social-agenda-category-card issues' +
                            (selectedAgendaCategory === 'issues' ? ' is-active' : '')
                          }
                          onClick={() =>
                            setSelectedAgendaCategory(
                              selectedAgendaCategory === 'issues' ? null : 'issues'
                            )
                          }
                        >
                          <span className="social-agenda-category-icon">
                            <AlertTriangle size={17} />
                          </span>
                          <span className="social-agenda-category-copy">
                            <strong>Problèmes signalés</strong>
                            <small>Incidents et points à traiter</small>
                          </span>
                          <b>{dayIssues.length}</b>
                          <span className="social-agenda-category-open">
                            {selectedAgendaCategory === 'issues' ? 'Masquer' : 'Voir'} ↗
                          </span>
                        </button>
                        <button
                          type="button"
                          className={
                            'social-agenda-category-card evaluations' +
                            (selectedAgendaCategory === 'evaluations' ? ' is-active' : '')
                          }
                          onClick={() =>
                            setSelectedAgendaCategory(
                              selectedAgendaCategory === 'evaluations' ? null : 'evaluations'
                            )
                          }
                        >
                          <span className="social-agenda-category-icon">
                            <BarChart3 size={17} />
                          </span>
                          <span className="social-agenda-category-copy">
                            <strong>Évaluations</strong>
                            <small>
                              {isAdmin
                                ? 'Bilans envoyés par les membres'
                                : 'Vos bilans et évaluations'}
                            </small>
                          </span>
                          <b>{dayEvaluations.length}</b>
                          <span className="social-agenda-category-open">
                            {selectedAgendaCategory === 'evaluations' ? 'Masquer' : 'Voir'} ↗
                          </span>
                        </button>
                      </div>

                      {selectedAgendaCategory && (
                        <div className="social-agenda-category-detail">
                          <div className="social-agenda-detail-heading">
                            <div>
                              <span className="social-kicker">DÉTAILS DE LA JOURNÉE</span>
                              <h5>
                                {selectedAgendaCategory === 'reports'
                                  ? isAdmin
                                    ? 'Rapports quotidiens'
                                    : 'Mes rapports'
                                  : selectedAgendaCategory === 'issues'
                                  ? 'Problèmes signalés'
                                  : 'Évaluations'}{' '}
                                · {dateLabel(selectedDate)}
                              </h5>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedAgendaCategory(null)}
                              aria-label="Fermer"
                            >
                              ×
                            </button>
                          </div>

                          {selectedAgendaCategory === 'reports' &&
                            (dayReports.length === 0 ? (
                              <p className="social-muted">Aucun rapport enregistré.</p>
                            ) : (
                              dayReports.map((r) => (
                                <article key={'report-' + r.id} className="social-agenda-detail-card">
                                  <div className="social-agenda-detail-top">
                                    <div>
                                      <strong>
                                        {isAdmin
                                          ? 'Rapport · ' + (r.project_name || 'Sans projet')
                                          : 'Mon rapport quotidien'}
                                      </strong>
                                      <small>
                                        {r.prenom} {r.nom} · {dateKey(r.report_date)}
                                      </small>
                                    </div>
                                    <button type="button" onClick={() => editReport(r)}>
                                      <Eye size={14} /> Consulter / Modifier
                                    </button>
                                  </div>
                                  <div className="social-agenda-detail-content">
                                    <p>
                                      <b>Travail réalisé</b>
                                      {r.completed_text || '—'}
                                    </p>
                                    <p>
                                      <b>Travail restant</b>
                                      {r.incomplete_text || '—'}
                                    </p>
                                    <p>
                                      <b>Difficultés</b>
                                      {r.difficulties || '—'}
                                    </p>
                                  </div>
                                  <div className="social-agenda-detail-metrics">
                                    <span>
                                      Vues <b>{Number(r.post_views || 0).toLocaleString('fr-FR')}</b>
                                    </span>
                                    <span>
                                      Partages{' '}
                                      <b>{Number(r.post_shares || 0).toLocaleString('fr-FR')}</b>
                                    </span>
                                    <span>
                                      Abonnés{' '}
                                      <b>{Number(r.followers || 0).toLocaleString('fr-FR')}</b>
                                    </span>
                                    <span>
                                      Visiteurs{' '}
                                      <b>{Number(r.visitors || 0).toLocaleString('fr-FR')}</b>
                                    </span>
                                  </div>
                                  <div className="social-record-actions">
                                    <button
                                      type="button"
                                      className="danger"
                                      onClick={() => void removeRecord('report', r.id)}
                                    >
                                      <Trash2 size={13} /> Supprimer
                                    </button>
                                  </div>
                                </article>
                              ))
                            ))}

                          {selectedAgendaCategory === 'issues' &&
                            (dayIssues.length === 0 ? (
                              <p className="social-muted">Aucun problème signalé.</p>
                            ) : (
                              dayIssues.map((i) => (
                                <article key={'issue-' + i.id} className="social-agenda-detail-card">
                                  <div className="social-agenda-detail-top">
                                    <div>
                                      <strong>
                                        {isAdmin
                                          ? 'Problème · ' + (i.project_name || 'Sans projet')
                                          : 'Problème signalé'}{' '}
                                        · {i.title}
                                      </strong>
                                      <small>
                                        {i.prenom} {i.nom} ·{' '}
                                        {new Date(i.created_at).toLocaleString('fr-FR')}
                                      </small>
                                    </div>
                                    <span className={'social-issue-status status-' + i.status}>
                                      {i.status === 'new'
                                        ? 'Nouveau'
                                        : i.status === 'in_progress'
                                        ? 'En cours'
                                        : 'Résolu'}
                                    </span>
                                  </div>
                                  <p className="social-agenda-detail-description">
                                    {i.description || 'Aucune description.'}
                                  </p>
                                  <div className="social-record-actions">
                                    <button type="button" onClick={() => editIssue(i)}>
                                      <Pencil size={13} /> Modifier
                                    </button>
                                    <button
                                      type="button"
                                      className="danger"
                                      onClick={() => void removeRecord('issue', i.id)}
                                    >
                                      <Trash2 size={13} /> Supprimer
                                    </button>
                                  </div>
                                </article>
                              ))
                            ))}

                          {selectedAgendaCategory === 'evaluations' &&
                            (dayEvaluations.length === 0 ? (
                              <p className="social-muted">Aucune évaluation enregistrée.</p>
                            ) : (
                              dayEvaluations.map((e: any) => {
                                let answers = e.answers ?? {}
                                if (typeof answers === 'string') {
                                  try {
                                    answers = JSON.parse(answers)
                                  } catch {
                                    answers = {}
                                  }
                                }
                                return (
                                  <article
                                    key={'evaluation-' + e.id}
                                    className="social-agenda-detail-card"
                                  >
                                    <div className="social-agenda-detail-top">
                                      <div>
                                        <strong>
                                          {isAdmin
                                            ? 'Évaluation · ' +
                                              (e.project_name || 'Sans projet')
                                            : 'Mon évaluation'}{' '}
                                          · {e.prenom} {e.nom}
                                        </strong>
                                        <small>
                                          {e.period_type === 'weekly'
                                            ? 'Hebdomadaire'
                                            : 'Mensuelle'}{' '}
                                          · {e.period_start} – {e.period_end}
                                        </small>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => editEvaluation(e)}
                                      >
                                        <Eye size={14} /> Consulter / Modifier
                                      </button>
                                    </div>
                                    <div className="social-agenda-detail-content">
                                      <p>
                                        <b>Objectifs</b>
                                        {answers.objectifs || '—'}
                                      </p>
                                      <p>
                                        <b>Points forts</b>
                                        {answers.points_forts || '—'}
                                      </p>
                                      <p>
                                        <b>Axes d'amélioration</b>
                                        {answers.amelioration || '—'}
                                      </p>
                                    </div>
                                    <div className="social-record-actions">
                                      <button
                                        type="button"
                                        className="danger"
                                        onClick={() =>
                                          void removeRecord('evaluation', Number(e.id))
                                        }
                                      >
                                        <Trash2 size={13} /> Supprimer
                                      </button>
                                    </div>
                                  </article>
                                )
                              })
                            ))}
                        </div>
                      )}
                    </div>

                    {/* Publications du jour */}
                    {dayTasks.length > 0 && (
                      <div className="social-calendar-selected-list">
                        <h4>Publications du {dateLabel(selectedDate)}</h4>
                        {dayTasks.map((task) => (
                          <button
                            type="button"
                            key={task.id}
                            className="social-calendar-task-card"
                            onClick={() => setSelectedAgendaTask(task)}
                          >
                            <span className="social-task-type">
                              {task.content_type === 'video'
                                ? 'Vidéo'
                                : task.content_type === 'image'
                                ? 'Image'
                                : task.content_type === 'share'
                                ? 'Partage'
                                : 'Autre'}
                            </span>
                            <strong>{task.title}</strong>
                            <small>
                              {task.prenom || ''} {task.nom || ''}
                            </small>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Fils membre (uniquement pour les membres) */}
                    {!isAdmin && (
                      <div className="social-agenda-member-content">
                        <div className="social-agenda-feed-section">
                          <div className="social-section-title">
                            <div>
                              <span className="social-kicker">VOTRE ACTIVITÉ</span>
                              <h3>Mes rapports quotidiens</h3>
                            </div>
                            <span className="social-count">
                              {scopedReports.length} rapport(s)
                            </span>
                          </div>
                          {scopedReports.length === 0 ? (
                            <p className="social-muted">
                              Aucun rapport enregistré. Utilisez l'onglet Rapports pour envoyer
                              votre premier rapport.
                            </p>
                          ) : (
                            scopedReports.map((r) => (
                              <article key={r.id} className="social-report-card">
                                <div className="social-report-meta">
                                  <strong>Rapport du {dateLabel(dateKey(r.report_date))}</strong>
                                  <span>{dateKey(r.report_date)}</span>
                                </div>
                                <div className="social-record-actions">
                                  <button type="button" onClick={() => editReport(r)}>
                                    <Pencil size={13} /> Modifier
                                  </button>
                                  <button
                                    type="button"
                                    className="danger"
                                    onClick={() => void removeRecord('report', r.id)}
                                  >
                                    <Trash2 size={13} /> Supprimer
                                  </button>
                                </div>
                                <p>
                                  <b>Travail réalisé</b>
                                  {r.completed_text || '—'}
                                </p>
                                <p>
                                  <b>Travail restant</b>
                                  {r.incomplete_text || '—'}
                                </p>
                                <p>
                                  <b>Difficultés</b>
                                  {r.difficulties || '—'}
                                </p>
                                <div className="social-report-metric-line">
                                  <span>
                                    Vues :{' '}
                                    <b>{Number(r.post_views || 0).toLocaleString('fr-FR')}</b>
                                  </span>
                                  <span>
                                    Partages :{' '}
                                    <b>{Number(r.post_shares || 0).toLocaleString('fr-FR')}</b>
                                  </span>
                                  <span>
                                    Abonnés :{' '}
                                    <b>{Number(r.followers || 0).toLocaleString('fr-FR')}</b>
                                  </span>
                                  <span>
                                    Visiteurs :{' '}
                                    <b>{Number(r.visitors || 0).toLocaleString('fr-FR')}</b>
                                  </span>
                                </div>
                              </article>
                            ))
                          )}
                        </div>

                        <div className="social-agenda-feed-section">
                          <div className="social-section-title">
                            <div>
                              <span className="social-kicker">SUIVI</span>
                              <h3>Mes problèmes signalés</h3>
                            </div>
                            <span className="social-count">{scopedIssues.length}</span>
                          </div>
                          {scopedIssues.length === 0 ? (
                            <p className="social-muted">
                              Aucun problème signalé par vous pour ce projet.
                            </p>
                          ) : (
                            scopedIssues.map((issue) => (
                              <article key={issue.id} className="social-issue-card">
                                <div>
                                  <strong>{issue.title}</strong>
                                  <p>{issue.description}</p>
                                  <small>
                                    {issue.prenom} {issue.nom} ·{' '}
                                    {new Date(issue.created_at).toLocaleDateString('fr-FR')}
                                  </small>
                                </div>
                                <div className="social-record-actions">
                                  <button type="button" onClick={() => editIssue(issue)}>
                                    <Pencil size={13} /> Modifier
                                  </button>
                                  <button
                                    type="button"
                                    className="danger"
                                    onClick={() => void removeRecord('issue', issue.id)}
                                  >
                                    <Trash2 size={13} /> Supprimer
                                  </button>
                                </div>
                                <span className={'social-issue-status status-' + issue.status}>
                                  {issue.status === 'new'
                                    ? 'Nouveau'
                                    : issue.status === 'in_progress'
                                    ? 'En cours'
                                    : 'Résolu'}
                                </span>
                              </article>
                            ))
                          )}
                        </div>

                        <div className="social-agenda-feed-section">
                          <div className="social-section-title">
                            <div>
                              <span className="social-kicker">BILAN</span>
                              <h3>Mes évaluations</h3>
                            </div>
                            <span className="social-count">{scopedEvaluations.length}</span>
                          </div>
                          {scopedEvaluations.length === 0 ? (
                            <p className="social-muted">
                              Aucune évaluation enregistrée pour ce projet.
                            </p>
                          ) : (
                            scopedEvaluations.map((e: any) => (
                              <article key={e.id} className="social-report-card">
                                <div className="social-report-meta">
                                  <strong>
                                    {e.period_type === 'weekly' ? 'Hebdomadaire' : 'Mensuelle'}
                                  </strong>
                                  <span>
                                    {e.period_start} – {e.period_end}
                                  </span>
                                </div>
                                <pre>{JSON.stringify(e.answers, null, 2)}</pre>
                                <div className="social-record-actions">
                                  <button type="button" onClick={() => editEvaluation(e)}>
                                    <Pencil size={13} /> Modifier
                                  </button>
                                  <button
                                    type="button"
                                    className="danger"
                                    onClick={() => void removeRecord('evaluation', Number(e.id))}
                                  >
                                    <Trash2 size={13} /> Supprimer
                                  </button>
                                </div>
                              </article>
                            ))
                          )}
                        </div>

                        {unassignedEvaluations.length > 0 && (
                          <div className="social-agenda-feed-section">
                            <div className="social-section-title">
                              <div>
                                <span className="social-kicker">ARCHIVES</span>
                                <h3>Anciennes évaluations sans projet</h3>
                              </div>
                              <span className="social-count">
                                {unassignedEvaluations.length}
                              </span>
                            </div>
                            {unassignedEvaluations.map((e: any) => (
                              <article key={'legacy-' + e.id} className="social-report-card">
                                <div className="social-report-meta">
                                  <strong>
                                    {e.prenom} {e.nom}
                                  </strong>
                                  <span>
                                    {e.period_start} – {e.period_end}
                                  </span>
                                </div>
                                <pre>{JSON.stringify(e.answers, null, 2)}</pre>
                                <div className="social-record-actions">
                                  <button type="button" onClick={() => editEvaluation(e)}>
                                    Associer à ce projet / Modifier
                                  </button>
                                  <button
                                    type="button"
                                    className="danger"
                                    onClick={() => void removeRecord('evaluation', Number(e.id))}
                                  >
                                    <Trash2 size={13} /> Supprimer
                                  </button>
                                </div>
                              </article>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* ============ RAPPORTS ADMIN ============ */}
                {isAdmin && tab === 'reports' && (
                  <div className="social-panel">
                    <div className="social-panel-heading">
                      <div>
                        <span className="social-kicker">SUIVI QUOTIDIEN</span>
                        <h3>Rapports reçus</h3>
                        <p>
                          {selectedMemberId === null
                            ? 'Tous les rapports transmis par les membres.'
                            : 'Rapports filtrés sur le membre sélectionné.'}
                        </p>
                      </div>
                    </div>
                    <div className="social-subsection">
                      <h3>Rapports récents ({scopedReports.length})</h3>
                      {scopedReports.length === 0 ? (
                        <p className="social-muted">Aucun rapport pour ce projet.</p>
                      ) : (
                        scopedReports.map((r) => (
                          <article key={r.id} className="social-report-card">
                            <div className="social-report-meta">
                              <strong>
                                {r.prenom} {r.nom}
                              </strong>
                              <span>{dateKey(r.report_date)}</span>
                            </div>
                            <p>
                              <b>Réalisé</b>
                              {r.completed_text || '—'}
                            </p>
                            <p>
                              <b>Restant</b>
                              {r.incomplete_text || '—'}
                            </p>
                            <p>
                              <b>Difficultés</b>
                              {r.difficulties || '—'}
                            </p>
                            <div className="social-report-metric-line">
                              <span>
                                Vues :{' '}
                                <b>{Number(r.post_views || 0).toLocaleString('fr-FR')}</b>
                              </span>
                              <span>
                                Partages :{' '}
                                <b>{Number(r.post_shares || 0).toLocaleString('fr-FR')}</b>
                              </span>
                              <span>
                                Abonnés :{' '}
                                <b>{Number(r.followers || 0).toLocaleString('fr-FR')}</b>
                              </span>
                              <span>
                                Visiteurs :{' '}
                                <b>{Number(r.visitors || 0).toLocaleString('fr-FR')}</b>
                              </span>
                            </div>
                          </article>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* ============ PROBLÈMES ADMIN ============ */}
                {isAdmin && tab === 'issues' && (
                  <div className="social-panel">
                    <div className="social-panel-heading">
                      <div>
                        <span className="social-kicker">CENTRE DE SUIVI</span>
                        <h3>Problèmes du projet</h3>
                        <p>Consultez les signalements et mettez à jour leur statut.</p>
                      </div>
                    </div>
                    <div className="social-subsection">
                      <h3>Problèmes ({scopedIssues.length})</h3>
                      {scopedIssues.length === 0 ? (
                        <p className="social-muted">Aucun problème signalé pour ce projet.</p>
                      ) : (
                        scopedIssues.map((i) => (
                          <article key={i.id} className="social-issue-card">
                            <div>
                              <strong>
                                {i.title}
                              </strong>
                              <p>{i.description}</p>
                              <small>
                                {i.project_name} · {i.prenom} {i.nom} ·{' '}
                                {new Date(i.created_at).toLocaleDateString('fr-FR')}
                              </small>
                            </div>
                            <div className="social-record-actions">
                              <button type="button" onClick={() => editIssue(i)}>
                                <Pencil size={13} /> Modifier
                              </button>
                              <button
                                type="button"
                                className="danger"
                                onClick={() => void removeRecord('issue', i.id)}
                              >
                                <Trash2 size={13} /> Supprimer
                              </button>
                            </div>
                            <select
                              aria-label="Statut du problème"
                              value={i.status}
                              onChange={(e) =>
                                void patch({
                                  action: 'issue_status',
                                  id: i.id,
                                  status: e.target.value,
                                })
                              }
                            >
                              <option value="new">Nouveau</option>
                              <option value="in_progress">En cours</option>
                              <option value="resolved">Résolu</option>
                            </select>
                          </article>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* ============ ÉVALUATIONS ADMIN ============ */}
                {isAdmin && tab === 'evaluation' && (
                  <div className="social-panel">
                    <div className="social-panel-heading">
                      <div>
                        <span className="social-kicker">BILAN & PROGRESSION</span>
                        <h3>Évaluations reçues</h3>
                        <p>Consultez les bilans transmis par les membres.</p>
                      </div>
                    </div>
                    <div className="social-subsection">
                      <h3>Évaluations ({scopedEvaluations.length})</h3>
                      {scopedEvaluations.length === 0 ? (
                        <p className="social-muted">Aucune évaluation reçue.</p>
                      ) : (
                        scopedEvaluations.map((e: any) => (
                          <article key={e.id} className="social-report-card">
                            <div className="social-report-meta">
                              <strong>
                                Évaluation · {e.prenom} {e.nom}
                              </strong>
                              <span>
                                {e.period_type === 'weekly' ? 'Hebdomadaire' : 'Mensuelle'} ·{' '}
                                {e.period_start}
                              </span>
                            </div>
                            <pre>{JSON.stringify(e.answers, null, 2)}</pre>
                          </article>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* ============ STATISTIQUES ADMIN ============ */}
                {isAdmin && tab === 'stats' && (
                  <div className="social-panel">
                    <div className="social-panel-heading">
                      <div>
                        <span className="social-kicker">PERFORMANCE</span>
                        <h3>Statistiques par jour</h3>
                        <p>
                          Évolution quotidienne pour le projet {project.name}
                          {selectedMemberId !== null && (
                            <>
                              {' '}
                              · Filtré sur{' '}
                              {data.members.find((m) => m.id === selectedMemberId)?.prenom}{' '}
                              {data.members.find((m) => m.id === selectedMemberId)?.nom}
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    {dailyMetricPoints.length === 0 ? (
                      <div className="social-empty social-empty-stats">
                        <span className="social-empty-icon">
                          <BarChart3 size={26} />
                        </span>
                        <h2>Aucune donnée disponible</h2>
                        <p>
                          Les statistiques apparaîtront dès que des rapports quotidiens seront
                          soumis.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="social-stats-summary">
                          {metricSeries.map((m) => {
                            const total = metricTotal(m.key)
                            const trend = metricTrend(m.key)
                            return (
                              <article
                                key={m.key}
                                className={
                                  'social-stats-card' +
                                  (statsMetric === m.key ? ' is-active' : '')
                                }
                                onClick={() => setStatsMetric(m.key)}
                              >
                                <div className="social-stats-card-head">
                                  <span>{m.label}</span>
                                  <span className={'social-trend ' + trendClass(trend)}>
                                    {trendIcon(trend)}
                                    {Math.abs(trend).toLocaleString('fr-FR')}
                                  </span>
                                </div>
                                <strong>{total.toLocaleString('fr-FR')}</strong>
                                <small>Cumul sur la période</small>
                              </article>
                            )
                          })}
                        </div>

                        <div className="social-stats-metric-tabs">
                          {metricSeries.map((m) => (
                            <button
                              key={m.key}
                              type="button"
                              className={statsMetric === m.key ? 'is-active' : ''}
                              onClick={() => setStatsMetric(m.key)}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>

                        <div className="social-chart">
                          <div className="social-chart-header">
                            <span>
                              {metricSeries.find((m) => m.key === statsMetric)?.label} par jour
                            </span>
                            <span className="social-chart-max">
                              Max : {metricMax(statsMetric).toLocaleString('fr-FR')}
                            </span>
                          </div>
                          <div className="social-chart-bars">
                            {dailyMetricPoints.map((point) => {
                              const max = metricMax(statsMetric)
                              const value = Number(point[statsMetric] || 0)
                              const height = max > 0 ? Math.max(4, (value / max) * 100) : 4
                              return (
                                <div
                                  key={point.date}
                                  className="social-chart-bar-wrap"
                                  title={`${shortDate(point.date)} · ${value.toLocaleString(
                                    'fr-FR'
                                  )}`}
                                >
                                  <span className="social-chart-value">
                                    {value.toLocaleString('fr-FR')}
                                  </span>
                                  <i style={{ height: `${height}%` }} />
                                  <small>{shortDate(point.date)}</small>
                                </div>
                              )
                            })}
                          </div>
                        </div>

                        <div className="social-chart-table-wrap">
                          <table className="social-chart-table">
                            <thead>
                              <tr>
                                <th>Date</th>
                                {metricSeries.map((m) => (
                                  <th key={m.key}>{m.label}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {dailyMetricPoints.map((point) => (
                                <tr key={point.date}>
                                  <td>{shortDate(point.date)}</td>
                                  {metricSeries.map((m) => (
                                    <td key={m.key}>
                                      <b>{Number(point[m.key] || 0).toLocaleString('fr-FR')}</b>
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* ============ PROJECT POPUP ============ */}
      {projectPopupOpen && (
        <div
          className="social-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setProjectPopupOpen(false)
          }}
        >
          <section
            className="social-modal social-project-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="social-project-modal-title"
          >
            <header className="social-modal-header">
              <div>
                <span className="social-kicker">ESPACE DE GESTION</span>
                <h2 id="social-project-modal-title">
                  {editingProject ? 'Modifier le projet' : 'Créer un projet'}
                </h2>
                <p>
                  {editingProject && project
                    ? project.name
                    : 'Configurez les informations, les réseaux sociaux et les membres du projet.'}
                </p>
              </div>
              <button
                type="button"
                className="social-modal-close"
                onClick={() => setProjectPopupOpen(false)}
                aria-label="Fermer"
              >
                <X size={19} />
              </button>
            </header>

            <div className="social-modal-form social-project-form">
              <section className="social-project-form-section">
                <div className="social-project-form-section-title">
                  <span className="social-project-step">01</span>
                  <div>
                    <strong>Informations générales</strong>
                    <small>Identifiez clairement le projet.</small>
                  </div>
                </div>
                <div className="form-grid">
                  <label>
                    <span>
                      Nom du projet <i>*</i>
                    </span>
                    <input
                      value={projectName}
                      onChange={(event) => setProjectName(event.target.value)}
                      placeholder="Ex. Nutridelta"
                    />
                  </label>
                  <label>
                    <span>Description</span>
                    <input
                      value={projectDescription}
                      onChange={(event) => setProjectDescription(event.target.value)}
                      placeholder="Objectif et activité du projet"
                    />
                  </label>
                </div>
              </section>

              <section className="social-project-form-section">
                <div className="social-project-form-section-title">
                  <span className="social-project-step">02</span>
                  <div>
                    <strong>Réseaux sociaux</strong>
                    <small>Sélectionnez les plateformes à gérer pour ce projet.</small>
                  </div>
                </div>
                <div className="social-project-platform-grid">
                  {Object.entries(platformNames).map(([key, label]) => (
                    <label key={key} className={selectedPlatforms.includes(key) ? 'selected' : ''}>
                      <input
                        type="checkbox"
                        checked={selectedPlatforms.includes(key)}
                        onChange={() =>
                          setSelectedPlatforms((value) =>
                            value.includes(key)
                              ? value.filter((item) => item !== key)
                              : [...value, key]
                          )
                        }
                      />
                      <span className="social-project-checkmark">
                        {selectedPlatforms.includes(key) ? '✓' : '+'}
                      </span>
                      <strong>{label}</strong>
                    </label>
                  ))}
                </div>
                {selectedPlatforms.length > 0 && (
                  <div className="social-project-accounts">
                    {selectedPlatforms.map((platform) => (
                      <div className="social-account-row" key={platform}>
                        <div className="social-account-platform">
                          <span>{platformNames[platform]?.slice(0, 1)}</span>
                          <strong>{platformNames[platform]}</strong>
                        </div>
                        <label>
                          <span>Nom du compte</span>
                          <input
                            value={platformDetails[platform]?.account_name ?? ''}
                            onChange={(event) =>
                              setPlatformDetails((value) => ({
                                ...value,
                                [platform]: {
                                  ...(value[platform] ?? { account_name: '', account_url: '' }),
                                  account_name: event.target.value,
                                },
                              }))
                            }
                            placeholder="Nom de la page"
                          />
                        </label>
                        <label>
                          <span>Lien du compte</span>
                          <input
                            type="url"
                            value={platformDetails[platform]?.account_url ?? ''}
                            onChange={(event) =>
                              setPlatformDetails((value) => ({
                                ...value,
                                [platform]: {
                                  ...(value[platform] ?? { account_name: '', account_url: '' }),
                                  account_url: event.target.value,
                                },
                              }))
                            }
                            placeholder="https://..."
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {isAdmin && (
                <section className="social-project-form-section">
                  <div className="social-project-form-section-title">
                    <span className="social-project-step">03</span>
                    <div>
                      <strong>Membres affectés</strong>
                      <small>Choisissez les personnes qui auront accès à ce projet.</small>
                    </div>
                    <span className="social-project-selected-count">
                      {memberIds.length} sélectionné(s)
                    </span>
                  </div>
                  <div className="social-project-member-tools">
                    <input
                      type="search"
                      value={memberSearch}
                      onChange={(event) => setMemberSearch(event.target.value)}
                      placeholder="Rechercher un membre…"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setMemberIds(
                          data.members
                            .filter((m) =>
                              (m.prenom + ' ' + m.nom + ' ' + m.email)
                                .toLowerCase()
                                .includes(memberSearch.toLowerCase())
                            )
                            .map((m) => Number(m.id))
                        )
                      }
                    >
                      Tout sélectionner
                    </button>
                    <button type="button" onClick={() => setMemberIds([])}>
                      Tout désélectionner
                    </button>
                  </div>
                  <div className="social-project-member-grid">
                    {data.members
                      .filter((m) =>
                        (m.prenom + ' ' + m.nom + ' ' + m.email)
                          .toLowerCase()
                          .includes(memberSearch.toLowerCase())
                      )
                      .map((member) => (
                        <label
                          key={member.id}
                          className={memberIds.includes(Number(member.id)) ? 'selected' : ''}
                        >
                          <input
                            type="checkbox"
                            checked={memberIds.includes(Number(member.id))}
                            onChange={() =>
                              setMemberIds((value) =>
                                value.includes(Number(member.id))
                                  ? value.filter((id) => id !== Number(member.id))
                                  : [...value, Number(member.id)]
                              )
                            }
                          />
                          <span className="social-project-member-avatar">
                            {(member.prenom?.[0] ?? '') + (member.nom?.[0] ?? '')}
                          </span>
                          <span className="social-project-member-name">
                            <strong>
                              {member.prenom} {member.nom}
                            </strong>
                            <small>{member.email}</small>
                          </span>
                          <span className="social-project-member-check">
                            {memberIds.includes(Number(member.id)) ? '✓' : ''}
                          </span>
                        </label>
                      ))}
                  </div>
                  {data.members.length === 0 && (
                    <p className="social-muted">Aucun membre disponible.</p>
                  )}
                </section>
              )}

              <footer className="social-modal-actions">
                <button
                  type="button"
                  className="social-cancel-edit"
                  onClick={() => setProjectPopupOpen(false)}
                >
                  Annuler
                </button>
                <button
                  type="button"
                  className="workspace-primary"
                  disabled={saving || !projectName.trim()}
                  onClick={() => void (editingProject ? saveProject() : createProject())}
                >
                  {saving
                    ? 'Enregistrement…'
                    : editingProject
                    ? 'Enregistrer les modifications'
                    : 'Créer le projet'}
                </button>
              </footer>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}