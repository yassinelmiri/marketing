import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '')
const cronSecret = process.env.CRON_SECRET
const workerId = process.env.JOB_WORKER_ID || 'job-worker-' + process.pid
const pollMs = Math.max(1000, Number(process.env.JOB_WORKER_POLL_MS) || 3000)
if (!supabaseUrl || !serviceKey || !appUrl || !cronSecret) {
  console.error('[job-worker] Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_URL, CRON_SECRET')
  process.exit(1)
}
const supabase=createClient(supabaseUrl,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}})
let stopping=false
let lastEmailTick=0
let activeEmailTick=false
const concurrency=Math.max(1,Number(process.env.JOB_WORKER_CONCURRENCY)||3)
const activeWorkers=new Set()
const emailTickIntervalMs=Math.max(10000,Number(process.env.EMAIL_JOB_INTERVAL_MS)||15000)

function scheduleEmailCampaignTick(){
  if(activeEmailTick||Date.now()-lastEmailTick<emailTickIntervalMs)return
  lastEmailTick=Date.now()
  activeEmailTick=true
  ;(async()=>{
    try{
      const response=await fetchWithRetry(appUrl+'/api/cron/email-campaigns',{headers:{Authorization:'Bearer '+cronSecret,Accept:'application/json'},cache:'no-store',timeoutMs:65000},4)
      const body=await response.text()
      if(!response.ok)throw new Error('HTTP '+response.status+': '+body.slice(0,500))
      const result=JSON.parse(body||'{}')
      if(Array.isArray(result.processed)&&result.processed.length){
        console.log('[job-worker] email campaign tick:',JSON.stringify(result.processed))
      }
    }catch(error){
      console.warn('[job-worker] email queue check failed; will retry on next interval:',error instanceof Error?error.message:String(error))
    }finally{activeEmailTick=false}
  })()
}

