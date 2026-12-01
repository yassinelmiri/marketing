'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Job = { id: string; title: string; status: string; progress: number; module: string; job_type?: string }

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

export function BackgroundJobsIndicator() {
  const [activeJobs, setActiveJobs] = useState<Job[]>([])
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
        setActiveJobs(jobs.filter((job) => ['queued', 'processing'].includes(job.status)))
        const current = new Map(jobs.map((job) => [job.id, job.status]))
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

  return (
    <div
      role="status"
      aria-live="polite"
      title={activeCount ? activeCount + ' tâche(s) active(s) — progression moyenne ' + avgProgress + '%' : 'Consulter les tâches en arrière-plan'}
      aria-label={activeCount ? activeCount + ' tâche(s) active(s), progression moyenne ' + avgProgress + '%' : 'Centre des tâches en arrière-plan'}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap', padding: '4px 6px', borderRadius: 10, border: '1px solid transparent', background: 'transparent', cursor: 'pointer' }}
    >
      {activeCount ? <CircularProgress value={avgProgress} /> : <CheckCircle2 size={21} color="#16a34a" />}
      {activeCount > 0 && <span style={{ fontSize: 12, color: '#7955d9', fontWeight: 700 }}>{activeCount}</span>}
    </div>
  )
}
