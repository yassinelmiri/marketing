import { NextResponse, type NextRequest } from 'next/server'
import nodemailer from 'nodemailer'
import { db } from '@/lib/db'
import { decryptSmtpPassword } from '@/lib/email/smtp-crypto'

export const runtime='nodejs'
export const dynamic='force-dynamic'
export const maxDuration=60

function getPublicOrigin(request:NextRequest){
  const configured=process.env.APP_URL||process.env.NEXT_PUBLIC_APP_URL
  const vercelHost=process.env.VERCEL_URL?'https://'+process.env.VERCEL_URL:''
  const candidate=(configured||vercelHost||request.nextUrl.origin).replace(/\/+$/,'')
  try{const parsed=new URL(candidate);if(parsed.protocol==='https:'||parsed.protocol==='http:')return parsed.origin}catch{}
  return request.nextUrl.origin
}
function escapeHtml(value:string){
  return value.replace(/[&<>]/g,(ch)=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[ch]??ch))
}
function normalizeIds(value:unknown,fallback:unknown){
  const raw=Array.isArray(value)&&value.length?value:[fallback]
  return [...new Set(raw.map(Number).filter((id)=>Number.isSafeInteger(id)&&id>0))]
}

export async function GET(request:NextRequest){
  const secret=process.env.CRON_SECRET
  if(!secret||request.headers.get('authorization')!=='Bearer '+secret)return NextResponse.json({error:'Unauthorized'},{status:401})
  const publicOrigin=getPublicOrigin(request)
  const processed:Array<{id:number;sent:number;failed:number;status:string}>=[]
  for(let index=0;index<3;index++){
    const claimClient=await db.connect()
    let campaign:any
    let batch:any[]=[]
    try{
      await claimClient.query('BEGIN')
      const claimed=await claimClient.query(
        `UPDATE email_campaigns SET worker_locked_at=now(),status='sending',
           started_at=COALESCE(started_at,now()),updated_at=now()
         WHERE id=(
           SELECT id FROM email_campaigns
            WHERE status IN ('pending','scheduled','sending')
              AND next_batch_at<=now()
              AND (worker_locked_at IS NULL OR worker_locked_at<now()-interval '10 minutes')
            ORDER BY next_batch_at,id FOR UPDATE SKIP LOCKED LIMIT 1
         )
         RETURNING id,smtp_account_id,smtp_account_ids,sender_email,sender_name,subject,message,reply_to,
           recipient_offset,batch_size,batch_delay_seconds,sent_count,failed_count,failed_recipients,total_recipients,
           tracking_opens,tracking_clicks,unsubscribe_enabled,status`,
      )
      campaign=claimed.rows[0]
      if(!campaign){await claimClient.query('COMMIT');break}
      await claimClient.query(
        `UPDATE email_campaign_recipients SET status='pending',claimed_at=NULL
          WHERE campaign_id=$1 AND status='processing' AND claimed_at < now()-interval '5 minutes'`,
        [campaign.id],
      )
      const rows=await claimClient.query(
        `SELECT id,email FROM email_campaign_recipients
          WHERE campaign_id=$1 AND status='pending'
          ORDER BY id FOR UPDATE SKIP LOCKED LIMIT $2`,
        [campaign.id,Math.max(1,Math.min(500,Number(campaign.batch_size)||25))],
      )
      batch=rows.rows
      if(batch.length){
        await claimClient.query(
          `UPDATE email_campaign_recipients SET status='processing',claimed_at=now()
            WHERE id=ANY($1::bigint[])`,
          [batch.map((row)=>row.id)],
        )
      }
      await claimClient.query('COMMIT')
    }catch(error){
      await claimClient.query('ROLLBACK')
      console.error('[email/worker] claim failed:',error)
      break
    }finally{claimClient.release()}

    const campaignId=Number(campaign.id)
    const smtpIds=normalizeIds(campaign.smtp_account_ids,campaign.smtp_account_id)
    const transporters=new Map<number,ReturnType<typeof nodemailer.createTransport>>()
    let sent=0
    let failed=0
    try{
      if(!smtpIds.length)throw new Error('Aucun expéditeur SMTP configuré.')
      const smtp=await db.query(
        'SELECT id,name,email,from_name,host,port,secure,username,password_encrypted FROM smtp_accounts WHERE id=ANY($1::bigint[]) AND is_active=true',
        [smtpIds],
      )
      if(smtp.rows.length!==smtpIds.length)throw new Error('Un ou plusieurs comptes SMTP sont désactivés ou introuvables.')
      for(const account of smtp.rows){
        const transporter=nodemailer.createTransport({
          host:account.host,port:Number(account.port),secure:Boolean(account.secure),
          auth:{user:account.username,pass:decryptSmtpPassword(account.password_encrypted)},
          connectionTimeout:12000,greetingTimeout:12000,socketTimeout:25000,
        })
        await transporter.verify()
        transporters.set(Number(account.id),transporter)
      }
      const senderById=new Map(smtp.rows.map((row)=>[Number(row.id),row]))
      const concurrency=Math.min(10,Math.max(1,Number(process.env.EMAIL_WORKER_CONCURRENCY)||5))
      for(let offset=0;offset<batch.length;offset+=concurrency){
        // Pause takes effect between small send chunks. Messages already in flight
        // may finish, but the worker must not start another chunk after a pause.
        const liveCampaign=await db.query('SELECT status FROM email_campaigns WHERE id=$1',[campaignId])
        if(liveCampaign.rows[0]?.status!=='sending')break
        const chunk=batch.slice(offset,offset+concurrency)
        const results=await Promise.all(chunk.map(async(row,chunkIndex)=>{
          const email=String(row.email??'').trim().toLowerCase()
          const senderId=smtpIds[(Number(campaign.recipient_offset||0)+offset+chunkIndex)%smtpIds.length]
          try{
            if(!email)throw new Error('Adresse e-mail vide.')
            const sender=senderById.get(senderId)
            const transporter=transporters.get(senderId)
            if(!sender||!transporter)throw new Error('Expéditeur SMTP indisponible.')
            let unsubscribeLink=''
            if(campaign.unsubscribe_enabled!==false){
              const token=await db.query(
                `INSERT INTO email_unsubscribe_tokens (email,campaign_id)
                 VALUES ($1,$2) ON CONFLICT (email,campaign_id)
                 DO UPDATE SET email=EXCLUDED.email RETURNING token`,
                [email,campaignId],
              )
              unsubscribeLink=publicOrigin+'/api/email/unsubscribe/'+token.rows[0].token
            }
            let html=/<[a-z][\s\S]*?>/i.test(String(campaign.message))
              ?String(campaign.message)
              :escapeHtml(String(campaign.message)).replace(/\n/g,'<br>')
            if(campaign.tracking_clicks){
              html=html.replace(/href=["'](https?:\/\/[^"']+)["']/gi,(_match,url)=>
                'href="'+publicOrigin+'/api/email/track/click?campaign='+campaignId+'&email='+encodeURIComponent(email)+'&url='+encodeURIComponent(url)+'"')
            }
            const pixel=campaign.tracking_opens
              ?'<img src="'+publicOrigin+'/api/email/track/open?campaign='+campaignId+'&email='+encodeURIComponent(email)+'" width="1" height="1" alt="" style="display:none" />'
              :''
            const headers:Record<string,string>={}
            if(unsubscribeLink){headers['List-Unsubscribe']='<'+unsubscribeLink+'>';headers['List-Unsubscribe-Post']='List-Unsubscribe=One-Click'}
            const mailOptions = {
              from:{name:sender.from_name||sender.name||sender.email,address:sender.email},
              to:email,subject:String(campaign.subject),...(campaign.reply_to?{replyTo:campaign.reply_to}:{}),
              ...(Object.keys(headers).length?{headers}:{}),
              html:'<div>'+html+'</div>'+(unsubscribeLink?'<p style="font-size:12px;color:#666;margin-top:24px"><a href="'+unsubscribeLink+'">Se désabonner</a></p>':'')+pixel,
              text:String(campaign.message).replace(/<[^>]*>/g,' ')+(unsubscribeLink?'\n\nSe désabonner : '+unsubscribeLink:''),
            }
            await transporter.sendMail(mailOptions as Parameters<typeof transporter.sendMail>[0] & { html: string })
            return {id:Number(row.id),email,sent:true,error:null,smtpId:senderId}
          }catch(error){
            console.error('[email/worker] recipient failed:',campaignId,email,error)
            return {id:Number(row.id),email,sent:false,error:error instanceof Error?error.message.slice(0,500):'Erreur SMTP inconnue.',smtpId:null}
          }
        }))
        for(const result of results){
          if(result.sent)sent++;else failed++
          await db.query(
            `UPDATE email_campaign_recipients SET status=$2,error_message=$3,processed_at=now(),claimed_at=NULL,smtp_account_id=$4
              WHERE id=$1 AND status='processing'`,
            [result.id,result.sent?'sent':'failed',result.error,result.smtpId],
          )
        }
        await db.query("UPDATE email_campaigns SET worker_locked_at=now(),updated_at=now() WHERE id=$1 AND status='sending'",[campaignId])
      }
      // If the campaign was paused while a chunk was in flight, release every
      // recipient not actually sent so Resume can safely pick them up again.
      const liveStatus=await db.query('SELECT status FROM email_campaigns WHERE id=$1',[campaignId])
      if(liveStatus.rows[0]?.status==='paused'){
        await db.query(
          `UPDATE email_campaign_recipients SET status='pending',claimed_at=NULL
            WHERE campaign_id=$1 AND status='processing'`,
          [campaignId],
        )
      }
      const aggregate=await db.query(
        `SELECT count(*) FILTER(WHERE status='sent')::int AS sent,
                count(*) FILTER(WHERE status='failed')::int AS failed,
                count(*) FILTER(WHERE status IN ('pending','processing'))::int AS remaining,
                count(*)::int AS total,
                COALESCE(jsonb_agg(jsonb_build_object('email',email,'error',error_message)) FILTER(WHERE status='failed'),'[]'::jsonb) AS failed_recipients
           FROM email_campaign_recipients WHERE campaign_id=$1`,
        [campaignId],
      )
      const stats=aggregate.rows[0]
      const live=await db.query('SELECT status FROM email_campaigns WHERE id=$1',[campaignId])
      const paused=live.rows[0]?.status==='paused'
      const finished=Number(stats.remaining)===0
      const nextStatus=paused?'paused':finished?(Number(stats.failed)===0?'sent':Number(stats.sent)>0?'partial':'failed'):'pending'
      await db.query(
        `UPDATE email_campaigns SET sent_count=$2,failed_count=$3,recipient_offset=$4,failed_recipients=$5::jsonb,
          status=$6,next_batch_at=$7,sent_at=CASE WHEN $8 THEN now() ELSE sent_at END,
          worker_locked_at=NULL,updated_at=now() WHERE id=$1`,
        [campaignId,Number(stats.sent),Number(stats.failed),Number(stats.total)-Number(stats.remaining),JSON.stringify(stats.failed_recipients??[]),nextStatus,
         paused||finished?null:new Date(Date.now()+Math.max(0,Number(campaign.batch_delay_seconds)||0)*1000),finished],
      )
      processed.push({id:campaignId,sent,failed,status:nextStatus})
    }catch(error){
      console.error('[email/worker] campaign failed:',campaignId,error)
      // Do not immediately requeue recipients after an unexpected worker error:
      // sendMail() may have succeeded even if the following database write failed.
      // Keep them claimed until the normal stale-claim recovery window expires;
      // this avoids an eager duplicate send while still allowing eventual retry.
      await db.query(
        `UPDATE email_campaign_recipients SET error_message=$2
          WHERE campaign_id=$1 AND status='processing'`,
        [campaignId,error instanceof Error?error.message.slice(0,500):'Erreur de traitement'],
      )
      await db.query(
        `UPDATE email_campaigns SET status='pending',next_batch_at=now()+interval '5 minutes',
          worker_locked_at=NULL,updated_at=now() WHERE id=$1 AND status<>'paused'`,
        [campaignId],
      )
      processed.push({id:campaignId,sent,failed,status:'pending'})
    }finally{
      for(const transporter of transporters.values())transporter.close()
    }
  }
  return NextResponse.json({success:true,processed})
}
