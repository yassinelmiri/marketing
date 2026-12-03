'use client'

import { useEffect, useState } from 'react'
import { readSessionCache, writeSessionCache } from '@/lib/session-cache'

type SystemHealth = {
  database: {
    name: string
    databases: { name: string; sizeBytes: number }[]
    serverDisk: { totalBytes: number; usedBytes: number; availableBytes: number; usagePercent: number | null; mountPoint: string } | null
    totalRows: number
    sizeBytes: number | null
    limitBytes: number | null
    usagePercent: number | null
    tables: { name: string; rows: number | null; available: boolean }[]
    checkedAt: string
  } | null
  website: {
    responseMs: number | null
    status: 'online' | 'slow' | 'offline'
    checkedAt: string
  } | null
  alerts: { level: 'warning' | 'error'; title: string; detail: string }[]
}

type CachedHealth = {
  systemHealth: SystemHealth
  speedHistory: { time: string; ms: number }[]
}
const CACHE_TTL = 60_000
const emptyHealth: SystemHealth = { database: null, website: null, alerts: [] }

export function useDashboardHealth(isAdmin: boolean, userId: number | string) {
  const cacheKey = `${userId}:dashboard:system-health`
  const [systemHealth, setSystemHealth] = useState<SystemHealth>(() =>
    readSessionCache<CachedHealth>(cacheKey)?.systemHealth ?? emptyHealth,
  )
  const [healthLoading, setHealthLoading] = useState(false)
  const [speedHistory, setSpeedHistory] = useState<{ time: string; ms: number }[]>(() =>
    readSessionCache<CachedHealth>(cacheKey)?.speedHistory ?? [],
  )

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    let healthSnapshot = readSessionCache<CachedHealth>(cacheKey)?.systemHealth ?? emptyHealth
    let historySnapshot = readSessionCache<CachedHealth>(cacheKey)?.speedHistory ?? []

    const persist = () => writeSessionCache<CachedHealth>(cacheKey, {
      systemHealth: healthSnapshot,
      speedHistory: historySnapshot,
    }, CACHE_TTL)

    const loadHealth = async () => {
      setHealthLoading(true)

      const loadDatabase = async () => {
        try {
          const response = await fetch('/api/admin/health', { cache: 'no-store' })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || 'Diagnostic système indisponible')
          healthSnapshot = { ...data, website: healthSnapshot.website }
        } catch (error) {
          healthSnapshot = {
            ...healthSnapshot,
            alerts: [{
              level: 'error',
              title: 'Diagnostic indisponible',
              detail: error instanceof Error ? error.message : 'Impossible de vérifier le système.',
            }],
          }
        }
        if (active) setSystemHealth(healthSnapshot)
      }

      const loadWebsiteSpeed = async () => {
        const started = performance.now()
        try {
          const response = await fetch('/api/health/ping', { cache: 'no-store' })
          const responseMs = Math.round(performance.now() - started)
          healthSnapshot = {
            ...healthSnapshot,
            website: {
              responseMs,
              status: !response.ok ? 'offline' : responseMs > 1500 ? 'slow' : 'online',
              checkedAt: new Date().toISOString(),
            },
          }
          historySnapshot = [...historySnapshot, {
            time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
            ms: responseMs,
          }].slice(-30)
        } catch {
          healthSnapshot = {
            ...healthSnapshot,
            website: { responseMs: null, status: 'offline', checkedAt: new Date().toISOString() },
          }
        }
        if (active) {
          setSystemHealth(healthSnapshot)
          setSpeedHistory(historySnapshot)
        }
      }

      await Promise.all([loadDatabase(), loadWebsiteSpeed()])
      if (active) {
        persist()
        setHealthLoading(false)
      }
    }

    // Always fetch a fresh server measurement on mount; session cache is only a
    // temporary placeholder and must never prevent the database size from updating.
    void loadHealth()
    const interval = window.setInterval(() => void loadHealth(), CACHE_TTL)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [isAdmin, cacheKey])

  return { systemHealth, healthLoading, speedHistory }
}
