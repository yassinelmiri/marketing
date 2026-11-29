'use client'

import { useEffect, useState } from 'react'
import {
  buildDashboardModuleStats,
  createEmptyDashboardModuleStats,
  type DashboardModuleStats,
} from '@/lib/dashboard/view-utils'
import { readSessionCache, writeSessionCache } from '@/lib/session-cache'

type CachedModuleStats = { stats: DashboardModuleStats; error: string; updatedAt: string }
const CACHE_TTL = 60_000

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

    const loadModules = async () => {
      const [emailResult, whatsappResult, tasksResult] = await Promise.allSettled([
        fetch('/api/email/send', { cache: 'no-store' }).then(async (response) => {
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || 'Email indisponible')
          return data
        }),
        fetch('/api/whatsapp/campaigns', { cache: 'no-store' }).then(async (response) => {
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || 'WhatsApp indisponible')
          return data
        }),
        fetch('/api/tasks', { cache: 'no-store' }).then(async (response) => {
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || 'Tâches indisponibles')
          return data
        }),
      ])

      if (!active) return

      const failures = [emailResult, whatsappResult, tasksResult]
        .filter((result) => result.status === 'rejected').length
      const nextError = failures
        ? `${failures} module(s) n'ont pas pu charger leurs statistiques selon vos accès.`
        : ''
      const nextStats = buildDashboardModuleStats({
        email: emailResult.status === 'fulfilled' ? emailResult.value : null,
        whatsapp: whatsappResult.status === 'fulfilled' ? whatsappResult.value : null,
        tasks: tasksResult.status === 'fulfilled' ? tasksResult.value : null,
      })
      const updatedAt = new Date()

      setModuleStats(nextStats)
      setModuleError(nextError)
      setLastUpdated(updatedAt)
      writeSessionCache<CachedModuleStats>(cacheKey, {
        stats: nextStats,
        error: nextError,
        updatedAt: updatedAt.toISOString(),
      }, CACHE_TTL)
    }

    const cached = readSessionCache<CachedModuleStats>(cacheKey)
    if (!cached) void loadModules()
    const interval = window.setInterval(() => void loadModules(), CACHE_TTL)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [isAdmin, cacheKey])

  return { moduleStats, moduleError, lastUpdated }
}
