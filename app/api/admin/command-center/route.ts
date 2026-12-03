import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime='nodejs'
export const dynamic='force-dynamic'

const ACTIONS=new Set(['page_view','logout','campaign_created','campaign_updated','campaign_deleted','campaign_members_updated','campaign_lists_updated','campaign_comment_added'])
async function authorize(){
  const profile=await getCurrentUser()
  if(!profile)return {response:NextResponse.json({error:'Connexion requise.'},{status:401})} as const
  if(!(await hasFullWorkspaceAccess(profile.role_id)))return {response:NextResponse.json({error:'Accès administrateur requis.'},{status:403})} as const
  return {profile} as const
}
const bad=(message:string,status=400)=>NextResponse.json({error:message},{status})

export async function GET(){
  const auth=await authorize()
  if('response'in auth)return auth.response
  try{
    const [logs,tasks,email,whatsapp]=await Promise.all([
      db.query(
        `SELECT l.id,l.user_id,l.action,l.description,l.entity_type,l.entity_id,l.created_at,
          COALESCE(NULLIF(trim(p.prenom||' '||p.nom),''),'Utilisateur') AS user_name
         FROM activity_logs l LEFT JOIN user_profiles p ON p.id=l.user_id
         ORDER BY l.created_at DESC LIMIT 100`,
      ),
      db.query(`SELECT count(*)::int AS active,count(*) FILTER(WHERE status='in_progress')::int AS in_progress,
        count(*) FILTER(WHERE status='waiting')::int AS waiting FROM tasks WHERE status<>'done'`),
      db.query('SELECT id,subject,status,created_at,sent_count,failed_count FROM email_campaigns ORDER BY created_at DESC LIMIT 30'),
      db.query(`SELECT id,name,status,updated_at,total_recipients FROM whatsapp_campaigns
        WHERE status IN ('in_progress','paused') ORDER BY updated_at DESC LIMIT 30`),
    ])
    return NextResponse.json({
      logs:logs.rows,
      operations:{
        activeTasks:Number(tasks.rows[0]?.active??0),
        inProgressTasks:Number(tasks.rows[0]?.in_progress??0),
        waitingTasks:Number(tasks.rows[0]?.waiting??0),
        emailCampaigns:email.rows,
        whatsappCampaigns:whatsapp.rows,
        activeWhatsapp:whatsapp.rows.filter((row)=>row.status==='in_progress').length,
      },
    },{headers:{'Cache-Control':'private, no-store, max-age=0'}})
  }catch(error){console.error('[command-center] PostgreSQL query failed:',error);return bad('État des opérations indisponible.',503)}
}

export async function POST(request:NextRequest){
  const origin=sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if(origin)return origin
  const auth=await authorize()
  if('response'in auth)return auth.response
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return bad('Requête invalide.')}
  const action=String(body.action??'')
  const description=typeof body.description==='string'?body.description.trim():''
  if(!ACTIONS.has(action)||!description||description.length>500)return bad('Événement invalide.')
  const entityType=typeof body.entity_type==='string'?body.entity_type.slice(0,60):null
  const entityId=body.entity_id===null||body.entity_id===undefined?null:Number(body.entity_id)
  if(entityId!==null&&(!Number.isSafeInteger(entityId)||entityId<0))return bad('Identifiant d’entité invalide.')
  try{
    await db.query(
      'INSERT INTO activity_logs (user_id,action,description,entity_type,entity_id) VALUES ($1,$2,$3,$4,$5)',
      [auth.profile.id,action,description,entityType,entityId],
    )
    return NextResponse.json({success:true},{status:201})
  }catch(error){console.error('[command-center] activity insert failed:',error);return bad('Enregistrement de l’activité impossible.',500)}
}
