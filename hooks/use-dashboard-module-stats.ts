'use client'

import { useEffect, useState } from 'react'
import {
  buildDashboardModuleStats,
  createEmptyDashboardModuleStats,
  type DashboardModuleStats,
} from '@/lib/dashboard/view-utils'
import { readSessionCache, writeSessionCache } from '@/lib/session-cache'

type CachedModuleStats = { stats: DashboardModuleStats; error: string; updatedAt: string }
const CACHE_TTL = 5 * 60_000
const REFRESH_INTERVAL = 60_000

export function useDashboardModuleStats(isAdmin: boolean, userId: number | string) {
  const cacheKey = `${userId}:dashboard:module-stats`
  const [moduleStats, setModuleStats] = useState<DashboardModuleStats>(() =>
    readSessionCache<CachedModuleStats>(cacheKey)?.stats ?? createEmptyDashboardModuleStats(),
  )
  const [moduleError, setModuleError] = useState(() =>
    readSessionCache<CachedModuleStats>(cacheKey)?.error ?? '',
  )
  const [lastUpdated, setLastUpdated] = useState<Date | null>(() => {
    const cached = readSessionCache<CachedModuleStats>(cacheKey)
    return cached?.updatedAt ? new Date(cached.updatedAt) : null
  })

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    let pending = 0
    let failures = 0
    let inFlight = false
    const latest = { ...moduleStats }

    const persist = () => {
      if (!active) return
      const updatedAt = new Date()
      setLastUpdated(updatedAt)
      setModuleError(failures ? `${failures} module(s) n'ont pas pu charger leurs statistiques selon vos accès.` : '')
      writeSessionCache<CachedModuleStats>(cacheKey, {
        stats: latest,
        error: failures ? `${failures} module(s) n'ont pas pu charger leurs statistiques selon vos accès.` : '',
        updatedAt: updatedAt.toISOString(),
      }, CACHE_TTL)
    }

    const loadOne = async (
      endpoint: string,
      key: keyof DashboardModuleStats,
    ) => {
      try {
        const response = await fetch(endpoint, { cache: 'no-store' })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Statistique indisponible')
        if (!active) return
        const partial = buildDashboardModuleStats({
          email: key === 'email' ? data : null,
          whatsapp: key === 'whatsapp' ? data : null,
          tasks: key === 'tasks' ? data : null,
          sms: key === 'sms' ? data : null,
        })
        latest[key] = partial[key] as never
        setModuleStats((current) => ({ ...current, [key]: partial[key] }))
      } catch {
        failures++
      } finally {
        pending--
        if (pending === 0) {
          inFlight = false
          persist()
        }
      }
    }

    const loadModules = () => {
      if (inFlight) return
      inFlight = true
      failures = 0
      pending = 4
      void loadOne('/api/email/send', 'email')
      void loadOne('/api/whatsapp/campaigns', 'whatsapp')
      void loadOne('/api/tasks', 'tasks')
      void loadOne('/api/sms/stats', 'sms')
    }

    // Afficher immédiatement le cache, puis actualiser chaque module dès
    // que sa propre réponse arrive, sans attendre le plus lent des trois.
    loadModules()
    const interval = window.setInterval(loadModules, REFRESH_INTERVAL)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  // moduleStats is intentionally read as the initial snapshot only.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, cacheKey])

  return { moduleStats, moduleError, lastUpdated }
}
