import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authenticateSmsDevice } from '@/lib/sms/device-auth'

export const runtime='nodejs'
export const dynamic='force-dynamic'

export async function POST(request:NextRequest){
  const auth=await authenticateSmsDevice(request)
  if('response'in auth)return auth.response
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const claimed=await client.query(
      `SELECT r.id,r.phone_e164,c.message,r.contact_id,coalesce(consent.status='granted' AND consent.consented_at IS NOT NULL AND consent.revoked_at IS NULL,false) AS opt_in
         FROM sms_campaign_recipients r
         JOIN sms_campaigns c ON c.id=r.campaign_id
         JOIN contacts ct ON ct.id=r.contact_id
         LEFT JOIN sms_contact_consents consent ON consent.contact_id=ct.id
        WHERE c.device_id=$1 AND c.user_id=$2 AND c.status='sending'
          AND (r.status='pending' OR (r.status='processing' AND r.lease_until<now()))
          AND consent.status='granted' AND consent.consented_at IS NOT NULL AND consent.revoked_at IS NULL
          AND NOT EXISTS(SELECT 1 FROM sms_suppressions s WHERE s.phone_e164=r.phone_e164)
        ORDER BY r.id
        FOR UPDATE OF r SKIP LOCKED LIMIT 1`,
      [auth.device.id,auth.userId],
    )
    if(!claimed.rowCount){await client.query('COMMIT');return new NextResponse(null,{status:204})}
    const row=claimed.rows[0]
    const leaseUntil=new Date(Date.now()+2*60*1000)
    await client.query(
      `UPDATE sms_campaign_recipients SET status='processing',claimed_by=$2,lease_until=$3,attempt_count=attempt_count+1
        WHERE id=$1`,[row.id,auth.device.id,leaseUntil],
    )
    await client.query('COMMIT')
    return NextResponse.json({id:String(row.id),phoneE164:row.phone_e164,body:row.message,optIn:true,leaseExpiresAt:leaseUntil.toISOString()},{headers:{'Cache-Control':'no-store'}})
  }catch(error){await client.query('ROLLBACK');console.error('[sms/queue/claim]',error);return NextResponse.json({error:'Impossible de récupérer un SMS.'},{status:500})}
  finally{client.release()}
}
