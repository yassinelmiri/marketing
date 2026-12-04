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
    const activeDevice=await client.query(`SELECT id FROM sms_devices WHERE id=$1 AND status='active' AND token_expires_at>now() FOR SHARE`,[auth.device.id])
    if(!activeDevice.rowCount){await client.query('ROLLBACK');return NextResponse.json({error:'Appareil révoqué ou expiré.'},{status:401})}
    const rate=await client.query(
      `SELECT count(*)::int AS sent
         FROM sms_message_events
        WHERE device_id=$1 AND event_type='submitted'
          AND created_at>=now()-interval '1 minute'`,
      [auth.device.id],
    )
    if(Number(rate.rows[0]?.sent??0)>=Number(auth.device.capacity_per_minute??6)){
      await client.query('COMMIT')
      return new NextResponse(null,{status:204})
    }
    // A timed-out lease is ambiguous: do not blindly resend and risk duplicate SMS.
    const expired=await client.query(
      `UPDATE sms_campaign_recipients
          SET status='failed',lease_until=NULL,error_message='Device lease expired; SMS submission is uncertain'
        WHERE claimed_by=$1 AND status='processing' AND lease_until<now()
        RETURNING campaign_id`,
      [auth.device.id],
    )
    for(const row of expired.rows){
      await client.query(
        `UPDATE sms_campaigns SET failed_count=(SELECT count(*) FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('failed','rejected')),updated_at=now() WHERE id=$1`,
        [row.campaign_id],
      )
      await client.query(
        `UPDATE sms_campaigns SET status='completed',finished_at=now(),updated_at=now()
          WHERE id=$1 AND status IN ('sending','paused')
            AND NOT EXISTS(SELECT 1 FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('pending','processing'))`,
        [row.campaign_id],
      )
    }
    // One active lease per device: the Android client must finish the current SMS before claiming another.
    const inFlight = await client.query(
      `SELECT id FROM sms_campaign_recipients
        WHERE claimed_by=$1 AND status='processing' AND lease_until>now()
        LIMIT 1 FOR UPDATE`,
      [auth.device.id],
    )
    if(inFlight.rowCount){await client.query('COMMIT');return new NextResponse(null,{status:204})}
    // Re-check consent and STOP at claim time, including contacts who opted out after campaign creation.
    const suppressed=await client.query(
      `UPDATE sms_campaign_recipients r
          SET status='rejected',lease_until=NULL,error_message='Consent revoked or recipient suppressed'
        WHERE r.status='pending'
          AND EXISTS(SELECT 1 FROM sms_campaigns c WHERE c.id=r.campaign_id AND c.device_id=$1 AND c.status='sending')
          AND (
            (
              NOT EXISTS(SELECT 1 FROM sms_contact_consents sc WHERE sc.contact_id=r.contact_id
                AND sc.status='granted' AND sc.consented_at IS NOT NULL
                AND length(trim(sc.source))>0 AND length(trim(sc.proof))>0 AND sc.revoked_at IS NULL)
              AND NOT EXISTS(SELECT 1 FROM sms_phone_consents pc WHERE pc.phone_e164=r.phone_e164
                AND pc.status='granted' AND pc.consented_at IS NOT NULL
                AND length(trim(pc.source))>0 AND length(trim(pc.proof))>0 AND pc.revoked_at IS NULL)
            )
            OR EXISTS(SELECT 1 FROM sms_suppressions s WHERE regexp_replace(trim(s.phone_e164), '[[:space:]().-]', '', 'g')=r.phone_e164)
          )
        RETURNING campaign_id`,
      [auth.device.id],
    )
    const changedCampaignIds=[...new Set(suppressed.rows.map(row=>Number(row.campaign_id)))]
    for(const campaignId of changedCampaignIds){
      await client.query(
        `UPDATE sms_campaigns SET failed_count=(SELECT count(*) FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('failed','rejected')),updated_at=now() WHERE id=$1`,
        [campaignId],
      )
      await client.query(
        `UPDATE sms_campaigns SET status='completed',finished_at=now(),updated_at=now()
          WHERE id=$1 AND status IN ('sending','paused')
            AND NOT EXISTS(SELECT 1 FROM sms_campaign_recipients WHERE campaign_id=$1 AND status IN ('pending','processing'))`,
        [campaignId],
      )
    }
    const claimed=await client.query(
      `SELECT r.id,r.phone_e164,c.message,r.contact_id,
              (coalesce(contact_consent.status='granted' AND contact_consent.consented_at IS NOT NULL
                 AND length(trim(contact_consent.source))>0 AND length(trim(contact_consent.proof))>0
                 AND contact_consent.revoked_at IS NULL,false)
               OR coalesce(phone_consent.status='granted' AND phone_consent.consented_at IS NOT NULL
                 AND length(trim(phone_consent.source))>0 AND length(trim(phone_consent.proof))>0
                 AND phone_consent.revoked_at IS NULL,false)) AS opt_in
         FROM sms_campaign_recipients r
         JOIN sms_campaigns c ON c.id=r.campaign_id
         LEFT JOIN sms_contact_consents contact_consent ON contact_consent.contact_id=r.contact_id
         LEFT JOIN sms_phone_consents phone_consent ON phone_consent.phone_e164=r.phone_e164
        WHERE c.device_id=$1 AND c.status='sending'
          AND r.status='pending'
          AND (
            (contact_consent.status='granted' AND contact_consent.consented_at IS NOT NULL
              AND length(trim(contact_consent.source))>0 AND length(trim(contact_consent.proof))>0
              AND contact_consent.revoked_at IS NULL)
            OR
            (phone_consent.status='granted' AND phone_consent.consented_at IS NOT NULL
              AND length(trim(phone_consent.source))>0 AND length(trim(phone_consent.proof))>0
              AND phone_consent.revoked_at IS NULL)
          )
          AND NOT EXISTS(SELECT 1 FROM sms_suppressions s WHERE regexp_replace(trim(s.phone_e164), '[[:space:]().-]', '', 'g')=r.phone_e164)
        ORDER BY r.id
        LIMIT 1 FOR UPDATE OF r`,
      [auth.device.id],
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
