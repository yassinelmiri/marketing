'use client'

import { useEffect, useRef, useState } from 'react'
import { Activity, CheckCircle2, AlertCircle } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

type Job = { id: string; title: string; status: string; progress: number; module: string }

export function BackgroundJobsIndicator({ onOpen }: { onOpen: () => void }) {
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
  const avgProgress = activeCount ? Math.round(activeJobs.reduce((sum, job) => sum + Number(job.progress || 0), 0) / activeCount) : 0

  return (
    <button
      type="button"
      onClick={onOpen}
      className="workspace-secondary"
      title="Consulter les tâches en arrière-plan"
      aria-label={activeCount ? activeCount + ' tâche(s) active(s), progression moyenne ' + avgProgress + '%' : 'Centre des tâches en arrière-plan'}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap', padding: '8px 11px', borderRadius: 12, border: '1px solid ' + (activeCount ? 'rgba(124,91,220,.3)' : 'var(--border,#e5e7eb)'), background: activeCount ? 'rgba(124,91,220,.08)' : 'transparent' }}
    >
      {activeCount ? <Activity size={16} color="#7955d9" /> : <CheckCircle2 size={16} color="#64748b" />}
      <span style={{ fontSize: 12, fontWeight: 600 }}>{activeCount ? activeCount + ' en cours' : 'Tâches'}</span>
      {activeCount > 0 && <span style={{ fontSize: 11, color: '#7955d9', fontWeight: 700 }}>{avgProgress}%</span>}
    </button>
  )
}
