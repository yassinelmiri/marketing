// lib/whatsapp/client.js
const { Client, LocalAuth } = require('whatsapp-web.js')
const qrcode = require('qrcode-terminal')

const globalForWhatsApp = globalThis

function getWhatsAppClient() {
  if (globalForWhatsApp.whatsappClient) {
    return globalForWhatsApp.whatsappClient
  }

  const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    },
  })

  client.on('qr', (qr) => {
    console.log('[WhatsApp] يرجى مسح رمز QR أدناه:')
    qrcode.generate(qr, { small: true })
  })

  client.on('ready', () => {
    console.log('[WhatsApp] العميل جاهز، يمكن الإرسال.')
  })

  client.on('auth_failure', (msg) => {
    console.error('[WhatsApp] فشل المصادقة:', msg)
  })

  client.initialize()
  globalForWhatsApp.whatsappClient = client
  return client
}

module.exports = { getWhatsAppClient }