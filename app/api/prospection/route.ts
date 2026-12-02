import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createDecipheriv, createHash } from 'node:crypto'
import { searchConfiguredSql } from '@/lib/prospection/sql-search'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type FieldFilter = { field: string; operator: string; value: string }
type ApiConfig = { base_url: string; auth_type: 'none' | 'bearer' | 'api_key'; auth_header: string; encrypted_secret: string | null }

async function authorize() {
  const supabase = await createClient()
  const { data: auth, error } = await supabase.auth.getUser()
  if (error || !auth.user) return { response: NextResponse.json({ error: 'Authentification requise.' }, { status: 401 }) }
  const { data: profile, error: profileError } = await supabase.from('user_profiles').select('id,prenom,nom').eq('auth_user_id', auth.user.id).maybeSingle()
  if (profileError || !profile) return { response: NextResponse.json({ error: 'Profil utilisateur introuvable.' }, { status: 403 }) }
  return { profile } as const
}

function decryptSecret(value: string) {
  const rawKey = process.env.PROSPECTION_CONFIG_ENCRYPTION_KEY
  if (!rawKey) throw new Error('La variable PROSPECTION_CONFIG_ENCRYPTION_KEY est absente.')
  const key = Buffer.from(rawKey, 'base64')
  if (key.length !== 32) throw new Error('La clé de chiffrement Prospection est invalide.')
  const [iv, tag, encrypted] = value.split('.')
  if (!iv || !tag || !encrypted) throw new Error('La clé API enregistrée est illisible.')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8')
}

async function getConfig(): Promise<ApiConfig> {
  const admin = createAdminClient()
  const { data, error } = await admin.from('prospection_api_config').select('base_url,auth_type,auth_header,encrypted_secret').eq('id', true).maybeSingle()
  if (error) throw new Error('Configuration API inaccessible. Vérifiez la migration Prospection.')
  if (!data?.base_url) throw new Error('Configurez une URL API dans Paramètres → Connexion API — Prospection.')
  return data as ApiConfig
}

async function fetchWithRetry(input: URL | string, init: RequestInit, attempts = 3): Promise<Response> {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(input, { ...init, signal: AbortSignal.timeout(20000) })
      const retryable = response.status === 408 || response.status === 425 || response.status === 429 || [500, 502, 503, 504].includes(response.status)
      if (!retryable || attempt === attempts - 1) return response
      const retryAfter = Number(response.headers.get('retry-after') || 0)
      const waitMs = retryAfter > 0 ? Math.min(10000, retryAfter * 1000) : 500 * (2 ** attempt)
      await new Promise(resolve => setTimeout(resolve, waitMs))
    } catch (error) {
      lastError = error
      if (attempt === attempts - 1) throw error
      await new Promise(resolve => setTimeout(resolve, 500 * (2 ** attempt)))
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Connexion externe indisponible après plusieurs tentatives.')
}

function apiHeaders(config: ApiConfig) {
  const headers = new Headers({ Accept: 'application/json' })
  if (config.encrypted_secret) {
    const secret = decryptSecret(config.encrypted_secret)
    if (config.auth_type === 'bearer') headers.set('Authorization', `Bearer ${secret}`)
    if (config.auth_type === 'api_key') headers.set(config.auth_header || 'x-api-key', secret)
  }
  return headers
}

function extractRecords(payload: any): any[] {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  for (const key of ['data', 'results', 'items', 'records', 'contacts', 'users', 'leads']) {
    if (Array.isArray(payload[key])) return payload[key]
    if (payload[key] && typeof payload[key] === 'object') {
      const nested = extractRecords(payload[key])
      if (nested.length) return nested
    }
  }
  return []
}

function flatten(value: unknown, prefix = '', output: Record<string, string> = {}): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    if (prefix) output[prefix] = value == null ? '' : String(value)
    return output
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (child && typeof child === 'object' && !Array.isArray(child)) flatten(child, path, output)
    else output[path] = child == null ? '' : Array.isArray(child) ? child.join(', ') : String(child)
  }
  return output
}

