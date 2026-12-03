import { NextResponse } from 'next/server'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { getWhatsAppStatus, getWhatsAppClient, stopWhatsAppClient, isWhatsAppServerless } from '@/lib/whatsapp/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function authorize() {
  const user = await getCurrentUser()
  if (!user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) } as const
  if (Number(user.role_id) !== 1 && !(await hasPermission(user, 'whatsapp.access'))) {
    return { response: NextResponse.json({ error: 'Accès WhatsApp refusé.' }, { status: 403 }) } as const
  }
  return { userId: Number(user.id) } as const
}

function statusPayload(userId: number) {
  const status = getWhatsAppStatus(userId)
  return {
    ready: status.ready,
    connecting: status.connecting,
    qr: status.qrDataUrl,
    error: status.error,
    logs: status.logs,
    platform: 'persistent-node',
    qrSupported: true,
  }
}

export async function GET() {
  const auth = await authorize()
  if ('response' in auth) return auth.response
  if (isWhatsAppServerless()) {
    return NextResponse.json({
      ready: false,
      connecting: false,
      qr: null,
      error: 'WhatsApp Web nécessite un processus Node.js persistant.',
      logs: [],
      platform: 'serverless',
      qrSupported: false,
    }, { headers: { 'Cache-Control': 'no-store' } })
  }
  return NextResponse.json(statusPayload(auth.userId), {
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function POST() {
  const auth = await authorize()
  if ('response' in auth) return auth.response
  if (isWhatsAppServerless()) {
    return NextResponse.json({
      error: 'WhatsApp Web nécessite un processus Node.js persistant.',
      ready: false,
      connecting: false,
      qr: null,
      platform: 'serverless',
      qrSupported: false,
    }, { status: 503 })
  }

  // Start Chromium in the background: the browser request must not wait for
  // the full WhatsApp Web initialization before returning to the dashboard.
  void getWhatsAppClient(auth.userId).catch((error) => {
    console.error('[WhatsApp start] initialization rejected for user ' + auth.userId + ':', error)
  })

  return NextResponse.json(statusPayload(auth.userId), {
    status: 202,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function DELETE() {
  const auth = await authorize()
  if ('response' in auth) return auth.response
  if (isWhatsAppServerless()) {
    return NextResponse.json({ error: 'WhatsApp Web nécessite un processus Node.js persistant.' }, { status: 503 })
  }

  try {
    const status = await stopWhatsAppClient(auth.userId)
    return NextResponse.json({
      ready: status.ready,
      connecting: status.connecting,
      qr: status.qrDataUrl,
      error: status.error,
      logs: status.logs,
      platform: 'persistent-node',
      qrSupported: true,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Impossible d’arrêter WhatsApp.' }, { status: 500 })
  }
}
