import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Sending is disabled; old Android clients must not write SMS delivery records.
export async function POST() {
  return NextResponse.json(
    { error: 'Le module SMS est en mode interface uniquement. Aucun envoi n’est activé.' },
    { status: 410 },
  )
}
