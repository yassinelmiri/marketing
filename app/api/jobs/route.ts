import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function authorize() {
  const session = await createClient()
  const { data: auth, error } = await session.auth.getUser()
  if (error || !auth.user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) }
  const { data: profile, error: profileError } = await session.from('user_profiles').select('id,role_id').eq('auth_user_id', auth.user.id).maybeSingle()
  if (profileError || !profile) return { response: NextResponse.json({ error: 'Profil utilisateur introuvable.' }, { status: 403 }) }
  if (Number(profile.role_id) !== 1) return { response: NextResponse.json({ error: 'Accès administrateur requis.' }, { status: 403 }) }
  return { admin: createAdminClient(), userId: Number(profile.id) } as const
}

export async function GET(request: NextRequest) {
  const auth = await authorize()
  if ('response' in auth) return auth.response
  const params = request.nextUrl.searchParams
  const status = params.get('status')
  const moduleName = params.get('module')
  let query = auth.admin.from('background_jobs').select('*').order('created_at',{ascending:false}).limit(100)
  if (status && ['queued','processing','completed','failed','cancelled'].includes(status)) query=query.eq('status',status)
  if (moduleName) query=query.eq('module',moduleName)
  const { data, error } = await query
  if (error) return NextResponse.json({ error: 'Chargement des jobs impossible. Appliquez la migration background_jobs.' }, { status: 503 })
  return NextResponse.json({ jobs: data ?? [] }, { headers: { 'Cache-Control':'private, no-store' } })
}

export async function PATCH(request: NextRequest) {
  const originError=sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if (originError) return originError
  const auth=await authorize()
  if ('response' in auth) return auth.response
  let body: {id?:string; action?:string}
  try { body=await request.json() } catch { return NextResponse.json({error:'Requête invalide.'},{status:400}) }
  const id=String(body.id ?? '')
  const action=String(body.action ?? '')
  if (!id || !['cancel','retry'].includes(action)) return NextResponse.json({error:'Action invalide.'},{status:400})
  const {data:job,error:lookup}=await auth.admin.from('background_jobs').select('id,status,attempts,max_attempts').eq('id',id).maybeSingle()
  if (lookup || !job) return NextResponse.json({error:'Job introuvable.'},{status:404})
  if (action==='cancel') {
    if (!['queued','processing'].includes(job.status)) return NextResponse.json({error:'Ce job ne peut plus être annulé.'},{status:409})
    const {data:fullJob}=await auth.admin.from('background_jobs').select('module,payload').eq('id',id).single()
    const {error}=await auth.admin.from('background_jobs').update({status:'cancelled',finished_at:new Date().toISOString(),locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',id)
    if(error) return NextResponse.json({error:'Annulation impossible.'},{status:500})
    if(fullJob?.module==='whatsapp'&&Number(fullJob.payload?.campaign_id)>0) await auth.admin.from('whatsapp_campaigns').update({status:'paused',updated_at:new Date().toISOString()}).eq('id',Number(fullJob.payload.campaign_id))
    return NextResponse.json({success:true,status:'cancelled'})
  }
  if (job.status!=='failed' || Number(job.attempts)>=Number(job.max_attempts)) return NextResponse.json({error:'Ce job ne peut pas être relancé.'},{status:409})
  const {data:retryJob}=await auth.admin.from('background_jobs').select('module,payload').eq('id',id).single()
  const {error}=await auth.admin.from('background_jobs').update({status:'queued',available_at:new Date().toISOString(),error_message:null,finished_at:null,locked_at:null,locked_by:null,updated_at:new Date().toISOString()}).eq('id',id)
  if(error) return NextResponse.json({error:'Relance impossible.'},{status:500})
  if(retryJob?.module==='whatsapp'&&Number(retryJob.payload?.campaign_id)>0) await auth.admin.from('whatsapp_campaigns').update({status:'in_progress',updated_at:new Date().toISOString()}).eq('id',Number(retryJob.payload.campaign_id))
  return NextResponse.json({success:true,status:'queued'})
}

export async function POST(request: NextRequest) {
  const originError=sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if(originError) return originError
  const auth=await authorize()
  if('response' in auth) return auth.response
  let body: {job_type?:string;title?:string;module?:string;liste_id?:number;rows?:Record<string,string>[]}
  try{body=await request.json()}catch{return NextResponse.json({error:'Requête invalide.'},{status:400})}
  if(body.job_type==='contacts.import') {
    const listeId=Number(body.liste_id)
    const rows=Array.isArray(body.rows)?body.rows:[]
    if(!Number.isSafeInteger(listeId)||listeId<=0||rows.length===0||rows.length>10000)
      return NextResponse.json({error:'Liste ou données d’import invalides (maximum 10 000 lignes).'}, {status:400})
    if(rows.some(row=>!row||typeof row!=='object'||Object.values(row).some(v=>typeof v!=='string')))
      return NextResponse.json({error:'Format des lignes invalide.'},{status:400})
    const {data:liste,error:listeError}=await auth.admin.from('listes').select('id').eq('id',listeId).maybeSingle()
    if(listeError||!liste) return NextResponse.json({error:'Liste introuvable.'},{status:404})
    const {data,error}=await auth.admin.from('background_jobs').insert({
      module:'contacts',job_type:'contacts.import',title:String(body.title||'Import de contacts').slice(0,160),
      payload:{liste_id:listeId,user_id:auth.userId,rows},created_by:auth.userId,priority:0,total_items:rows.length
    }).select('id').single()
    if(error) return NextResponse.json({error:'Création du job import impossible.'},{status:500})
    return NextResponse.json({success:true,id:data.id,status:'queued',total:rows.length},{status:201})
  }
  if(body.job_type!=='email.campaign.tick') return NextResponse.json({error:'Type de job non disponible pour le moment.'},{status:400})
  const {data,error}=await auth.admin.from('background_jobs').insert({
    module:'email',job_type:'email.campaign.tick',title:String(body.title||'Traitement de la file e-mail').slice(0,160),
    payload:{},created_by:auth.userId,priority:0
  }).select('id').single()
  if(error?.code==='23505') return NextResponse.json({error:'Un job e-mail est déjà en attente ou en cours.'},{status:409})
  if(error) return NextResponse.json({error:'Création du job impossible.'},{status:500})
  return NextResponse.json({success:true,id:data.id,status:'queued'},{status:201})
}