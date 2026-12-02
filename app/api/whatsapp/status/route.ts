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
  const { data: profile, error } = await session
    .from('user_profiles')
    .select('id')
    .eq('auth_user_id', auth.user.id)
    .maybeSingle()
  if (error || !profile) {
    return { response: NextResponse.json({ error: 'Profil utilisateur introuvable.' }, { status: 403 }) }
  }
  return { userId: Number(profile.id) } as const
}

export async function GET() {
  const auth = await authorize()
  if ('response' in auth) return auth.response

  const serverless = isWhatsAppServerless()
  if (!serverless) {
    // Each authenticated profile starts/restores only its own RemoteAuth session.
    void getWhatsAppClient(auth.userId).catch((error) => {
      console.error('[WhatsApp status] initialization rejected for user ' + auth.userId + ':', error)
    })
  }

  const status = getWhatsAppStatus(auth.userId)
  return NextResponse.json({
    ready: status.ready,
    qr: status.qrDataUrl,
    error: serverless
      ? 'WhatsApp Web nécessite un processus Node.js persistant.'
      : status.error,
    logs: status.logs,
    platform: serverless ? 'serverless' : 'persistent-node',
    qrSupported: !serverless,
  }, { headers: { 'Cache-Control': 'no-store' } })
}
