import 'server-only'

import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'

function encryptionKey() {
  const raw = process.env.META_TOKEN_ENCRYPTION_KEY ?? ''
  if (!/^[a-fA-F0-9]{64}$/.test(raw)) {
    throw new Error('META_TOKEN_ENCRYPTION_KEY doit contenir 64 caractères hexadécimaux.')
  }
  return Buffer.from(raw, 'hex')
}

export function encryptMetaToken(token: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64')).join('.')
}

export function decryptMetaToken(value: string) {
  const [ivText, tagText, encryptedText] = value.split('.')
  if (!ivText || !tagText || !encryptedText) throw new Error('Jeton Meta chiffré invalide.')
  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), Buffer.from(ivText, 'base64'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64')), decipher.final()]).toString('utf8')
}

export function hashOAuthState(state: string) {
  return createHash('sha256').update(state).digest('hex')
}

export function metaGraphVersion() {
  const version = process.env.META_GRAPH_API_VERSION ?? 'v27.0'
  if (!/^v\d+\.0$/.test(version)) throw new Error('META_GRAPH_API_VERSION invalide.')
  return version
}

export async function metaGraphGet<T = Record<string, unknown>>(path: string, accessToken: string): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${metaGraphVersion()}/${path.replace(/^\//, '')}`)
  url.searchParams.set('access_token', accessToken)
  const response = await fetch(url, { cache: 'no-store' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || (data as { error?: { message?: string } }).error) {
    const message = (data as { error?: { message?: string } }).error?.message
    throw new Error(message || `Meta Graph API a répondu HTTP ${response.status}.`)
  }
  return data as T
}

export async function metaGraphPost<T = Record<string, unknown>>(path: string, accessToken: string, fields: Record<string, string>): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${metaGraphVersion()}/${path.replace(/^\//, '')}`)
  const body = new URLSearchParams({ ...fields, access_token: accessToken })
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, cache: 'no-store' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || (data as { error?: { message?: string } }).error) {
    const message = (data as { error?: { message?: string } }).error?.message
    throw new Error(message || `Meta Graph API a répondu HTTP ${response.status}.`)
  }
  return data as T
}
