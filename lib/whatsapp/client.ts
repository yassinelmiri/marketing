import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { Client, RemoteAuth, type Store } from 'whatsapp-web.js'
import qrcode from 'qrcode'
import { createAdminClient } from '@/lib/supabase/admin'

type WhatsAppDiagnostic = { at: string; level: 'info' | 'warn' | 'error'; message: string }
type WhatsAppRuntime = {
  client?: Client
  ready: boolean
  qrDataUrl: string | null
  error: string | null
  logs: WhatsAppDiagnostic[]
  initialization?: Promise<Client>
}

const globalForWhatsApp = globalThis as typeof globalThis & {
  whatsappRuntimes?: Map<number, WhatsAppRuntime>
}

const SESSION_BUCKET = 'whatsapp-sessions'
const SESSION_DATA_PATH = path.resolve(process.cwd(), '.wwebjs_auth')
const BACKUP_INTERVAL_MS = 5 * 60 * 1000

function runtimes() {
  globalForWhatsApp.whatsappRuntimes ??= new Map<number, WhatsAppRuntime>()
  return globalForWhatsApp.whatsappRuntimes
}

function runtimeFor(userId: number) {
  const map = runtimes()
  let runtime = map.get(userId)
  if (!runtime) {
    runtime = { ready: false, qrDataUrl: null, error: null, logs: [] }
    map.set(userId, runtime)
  }
  return runtime
}

function addLog(userId: number, level: WhatsAppDiagnostic['level'], message: string) {
  const runtime = runtimeFor(userId)
  runtime.logs = [...runtime.logs, { at: new Date().toISOString(), level, message }].slice(-40)
  const prefix = '[WhatsApp user ' + userId + ']'
  if (level === 'error') console.error(prefix, message)
  else if (level === 'warn') console.warn(prefix, message)
  else console.info(prefix, message)
}

function getEncryptionKey() {
  const value = process.env.WHATSAPP_SESSION_ENCRYPTION_KEY || ''
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error('WHATSAPP_SESSION_ENCRYPTION_KEY doit contenir exactement 64 caractères hexadécimaux.')
  }
  return Buffer.from(value, 'hex')
}

function encryptSession(plain: Buffer) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([Buffer.from('WAS1'), iv, cipher.getAuthTag(), encrypted])
}

function decryptSession(payload: Buffer) {
  if (payload.length < 32 || payload.subarray(0, 4).toString() !== 'WAS1') {
    throw new Error('Archive WhatsApp distante invalide.')
  }
  const iv = payload.subarray(4, 16)
  const tag = payload.subarray(16, 32)
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()])
}

function sessionObjectPath(session: string) {
  // whatsapp-web.js RemoteAuth names profiles "RemoteAuth-<clientId>".
  // clientId is generated below as "user_<user_profiles.id>".
  const match = /^RemoteAuth-user_(\d+)$/.exec(session)
  if (!match) {
    throw new Error('Identifiant de session WhatsApp invalide: format RemoteAuth utilisateur inattendu.')
  }
  return match[1] + '/session.enc'
}

class SupabaseWhatsAppSessionStore implements Store {
  async sessionExists({ session }: { session: string }) {
    const objectPath = sessionObjectPath(session)
    const { data, error } = await createAdminClient().storage.from(SESSION_BUCKET).list(path.dirname(objectPath), {
      search: path.basename(objectPath),
      limit: 1,
    })
    if (error) throw error
    return Boolean(data?.some((item) => item.name === path.basename(objectPath)))
  }

  async save({ session }: { session: string }) {
    const objectPath = sessionObjectPath(session)
    const archivePath = path.join(SESSION_DATA_PATH, session + '.zip')
    const archive = await fs.readFile(archivePath)
    const encrypted = encryptSession(archive)
    const admin = createAdminClient()
    const { error } = await admin.storage.from(SESSION_BUCKET).upload(objectPath, encrypted, {
      contentType: 'application/octet-stream',
      upsert: true,
    })
    if (error) throw error
  }

  async extract({ session, path: destination }: { session: string; path: string }) {
    const objectPath = sessionObjectPath(session)
    const { data, error } = await createAdminClient().storage.from(SESSION_BUCKET).download(objectPath)
    if (error || !data) throw error || new Error('Session WhatsApp distante introuvable.')
    const encrypted = Buffer.from(await data.arrayBuffer())
    const archive = decryptSession(encrypted)
    await fs.mkdir(path.dirname(destination), { recursive: true })
    await fs.writeFile(destination, archive)
  }

