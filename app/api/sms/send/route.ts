import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST() {
  return NextResponse.json(
    { error: 'L’envoi SMS est désactivé. Cette interface sert uniquement à préparer les messages.' },
    { status: 410, headers: { 'Cache-Control': 'no-store' } },
  )
}
