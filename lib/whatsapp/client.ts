// lib/whatsapp/client.ts
import { Client, LocalAuth } from 'whatsapp-web.js'
import qrcode from 'qrcode'

type WhatsAppDiagnostic = { at: string; level: 'info' | 'warn' | 'error'; message: string }

const globalForWhatsApp = globalThis as unknown as {
  whatsappClient: Client | undefined
  whatsappReady: boolean | undefined
  whatsappReadyPromise: Promise<void> | undefined
  whatsappQrDataUrl: string | null | undefined
  whatsappLastError: string | null | undefined
  whatsappLogs: WhatsAppDiagnostic[] | undefined
}

function addLog(level: WhatsAppDiagnostic['level'], message: string) {
  const logs = globalForWhatsApp.whatsappLogs ?? []
  logs.push({ at: new Date().toISOString(), level, message })
  globalForWhatsApp.whatsappLogs = logs.slice(-40)
  const prefix = '[WhatsApp diagnostic]'
  if (level === 'error') console.error(prefix, message)
  else if (level === 'warn') console.warn(prefix, message)
  else console.info(prefix, message)
}

export function isWhatsAppServerless() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)
}

export function getWhatsAppStatus() {
  return {
    ready: globalForWhatsApp.whatsappReady ?? false,
    qrDataUrl: globalForWhatsApp.whatsappQrDataUrl ?? null,
    error: globalForWhatsApp.whatsappLastError ?? null,
    logs: globalForWhatsApp.whatsappLogs ?? [],
  }
}

export async function getWhatsAppClient(): Promise<Client> {
  if (isWhatsAppServerless()) {
    const message = 'WhatsApp Web client is not supported in serverless runtime. Run this service on a persistent Node.js host.'
    globalForWhatsApp.whatsappLastError = message
    addLog('error', message)
    throw new Error(message)
  }
  if (globalForWhatsApp.whatsappClient && globalForWhatsApp.whatsappReady) {
    return globalForWhatsApp.whatsappClient
  }
  if (globalForWhatsApp.whatsappReadyPromise) {
    await globalForWhatsApp.whatsappReadyPromise
    if (!globalForWhatsApp.whatsappClient) throw new Error(globalForWhatsApp.whatsappLastError || 'WhatsApp client unavailable')
    return globalForWhatsApp.whatsappClient
  }

  addLog('info', 'Initialisation du client WhatsApp Web (Node.js persistant).')
  globalForWhatsApp.whatsappLastError = null
  const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    },
  })

  globalForWhatsApp.whatsappReady = false
  globalForWhatsApp.whatsappQrDataUrl = null
  globalForWhatsApp.whatsappClient = client

  let settleInitialization!: () => void
  globalForWhatsApp.whatsappReadyPromise = new Promise<void>((resolve) => {
    settleInitialization = resolve
  })

  client.on('qr', async (qr) => {
    addLog('info', 'QR brut reçu de WhatsApp Web; conversion en image en cours.')
    try {
      globalForWhatsApp.whatsappQrDataUrl = await qrcode.toDataURL(qr, { width: 300, margin: 2 })
      globalForWhatsApp.whatsappLastError = null
      addLog('info', 'QR code généré et disponible pour affichage.')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      globalForWhatsApp.whatsappLastError = 'Échec de conversion du QR code: ' + message
      addLog('error', globalForWhatsApp.whatsappLastError)
    } finally {
      settleInitialization()
    }
  })

  client.on('ready', () => {
    addLog('info', 'WhatsApp Web est connecté et prêt.')
    globalForWhatsApp.whatsappReady = true
    globalForWhatsApp.whatsappQrDataUrl = null
    globalForWhatsApp.whatsappLastError = null
    settleInitialization()
  })

  client.on('auth_failure', (msg) => {
    globalForWhatsApp.whatsappLastError = 'Échec de l’authentification WhatsApp: ' + String(msg)
    addLog('error', globalForWhatsApp.whatsappLastError)
    settleInitialization()
  })

  client.on('disconnected', (reason) => {
    globalForWhatsApp.whatsappReady = false
    globalForWhatsApp.whatsappLastError = 'WhatsApp déconnecté: ' + String(reason)
    addLog('warn', globalForWhatsApp.whatsappLastError)
  })

  client.on('loading_screen', (percent, message) => {
    addLog('info', 'Chargement WhatsApp Web: ' + percent + '% — ' + String(message || ''))
  })

  client.on('change_state', (state) => addLog('info', 'État du client WhatsApp: ' + String(state)))
  client.on('error', (error) => {
    const message = error instanceof Error ? error.message : String(error)
    globalForWhatsApp.whatsappLastError = 'Erreur client WhatsApp: ' + message
    addLog('error', globalForWhatsApp.whatsappLastError)
    settleInitialization()
  })

  try {
    const initialization = client.initialize()
    Promise.resolve(initialization).catch((error) => {
      const message = error instanceof Error ? error.message : String(error)
      globalForWhatsApp.whatsappLastError = 'Initialisation WhatsApp échouée: ' + message
      addLog('error', globalForWhatsApp.whatsappLastError)
      settleInitialization()
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    globalForWhatsApp.whatsappLastError = 'Initialisation WhatsApp échouée: ' + message
    addLog('error', globalForWhatsApp.whatsappLastError)
    settleInitialization()
  }

  await globalForWhatsApp.whatsappReadyPromise
  if (!globalForWhatsApp.whatsappClient) throw new Error(globalForWhatsApp.whatsappLastError || 'WhatsApp client unavailable')
  return globalForWhatsApp.whatsappClient
}
