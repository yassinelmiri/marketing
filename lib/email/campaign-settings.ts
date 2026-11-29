export type EmailCampaignSettings = {
  subject: string
  message: string
  replyTo: string
  batchSize: number
  batchDelay: number
  scheduledAt: Date
}

export function normalizePositiveIds(values: unknown[]): number[] {
  return Array.from(new Set(
    values.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0),
  ))
}

export function getEmailCampaignSettings(body: Record<string, unknown>): EmailCampaignSettings {
  const subject = String(body.subject ?? '').trim().slice(0, 250)
  const message = String(body.message ?? '').trim().slice(0, 50000)
  const replyTo = String(body.reply_to ?? '').trim().slice(0, 254)
  const batchSize = Math.min(100, Math.max(1, Number(body.batch_size) || 25))
  const batchDelay = Math.min(3600, Math.max(0, Number(body.batch_delay_seconds) || 0))
  const scheduledAt = body.scheduled_at ? new Date(String(body.scheduled_at)) : new Date()

  return { subject, message, replyTo, batchSize, batchDelay, scheduledAt }
}
