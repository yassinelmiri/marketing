import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** SMS sending was intentionally disabled; only device pairing and heartbeat remain. */
export async function POST() {
  return NextResponse.json(
    { error: 'Envoi SMS désactivé. Cette version conserve uniquement le jumelage et le test de connexion du téléphone.' },
    { status: 410 },
  )
}