  async delete({ session }: { session: string }) {
    const { error } = await createAdminClient().storage.from(SESSION_BUCKET).remove([sessionObjectPath(session)])
    if (error) throw error
  }
}

const sessionStore = new SupabaseWhatsAppSessionStore()

export function isWhatsAppServerless() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)
}

export function getWhatsAppStatus(userId: number) {
  const runtime = runtimeFor(userId)
  return {
    ready: runtime.ready,
    qrDataUrl: runtime.qrDataUrl,
    error: runtime.error,
    logs: runtime.logs,
  }
}

async function saveConnectionState(userId: number, values: Record<string, unknown>) {
  const { error } = await createAdminClient().from('whatsapp_connections').upsert({
    user_id: userId,
    ...values,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  if (error) throw error
}

export async function getWhatsAppClient(userId: number): Promise<Client> {
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('Utilisateur WhatsApp invalide.')
  if (isWhatsAppServerless()) {
    throw new Error('WhatsApp Web nécessite un processus Node.js persistant.')
  }

  // Fail before launching Chromium if the encryption key is missing or malformed.
  getEncryptionKey()

  const runtime = runtimeFor(userId)
  // Reuse a client while its QR is pending; status polling must never spawn another browser.
  if (runtime.client) return runtime.client
  if (runtime.initialization) return runtime.initialization

  runtime.initialization = (async () => {
    addLog(userId, 'info', 'Initialisation de la session WhatsApp personnelle.')
    runtime.error = null
    runtime.qrDataUrl = null
    await saveConnectionState(userId, { status: 'connecting', last_error: null })

    const client = new Client({
      authStrategy: new RemoteAuth({
        clientId: 'user_' + userId,
        dataPath: SESSION_DATA_PATH,
        store: sessionStore,
        backupSyncIntervalMs: BACKUP_INTERVAL_MS,
      }),
      puppeteer: {
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      },
    })
    runtime.client = client

    client.on('qr', async (qr) => {
      try {
        runtime.qrDataUrl = await qrcode.toDataURL(qr, { width: 300, margin: 2 })
        runtime.error = null
        addLog(userId, 'info', 'QR personnel généré; en attente du scan.')
        await saveConnectionState(userId, { status: 'qr_required', last_error: null })
      } catch (error) {
        runtime.error = error instanceof Error ? error.message : String(error)
        addLog(userId, 'error', runtime.error)
      }
    })

    client.on('ready', async () => {
      runtime.ready = true
      runtime.qrDataUrl = null
      runtime.error = null
      addLog(userId, 'info', 'Session WhatsApp personnelle connectée.')
      const phone = String((client.info as unknown as { wid?: { user?: string } } | undefined)?.wid?.user || '')
      await saveConnectionState(userId, {
        status: 'connected',
        phone_number: phone || null,
        last_connected_at: new Date().toISOString(),
        last_error: null,
      }).catch((error) => addLog(userId, 'error', 'État de connexion non sauvegardé: ' + String(error)))
    })

    client.on('auth_failure', async (message) => {
      runtime.ready = false
      runtime.error = 'Échec de l’authentification WhatsApp: ' + String(message)
      addLog(userId, 'error', runtime.error)
      await saveConnectionState(userId, { status: 'auth_failed', last_error: runtime.error })
        .catch((error) => addLog(userId, 'error', 'État auth_failed non sauvegardé: ' + String(error)))
    })

    client.on('disconnected', async (reason) => {
      runtime.ready = false
      runtime.error = 'WhatsApp déconnecté: ' + String(reason)
      addLog(userId, 'warn', runtime.error)
      await saveConnectionState(userId, { status: 'disconnected', last_error: runtime.error })
        .catch((error) => addLog(userId, 'error', 'État disconnected non sauvegardé: ' + String(error)))
    })

    client.on('remote_session_saved', () => addLog(userId, 'info', 'Session chiffrée sauvegardée dans Supabase Storage.'))
    client.on('error', (error) => {
      runtime.error = error instanceof Error ? error.message : String(error)
      addLog(userId, 'error', runtime.error)
    })

    try {
      await client.initialize()
      return client
    } catch (error) {
      runtime.client = undefined
      runtime.ready = false
      runtime.error = error instanceof Error ? error.message : String(error)
      addLog(userId, 'error', 'Initialisation WhatsApp échouée: ' + runtime.error)
      await saveConnectionState(userId, { status: 'error', last_error: runtime.error }).catch(() => undefined)
      throw error
    } finally {
      runtime.initialization = undefined
    }
  })()

  return runtime.initialization
}
