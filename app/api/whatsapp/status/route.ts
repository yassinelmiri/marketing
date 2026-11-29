// app/api/whatsapp/status/route.ts
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getWhatsAppStatus, getWhatsAppClient } from '@/lib/whatsapp/client'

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

  // تشغيل التهيئة دون انتظار الاكتمال
  void getWhatsAppClient().catch(() => {})

  const status = getWhatsAppStatus()
  return NextResponse.json({
    ready: status.ready,
    qr: status.qrDataUrl,
  }, { headers: { 'Cache-Control': 'no-store' } })
}