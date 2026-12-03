import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { Client, RemoteAuth, type Store } from 'whatsapp-web.js'
import qrcode from 'qrcode'
import { db } from '@/lib/db'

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

// Keep browser profiles and encrypted backups outside the Next.js project tree.
// Turbopack must never treat live Chromium profile files as build-time assets.
const WHATSAPP_DATA_ROOT = path.resolve(
  process.env.WHATSAPP_DATA_DIR || path.join(os.homedir(), '.local', 'share', 'marketflow', 'whatsapp'),
)
const SESSION_DATA_PATH = path.join(WHATSAPP_DATA_ROOT, 'auth')
const SESSION_BACKUP_PATH = path.join(WHATSAPP_DATA_ROOT, 'remote')
const LEGACY_SESSION_DATA_PATH = path.resolve(process.cwd(), '.wwebjs_auth')
const LEGACY_SESSION_BACKUP_PATH = path.resolve(process.cwd(), '.wwebjs_remote')
const BACKUP_INTERVAL_MS = 5 * 60 * 1000

let dataPathsReady: Promise<void> | undefined

async function ensureWhatsAppDataPaths() {
  if (!dataPathsReady) {
    dataPathsReady = (async () => {
      await fs.mkdir(WHATSAPP_DATA_ROOT, { recursive: true, mode: 0o700 })
      // One-time, non-destructive migration: preserve existing user sessions and
      // encrypted backups when moving them out of the repository.
      for (const [legacyPath, targetPath] of [
        [LEGACY_SESSION_DATA_PATH, SESSION_DATA_PATH],
        [LEGACY_SESSION_BACKUP_PATH, SESSION_BACKUP_PATH],
      ]) {
        try {
          await fs.access(targetPath)
          continue
        } catch {
          // Target does not exist yet; check whether a legacy directory exists.
        }
        try {
          await fs.access(legacyPath)
          await fs.cp(legacyPath, targetPath, { recursive: true, errorOnExist: false, force: false })
          await fs.chmod(targetPath, 0o700)
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code
          if (code !== 'ENOENT') throw error
        }
      }
    })().catch((error) => {
      dataPathsReady = undefined
      throw error
    })
  }
  await dataPathsReady
}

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

class LocalWhatsAppSessionStore implements Store {
  private backupPath(session: string) {
    return path.join(SESSION_BACKUP_PATH, sessionObjectPath(session))
  }

  async sessionExists({ session }: { session: string }) {
    try {
      await fs.access(this.backupPath(session))
      return true
    } catch {
      return false
    }
  }

  async save({ session }: { session: string }) {
    const archivePath = path.join(SESSION_DATA_PATH, session + '.zip')
    const archive = await fs.readFile(archivePath)
    const encrypted = encryptSession(archive)
    const destination = this.backupPath(session)
    await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 })
    const temporary = destination + '.tmp'
    await fs.writeFile(temporary, encrypted, { mode: 0o600 })
    await fs.rename(temporary, destination)
  }

  async extract({ session, path: destination }: { session: string; path: string }) {
    const encrypted = await fs.readFile(this.backupPath(session))
    const archive = decryptSession(encrypted)
    await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 })
    await fs.writeFile(destination, archive, { mode: 0o600 })
  }

  async delete({ session }: { session: string }) {
    await fs.rm(this.backupPath(session), { force: true })
  }
}
const sessionStore = new LocalWhatsAppSessionStore()

export function isWhatsAppServerless() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)
}

export function getWhatsAppStatus(userId: number) {
  const runtime = runtimeFor(userId)
  return {
    ready: runtime.ready,
    connecting: !runtime.ready && !runtime.qrDataUrl && !runtime.error && Boolean(runtime.initialization || runtime.client),
    qrDataUrl: runtime.qrDataUrl,
    error: runtime.error,
    logs: runtime.logs,
  }
}

async function saveConnectionState(userId: number, values: Record<string, unknown>) {
  const status = typeof values.status === 'string' ? values.status : 'disconnected'
  const phone = typeof values.phone_number === 'string' ? values.phone_number : null
  const connected = values.last_connected_at instanceof Date || typeof values.last_connected_at === 'string'
    ? values.last_connected_at : null
  const error = typeof values.last_error === 'string' ? values.last_error : null
  await db.query(
    `INSERT INTO whatsapp_connections (user_id,status,phone_number,last_connected_at,last_error,updated_at)
     VALUES ($1,$2,$3,$4,$5,now())
     ON CONFLICT (user_id) DO UPDATE SET status=EXCLUDED.status,phone_number=COALESCE(EXCLUDED.phone_number,whatsapp_connections.phone_number),
       last_connected_at=COALESCE(EXCLUDED.last_connected_at,whatsapp_connections.last_connected_at),
       last_error=EXCLUDED.last_error,updated_at=now()`,
    [userId,status,phone,connected,error],
  )
}

export async function getWhatsAppClient(userId: number): Promise<Client> {
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('Utilisateur WhatsApp invalide.')
  if (isWhatsAppServerless()) {
    throw new Error('WhatsApp Web nécessite un processus Node.js persistant.')
  }

  // Fail before launching Chromium if the encryption key is missing or malformed.
  getEncryptionKey()
  await ensureWhatsAppDataPaths()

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

    client.on('remote_session_saved', () => addLog(userId, 'info', 'Session chiffrée sauvegardée sur le serveur local.'))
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
