import 'server-only'

import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto'
import { db } from '@/lib/db'

const ALGORITHM = 'aes-256-gcm'

function encryptionKey() {
  // PM2/env files may preserve a trailing CR from Windows CRLF line endings.
  // Normalize surrounding whitespace without changing the actual encryption key.
  const raw = (process.env.META_TOKEN_ENCRYPTION_KEY ?? '').trim()
  if (!/^[a-fA-F0-9]{64}$/.test(raw)) {
    throw new Error('META_TOKEN_ENCRYPTION_KEY doit contenir 64 caractères hexadécimaux.')
  }
  return Buffer.from(raw, 'hex')
}

function encryptSecret(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64')).join('.')
}

function decryptSecret(value: string) {
  const [ivText, tagText, encryptedText] = value.split('.')
  if (!ivText || !tagText || !encryptedText) throw new Error('Secret Meta chiffré invalide.')
  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), Buffer.from(ivText, 'base64'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64')), decipher.final()]).toString('utf8')
}

// Meta App Secrets and access tokens are encrypted with the server master key.
// Never rotate META_TOKEN_ENCRYPTION_KEY without re-encrypting stored credentials.
export function encryptMetaToken(token: string) {
  return encryptSecret(token)
}

export function decryptMetaToken(value: string) {
  return decryptSecret(value)
}

export function encryptMetaSecret(secret: string) {
  return encryptSecret(secret)
}

export type MetaOAuthConfig = {
  appId: string
  appSecret: string
  redirectUri: string
  graphApiVersion: string
}

export async function getMetaOAuthConfig(userId: number | string): Promise<MetaOAuthConfig> {
  // Auth helpers may expose PostgreSQL IDs as strings. Normalize strictly before querying.
  const normalizedUserId = typeof userId === 'number'
    ? userId
    : typeof userId === 'string' && /^\d+$/.test(userId)
      ? Number(userId)
      : Number.NaN
  if (!Number.isSafeInteger(normalizedUserId) || normalizedUserId <= 0) {
    throw new Error('Utilisateur Meta invalide.')
  }
  const result = await db.query(
    `SELECT app_id, encrypted_app_secret, redirect_uri, graph_api_version
       FROM public.social_meta_member_settings WHERE user_id = $1 LIMIT 1`,
    [normalizedUserId],
  )
  const row = result.rows[0]
  if (!row) throw new Error('Vous devez renseigner votre propre Meta App ID et Meta App Secret dans Paramètres.')
  if (!row.app_id || !row.encrypted_app_secret || !row.redirect_uri || !row.graph_api_version) {
    throw new Error('Votre configuration Meta est incomplète. Vérifiez vos paramètres personnels.')
  }
  if (!/^v\d+\.0$/.test(row.graph_api_version)) throw new Error('Version Graph API enregistrée invalide.')
  return {
    appId: String(row.app_id),
    appSecret: decryptSecret(String(row.encrypted_app_secret)),
    redirectUri: String(row.redirect_uri),
    graphApiVersion: String(row.graph_api_version),
  }
}

// Graph API version is deployment-wide; application credentials remain member-specific.
export async function metaGraphVersion() {
  // Normalize CRLF/whitespace from PM2 and env files before validating the version.
  const version = (process.env.META_GRAPH_API_VERSION || 'v27.0').trim()
  if (!/^v\\d+\\.0$/.test(version)) throw new Error('META_GRAPH_API_VERSION invalide.')
  return version
}

export function hashOAuthState(state: string) {
  return createHash('sha256').update(state).digest('hex')
}

export async function metaGraphGet<T = Record<string, unknown>>(path: string, accessToken: string): Promise<T> {
  const version = await metaGraphVersion()
  const url = new URL(`https://graph.facebook.com/${version}/${path.replace(/^\/+/, '')}`)
  url.searchParams.set('access_token', accessToken)
  const response = await fetch(url, { cache: 'no-store' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || (data as { error?: { message?: string } }).error) {
    const message = (data as { error?: { message?: string } }).error?.message
    throw new Error(message || `Meta Graph API a répondu HTTP ${response.status}.`)
  }
  return data as T
}

export async function metaGraphGetAll<T = Record<string, unknown>>(path: string, accessToken: string): Promise<{ data: T[] }> {
  const version = await metaGraphVersion()
  let nextUrl: URL | null = new URL(`https://graph.facebook.com/${version}/${path.replace(/^\/+/, '')}`)
  nextUrl.searchParams.set('access_token', accessToken)
  const visited = new Set<string>()
  const data: T[] = []

  while (nextUrl) {
    if (nextUrl.protocol !== 'https:' || nextUrl.hostname !== 'graph.facebook.com') {
      throw new Error('URL de pagination Meta non autorisée.')
    }
    const currentUrl = nextUrl.toString()
    if (visited.has(currentUrl)) throw new Error('Pagination Meta répétée, arrêt de sécurité.')
    visited.add(currentUrl)

    const response = await fetch(nextUrl, { cache: 'no-store' })
    const payload = await response.json().catch(() => ({})) as {
      data?: T[]
      paging?: { next?: string }
      error?: { message?: string }
    }
    if (!response.ok || payload.error) {
      throw new Error(payload.error?.message || `Meta Graph API a répondu HTTP ${response.status}.`)
    }
    if (!Array.isArray(payload.data)) throw new Error('Réponse de pagination Meta invalide.')
    data.push(...payload.data)
    nextUrl = payload.paging?.next ? new URL(payload.paging.next) : null
  }

  return { data }
}

export async function metaGraphPost<T = Record<string, unknown>>(path: string, accessToken: string, fields: Record<string, string>): Promise<T> {
  const version = await metaGraphVersion()
  const url = new URL(`https://graph.facebook.com/${version}/${path.replace(/^\/+/, '')}`)
  const body = new URLSearchParams({ ...fields, access_token: accessToken })
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, cache: 'no-store' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || (data as { error?: { message?: string } }).error) {
    const message = (data as { error?: { message?: string } }).error?.message
    throw new Error(message || `Meta Graph API a répondu HTTP ${response.status}.`)
  }
  return data as T
}
