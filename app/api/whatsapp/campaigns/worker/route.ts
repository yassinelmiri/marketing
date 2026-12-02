import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getWhatsAppClient } from '@/lib/whatsapp/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: { campaign_id?: number }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const campaignId = Number(body.campaign_id)
  if (!Number.isSafeInteger(campaignId) || campaignId <= 0) {
    return NextResponse.json({ error: 'Invalid campaign id' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: campaign, error: campaignError } = await admin
    .from('whatsapp_campaigns')
    .select('id,user_id,status,message,consent_confirmed_at')
    .eq('id', campaignId)
    .maybeSingle()

  if (campaignError || !campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 })
  if (!campaign.consent_confirmed_at) return NextResponse.json({ error: 'Consent confirmation missing' }, { status: 400 })
  if (campaign.status === 'paused') return NextResponse.json({ paused: true })
  if (campaign.status === 'completed') return NextResponse.json({ completed: true })
  if (campaign.status !== 'in_progress') return NextResponse.json({ error: 'Campaign is not active' }, { status: 409 })

  // The RPC uses FOR UPDATE SKIP LOCKED and changes pending -> processing in
  // one transaction. Multiple workers can safely poll the same campaign.
  const { data: claimedRows, error: claimError } = await admin.rpc(
    'claim_whatsapp_campaign_recipient',
    { p_campaign_id: campaignId },
  )
  if (claimError) {
    console.error('[whatsapp/job-send] recipient claim failed:', claimError)
    return NextResponse.json({ error: 'Recipient claim failed. Apply the WhatsApp worker migration.' }, { status: 503 })
  }

  const recipient = Array.isArray(claimedRows) ? claimedRows[0] : null
  if (!recipient) {
    const { count: activeCount, error: activeError } = await admin
      .from('whatsapp_campaign_recipients')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaignId)
      .eq('status', 'processing')

    if (activeError) return NextResponse.json({ error: 'Recipient queue status unavailable' }, { status: 500 })
    if (Number(activeCount || 0) > 0) return NextResponse.json({ busy: true })

    const { count: pendingCount, error: pendingError } = await admin
      .from('whatsapp_campaign_recipients')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaignId)
      .eq('status', 'pending')
    if (pendingError) return NextResponse.json({ error: 'Recipient queue status unavailable' }, { status: 500 })
    if (Number(pendingCount || 0) > 0) return NextResponse.json({ busy: true })

    await admin.from('whatsapp_campaigns')
      .update({ status: 'completed', updated_at: new Date().toISOString() })
      .eq('id', campaignId)
      .eq('status', 'in_progress')
    return NextResponse.json({ completed: true })
  }

  try {
    const message = String(campaign.message || '')
      .replaceAll('{nom}', recipient.contact_name || '')
      .replaceAll('{tel}', '+' + recipient.phone)
    const client = await getWhatsAppClient(Number(campaign.user_id))
    if (!client.info) throw new Error('Le WhatsApp du propriétaire de cette campagne n’est pas connecté.')
    await client.sendMessage(String(recipient.phone) + '@c.us', message)

    const { error: updateError } = await admin
      .from('whatsapp_campaign_recipients')
      .update({ status: 'sent', updated_at: new Date().toISOString() })
      .eq('id', recipient.id)
      .eq('status', 'processing')
    if (updateError) throw updateError
    return NextResponse.json({ processed: true, sent: true, recipient_id: recipient.id })
  } catch (error) {
    console.error('[whatsapp/job-send]', error)
    const { error: updateError } = await admin.from('whatsapp_campaign_recipients')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', recipient.id)
      .eq('status', 'processing')
    if (updateError) console.error('[whatsapp/job-send] failed to persist recipient failure:', updateError)
    return NextResponse.json({ processed: true, sent: false, recipient_id: recipient.id, error: 'Send failed' })
  }
}
