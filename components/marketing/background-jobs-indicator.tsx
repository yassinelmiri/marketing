'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronRight, Upload } from 'lucide-react'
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
    const interval = window.setInterval(() => void poll(), 8000)
    return () => { alive = false; window.clearInterval(interval) }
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
    <div style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Afficher les imports et tâches en arrière-plan"
        title={activeCount ? activeCount + ' tâche(s) active(s) — progression moyenne ' + avgProgress + '%' : 'Afficher les imports et tâches'}
        onClick={() => setOpen((value) => !value)}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap', padding: '4px 6px', borderRadius: 10, border: open ? '1px solid #ddd6fe' : '1px solid transparent', background: open ? '#f5f3ff' : 'transparent', cursor: 'pointer' }}
      >
        {activeCount ? <CircularProgress value={avgProgress} /> : <Upload size={21} color="#7955d9" />}
        {activeCount > 0 && <span style={{ fontSize: 12, color: '#7955d9', fontWeight: 700 }}>{activeCount}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Imports et tâches en arrière-plan" style={{ position: 'absolute', zIndex: 80, top: 'calc(100% + 12px)', right: 0, width: 'min(360px, calc(100vw - 32px))', maxHeight: 420, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 14, background: '#fff', boxShadow: '0 18px 48px rgba(15,23,42,.16)', color: '#0f172a' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid #e2e8f0' }}>
            <div><strong style={{ display: 'block', fontSize: 14 }}>Imports & tâches</strong><small style={{ color: '#64748b' }}>{activeCount} en cours</small></div>
            <button type="button" onClick={() => { setOpen(false); onNavigate('listes') }} style={{ border: 0, background: 'transparent', color: '#6d4bc3', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Voir les contacts</button>
          </div>
          {recentJobs.length === 0 ? (
            <p style={{ padding: 18, margin: 0, color: '#64748b', fontSize: 13 }}>Aucun import ou traitement récent.</p>
          ) : recentJobs.map((job) => (
            <button key={job.id} type="button" onClick={() => { setOpen(false); onNavigate(viewForJob(job)) }} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 15px', border: 0, borderBottom: '1px solid #f1f5f9', background: 'transparent', textAlign: 'left', cursor: 'pointer' }}>
              <span style={{ width: 30, height: 30, display: 'grid', placeItems: 'center', borderRadius: 9, background: job.status === 'failed' ? '#fef2f2' : job.status === 'completed' ? '#f0fdf4' : '#f5f3ff', color: job.status === 'failed' ? '#dc2626' : job.status === 'completed' ? '#16a34a' : '#7955d9', flex: '0 0 30px' }}>
                {job.status === 'completed' ? <CheckCircle2 size={16} /> : <Upload size={15} />}
              </span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, color: '#0f172a' }}>{job.title}</strong>
                <small style={{ color: '#64748b', fontSize: 11 }}>{job.status === 'queued' ? 'En attente' : job.status === 'processing' ? 'En cours' : job.status === 'completed' ? 'Terminé' : job.status === 'failed' ? 'Échec' : job.status}</small>
              </span>
              <ChevronRight size={16} color="#94a3b8" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
