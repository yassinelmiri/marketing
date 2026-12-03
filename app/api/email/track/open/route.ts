import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { parseEmailTrackingParams } from '@/lib/email/tracking-validation'

export const runtime='nodejs'
export async function GET(request:NextRequest) {
  const params=parseEmailTrackingParams(request.nextUrl.searchParams)
  if(!params)return new NextResponse('Requête invalide',{status:400})
  try {
    await db.query("INSERT INTO email_campaign_events (campaign_id,recipient_email,event_type) VALUES ($1,$2,'open')",[params.campaignId,params.email])
  } catch(error) { console.error('[email/open-tracking]',error) }
  const gif=Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=','base64')
  return new NextResponse(gif,{headers:{'Content-Type':'image/gif','Cache-Control':'no-store, no-cache, must-revalidate, proxy-revalidate','Content-Length':String(gif.length)}})
}
