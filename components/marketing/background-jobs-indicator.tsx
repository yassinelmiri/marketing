'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronRight, Upload, X } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Job = { id: string; title: string; status: string; progress: number; module: string; job_type?: string; error_message?: string | null }

function CircularProgress({ value }: { value: number }) {
  const radius = 15
  const circumference = 2 * Math.PI * radius
  const progress = Math.max(0, Math.min(100, value))
  const offset = circumference * (1 - progress / 100)
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true" style={{ display: 'block', flex: '0 0 38px' }}>
      <circle cx="19" cy="19" r={radius} fill="none" stroke="rgba(124,91,220,.15)" strokeWidth="3.5" />
      <circle
        cx="19" cy="19" r={radius} fill="none" stroke="#7955d9"
        strokeWidth="3.5" strokeLinecap="round" strokeDasharray={circumference}
        strokeDashoffset={offset} transform="rotate(-90 19 19)"
        style={{ transition: 'stroke-dashoffset 500ms ease' }}
      />
      <text x="19" y="20.5" textAnchor="middle" dominantBaseline="middle" fontSize="9" fontWeight="700" fill="#7955d9">{progress}%</text>
    </svg>
  )
}

export function BackgroundJobsIndicator({ onNavigate }: { onNavigate: (view: string) => void }) {
  const [activeJobs, setActiveJobs] = useState<Job[]>([])
  const [recentJobs, setRecentJobs] = useState<Job[]>([])
  const [open, setOpen] = useState(false)
  const [isAvailable, setIsAvailable] = useState(true)
  const previousStatuses = useRef<Map<string, string> | null>(null)
  const toast = useToast()

  useEffect(() => {
    let alive = true
    async function poll() {
      if (document.visibilityState !== 'visible') return
      try {
        const response = await fetch('/api/jobs', { cache: 'no-store' })
        if (!response.ok) {
          if (alive) setIsAvailable(false)
          return
        }
        const data = await response.json()
        const jobs = (data.jobs ?? []) as Job[]
        if (!alive) return
        setIsAvailable(true)
        // Email queue checks are internal scheduler heartbeats, not user-facing background tasks.
        const visibleJobs = jobs.filter((job) => job.job_type !== 'email.campaign.tick')
        setActiveJobs(visibleJobs.filter((job) => ['queued', 'processing'].includes(job.status)))
        setRecentJobs(visibleJobs.slice(0, 8))
        const current = new Map(visibleJobs.map((job) => [job.id, job.status]))
        const previous = previousStatuses.current
        if (previous) {
          for (const job of jobs) {
            // Internal scheduler ticks run automatically and should never create user-facing completion toasts.
            if (job.job_type === 'email.campaign.tick') continue
            const before = previous.get(job.id)
            if (before && ['queued', 'processing'].includes(before) && job.status === 'completed') {
              toast.success('Tâche terminée', job.title)
            } else if (before && ['queued', 'processing'].includes(before) && job.status === 'failed') {
              toast.error('Tâche échouée', job.title)
            }
          }
        }
        previousStatuses.current = current
      } catch {
        if (alive) setIsAvailable(false)
      }
    }
    void poll()
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') void poll() }
    document.addEventListener('visibilitychange', onVisibilityChange)
    const interval = window.setInterval(() => void poll(), 15000)
    return () => {
      alive = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [toast.error, toast.success])

  if (!isAvailable) return null
  const activeCount = activeJobs.length
  const avgProgress = activeCount ? Math.round(activeJobs.reduce((sum, job) => sum + Number(job.progress || 0), 0) / activeCount) : 100

  function viewForJob(job: Job) {
    const moduleName = String(job.module || '').toLowerCase()
    if (moduleName.includes('contact')) return 'listes'
    if (moduleName.includes('whatsapp')) return 'whatsapp'
    if (moduleName.includes('email')) return 'email'
    if (moduleName.includes('sms')) return 'sms'
    if (moduleName.includes('scrap')) return 'scraping'
    if (moduleName.includes('prospect')) return 'prospection'
    return 'dashboard'
  }

  return (
    <div className="global-notification">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Afficher les imports et tâches en arrière-plan"
        title={activeCount ? activeCount + ' tâche(s) active(s) — progression moyenne ' + avgProgress + '%' : 'Afficher les imports et tâches'}
        onClick={() => setOpen((value) => !value)}
        className="global-notification-trigger"
      >
        {activeCount ? <CircularProgress value={avgProgress} /> : <Upload size={21} color="#7955d9" />}
        {activeCount > 0 && <span style={{ fontSize: 12, color: '#7955d9', fontWeight: 700 }}>{activeCount}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Imports et tâches en arrière-plan" className="global-notification-panel">
          <header>
            <div><strong>Imports & tâches</strong><small>{activeCount} en cours</small></div>
            <div className="global-notification-actions">
              <button type="button" onClick={() => { setOpen(false); onNavigate('listes') }} title="Voir les contacts" aria-label="Voir les contacts"><ChevronRight size={16} /></button>
              <button type="button" onClick={() => setOpen(false)} aria-label="Fermer"><X size={16} /></button>
            </div>
          </header>
          <div className="global-notification-list">
            {recentJobs.length === 0 ? (
              <p className="global-notification-empty">Aucun import ou traitement récent.</p>
            ) : recentJobs.map((job) => (
              <button key={job.id} type="button" className="global-notification-item" onClick={() => { setOpen(false); onNavigate(viewForJob(job)) }}>
                <span className="global-notification-item-icon" style={{ background: job.status === 'failed' ? '#fef2f2' : job.status === 'completed' ? '#f0fdf4' : undefined, color: job.status === 'failed' ? '#dc2626' : job.status === 'completed' ? '#16a34a' : undefined }}>
                  {job.status === 'completed' ? <CheckCircle2 size={16} /> : <Upload size={15} />}
                </span>
                <span className="global-notification-item-copy">
                  <strong>{job.title}</strong>
                  <span>{job.status === 'queued' ? 'En attente' : job.status === 'processing' ? 'En cours' : job.status === 'completed' ? 'Terminé' : job.status === 'failed' ? 'Échec' : job.status}</span>
                  {job.status === 'processing' && <small>{Math.max(0, Math.min(100, Number(job.progress || 0)))}% terminé</small>}
                </span>
                <ChevronRight size={16} color="#94a3b8" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
