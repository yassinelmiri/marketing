export interface EmailTrackingParams {
  campaignId: number
  email: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Validate public tracking parameters before writing analytics events. */
export function parseEmailTrackingParams(
  searchParams: URLSearchParams,
): EmailTrackingParams | null {
  const rawCampaignId = searchParams.get('campaign')
  const email = (searchParams.get('email') ?? '').trim().toLowerCase()
  const campaignId = Number(rawCampaignId)

  if (
    !rawCampaignId ||
    !Number.isSafeInteger(campaignId) ||
    campaignId <= 0 ||
    email.length > 254 ||
    !EMAIL_PATTERN.test(email)
  ) {
    return null
  }

  return { campaignId, email }
}
