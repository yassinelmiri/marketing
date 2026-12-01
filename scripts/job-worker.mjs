import { createClient } from '@supabase/supabase-js'
import { loadLocalEnv } from './load-env.mjs'

loadLocalEnv()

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
let lastAutoEnqueue=0
const concurrency=Math.max(1,Number(process.env.JOB_WORKER_CONCURRENCY)||3)
const activeWorkers=new Set()
const autoEnqueueMs=Math.max(10000,Number(process.env.EMAIL_JOB_INTERVAL_MS)||15000)

async function enqueueEmailTickIfNeeded(){
  if(Date.now()-lastAutoEnqueue<autoEnqueueMs)return
  lastAutoEnqueue=Date.now()
  const {data:active,error}=await supabase.from('background_jobs').select('id').eq('job_type','email.campaign.tick').in('status',['queued','processing']).limit(1)
  if(error){console.warn('[job-worker] active-job check:',error.message);return}
  if(active?.length)return
  const {error:insertError}=await supabase.from('background_jobs').insert({module:'email',job_type:'email.campaign.tick',title:'Vérification de la file e-mail',payload:{},priority:-1})
  if(insertError)console.warn('[job-worker] enqueue email tick:',insertError.message)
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
    if(job.job_type==='email.campaign.tick') {
      const response=await fetch(appUrl+'/api/cron/email-campaigns',{headers:{Authorization:'Bearer '+cronSecret,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(65000)})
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
        const {count,error:countError}=await supabase.from('whatsapp_campaign_recipients').select('id',{count:'exact',head:true}).eq('campaign_id',campaignId).in('status',['sent','failed']).gte('updated_at',job.started_at || job.created_at)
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
    if(job.job_type==='prospection.list.save') {
      const payload=job.payload||{}
      const records=Array.isArray(payload.records)?payload.records:[]
      if(!records.length||records.length>5000)throw new Error('Invalid Prospection records payload (1–5,000 required)')
      const mapping=payload.mapping&&typeof payload.mapping==='object'?payload.mapping:{}
      const flatten=(value,prefix='',out={})=>{
        if(!value||typeof value!=='object'||Array.isArray(value)){if(prefix)out[prefix]=value==null?'':String(value);return out}
        for(const [key,child] of Object.entries(value)){const p=prefix?prefix+'.'+key:key;if(child&&typeof child==='object'&&!Array.isArray(child))flatten(child,p,out);else out[p]=child==null?'':Array.isArray(child)?child.join(', '):String(child)}
        return out
      }
      const candidates={
        name:[mapping.name,'name','nom','full_name','fullname','contact_name'],
        firstName:[mapping.firstName,'first_name','firstname','prenom','given_name'],
        lastName:[mapping.lastName,'last_name','lastname','surname','family_name'],
        email:[mapping.email,'email','e-mail','mail'],
        phone:[mapping.phone,'phone','telephone','tel','mobile','phone_number'],
        city:[mapping.city,'city','ville','locality'],
        postalCode:[mapping.postalCode,'postal_code','postcode','zip','zipcode','code_postal'],
        address:[mapping.address,'address','street','adresse'],
        country:[mapping.country,'country','pays'],
        age:[mapping.age,'age'],
      }
      for(const key of Object.keys(candidates))candidates[key]=candidates[key].filter(Boolean).map(v=>String(v).toLowerCase())
      const standard=new Set(['id','name','nom','full_name','fullname','first_name','firstname','prenom','last_name','lastname','surname','family_name','email','e-mail','mail','phone','telephone','tel','mobile','phone_number','city','ville','locality','postal_code','postcode','zip','zipcode','code_postal','address','street','adresse','country','pays','age'])
      const result=job.result&&typeof job.result==='object'?job.result:{}
      let listId=Number(result.listId||0)
      let offset=Math.max(0,Number(result.offset||0))
      let saved=Number(result.saved||0)
      if(!listId){
        const {data:list,error:listError}=await supabase.from('listes').insert({nom:String(payload.name||'Prospection API').slice(0,120),description:String(payload.description||'Liste générée depuis Prospection API').slice(0,500),cible:String(payload.target||'Prospection API').slice(0,240),note:payload.note||null,ajoute_par_nom:String(payload.user_name||'').slice(0,200),created_by:Number(payload.user_id)}).select('id').single()
        if(listError||!list)throw listError||new Error('Création de liste impossible')
        listId=Number(list.id)
        const checkpoint={listId,offset:0,saved:0}
        await supabase.from('background_jobs').update({result:checkpoint,processed_items:0,progress:0,total_items:records.length,updated_at:new Date().toISOString()}).eq('id',job.id)
        await log(job.id,'info','Liste créée; import des contacts démarré')
      }
      const batchSize=100
      while(offset<records.length&&!stopping){
        const {data:currentJob,error:readJobError}=await supabase.from('background_jobs').select('status').eq('id',job.id).single()
        if(readJobError)throw readJobError
        if(currentJob.status==='cancelled'){await log(job.id,'warn','Import annulé par l’administrateur');return}
        const rawBatch=records.slice(offset,offset+batchSize)
        const rows=[]
        const keys=new Set()
        for(const [recordIndex,record] of rawBatch.entries()){
          const values=flatten(record)
          const normalized=new Map()
          for(const [key,value] of Object.entries(values))if(!normalized.has(key.toLowerCase()))normalized.set(key.toLowerCase(),value)
          const get=field=>{for(const name of candidates[field]){const value=normalized.get(name);if(value)return String(value).slice(0,500)}return ''}
          const fullName=get('name'),firstName=get('firstName'),lastName=get('lastName'),email=get('email'),phone=get('phone'),city=get('city'),postal=get('postalCode'),address=get('address'),country=get('country'),age=get('age')
          const meaningfulName=[fullName,firstName,lastName].filter(Boolean).join(' ').toLowerCase().trim();const dedupe=email?'e:'+email.toLowerCase():phone?'p:'+phone.replace(/\D/g,''):meaningfulName?'n:'+meaningfulName:'anon:'+String(offset+recordIndex)
          if(keys.has(dedupe))continue
          keys.add(dedupe)
          const extra=Object.entries(values).filter(([key])=>!standard.has(key.toLowerCase())).map(([key,value])=>key+': '+value).join(' | ')
          rows.push({nom:fullName||[firstName,lastName].filter(Boolean).join(' ')||email||phone||'Contact',prenom:firstName||null,email:email||null,telephone:phone||null,mobile:phone||null,ville:city||null,code_postal:postal||null,address:address||null,pays:country||null,age:age&&/^\d+$/.test(age)?Number(age):null,commentaire:[extra,country?'Pays: '+country:'',age?'Âge: '+age:''].filter(Boolean).join(' | ')||null,created_by:Number(payload.user_id)})
        }
        const emails=[...new Set(rows.map(r=>r.email).filter(Boolean))]
        const phones=[...new Set(rows.map(r=>r.telephone).filter(Boolean))]
        const names=[...new Set(rows.map(r=>r.nom).filter(name=>name&&name!=='Contact'))]
        const existingByKey=new Map()
        if(emails.length){const {data,error}=await supabase.from('contacts').select('id,email,telephone,nom').in('email',emails);if(error)throw error;for(const row of data||[]){if(row.email)existingByKey.set('e:'+String(row.email).toLowerCase(),Number(row.id));if(row.telephone)existingByKey.set('p:'+String(row.telephone).replace(/\D/g,''),Number(row.id));if(row.nom)existingByKey.set('n:'+String(row.nom).toLowerCase().trim(),Number(row.id))}}
        if(phones.length){const {data,error}=await supabase.from('contacts').select('id,email,telephone,nom').in('telephone',phones);if(error)throw error;for(const row of data||[]){if(row.email)existingByKey.set('e:'+String(row.email).toLowerCase(),Number(row.id));if(row.telephone)existingByKey.set('p:'+String(row.telephone).replace(/\D/g,''),Number(row.id));if(row.nom)existingByKey.set('n:'+String(row.nom).toLowerCase().trim(),Number(row.id))}}
        if(names.length){const {data,error}=await supabase.from('contacts').select('id,email,telephone,nom').in('nom',names);if(error)throw error;for(const row of data||[]){if(row.email)existingByKey.set('e:'+String(row.email).toLowerCase(),Number(row.id));if(row.telephone)existingByKey.set('p:'+String(row.telephone).replace(/\D/g,''),Number(row.id));if(row.nom)existingByKey.set('n:'+String(row.nom).toLowerCase().trim(),Number(row.id))}}
        const contactIds=[]
        const newRows=[]
        for(const row of rows){const emailKey=row.email?'e:'+row.email.toLowerCase():null;const phoneKey=row.telephone?'p:'+row.telephone.replace(/\D/g,''):null;const nameKey=row.nom&&row.nom!=='Contact'?'n:'+String(row.nom).toLowerCase().trim():null;const existing=(emailKey&&existingByKey.get(emailKey))||(phoneKey&&existingByKey.get(phoneKey))||(nameKey&&existingByKey.get(nameKey));if(existing)contactIds.push(existing);else newRows.push(row)}
        if(newRows.length){const {data:inserted,error}=await supabase.from('contacts').insert(newRows).select('id,email,telephone');if(error)throw error;for(const row of inserted||[]){contactIds.push(Number(row.id));if(row.email)existingByKey.set('e:'+String(row.email).toLowerCase(),Number(row.id));if(row.telephone)existingByKey.set('p:'+String(row.telephone).replace(/\D/g,''),Number(row.id))}}
        const uniqueIds=[...new Set(contactIds)]
        if(uniqueIds.length){const {data:alreadyLinked,error:linkReadError}=await supabase.from('liste_contacts').select('contact_id').eq('liste_id',listId).in('contact_id',uniqueIds);if(linkReadError)throw linkReadError;const linkedSet=new Set((alreadyLinked||[]).map(x=>Number(x.contact_id)));const links=uniqueIds.filter(id=>!linkedSet.has(id)).map(contact_id=>({liste_id:listId,contact_id}));if(links.length){const {error:linkError}=await supabase.from('liste_contacts').insert(links);if(linkError)throw linkError}}
        offset+=rawBatch.length
        saved+=uniqueIds.length
        const checkpoint={listId,offset,saved}
        const progress=Math.min(99,Math.floor(offset/records.length*100))
        const {error:updateError}=await supabase.from('background_jobs').update({result:checkpoint,processed_items:offset,total_items:records.length,progress,locked_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',job.id)
        if(updateError)throw updateError
        await log(job.id,'info',`Processed ${offset}/${records.length} records; ${saved} contact links saved`)
      }
      if(stopping){await supabase.from('background_jobs').update({status:'queued',available_at:new Date(Date.now()+5000).toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id);return}
      await supabase.from('background_jobs').update({status:'completed',progress:100,processed_items:records.length,result:{listId,offset:records.length,saved},finished_at:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',job.id)
      await log(job.id,'info',`Prospection list import completed: ${saved} contacts linked`)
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
    await enqueueEmailTickIfNeeded()
    if(activeWorkers.size>=concurrency){await new Promise(r=>setTimeout(r,pollMs));continue}
    const {data,error}=await supabase.rpc('claim_background_job',{p_worker:workerId,p_types:['email.campaign.tick','whatsapp.campaign.send','prospection.list.save']})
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
