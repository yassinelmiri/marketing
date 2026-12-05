import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST() {
  return NextResponse.json(
    { error: 'La file SMS est désactivée.' },
    { status: 410, headers: { 'Cache-Control': 'no-store' } },
  )
}
