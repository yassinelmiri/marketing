import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { parseEmailTrackingParams } from '@/lib/email/tracking-validation'

export const runtime='nodejs'
export async function GET(request:NextRequest) {
  const params=parseEmailTrackingParams(request.nextUrl.searchParams)
  if(!params)return NextResponse.json({error:'Requête invalide'},{status:400})
  let target:URL
  try{target=new URL(request.nextUrl.searchParams.get('url')??'')}catch{return NextResponse.json({error:'URL invalide'},{status:400})}
  if(!['http:','https:'].includes(target.protocol))return NextResponse.json({error:'URL invalide'},{status:400})
  try {
    await db.query("INSERT INTO email_campaign_events (campaign_id,recipient_email,event_type,target_url) VALUES ($1,$2,'click',$3)",[params.campaignId,params.email,target.toString()])
  }catch(error){console.error('[email/click-tracking]',error)}
  return NextResponse.redirect(target)
}
