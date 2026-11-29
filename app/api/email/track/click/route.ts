import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseEmailTrackingParams } from '@/lib/email/tracking-validation'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const params = parseEmailTrackingParams(request.nextUrl.searchParams)
  if (!params) return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })

  const rawUrl = request.nextUrl.searchParams.get('url') ?? ''
  let target: URL
  try {
    target = new URL(rawUrl)
  } catch {
    return NextResponse.json({ error: 'URL invalide' }, { status: 400 })
  }

  if (!['http:', 'https:'].includes(target.protocol)) {
    return NextResponse.json({ error: 'URL invalide' }, { status: 400 })
  }

  const { error } = await createAdminClient().from('email_campaign_events').insert({
    campaign_id: params.campaignId,
    recipient_email: params.email,
    event_type: 'click',
    target_url: target.toString(),
  })
  if (error) console.error('[email/click-tracking]', error)

  return NextResponse.redirect(target)
}
