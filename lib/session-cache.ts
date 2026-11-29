'use client'

type SessionCacheEntry<T> = {
  version: 1
  expiresAt: number
  value: T
}

const CACHE_PREFIX = 'anntel:session-cache:v1:'

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

/** Read a short-lived, tab-scoped cache entry. Never use this for secrets or auth. */
export function readSessionCache<T>(key: string): T | null {
  const storage = getStorage()
  if (!storage) return null

  try {
    const raw = storage.getItem(CACHE_PREFIX + key)
    if (!raw) return null
    const entry = JSON.parse(raw) as SessionCacheEntry<T>
    if (entry.version !== 1 || !Number.isFinite(entry.expiresAt) || entry.expiresAt <= Date.now()) {
      storage.removeItem(CACHE_PREFIX + key)
      return null
    }
    return entry.value ?? null
  } catch {
    try { storage.removeItem(CACHE_PREFIX + key) } catch {}
    return null
  }
}

/** Write a short-lived cache entry. Storage quota/security errors are non-fatal. */
export function writeSessionCache<T>(key: string, value: T, ttlMs: number): void {
  const storage = getStorage()
  if (!storage || ttlMs <= 0) return

  try {
    const entry: SessionCacheEntry<T> = {
      version: 1,
      expiresAt: Date.now() + ttlMs,
      value,
    }
    storage.setItem(CACHE_PREFIX + key, JSON.stringify(entry))
  } catch {
    // Caching must never prevent the application from working.
  }
}

export function removeSessionCache(key: string): void {
  const storage = getStorage()
  if (!storage) return
  try { storage.removeItem(CACHE_PREFIX + key) } catch {}
}

export function clearSessionCacheForUser(userId: number | string): void {
  const storage = getStorage()
  if (!storage) return
  const userPrefix = CACHE_PREFIX + String(userId) + ':'
  try {
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index)
      if (key?.startsWith(userPrefix)) storage.removeItem(key)
    }
  } catch {
    // Ignore storage access errors.
  }
}
