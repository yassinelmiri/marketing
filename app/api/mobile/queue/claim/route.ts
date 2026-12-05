import { NextResponse, type NextRequest } from 'next/server'
import { authenticateSmsDevice } from '@/lib/sms/device-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Keep the Android polling endpoint alive for device presence only.
// SMS queueing and delivery have been intentionally disabled.
export async function POST(request: NextRequest) {
  const auth = await authenticateSmsDevice(request)
  if ('response' in auth) return auth.response
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}
