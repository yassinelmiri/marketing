// app/api/whatsapp/status/route.ts
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getWhatsAppStatus, getWhatsAppClient, isWhatsAppServerless } from '@/lib/whatsapp/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function authorize() {
  const session = await createClient()
  const { data: auth, error: authError } = await session.auth.getUser()
  if (authError || !auth.user) {
    return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) }
  }
  return { ok: true as const }
}

export async function GET() {
  const auth = await authorize()
  if ('response' in auth) return auth.response

  const serverless = isWhatsAppServerless()
  if (!serverless) {
    // Start the WhatsApp client without holding the status polling request open.
    void getWhatsAppClient().catch((error) => {
      console.error('[WhatsApp status] initialization rejected:', error)
    })
  }

  const status = getWhatsAppStatus()
  return NextResponse.json({
    ready: status.ready,
    qr: status.qrDataUrl,
    error: serverless
      ? 'WhatsApp Web QR login requires a persistent Node.js service. Vercel serverless functions cannot keep the Puppeteer/WhatsApp session alive.'
      : status.error,
    logs: status.logs,
    platform: serverless ? 'serverless' : 'persistent-node',
    qrSupported: !serverless,
  }, { headers: { 'Cache-Control': 'no-store' } })
}