async function fetchWithRetry(url, options, attempts = 4) {
  let lastError
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const requestOptions={...options}
      const timeoutMs=Number(requestOptions.timeoutMs||0)
      delete requestOptions.timeoutMs
      if(timeoutMs>0)requestOptions.signal=AbortSignal.timeout(timeoutMs)
      const response = await fetch(url, requestOptions)
      const retryable = response.status === 408 || response.status === 425 || response.status === 429 || [500, 502, 503, 504].includes(response.status)
      if (!retryable || attempt === attempts - 1) return response
      const retryAfter = Number(response.headers.get('retry-after') || 0)
      const waitMs = retryAfter > 0 ? Math.min(15000, retryAfter * 1000) : Math.min(8000, 1000 * (2 ** attempt))
      console.warn('[job-worker] transient HTTP ' + response.status + '; retrying in ' + waitMs + 'ms')
      await new Promise(resolve => setTimeout(resolve, waitMs))
    } catch (error) {
      lastError = error
      if (attempt === attempts - 1) throw error
      const waitMs = Math.min(8000, 1000 * (2 ** attempt))
      console.warn('[job-worker] temporary network error; retrying in ' + waitMs + 'ms: ' + (error instanceof Error ? error.message : String(error)))
      await new Promise(resolve => setTimeout(resolve, waitMs))
    }
  }
  throw lastError || new Error('Network request failed after retries')
}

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
    if(job.job_type==='prospection.search') {
      const filters=Array.isArray(job.payload?.filters)?job.payload.filters:[]
      const paramsBase={filters:JSON.stringify(filters),pagination:job.payload?.paginationMode||'page',filterMode:job.payload?.filterMode||'query'}
      const records=[],fieldSet=new Set()
      let total=null,totalPages=null,previousFirst='',page=1,done=false
      await log(job.id,'info','Prospection search started')
      while(page<=500&&records.length<50000&&!stopping&&!done){
        const {data:current,error:currentError}=await supabase.from('background_jobs').select('status').eq('id',job.id).single()
        if(currentError)throw currentError
        if(current.status==='cancelled'){await log(job.id,'warn','Prospection search cancelled');return}
        const params=new URLSearchParams({...paramsBase,page:String(page),pageSize:'100'})
        const response=await fetchWithRetry(appUrl+'/api/prospection?'+params.toString(),{headers:{'x-cron-secret':cronSecret,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(30000)},4)
        const data=await response.json().catch(()=>null)
        if(!response.ok)throw new Error(data?.error||'Prospection API search failed with '+response.status)
        const rows=Array.isArray(data?.records)?data.records:[]
        for(const field of Array.isArray(data?.fields)?data.fields:[])fieldSet.add(field)
        total=data.total??total;totalPages=data.totalPages??totalPages
        const rawCount=Number(data.rawCount??rows.length)
        if(rawCount===0){done=true;break}
        const firstId=String(data.rawFirstId??rows[0]?.id??rows[0]?.email??JSON.stringify(rows[0]))
        if(page>1&&firstId===previousFirst){done=true;break}
        previousFirst=firstId
        records.push(...rows.slice(0, Math.max(0, 50000 - records.length)))
        const processed=Math.min(records.length,50000)
        const progressTotal = total && total > 0 ? Math.min(50000, total) : 50000
        const {error:progressError}=await supabase.from('background_jobs').update({
          progress:Math.min(99,Math.floor(processed/progressTotal*100)),processed_items:processed,total_items:progressTotal,
          updated_at:new Date().toISOString()
        }).eq('id',job.id)
        if(progressError)throw progressError
        // Avoid repeatedly writing and transferring an ever-growing 5,000-row JSON
        // result after every page. Save the full result only once when completed.
        if(page===1||page%5===0||rawCount<100) await log(job.id,'info','Page '+page+' processed — '+records.length+' records')
        if(rawCount<100||(total!==null&&records.length>=total)||(totalPages!==null&&page>=totalPages)){done=true;break}
        page++
      }
      if(stopping){await supabase.from('background_jobs').update({status:'queued',available_at:new Date(Date.now()+5000).toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id);return}
      const {data:latest}=await supabase.from('background_jobs').select('status').eq('id',job.id).single()
      if(latest?.status==='cancelled')return
      await supabase.from('background_jobs').update({
        status:'completed',progress:100,processed_items:records.length,total_items:records.length,
        result:{records:records.slice(0,50000),fields:Array.from(fieldSet).slice(0,150),total:total??records.length,totalPages,pages:page},
        finished_at:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()
      }).eq('id',job.id)
      await log(job.id,'info','Prospection search completed: '+records.length+' records')
      return
    }
    if(job.job_type==='prospection.list.import') {
      const rows=Array.isArray(job.payload?.rows)?job.payload.rows:[]
      const userId=Number(job.payload?.created_by)
      if(!rows.length||rows.length>50000||!Number.isSafeInteger(userId)||userId<=0)throw new Error('Invalid prospection import payload')
      let listId=Number(job.result?.listId||0)
      if(!listId){
        const {data:list,error:listError}=await supabase.from('listes').insert({
          nom:String(job.payload?.name||'Prospection').slice(0,120),
          description:job.payload?.description||'Liste générée depuis Prospection API',
          cible:job.payload?.target||'Prospection API',note:job.payload?.note||null,
          ajoute_par_nom:job.payload?.author||null,created_by:userId
        }).select('id').single()
        if(listError||!list)throw listError||new Error('Unable to create destination list')
        listId=Number(list.id)
        const {error:saveResultError}=await supabase.from('background_jobs').update({result:{listId,created:0,errors:[]},updated_at:new Date().toISOString()}).eq('id',job.id)
        if(saveResultError)throw saveResultError
      }
      const errors=Array.isArray(job.result?.errors)?job.result.errors.slice():[]
      let created=Number(job.result?.created||0),processed=Number(job.processed_items||0)
      const batchSize=100
      await log(job.id,'info','Prospection list import started; '+rows.length+' contacts')
      for(let start=processed;start<rows.length&&!stopping;start+=batchSize){
        const {data:current,error:currentError}=await supabase.from('background_jobs').select('status').eq('id',job.id).single()
        if(currentError)throw currentError
        if(current.status==='cancelled'){await log(job.id,'warn','Import cancelled by user');return}
        const batchRows=rows.slice(start,start+batchSize)
        const {data:contacts,error:contactsError}=await supabase.from('contacts').insert(batchRows).select('id')
        if(contactsError||!contacts){
          errors.push('Batch '+(Math.floor(start/batchSize)+1)+': '+(contactsError?.message||'insert contacts failed'))
          processed+=batchRows.length
        } else {
          const links=contacts.map(contact=>({liste_id:listId,contact_id:Number(contact.id)}))
          const {error:linkError}=await supabase.from('liste_contacts').insert(links)
          if(linkError){
            await supabase.from('contacts').delete().in('id',contacts.map(c=>c.id))
            errors.push('Batch '+(Math.floor(start/batchSize)+1)+': '+linkError.message)
            processed+=batchRows.length
          } else {created+=contacts.length;processed+=batchRows.length}
        }
        const progress=Math.floor(processed/rows.length*100)
        const {error:updateError}=await supabase.from('background_jobs').update({
          processed_items:processed,progress,total_items:rows.length,
          result:{listId,created,errors:errors.slice(-100)},locked_at:new Date().toISOString(),updated_at:new Date().toISOString()
        }).eq('id',job.id)
        if(updateError)throw updateError
        await log(job.id,'info','Progress: '+processed+'/'+rows.length+' records; '+created+' contacts saved')
      }
      if(stopping){await supabase.from('background_jobs').update({status:'queued',available_at:new Date(Date.now()+5000).toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id);return}
      await supabase.from('background_jobs').update({
        status:'completed',progress:100,processed_items:processed,total_items:rows.length,
        result:{listId,created,errors},finished_at:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()
      }).eq('id',job.id)
      await log(job.id,'info','Prospection import completed: list '+listId+'; '+created+' contacts created; '+errors.length+' batch error(s)')
      return
    }
    if(job.job_type==='contacts.import') {
      const listeId=Number(job.payload?.liste_id), userId=Number(job.payload?.user_id)
      const rows=Array.isArray(job.payload?.rows)?job.payload.rows:[]
      if(!Number.isSafeInteger(listeId)||listeId<=0||!Number.isSafeInteger(userId)||userId<=0||!rows.length)throw new Error('Invalid contacts import payload')
      const errors=Array.isArray(job.result?.errors)?job.result.errors.slice():[]
      let created=Number(job.result?.created||0)
      let processed=Number(job.processed_items||0)
      const chunkSize=100
      await log(job.id,'info','Contact import started; '+rows.length+' row(s)')
      for(let start=processed;start<rows.length&&!stopping;start+=chunkSize){
        const {data:current,error:currentError}=await supabase.from('background_jobs').select('status').eq('id',job.id).single()
        if(currentError)throw currentError
        if(current.status==='cancelled'){await log(job.id,'warn','Import cancelled by user');return}
        const end=Math.min(rows.length,start+chunkSize)
        const validRows=[]
        for(let index=start;index<end;index++){
          const row=rows[index]||{}
          const nom=String(row.nom||row.Nom||'').trim(), email=String(row.email||row.Email||'').trim()
          if(!nom&&!email){errors.push('Ligne '+(index+1)+': nom ou e-mail obligatoire.');continue}
          const val=(key)=>String(row[key]||'').trim()
          validRows.push({
            nom:nom||null,prenom:val('prenom')||null,reseau_social:val('raison_sociale')||val('reseau_social')||null,
            telephone:val('telephone')||null,mobile:val('mobile')||null,address:val('address')||null,
            code_postal:val('code_postal')||null,ville:val('ville')||null,email:email||null,
            profile:val('profile')||null,commentaire:val('commentaire')||null,created_by:userId
          })
        }
        if(validRows.length){
          const {data:contacts,error:contactsError}=await supabase.from('contacts').insert(validRows).select('id')
          if(contactsError||!contacts){
            errors.push('Lot '+(Math.floor(start/chunkSize)+1)+': '+(contactsError?.message||'contacts non créés'))
          }else{
            const links=contacts.map(contact=>({liste_id:listeId,contact_id:Number(contact.id)}))
            const {error:linkError}=await supabase.from('liste_contacts').insert(links)
            if(linkError){
              await supabase.from('contacts').delete().in('id',contacts.map(contact=>Number(contact.id)))
              errors.push('Lot '+(Math.floor(start/chunkSize)+1)+': '+linkError.message)
            }else{
              created+=contacts.length
            }
          }
        }
        processed=end
        const progress=Math.floor(processed/rows.length*100)
        const {error:updateError}=await supabase.from('background_jobs').update({
          processed_items:processed,progress,total_items:rows.length,
          result:{created,errors:errors.slice(-100)},locked_at:new Date().toISOString(),updated_at:new Date().toISOString()
        }).eq('id',job.id)
        if(updateError)throw updateError
        await log(job.id,'info','Progress: '+processed+'/'+rows.length+' rows; '+created+' created; '+errors.length+' errors')
      }
      if(stopping){await supabase.from('background_jobs').update({status:'queued',available_at:new Date(Date.now()+5000).toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id);return}
      await supabase.from('background_jobs').update({
        status:'completed',progress:100,processed_items:processed,total_items:rows.length,
        result:{created,errors},finished_at:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()
      }).eq('id',job.id)
      await log(job.id,'info','Contact import completed: '+created+' created, '+errors.length+' errors')
      return
    }
    if(job.job_type==='email.campaign.tick') {
      const response=await fetchWithRetry(appUrl+'/api/cron/email-campaigns',{headers:{Authorization:'Bearer '+cronSecret,Accept:'application/json'},cache:'no-store',timeoutMs:65000},4)
      const result=await response.text()
      if(!response.ok) throw new Error('Email campaign tick HTTP '+response.status+': '+result.slice(0,500))
      await supabase.from('background_jobs').update({status:'completed',progress:100,result:{response:result.slice(0,4000)},finished_at:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id)
      await log(job.id,'info','Email campaign processing tick completed')
      return
    }
    if(job.job_type==='whatsapp.campaign.send') {
      const campaignId=Number(job.payload?.campaign_id)
      if(!Number.isSafeInteger(campaignId)||campaignId<=0)throw new Error('Invalid WhatsApp campaign_id in payload')
      const delayMs=Math.max(5000,Number(process.env.WHATSAPP_JOB_DELAY_MS)||10000)
      await log(job.id,'info','WhatsApp campaign worker started')
      while(!stopping) {
        const {data:currentJob,error:jobReadError}=await supabase.from('background_jobs').select('status').eq('id',job.id).single()
        if(jobReadError)throw jobReadError
        if(currentJob.status==='cancelled'){await log(job.id,'warn','Cancelled by user');return}
        const {data:campaign,error:campaignError}=await supabase.from('whatsapp_campaigns').select('status,consent_confirmed_at').eq('id',campaignId).maybeSingle()
        if(campaignError||!campaign)throw new Error('WhatsApp campaign unavailable')
        if(!campaign.consent_confirmed_at)throw new Error('Campaign consent confirmation is missing')
        if(campaign.status==='paused'){await supabase.from('background_jobs').update({locked_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',job.id);await new Promise(r=>setTimeout(r,3000));continue}
        if(campaign.status==='completed'){break}
        const response=await fetch(appUrl+'/api/whatsapp/campaigns/worker',{method:'POST',headers:{Authorization:'Bearer '+cronSecret,'Content-Type':'application/json'},body:JSON.stringify({campaign_id:campaignId}),cache:'no-store',signal:AbortSignal.timeout(45000)})
        const outcome=await response.json().catch(()=>({}))
        if(!response.ok)throw new Error('WhatsApp recipient worker HTTP '+response.status)
        if(outcome.paused){await new Promise(r=>setTimeout(r,3000));continue}
        const {count,error:countError}=await supabase.from('whatsapp_campaign_recipients').select('id',{count:'exact',head:true}).eq('campaign_id',campaignId).in('status',['sent','failed'])
        if(countError)throw countError
        const total=Math.max(1,Number(job.total_items||0))
        const progress=Math.min(99,Math.floor((Number(count||0)/total)*100))
        await supabase.from('background_jobs').update({processed_items:Number(count||0),progress,total_items:total,locked_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',job.id)
        if(outcome.completed)break
        await new Promise(r=>setTimeout(r,delayMs))
      }
      const {data:finalCampaign}=await supabase.from('whatsapp_campaigns').select('status').eq('id',campaignId).maybeSingle()
      if(finalCampaign?.status==='paused'||stopping){await supabase.from('background_jobs').update({status:'queued',available_at:new Date(Date.now()+5000).toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id);return}
      const {count:doneCount}=await supabase.from('whatsapp_campaign_recipients').select('id',{count:'exact',head:true}).eq('campaign_id',campaignId).in('status',['sent','failed'])
      await supabase.from('background_jobs').update({status:'completed',progress:100,processed_items:Number(doneCount||0),finished_at:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id)
      await log(job.id,'info','WhatsApp campaign completed; recipients processed: '+Number(doneCount||0))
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
    if(!retry&&job.job_type==='whatsapp.campaign.send'&&Number(job.payload?.campaign_id)>0) await supabase.from('whatsapp_campaigns').update({status:'paused',updated_at:new Date().toISOString()}).eq('id',Number(job.payload.campaign_id))
  }
}

async function main(){
  console.log('[job-worker] Started '+workerId+' polling every '+pollMs+'ms with concurrency '+concurrency)
  while(!stopping){
    scheduleEmailCampaignTick()
    if(activeWorkers.size>=concurrency){await new Promise(r=>setTimeout(r,pollMs));continue}
    const {data,error}=await supabase.rpc('claim_background_job',{p_worker:workerId,p_types:['email.campaign.tick','whatsapp.campaign.send','contacts.import','prospection.list.import','prospection.search']})
    if(error) {console.error('[job-worker] claim failed:',error.message);await new Promise(r=>setTimeout(r,pollMs));continue}
    const job=Array.isArray(data)?data[0]:null
    if(job){
      let task
      task=processJob(job).catch(e=>console.error('[job-worker] handler escaped:',e)).finally(()=>activeWorkers.delete(task))
      activeWorkers.add(task)
    } else await new Promise(r=>setTimeout(r,pollMs))
  }
  await Promise.allSettled([...activeWorkers])
}
process.on('SIGINT',()=>{stopping=true;console.log('[job-worker] stopping (SIGINT)')})
process.on('SIGTERM',()=>{stopping=true;console.log('[job-worker] stopping (SIGTERM)')})
main().catch(e=>{console.error('[job-worker] fatal:',e);process.exitCode=1})
