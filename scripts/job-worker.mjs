import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\\/+$/, '')
const cronSecret = process.env.CRON_SECRET
const workerId = process.env.JOB_WORKER_ID || 'job-worker-' + process.pid
const pollMs = Math.max(1000, Number(process.env.JOB_WORKER_POLL_MS) || 3000)
if (!supabaseUrl || !serviceKey || !appUrl || !cronSecret) {
  console.error('[job-worker] Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_URL, CRON_SECRET')
  process.exit(1)
}
const supabase=createClient(supabaseUrl,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}})
let stopping=false\nlet lastAutoEnqueue=0\nconst autoEnqueueMs=Math.max(10000,Number(process.env.EMAIL_JOB_INTERVAL_MS)||15000)\n\nasync function enqueueEmailTickIfNeeded(){\n  if(Date.now()-lastAutoEnqueue<autoEnqueueMs)return\n  lastAutoEnqueue=Date.now()\n  const {data:active,error}=await supabase.from('background_jobs').select('id').eq('job_type','email.campaign.tick').in('status',['queued','processing']).limit(1)\n  if(error){console.warn('[job-worker] active-job check:',error.message);return}\n  if(active?.length)return\n  const {error:insertError}=await supabase.from('background_jobs').insert({module:'email',job_type:'email.campaign.tick',title:'Vérification de la file e-mail',payload:{},priority:-1})\n  if(insertError)console.warn('[job-worker] enqueue email tick:',insertError.message)\n}

async function log(jobId, level, message) {
  const {data,error}=await supabase.from('background_jobs').select('logs').eq('id',jobId).single()
  if(error) throw error
  const logs=Array.isArray(data.logs)?data.logs:[]
  const item={at:new Date().toISOString(),level,message:String(message).slice(0,1000)}
  const {error:writeError}=await supabase.from('background_jobs').update({logs:[...logs.slice(-199),item],updated_at:item.at}).eq('id',jobId)
  if(writeError) throw writeError
}

async function processJob(job) {
  await log(job.id,'info','Job claimed by '+workerId)
  try {
    if(job.job_type==='email.campaign.tick') {
      const response=await fetch(appUrl+'/api/cron/email-campaigns',{headers:{Authorization:'Bearer '+cronSecret,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(65000)})
      const result=await response.text()
      if(!response.ok) throw new Error('Email campaign tick HTTP '+response.status+': '+result.slice(0,500))
      await supabase.from('background_jobs').update({status:'completed',progress:100,result:{response:result.slice(0,4000)},finished_at:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id)
      await log(job.id,'info','Email campaign processing tick completed')
      return
    }
    throw new Error('No registered handler for job type '+job.job_type)
  } catch(error) {
    const message=error instanceof Error?error.message:String(error)
    await log(job.id,'error',message)
    const retry=Number(job.attempts)<Number(job.max_attempts)
    await supabase.from('background_jobs').update({
      status:retry?'queued':'failed',error_message:message,
      available_at:retry?new Date(Date.now()+Math.min(60000,Number(job.attempts)*10000)).toISOString():new Date().toISOString(),
      finished_at:retry?null:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()
    }).eq('id',job.id)
  }
}

async function main(){
  console.log('[job-worker] Started '+workerId+' polling every '+pollMs+'ms')
  while(!stopping){
    const {data,error}=await supabase.rpc('claim_background_job',{p_worker:workerId,p_types:['email.campaign.tick']})
    if(error) {console.error('[job-worker] claim failed:',error.message);await new Promise(r=>setTimeout(r,pollMs));continue}
    const job=Array.isArray(data)?data[0]:null
    if(job) await processJob(job)
    else await new Promise(r=>setTimeout(r,pollMs))
  }
}
process.on('SIGINT',()=>{stopping=true;console.log('[job-worker] stopping (SIGINT)')})
process.on('SIGTERM',()=>{stopping=true;console.log('[job-worker] stopping (SIGTERM)')})
main().catch(e=>{console.error('[job-worker] fatal:',e);process.exitCode=1})