function compare(
  actual: string,
  operator: string,
  normalizedExpected: string,
  expectedNumber: number,
) {
  const normalizedActual = actual.trim().toLocaleLowerCase()
  if (operator === 'contains') return normalizedActual.includes(normalizedExpected)
  if (operator === 'starts_with') return normalizedActual.startsWith(normalizedExpected)
  if (operator === 'gt' || operator === 'gte' || operator === 'lt' || operator === 'lte') {
    const actualNumber = Number(actual)
    if (!Number.isFinite(actualNumber) || !Number.isFinite(expectedNumber)) return false
    if (operator === 'gt') return actualNumber > expectedNumber
    if (operator === 'gte') return actualNumber >= expectedNumber
    if (operator === 'lt') return actualNumber < expectedNumber
    return actualNumber <= expectedNumber
  }
  return normalizedActual === normalizedExpected
}

export async function GET(request: NextRequest) {
  const internal = Boolean(process.env.CRON_SECRET) && request.headers.get('x-cron-secret') === process.env.CRON_SECRET
  let userId: number | null = null
  if (!internal) { const auth = await authorize(); if ('response' in auth) return auth.response; userId=Number(auth.profile.id) }
  const latestSearch=request.nextUrl.searchParams.get('latestSearch')
  if(latestSearch==='1'&&!internal&&userId){
    const admin=createAdminClient()
    const {data:latest,error}=await admin.from('background_jobs')
      .select('id,status,progress,processed_items,total_items,error_message,created_at')
      .eq('created_by',userId).eq('job_type','prospection.search')
      .in('status',['completed','processing','queued']).order('created_at',{ascending:false}).limit(1).maybeSingle()
    if(error)return NextResponse.json({error:'Chargement de la dernière recherche impossible.'},{status:503})
    if(!latest||latest.status!=='completed')return NextResponse.json({job:latest??null},{headers:{'Cache-Control':'private, no-store'}})
    const {data:completed,error:resultError}=await admin.from('background_jobs').select('result').eq('id',latest.id).single()
    if(resultError)return NextResponse.json({error:'Chargement des résultats impossible.'},{status:503})
    return NextResponse.json({job:{...latest,result:completed?.result??null}},{headers:{'Cache-Control':'private, no-store'}})
  }
  const jobId=request.nextUrl.searchParams.get('jobId')
  if(jobId&&!internal&&userId){
    const admin=createAdminClient()
    // Keep polling responses small: the potentially large 5,000-record payload is
    // fetched only once, after the worker marks the job completed.
    const {data:status,error}=await admin.from('background_jobs')
      .select('id,status,progress,processed_items,total_items,error_message')
      .eq('id',jobId).eq('created_by',userId).maybeSingle()
    if(error)return NextResponse.json({error:'Suivi de la recherche indisponible.'},{status:503})
    if(!status)return NextResponse.json({error:'Tâche introuvable.'},{status:404})
    if(status.status!=='completed')return NextResponse.json({job:status},{headers:{'Cache-Control':'private, no-store'}})
    const {data:completed,error:resultError}=await admin.from('background_jobs')
      .select('result').eq('id',jobId).eq('created_by',userId).single()
    if(resultError)return NextResponse.json({error:'Chargement des résultats impossible.'},{status:503})
    return NextResponse.json({job:{...status,result:completed?.result??null}},{headers:{'Cache-Control':'private, no-store'}})
  }
  try {
    const sqlResult = await searchConfiguredSql(request.nextUrl.searchParams, decryptSecret)
    if (sqlResult) return NextResponse.json(sqlResult, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    const config = await getConfig()
    const endpoint = new URL(config.base_url)
    if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
      return NextResponse.json({ error: 'L’API doit utiliser HTTPS.' }, { status: 400 })
    }
    const params = request.nextUrl.searchParams
    const page = Math.max(1, Math.min(10000, Number(params.get('page') || 1)))
    const pageSize = Math.max(1, Math.min(100, Number(params.get('pageSize') || 25)))
    const paginationMode = params.get('pagination') || 'page'
    const filterMode = params.get('filterMode') || 'query'
    const filters = JSON.parse(params.get('filters') || '[]') as FieldFilter[]
    if (!Array.isArray(filters) || filters.length > 30 || filters.some(f => !f || typeof f.field !== 'string' || !/^[\w.$-]{1,120}$/.test(f.field) || typeof f.value !== 'string')) {
      return NextResponse.json({ error: 'Critères de recherche invalides.' }, { status: 400 })
    }
    // The external API receives the exact field names selected by the user.
    // Unknown API-specific filter syntax can be configured later through an adapter.
    for (const filter of filters) {
      if (!filter.value.trim() || filter.operator !== 'eq' || filterMode === 'none') continue
      const key = filterMode === 'filter' ? `filter[${filter.field}]` : filterMode === 'filters' ? `filters[${filter.field}]` : filter.field
      endpoint.searchParams.set(key, filter.value.trim().slice(0, 200))
    }
    if (paginationMode === 'page') {
      endpoint.searchParams.set('page', String(page))
      endpoint.searchParams.set('per_page', String(pageSize))
    } else if (paginationMode === 'pageSize') {
      endpoint.searchParams.set('page', String(page))
      endpoint.searchParams.set('pageSize', String(pageSize))
    } else if (paginationMode === 'offset') {
      endpoint.searchParams.set('limit', String(pageSize))
      endpoint.searchParams.set('offset', String((page - 1) * pageSize))
    }
    let upstream = await fetchWithRetry(endpoint, { headers: apiHeaders(config), cache: 'no-store' })
    let payload = await upstream.json().catch(() => null)
    // Some APIs reject unknown filter parameters. Retry without filters and filter
    // the returned records locally rather than making the connector unusable.
    if (!upstream.ok && filters.length && [400, 422].includes(upstream.status)) {
      const fallback = new URL(endpoint)
      for (const filter of filters) {
        fallback.searchParams.delete(filter.field)
        fallback.searchParams.delete(`filter[${filter.field}]`)
        fallback.searchParams.delete(`filters[${filter.field}]`)
      }
      upstream = await fetchWithRetry(fallback, { headers: apiHeaders(config), cache: 'no-store' })
      payload = await upstream.json().catch(() => null)
    }
    if (!upstream.ok) {
      return NextResponse.json({ error: upstream.status === 401 ? 'Authentification refusée par l’API. Vérifiez le token.' : `L’API externe a répondu ${upstream.status}.`, details: payload }, { status: 502 })
    }
    const rawRecords = extractRecords(payload).slice(0, 5000)
    const rawCount = rawRecords.length
    const rawFirstId = rawRecords[0] ? String(rawRecords[0].id ?? rawRecords[0].email ?? JSON.stringify(rawRecords[0])) : ''
    // Normalize filter values once instead of repeating string/number parsing per record.
    const localFilters = filters.map((filter) => ({
      ...filter,
      normalizedValue: filter.value.trim().toLocaleLowerCase(),
      numericValue: Number(filter.value),
      operator: filter.operator || 'contains',
    }))
    // Flatten each record once; reuse the normalized fields for local filtering and discovery.
    const filteredRecords = rawRecords
      .map(record => ({ record, fields: flatten(record) }))
      .filter(({ fields: recordFields }) => localFilters.every(filter =>
        !filter.normalizedValue || compare(
          String(recordFields[filter.field] ?? ''),
          filter.operator,
          filter.normalizedValue,
          filter.numericValue,
        ),
      ))
    const records = filteredRecords.map(({ record }) => record)
    const first = filteredRecords[0]?.fields ?? {}
    const fields = Array.from(new Set(filteredRecords.flatMap(({ fields: recordFields }) => Object.keys(recordFields)))).slice(0, 150)
    const totalValue = Number(upstream.headers.get('x-pagination-total') || payload?.meta?.total || payload?.total || 0)
    const pagesValue = Number(upstream.headers.get('x-pagination-pages') || payload?.meta?.last_page || payload?.totalPages || 0)
    return NextResponse.json({
      records,
      rawCount,
      rawFirstId,
      fields,
      page,
      pageSize,
      total: Number.isFinite(totalValue) && totalValue > 0 ? totalValue : null,
      totalPages: Number.isFinite(pagesValue) && pagesValue > 0 ? pagesValue : null,
      sample: first,
      paginationNote: pagesValue ? null : 'Pagination fournie par défaut à l’API si elle la prend en charge.',
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[prospection] search failed:', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Impossible de contacter l’API.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorize()
  if ('response' in auth) return auth.response
  try {
    const body = await request.json()
    const admin=createAdminClient()
    if(body?.action==='search-all'){
      const filters=Array.isArray(body.filters)?body.filters:[]
      if(filters.length>30||filters.some((f:any)=>!f||typeof f.field!=='string'||typeof f.value!=='string'))return NextResponse.json({error:'Critères de recherche invalides.'},{status:400})
      const requestId=typeof body.requestId==='string'&&/^[a-zA-Z0-9-]{16,80}$/.test(body.requestId)?body.requestId:null
      if(requestId){
        const {data:existing,error:existingError}=await admin.from('background_jobs').select('id,status')
          .eq('job_type','prospection.search').eq('created_by',Number(auth.profile.id))
          .eq('payload->>request_id',requestId).in('status',['queued','processing','completed'])
          .order('created_at',{ascending:false}).limit(1).maybeSingle()
        if(existingError)throw existingError
        if(existing)return NextResponse.json({success:true,jobId:existing.id,status:existing.status,reused:true})
      }
      const payload={filters,paginationMode:['page','pageSize','offset'].includes(body.paginationMode)?body.paginationMode:'page',filterMode:['query','filter','filters','none'].includes(body.filterMode)?body.filterMode:'query',request_id:requestId,created_by:Number(auth.profile.id),max_records:50000,max_pages:500}
      const {data,error}=await admin.from('background_jobs').insert({module:'prospection',job_type:'prospection.search',title:'Recherche Prospection — '+filters.length+' filtre(s)',payload,created_by:Number(auth.profile.id),priority:0,total_items:50000}).select('id').single()
      if(error)throw error
      return NextResponse.json({success:true,jobId:data.id,status:'queued'},{status:201})
    }
    if (body?.action !== 'save-list' || typeof body.name !== 'string' || !body.name.trim() || !Array.isArray(body.records) || body.records.length === 0 || body.records.length > 50000) {
      return NextResponse.json({ error: 'Nom de liste ou résultats invalides (maximum 50 000 contacts par sauvegarde).' }, { status: 400 })
    }
    const mapping = body.mapping && typeof body.mapping === 'object' && !Array.isArray(body.mapping) ? body.mapping as Record<string, string> : {}
    const fieldCandidates: Record<string, string[]> = {
      name: [mapping.name, 'name', 'nom', 'full_name', 'fullname', 'contact_name'],
      firstName: [mapping.firstName, 'first_name', 'firstname', 'prenom', 'given_name'],
      lastName: [mapping.lastName, 'last_name', 'lastname', 'surname', 'family_name'],
      email: [mapping.email, 'email', 'e-mail', 'mail'], phone: [mapping.phone, 'phone', 'telephone', 'tel', 'mobile', 'phone_number'],
      city: [mapping.city, 'city', 'ville', 'locality'], postalCode: [mapping.postalCode, 'postal_code', 'postcode', 'zip', 'zipcode', 'code_postal'],
      address: [mapping.address, 'address', 'street', 'adresse'], country: [mapping.country, 'country', 'pays'], age: [mapping.age, 'age'],
    }
    for (const key of Object.keys(fieldCandidates)) fieldCandidates[key] = fieldCandidates[key].filter((name): name is string => Boolean(name)).map(name => name.toLowerCase())
    const standardFieldNames = new Set(['id','name','nom','full_name','fullname','first_name','firstname','prenom','last_name','lastname','surname','family_name','email','e-mail','mail','phone','telephone','tel','mobile','phone_number','city','ville','locality','postal_code','postcode','zip','zipcode','code_postal','address','street','adresse','country','pays','age'])
    const rows = body.records.map((record: any) => {
      const values=flatten(record), byKey=new Map<string,string>()
      for(const [key,value] of Object.entries(values))if(!byKey.has(key.toLowerCase()))byKey.set(key.toLowerCase(),value)
      const get=(field:string)=>{for(const name of fieldCandidates[field]){const value=byKey.get(name);if(value)return value.slice(0,500)}return ''}
      const fullName=get('name'),first=get('firstName'),last=get('lastName'),email=get('email'),phone=get('phone'),city=get('city'),postal=get('postalCode'),address=get('address'),country=get('country'),age=get('age')
      const extra=Object.entries(values).filter(([key])=>!standardFieldNames.has(key.toLowerCase())).map(([k,v])=>k+': '+v).join(' | ')
      return {nom:fullName||[first,last].filter(Boolean).join(' ')||email||phone||'Contact',prenom:first||null,email:email||null,telephone:phone||null,mobile:phone||null,ville:city||null,code_postal:postal||null,address:address||null,pays:country||null,age:age&&/^\\d+$/.test(age)?Number(age):null,commentaire:[extra,country?'Pays: '+country:'',age?'Âge: '+age:''].filter(Boolean).join(' | ')||null,created_by:Number(auth.profile.id)}
    }).filter((row:any)=>row.email||row.telephone||row.nom)
    if(!rows.length)return NextResponse.json({error:'Aucun contact exploitable dans les résultats.'},{status:400})
    const dedupeToken=createHash('sha256').update(JSON.stringify({user_id:Number(auth.profile.id),name:body.name.trim().slice(0,120),rows})).digest('hex')
    const {data:activeJob,error:activeError}=await admin.from('background_jobs').select('id,status').eq('job_type','prospection.list.import').eq('payload->>dedupe_token',dedupeToken).in('status',['queued','processing']).order('created_at',{ascending:false}).limit(1).maybeSingle()
    if(activeError)throw activeError
    if(activeJob)return NextResponse.json({error:'Cet import est déjà en attente ou en cours.',jobId:activeJob.id,status:activeJob.status},{status:409})
    const {data,error}=await admin.from('background_jobs').insert({
      module:'prospection',job_type:'prospection.list.import',title:'Prospection — '+body.name.trim().slice(0,120),
      payload:{dedupe_token:dedupeToken,name:body.name.trim().slice(0,120),description:typeof body.description==='string'?body.description.slice(0,500):'Liste générée depuis Prospection API',target:typeof body.target==='string'?body.target.slice(0,240):'Prospection API',note:typeof body.note==='string'?body.note.slice(0,1000):null,author:[auth.profile.prenom,auth.profile.nom].filter(Boolean).join(' '),created_by:Number(auth.profile.id),rows},
      created_by:Number(auth.profile.id),priority:0,total_items:rows.length
    }).select('id').single()
    if(error)throw error
    return NextResponse.json({success:true,jobId:data.id,status:'queued',total:rows.length},{status:201})
  } catch(error) {
    console.error('[prospection] queue import failed:',error)
    return NextResponse.json({error:error instanceof Error?error.message:'Impossible de lancer l’import.'},{status:500})
  }
}