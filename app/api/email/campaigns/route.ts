import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sameOriginError } from '@/lib/api/request-security'
import { authorizeEmailAccess } from '@/lib/api/email-auth'
import { getEmailCampaignSettings, normalizePositiveIds } from '@/lib/email/campaign-settings'
import { normalizeUniqueRecipients } from '@/lib/email/recipient-utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'



export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response

  try {
    const body = await request.json()
    const smtpIdValues: unknown[] = Array.isArray(body.smtp_account_ids) ? body.smtp_account_ids : [body.smtp_account_id]
    const listeIdValues: unknown[] = Array.isArray(body.liste_ids) ? body.liste_ids : [body.liste_id]
    const smtpIds = normalizePositiveIds(smtpIdValues)
    const listeIds = normalizePositiveIds(listeIdValues)
    const { subject, message, replyTo, batchSize, batchDelay, scheduledAt } = getEmailCampaignSettings(body)
    const templateId = body.template_id ? Number(body.template_id) : null
    if (!smtpIds.length || !listeIds.length || !subject || !message || Number.isNaN(scheduledAt.getTime())) {
      return NextResponse.json({ error: 'Vérifiez l’expéditeur, les listes, l’objet, le contenu et la date de lancement.' }, { status: 400 })
    }
    if (scheduledAt.getTime() < Date.now() - 60000) return NextResponse.json({ error: 'La date de lancement doit être dans le futur ou maintenant.' }, { status: 400 })

    const admin = createAdminClient()
    const [
      { data: smtpAccounts, error: smtpError },
      { data: lists, error: listsError },
    ] = await Promise.all([
      admin.from('smtp_accounts').select('id,name,email,from_name,is_active').in('id', smtpIds).eq('is_active', true),
      admin.from('listes').select('id,nom').in('id', listeIds),
    ])
    if (smtpError || (smtpAccounts ?? []).length !== smtpIds.length) return NextResponse.json({ error: 'Un ou plusieurs comptes expéditeurs sont introuvables ou désactivés.' }, { status: 404 })
    if (listsError || (lists ?? []).length !== listeIds.length) return NextResponse.json({ error: 'Une ou plusieurs listes sont introuvables.' }, { status: 404 })

    type SmtpAccount = NonNullable<typeof smtpAccounts>[number]
    const smtpById = new Map<number, SmtpAccount>(
      (smtpAccounts ?? []).map((account): [number, SmtpAccount] => [Number(account.id), account]),
    )
    const primarySmtp = smtpIds.map((id) => smtpById.get(id)).find(Boolean)
    if (!primarySmtp) return NextResponse.json({ error: 'Un ou plusieurs comptes expéditeurs sont introuvables ou désactivés.' }, { status: 404 })

    // Supabase/PostgREST returns a bounded number of rows per request. Read
    // associations and suppression addresses page by page instead of silently
    // truncating a campaign at the API response limit.
    const READ_PAGE_SIZE = 1000
    const CONTACT_ID_BATCH_SIZE = 500
    const INSERT_BATCH_SIZE = 500
    const MAX_CAMPAIGN_RECIPIENTS = 100000
    const excluded = new Set<string>()
    for (let offset = 0; ; offset += READ_PAGE_SIZE) {
      const { data: page, error } = await admin.from('email_unsubscribes')
        .select('email')
        .order('email', { ascending: true })
        .range(offset, offset + READ_PAGE_SIZE - 1)
      if (error) throw error
      for (const row of page ?? []) {
        const email = String(row.email ?? '').trim().toLowerCase()
        if (email) excluded.add(email)
      }
      if (!page || page.length < READ_PAGE_SIZE) break
    }

    const contactIds = new Set<number>()
    for (let offset = 0; ; offset += READ_PAGE_SIZE) {
      const { data: page, error } = await admin.from('liste_contacts')
        .select('id,contact_id')
        .in('liste_id', listeIds)
        .order('id', { ascending: true })
        .range(offset, offset + READ_PAGE_SIZE - 1)
      if (error) throw error
      for (const row of page ?? []) {
        const id = Number(row.contact_id)
        if (Number.isSafeInteger(id) && id > 0) contactIds.add(id)
      }
      if (!page || page.length < READ_PAGE_SIZE) break
    }
    if (!contactIds.size) return NextResponse.json({ error: 'Les listes sélectionnées ne contiennent aucun contact.' }, { status: 400 })

    const recipients: string[] = []
    const seenRecipients = new Set<string>()
    const allContactIds = Array.from(contactIds)
    for (let offset = 0; offset < allContactIds.length; offset += CONTACT_ID_BATCH_SIZE) {
      const ids = allContactIds.slice(offset, offset + CONTACT_ID_BATCH_SIZE)
      const { data: contacts, error } = await admin.from('contacts')
        .select('email')
        .in('id', ids)
      if (error) throw error
      for (const email of normalizeUniqueRecipients((contacts ?? []).map((contact) => contact.email))) {
        if (excluded.has(email) || seenRecipients.has(email)) continue
        seenRecipients.add(email)
        recipients.push(email)
        if (recipients.length > MAX_CAMPAIGN_RECIPIENTS) {
          return NextResponse.json({ error: 'Cette campagne dépasse la limite de 100 000 destinataires. Divisez les listes en plusieurs campagnes.' }, { status: 413 })
        }
      }
    }
    if (!recipients.length) return NextResponse.json({ error: 'Aucun destinataire valide après exclusion des désabonnements.' }, { status: 400 })

    const status = scheduledAt.getTime() > Date.now() ? 'scheduled' : 'pending'
    const { data: campaign, error: insertError } = await admin.from('email_campaigns').insert({
      smtp_account_id: primarySmtp.id, smtp_account_ids: smtpIds, liste_id: listeIds[0], liste_ids: listeIds,
      created_by: auth.profile.id,
      created_by_name: String((auth.profile as Record<string, unknown>).full_name || (auth.profile as Record<string, unknown>).name || (auth.profile as Record<string, unknown>).nom_complet || [(auth.profile as Record<string, unknown>).prenom, (auth.profile as Record<string, unknown>).nom].filter(Boolean).join(' ') || auth.user.user_metadata?.full_name || auth.user.user_metadata?.name || auth.user.email || 'Utilisateur'),
      sender_email: primarySmtp.email, sender_name: primarySmtp.from_name || primarySmtp.name,
      liste_nom: lists!.map((x) => x.nom).join(', '), subject, message, reply_to: replyTo || null,
      template_id: templateId, tracking_opens: body.tracking_opens !== false,
      tracking_clicks: body.tracking_clicks !== false, batch_size: batchSize,
      batch_delay_seconds: batchDelay, recipients: [], total_recipients: recipients.length,
      sent_count: 0, failed_count: 0, failed_recipients: [], recipient_offset: 0,
      scheduled_at: scheduledAt.toISOString(), next_batch_at: scheduledAt.toISOString(), sent_at: null,
      status, started_at: null, worker_locked_at: null, updated_at: new Date().toISOString(),
    }).select('id,status,subject,total_recipients,scheduled_at').single()
    if (insertError) throw insertError
    const recipientRows = recipients.map((email: string) => ({ campaign_id: campaign.id, email, status: 'pending' }))
    for (let offset = 0; offset < recipientRows.length; offset += 500) {
      const { error: queueError } = await admin.from('email_campaign_recipients').insert(recipientRows.slice(offset, offset + 500))
      if (queueError) {
        await admin.from('email_campaigns').delete().eq('id', campaign.id)
        throw queueError
      }
    }
    return NextResponse.json({ success: true, campaign, message: status === 'scheduled' ? 'Campagne planifiée.' : 'Campagne ajoutée à la file d’envoi.' }, { status: 201 })
  } catch (error) {
    console.error('[email/campaigns] create failed:', error)
    return NextResponse.json({ error: 'Impossible de préparer cette campagne.' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response

  try {
    const body = await request.json()
    const id = Number(body.id)
    const action = String(body.action ?? '')
    if (!Number.isSafeInteger(id) || id < 1 || !['pause', 'resume', 'edit'].includes(action)) {
      return NextResponse.json({ error: 'Action ou identifiant invalide.' }, { status: 400 })
    }
    const admin = createAdminClient()
    const { data: campaign, error: lookupError } = await admin.from('email_campaigns')
      .select('id,created_by,status,sent_count,worker_locked_at')
      .eq('id', id)
      .maybeSingle()
    if (lookupError || !campaign) return NextResponse.json({ error: 'Campagne introuvable.' }, { status: 404 })
    if (Number(auth.profile.role_id) !== 1 && Number(campaign.created_by) !== Number(auth.profile.id)) {
      return NextResponse.json({ error: 'Vous ne pouvez pas modifier cette campagne.' }, { status: 403 })
    }

    if (action === 'edit') {
      if (!['pending', 'scheduled', 'paused'].includes(campaign.status) || Number(campaign.sent_count) > 0 || campaign.worker_locked_at) {
        return NextResponse.json({ error: 'Modification impossible : la campagne a déjà commencé. Vous pouvez modifier uniquement une campagne non envoyée.' }, { status: 409 })
      }
      const { subject, message, replyTo, batchSize, batchDelay, scheduledAt } = getEmailCampaignSettings(body)
      if (!subject || !message || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now() - 60000) {
        return NextResponse.json({ error: 'Vérifiez l’objet, le contenu et la date de lancement.' }, { status: 400 })
      }
      const status = scheduledAt.getTime() > Date.now() ? 'scheduled' : 'pending'
      const { error } = await admin.from('email_campaigns').update({
        subject, message, reply_to: replyTo || null, batch_size: batchSize,
        batch_delay_seconds: batchDelay, scheduled_at: scheduledAt.toISOString(),
        next_batch_at: scheduledAt.toISOString(), status, updated_at: new Date().toISOString(),
      }).eq('id', id)
      if (error) throw error
      return NextResponse.json({ success: true, message: 'Campagne modifiée.' })
    }

    if (action === 'pause') {
      if (!['pending', 'scheduled', 'sending'].includes(campaign.status)) {
        return NextResponse.json({ error: 'Cette campagne ne peut pas être mise en pause.' }, { status: 409 })
      }
      const { error } = await admin.from('email_campaigns')
        .update({ status: 'paused', next_batch_at: null, updated_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
      return NextResponse.json({ success: true, status: 'paused' })
    }

    if (campaign.status !== 'paused') {
      return NextResponse.json({ error: 'Cette campagne n’est pas en pause.' }, { status: 409 })
    }
    const now = new Date().toISOString()
    const { error } = await admin.from('email_campaigns')
      .update({ status: 'pending', next_batch_at: now, updated_at: now })
      .eq('id', id)
    if (error) throw error
    return NextResponse.json({ success: true, status: 'pending' })
  } catch (error) {
    console.error('[email/campaigns] update failed:', error)
    return NextResponse.json({ error: 'Impossible de modifier cette campagne.' }, { status: 500 })
  }
}


export async function DELETE(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response
  try {
    const body = await request.json()
    const id = Number(body.id)
    if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: 'Identifiant invalide.' }, { status: 400 })
    const admin = createAdminClient()
    const { data: campaign, error: lookupError } = await admin.from('email_campaigns')
      .select('id,created_by,status,worker_locked_at')
      .eq('id', id).maybeSingle()
    if (lookupError || !campaign) return NextResponse.json({ error: 'Campagne introuvable.' }, { status: 404 })
    if (Number(auth.profile.role_id) !== 1 && Number(campaign.created_by) !== Number(auth.profile.id)) {
      return NextResponse.json({ error: 'Vous ne pouvez pas supprimer cette campagne.' }, { status: 403 })
    }
    if (campaign.status === 'sending' || campaign.worker_locked_at) {
      return NextResponse.json({ error: 'Mettez la campagne en pause et attendez la fin du traitement avant de la supprimer.' }, { status: 409 })
    }
    const { error } = await admin.from('email_campaigns').delete().eq('id', id)
    if (error) throw error
    return NextResponse.json({ success: true, message: 'Campagne supprimée.' })
  } catch (error) {
    console.error('[email/campaigns] delete failed:', error)
    return NextResponse.json({ error: 'Impossible de supprimer cette campagne.' }, { status: 500 })
  }
}
