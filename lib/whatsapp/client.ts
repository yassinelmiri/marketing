// lib/whatsapp/client.ts
import { Client, LocalAuth } from 'whatsapp-web.js'
import qrcode from 'qrcode'

const globalForWhatsApp = globalThis as unknown as {
  whatsappClient: Client | undefined
  whatsappReady: boolean | undefined
  whatsappReadyPromise: Promise<void> | undefined
  whatsappQrDataUrl: string | null | undefined
}

export function getWhatsAppStatus() {
  return {
    ready: globalForWhatsApp.whatsappReady ?? false,
    qrDataUrl: globalForWhatsApp.whatsappQrDataUrl ?? null,
  }
}

export async function getWhatsAppClient(): Promise<Client> {
  if (globalForWhatsApp.whatsappClient && globalForWhatsApp.whatsappReady) {
    return globalForWhatsApp.whatsappClient
  }
  if (globalForWhatsApp.whatsappReadyPromise) {
    await globalForWhatsApp.whatsappReadyPromise
    return globalForWhatsApp.whatsappClient!
  }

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

  globalForWhatsApp.whatsappReadyPromise = new Promise<void>((resolve) => {
    client.on('qr', async (qr) => {
      console.log('[WhatsApp] تم إنشاء رمز QR، يرجى مسحه في الواجهة.')
      globalForWhatsApp.whatsappQrDataUrl = await qrcode.toDataURL(qr, { width: 300, margin: 2 })
    })

    client.on('ready', () => {
      console.log('[WhatsApp] العميل جاهز.')
      globalForWhatsApp.whatsappReady = true
      globalForWhatsApp.whatsappQrDataUrl = null
      resolve()
    })

    client.on('auth_failure', (msg) => {
      console.error('[WhatsApp] فشل المصادقة:', msg)
    })
  })

  client.initialize()
  await globalForWhatsApp.whatsappReadyPromise
  return client
}