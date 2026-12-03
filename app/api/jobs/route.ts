import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime='nodejs'
export const dynamic='force-dynamic'

async function authorize(){
  const user=await getCurrentUser()
  if(!user)return {response:NextResponse.json({error:'Connexion requise.'},{status:401})} as const
  if(!(await hasFullWorkspaceAccess(user.role_id)))return {response:NextResponse.json({error:'Accès administrateur requis.'},{status:403})} as const
  return {user} as const
}
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

export async function GET(request:NextRequest){
  const auth=await authorize()
  if('response'in auth)return auth.response
  const params=request.nextUrl.searchParams
  const values:unknown[]=[]
  const filters:string[]=[]
  const status=params.get('status')
  const moduleName=params.get('module')
  if(status&&['queued','processing','completed','failed','cancelled'].includes(status)){values.push(status);filters.push(`status=$${values.length}`)}
  if(moduleName){values.push(moduleName);filters.push(`module=$${values.length}`)}
  try{
    const result=await db.query(
      `SELECT id,module,job_type,title,status,progress,processed_items,total_items,logs,
              error_message,created_by,attempts,max_attempts,created_at,updated_at,started_at,finished_at,
              CASE WHEN job_type='contacts.import'
                   THEN jsonb_build_object('liste_id',payload->'liste_id')
                   ELSE '{}'::jsonb END AS payload,
              CASE WHEN result ? 'created'
                   THEN jsonb_build_object('saved',result->'created')
                   ELSE '{}'::jsonb END AS result
         FROM background_jobs ${filters.length?'WHERE '+filters.join(' AND '):''}
        ORDER BY created_at DESC LIMIT 100`,values,
    )
    return NextResponse.json({jobs:result.rows},{headers:{'Cache-Control':'private, no-store'}})
  }catch(error){console.error('[jobs] GET failed:',error);return bad('Chargement des jobs impossible.',503)}
}

export async function PATCH(request:NextRequest){
  const origin=sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if(origin)return origin
  const auth=await authorize()
  if('response'in auth)return auth.response
  let body:{id?:string;action?:string}
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const id=String(body.id??'')
  const action=String(body.action??'')
  if(!/^[0-9a-f-]{36}$/i.test(id)||!['cancel','retry'].includes(action))return bad('Action ou identifiant invalide.')
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const found=await client.query('SELECT id,status,attempts,max_attempts,module,payload FROM background_jobs WHERE id=$1 FOR UPDATE',[id])
    const job=found.rows[0]
    if(!job){await client.query('ROLLBACK');return bad('Job introuvable.',404)}
    if(action==='cancel'){
      if(!['queued','processing'].includes(job.status)){await client.query('ROLLBACK');return bad('Ce job ne peut plus être annulé.',409)}
      await client.query("UPDATE background_jobs SET status='cancelled',finished_at=now(),locked_at=NULL,locked_by=NULL,updated_at=now() WHERE id=$1",[id])
      const campaignId=Number(job.payload?.campaign_id)
      if(job.module==='whatsapp'&&campaignId>0)await client.query("UPDATE whatsapp_campaigns SET status='paused',updated_at=now() WHERE id=$1",[campaignId])
      await client.query('COMMIT')
      return NextResponse.json({success:true,status:'cancelled'})
    }
    if(job.status!=='failed'||Number(job.attempts)>=Number(job.max_attempts)){await client.query('ROLLBACK');return bad('Ce job ne peut pas être relancé.',409)}
    await client.query("UPDATE background_jobs SET status='queued',available_at=now(),error_message=NULL,finished_at=NULL,locked_at=NULL,locked_by=NULL,updated_at=now() WHERE id=$1",[id])
    const campaignId=Number(job.payload?.campaign_id)
    if(job.module==='whatsapp'&&campaignId>0)await client.query("UPDATE whatsapp_campaigns SET status='in_progress',updated_at=now() WHERE id=$1",[campaignId])
    await client.query('COMMIT')
    return NextResponse.json({success:true,status:'queued'})
  }catch(error){await client.query('ROLLBACK');console.error('[jobs] PATCH failed:',error);return bad('Modification du job impossible.',500)}
  finally{client.release()}
}

export async function POST(request:NextRequest){
  const origin=sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if(origin)return origin
  const auth=await authorize()
  if('response'in auth)return auth.response
  let body:{job_type?:string;title?:string;module?:string;liste_id?:number;rows?:Record<string,string>[]}
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  if(body.job_type==='contacts.import'){
    const listeId=Number(body.liste_id)
    const rows=Array.isArray(body.rows)?body.rows:[]
    if(!Number.isSafeInteger(listeId)||listeId<=0||!rows.length||rows.length>50000)return bad('Liste ou données d’import invalides (maximum 50 000 lignes).')
    if(rows.some(row=>!row||typeof row!=='object'||Object.values(row).some(v=>typeof v!=='string')))return bad('Format des lignes invalide.')
    const list=await db.query('SELECT id FROM listes WHERE id=$1',[listeId])
    if(!list.rowCount)return bad('Liste introuvable.',404)
    const result=await db.query(
      `INSERT INTO background_jobs (module,job_type,title,payload,created_by,priority,total_items)
       VALUES ('contacts','contacts.import',$1,$2::jsonb,$3,0,$4) RETURNING id`,
      [String(body.title||'Import de contacts').slice(0,160),JSON.stringify({liste_id:listeId,user_id:auth.user.id,rows}),auth.user.id,rows.length],
    )
    return NextResponse.json({success:true,id:result.rows[0].id,status:'queued',total:rows.length},{status:201})
  }
  if(body.job_type!=='email.campaign.tick')return bad('Type de job non disponible pour le moment.')
  const active=await db.query("SELECT id FROM background_jobs WHERE module='email' AND job_type='email.campaign.tick' AND status IN ('queued','processing') LIMIT 1")
  if(active.rowCount)return bad('Un job e-mail est déjà en attente ou en cours.',409)
  const result=await db.query(
    `INSERT INTO background_jobs (module,job_type,title,payload,created_by,priority)
     VALUES ('email','email.campaign.tick',$1,'{}'::jsonb,$2,0) RETURNING id`,
    [String(body.title||'Traitement de la file e-mail').slice(0,160),auth.user.id],
  )
  return NextResponse.json({success:true,id:result.rows[0].id,status:'queued'},{status:201})
}
