import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const platforms = ['facebook','instagram','tiktok','linkedin','x'] as const
const contentTypes = ['image','video','share','other'] as const
const clean = (value: unknown, max = 2000) => String(value ?? '').trim().slice(0,max)
const safeUrl = (value: unknown) => { try { const url = new URL(clean(value,1000)); return ['https:','http:'].includes(url.protocol) ? url.toString() : '' } catch { return '' } }
const validDate = (value: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''))
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

async function access() {
  const user = await getCurrentUser()
  if (!user) return null
  return { user, manager: await hasFullWorkspaceAccess(user.role_id) }
}

async function canAccessProject(projectId: number, userId: number, manager: boolean) {
  if (manager) return true
  const result = await db.query('SELECT 1 FROM social_project_members WHERE project_id=$1 AND user_id=$2', [projectId,userId])
  return Boolean(result.rowCount)
}

export async function GET(request: NextRequest) {
  const auth = await access()
  if (!auth) return fail('Connexion requise.',401)
  try {
    const { searchParams } = new URL(request.url)
    const from = validDate(searchParams.get('from')) ? searchParams.get('from') : new Date().toISOString().slice(0,10)
    const to = validDate(searchParams.get('to')) ? searchParams.get('to') : from
    const projects = auth.manager
      ? await db.query('SELECT * FROM social_projects ORDER BY is_active DESC,name')
      : await db.query(
          `SELECT p.* FROM social_projects p JOIN social_project_members m ON m.project_id=p.id
           WHERE m.user_id=$1 ORDER BY p.is_active DESC,p.name`,[auth.user.id])
    const ids = projects.rows.map((p) => Number(p.id))
    if (!ids.length) return NextResponse.json({projects:[],members:[],tasks:[],reports:[],issues:[],evaluations:[]})
    const [platformRows, memberRows, tasks, reports, issues, evaluations] = await Promise.all([
      db.query('SELECT * FROM social_project_platforms WHERE project_id=ANY($1::bigint[]) ORDER BY platform',[ids]),
      db.query(
        `SELECT m.project_id,u.id,u.prenom,u.nom,u.email FROM social_project_members m
         JOIN user_profiles u ON u.id=m.user_id
         WHERE m.project_id=ANY($1::bigint[])
         ORDER BY u.prenom,u.nom`,[ids]),
      db.query(
        `SELECT t.*,u.prenom,u.nom,p.name AS project_name FROM social_agenda_tasks t
         JOIN user_profiles u ON u.id=t.user_id JOIN social_projects p ON p.id=t.project_id
         WHERE t.project_id=ANY($1::bigint[]) AND t.task_date BETWEEN $2::date AND $3::date
           AND ($4::boolean OR t.user_id=$5)
         ORDER BY t.task_date,t.id`,[ids,from,to,auth.manager,auth.user.id]),
      db.query(
        `SELECT r.*,u.prenom,u.nom,p.name AS project_name FROM social_daily_reports r
         JOIN user_profiles u ON u.id=r.user_id LEFT JOIN social_projects p ON p.id=r.project_id
         WHERE (r.project_id=ANY($1::bigint[]) OR (r.project_id IS NULL AND r.user_id=$2))
           AND r.report_date BETWEEN $3::date AND $4::date
           AND ($5::boolean OR r.user_id=$2) ORDER BY r.report_date DESC`,[ids,auth.user.id,from,to,auth.manager]),
      db.query(
        `SELECT i.*,u.prenom,u.nom,p.name AS project_name FROM social_issues i
         JOIN user_profiles u ON u.id=i.reported_by JOIN social_projects p ON p.id=i.project_id
         WHERE i.project_id=ANY($1::bigint[]) ORDER BY i.created_at DESC LIMIT 200`,[ids]),
      db.query(
        `SELECT e.*,u.prenom,u.nom,p.name AS project_name FROM social_evaluations e
         JOIN user_profiles u ON u.id=e.user_id LEFT JOIN social_projects p ON p.id=e.project_id
         WHERE e.user_id=$1 OR $2::boolean ORDER BY e.period_start DESC LIMIT 300`,[auth.user.id,auth.manager]),
    ])
    const members = auth.manager
      ? await db.query(`SELECT u.id,u.prenom,u.nom,u.email FROM user_profiles u LEFT JOIN roles r ON r.id=u.role_id
          WHERE u.is_active=true AND u.role_id<>1
            AND lower(trim(coalesce(r.nom,''))) NOT IN ('admin','administrateur','manager','gestionnaire')
          ORDER BY u.prenom,u.nom`)
      : { rows: [] }
    return NextResponse.json({
      projects: projects.rows.map((p) => ({...p,platforms:platformRows.rows.filter((x) => Number(x.project_id)===Number(p.id)),members:memberRows.rows.filter((x) => Number(x.project_id)===Number(p.id))})),
      members: members.rows, tasks: tasks.rows, reports: reports.rows, issues: issues.rows, evaluations: evaluations.rows,
    },{headers:{'Cache-Control':'no-store'}})
  } catch (error) {
    console.error('[social-media] GET failed:',error)
    return fail('Chargement du module Social Media impossible.',500)
  }
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if (origin) return origin
  const auth = await access()
  if (!auth) return fail('Connexion requise.',401)
  let body: Record<string,unknown>
  try { body = await request.json() } catch { return fail('Requête invalide.') }
  const action = clean(body.action,40)

  try {
    if (action === 'create_project') {
      if (!auth.manager) return fail('Accès refusé.',403)
      const name = clean(body.name,160)
      const memberIds = Array.isArray(body.member_ids) ? [...new Set(body.member_ids.map(Number).filter((n) => Number.isSafeInteger(n)&&n>0))] : []
      const selectedPlatforms = Array.isArray(body.platforms) ? body.platforms.map((item) => {
        const entry: Record<string,unknown> = item && typeof item === 'object' ? item as Record<string,unknown> : { platform: item }
        return { platform: clean(entry.platform,24), account_name: clean(entry.account_name,160), account_url: safeUrl(entry.account_url) }
      }).filter((item) => platforms.includes(item.platform as typeof platforms[number])).filter((item,index,all)=>all.findIndex((candidate)=>candidate.platform===item.platform)===index) : []
      if (!name) return fail('Le nom du projet est obligatoire.')
      const client = await db.connect()
      try {
        await client.query('BEGIN')
        const inserted = await client.query('INSERT INTO social_projects(name,description,created_by) VALUES($1,$2,$3) RETURNING *',[name,clean(body.description,3000),auth.user.id])
        const project = inserted.rows[0]
        if (memberIds.length) {
          const valid = await client.query('SELECT id FROM user_profiles WHERE id=ANY($1::bigint[]) AND is_active=true',[memberIds])
          if (valid.rowCount !== memberIds.length) throw new Error('Un ou plusieurs membres sont invalides.')
          for (const userId of memberIds) await client.query('INSERT INTO social_project_members(project_id,user_id,assigned_by) VALUES($1,$2,$3)',[project.id,userId,auth.user.id])
        }
        for (const platform of selectedPlatforms) await client.query(
          'INSERT INTO social_project_platforms(project_id,platform,account_name,account_url) VALUES($1,$2,$3,$4)',
          [project.id,platform.platform,platform.account_name,platform.account_url])
        await client.query('COMMIT')
        return NextResponse.json({project},{status:201})
      } catch(error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
    }

    if (action === 'create_task') {
      if (!auth.manager) return fail('Accès refusé.',403)
      const projectId=Number(body.project_id), userId=Number(body.user_id), date=body.task_date
      const title=clean(body.title,240), type=clean(body.content_type,16)
      if (!Number.isSafeInteger(projectId)||!Number.isSafeInteger(userId)||!validDate(date)||!title||!contentTypes.includes(type as typeof contentTypes[number])) return fail('Informations de tâche invalides.')
      if (!await canAccessProject(projectId,auth.user.id,true)) return fail('Projet introuvable.',404)
      const member=await db.query('SELECT 1 FROM social_project_members WHERE project_id=$1 AND user_id=$2',[projectId,userId])
      if (!member.rowCount) return fail('Ce membre ne fait pas partie du projet.')
      const result=await db.query(
        `INSERT INTO social_agenda_tasks(project_id,user_id,task_date,title,description,content_type,created_by)
         VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [projectId,userId,date,title,clean(body.description,2000),type,auth.user.id])
      return NextResponse.json({task:result.rows[0]},{status:201})
    }

    if (action === 'daily_report') {
      const projectId=body.project_id==null?null:Number(body.project_id)
      const date=body.report_date
      if (!validDate(date)|| (projectId!==null&&!Number.isSafeInteger(projectId))) return fail('Date ou projet invalide.')
      if (projectId!==null&&!await canAccessProject(projectId,auth.user.id,auth.manager)) return fail('Accès au projet refusé.',403)
      if (auth.manager && body.user_id && Number(body.user_id)!==auth.user.id) return fail('Un rapport doit être soumis par son auteur.',403)
      const result=await db.query(
        `INSERT INTO social_daily_reports(user_id,project_id,report_date,completed_text,incomplete_text,difficulties,post_views,post_shares,followers,visitors)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT(user_id,project_id,report_date) DO UPDATE SET completed_text=EXCLUDED.completed_text,
          incomplete_text=EXCLUDED.incomplete_text,difficulties=EXCLUDED.difficulties,post_views=EXCLUDED.post_views,
          post_shares=EXCLUDED.post_shares,followers=EXCLUDED.followers,visitors=EXCLUDED.visitors,updated_at=now()
         RETURNING *`,
        [auth.user.id,projectId,date,clean(body.completed_text,5000),clean(body.incomplete_text,5000),clean(body.difficulties,5000),
         Math.max(0,Math.floor(Number(body.post_views)||0)),Math.max(0,Math.floor(Number(body.post_shares)||0)),
         Math.max(0,Math.floor(Number(body.followers)||0)),Math.max(0,Math.floor(Number(body.visitors)||0))])
      return NextResponse.json({report:result.rows[0]},{status:201})
    }

    if (action === 'create_issue') {
      const projectId=Number(body.project_id), title=clean(body.title,200), description=clean(body.description,5000)
      if (!Number.isSafeInteger(projectId)||!title||!description) return fail('Projet, titre et description sont obligatoires.')
      if (!await canAccessProject(projectId,auth.user.id,auth.manager)) return fail('Accès au projet refusé.',403)
      const result=await db.query(
        'INSERT INTO social_issues(project_id,reported_by,title,description) VALUES($1,$2,$3,$4) RETURNING *',
        [projectId,auth.user.id,title,description])
      const managers=await db.query(
        `SELECT u.id FROM user_profiles u JOIN roles r ON r.id=u.role_id
         WHERE u.is_active=true AND (u.role_id=1 OR lower(trim(r.nom)) IN ('admin','administrateur','manager','gestionnaire'))`)
      for (const row of managers.rows) {
        await db.query('INSERT INTO notifications(user_id,type,title,body) VALUES($1,$2,$3,$4)',
          [row.id,'social_issue','Nouveau problème signalé',title])
      }
      return NextResponse.json({issue:result.rows[0]},{status:201})
    }

    if (action === 'evaluation') {
      const projectId=Number(body.project_id)
      const type=clean(body.period_type,12), start=body.period_start, end=body.period_end
      if (!Number.isSafeInteger(projectId)||projectId<=0||!['weekly','monthly'].includes(type)||!validDate(start)||!validDate(end)||String(end)<String(start)) return fail('Projet ou période invalide.')
      if (!await canAccessProject(projectId,auth.user.id,auth.manager)) return fail('Accès au projet refusé.',403)
      const answers=body.answers && typeof body.answers==='object'&&!Array.isArray(body.answers)?body.answers:{}
      const result=await db.query(
        `INSERT INTO social_evaluations(user_id,project_id,period_type,period_start,period_end,answers,submitted_at)
         VALUES($1,$2,$3,$4,$5,$6::jsonb,now())
         ON CONFLICT(user_id,project_id,period_type,period_start) DO UPDATE SET answers=EXCLUDED.answers,period_end=EXCLUDED.period_end,submitted_at=now()
         RETURNING *`,
        [auth.user.id,projectId,type,start,end,JSON.stringify(answers)])
      return NextResponse.json({evaluation:result.rows[0]},{status:201})
    }
    return fail('Action inconnue.')
  } catch(error) {
    console.error('[social-media] POST failed:',error)
    return fail(error instanceof Error?error.message:'Enregistrement impossible.',400)
  }
}

export async function PATCH(request: NextRequest) {
  const origin = sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if (origin) return origin
  const auth=await access()
  if (!auth) return fail('Connexion requise.',401)
  let body:Record<string,unknown>
  try { body=await request.json() } catch { return fail('Requête invalide.') }
  const id=Number(body.id)
  if (body.action!=='update_project'&&(!Number.isSafeInteger(id)||id<=0)) return fail('Identifiant invalide.')
  try {
    if (body.action==='update_project') {
      const projectId=Number(body.project_id)
      if (!Number.isSafeInteger(projectId)||projectId<=0) return fail('Projet invalide.')
      if (!await canAccessProject(projectId,auth.user.id,auth.manager)) return fail('Vous devez être affecté à ce projet pour le modifier.',403)
      const name=clean(body.name,160)
      if (!name) return fail('Le nom du projet est obligatoire.')
      const description=clean(body.description,3000)
      const selectedPlatforms=Array.isArray(body.platforms)?body.platforms.map((item)=>{
        const entry: Record<string,unknown> = item&&typeof item==='object'?item as Record<string,unknown>:{platform:item}
        return {platform:clean(entry.platform,24),account_name:clean(entry.account_name,160),account_url:safeUrl(entry.account_url)}
      }).filter((item)=>platforms.includes(item.platform as typeof platforms[number])).filter((item,index,all)=>all.findIndex((candidate)=>candidate.platform===item.platform)===index):[]
      const client=await db.connect()
      try{
        await client.query('BEGIN')
        await client.query('UPDATE social_projects SET name=$2,description=$3,updated_at=now() WHERE id=$1',[projectId,name,description])
        await client.query('DELETE FROM social_project_platforms WHERE project_id=$1',[projectId])
        for(const platform of selectedPlatforms) await client.query(
          'INSERT INTO social_project_platforms(project_id,platform,account_name,account_url) VALUES($1,$2,$3,$4)',
          [projectId,platform.platform,platform.account_name,platform.account_url])
        if(auth.manager&&Array.isArray(body.member_ids)){
          const memberIds=[...new Set(body.member_ids.map(Number).filter((n)=>Number.isSafeInteger(n)&&n>0))]
          if(memberIds.length){
            const valid=await client.query(`SELECT u.id FROM user_profiles u LEFT JOIN roles r ON r.id=u.role_id
              WHERE u.id=ANY($1::bigint[]) AND u.is_active=true AND u.role_id<>1
                AND lower(trim(coalesce(r.nom,''))) NOT IN ('admin','administrateur','manager','gestionnaire')`,[memberIds])
            if(valid.rowCount!==memberIds.length) throw new Error('Un ou plusieurs membres sont invalides.')
          }
          await client.query('DELETE FROM social_project_members WHERE project_id=$1',[projectId])
          for(const memberId of memberIds) await client.query(
            'INSERT INTO social_project_members(project_id,user_id,assigned_by) VALUES($1,$2,$3)',[projectId,memberId,auth.user.id])
        }
        await client.query('COMMIT')
        return NextResponse.json({success:true})
      }catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
    }
    if (body.action==='toggle_task') {
      const status=body.status==='done'?'done':'todo'
      const found=await db.query('SELECT project_id,user_id FROM social_agenda_tasks WHERE id=$1',[id])
      const task=found.rows[0]
      if (!task) return fail('Tâche introuvable.',404)
      if (!auth.manager&&Number(task.user_id)!==auth.user.id) return fail('Cette tâche ne vous est pas assignée.',403)
      await db.query('UPDATE social_agenda_tasks SET status=$2,completed_at=CASE WHEN $2=\'done\' THEN now() ELSE NULL END,updated_at=now() WHERE id=$1',[id,status])
      return NextResponse.json({success:true})
    }
    if (body.action==='issue_status') {
      if (!auth.manager) return fail('Accès refusé.',403)
      const status=['new','in_progress','resolved'].includes(String(body.status))?String(body.status):''
      if (!status) return fail('Statut invalide.')
      const result=await db.query('UPDATE social_issues SET status=$2,resolved_by=$3,updated_at=now() WHERE id=$1 RETURNING id',[id,status,status==='resolved'?auth.user.id:null])
      if (!result.rowCount) return fail('Signalement introuvable.',404)
      return NextResponse.json({success:true})
    }
    if (body.action==='update_report') {
      const found=await db.query('SELECT user_id,project_id FROM social_daily_reports WHERE id=$1',[id])
      const row=found.rows[0]
      if (!row) return fail('Rapport introuvable.',404)
      if (!auth.manager && Number(row.user_id)!==auth.user.id) return fail('Modification réservée à l’auteur du rapport.',403)
      if (row.project_id!==null && !await canAccessProject(Number(row.project_id),auth.user.id,auth.manager)) return fail('Accès au projet refusé.',403)
      const result=await db.query(
        `UPDATE social_daily_reports SET completed_text=$2,incomplete_text=$3,difficulties=$4,post_views=$5,post_shares=$6,followers=$7,visitors=$8,updated_at=now() WHERE id=$1 RETURNING *`,
        [id,clean(body.completed_text,5000),clean(body.incomplete_text,5000),clean(body.difficulties,5000),
         Math.max(0,Math.floor(Number(body.post_views)||0)),Math.max(0,Math.floor(Number(body.post_shares)||0)),
         Math.max(0,Math.floor(Number(body.followers)||0)),Math.max(0,Math.floor(Number(body.visitors)||0))])
      return NextResponse.json({report:result.rows[0]})
    }
    if (body.action==='update_issue') {
      const found=await db.query('SELECT reported_by,project_id FROM social_issues WHERE id=$1',[id])
      const row=found.rows[0]
      if (!row) return fail('Signalement introuvable.',404)
      if (!auth.manager && Number(row.reported_by)!==auth.user.id) return fail('Modification réservée à son auteur.',403)
      if (!await canAccessProject(Number(row.project_id),auth.user.id,auth.manager)) return fail('Accès au projet refusé.',403)
      const title=clean(body.title,200),description=clean(body.description,5000)
      if (!title||!description) return fail('Titre et description obligatoires.')
      const result=await db.query('UPDATE social_issues SET title=$2,description=$3,updated_at=now() WHERE id=$1 RETURNING *',[id,title,description])
      return NextResponse.json({issue:result.rows[0]})
    }
    if (body.action==='update_evaluation') {
      const found=await db.query('SELECT user_id,project_id FROM social_evaluations WHERE id=$1',[id])
      const row=found.rows[0]
      if (!row) return fail('Évaluation introuvable.',404)
      if (!auth.manager && Number(row.user_id)!==auth.user.id) return fail('Modification réservée à son auteur.',403)
      const projectId=Number(row.project_id??body.project_id)
      if (!Number.isSafeInteger(projectId)||projectId<=0||!await canAccessProject(projectId,auth.user.id,auth.manager)) return fail('Accès au projet refusé.',403)
      const type=clean(body.period_type,12),start=body.period_start,end=body.period_end
      if (!['weekly','monthly'].includes(type)||!validDate(start)||!validDate(end)||String(end)<String(start)) return fail('Période invalide.')
      const answers=body.answers&&typeof body.answers==='object'&&!Array.isArray(body.answers)?body.answers:{}
      const result=await db.query('UPDATE social_evaluations SET project_id=$2,period_type=$3,period_start=$4,period_end=$5,answers=$6::jsonb,submitted_at=now() WHERE id=$1 RETURNING *',[id,projectId,type,start,end,JSON.stringify(answers)])
      return NextResponse.json({evaluation:result.rows[0]})
    }
    return fail('Action inconnue.')
  } catch(error) {
    console.error('[social-media] PATCH failed:',error)
    return fail('Modification impossible.',500)
  }
}


export async function DELETE(request: NextRequest) {
  const origin=sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if(origin)return origin
  const auth=await access()
  if(!auth)return fail('Connexion requise.',401)
  let body:Record<string,unknown>
  try{body=await request.json()}catch{return fail('Requête invalide.')}
  const id=Number(body.id),action=clean(body.action,40)
  if(!Number.isSafeInteger(id)||id<=0)return fail('Identifiant invalide.')
  try{
    if(action==='delete_report'){
      const found=await db.query('SELECT user_id,project_id FROM social_daily_reports WHERE id=$1',[id])
      const row=found.rows[0]
      if(!row)return fail('Rapport introuvable.',404)
      if(!auth.manager&&Number(row.user_id)!==auth.user.id)return fail('Suppression réservée à l’auteur du rapport.',403)
      if(row.project_id!==null&&!await canAccessProject(Number(row.project_id),auth.user.id,auth.manager))return fail('Accès au projet refusé.',403)
      await db.query('DELETE FROM social_daily_reports WHERE id=$1',[id])
      return NextResponse.json({success:true})
    }
    if(action==='delete_issue'){
      const found=await db.query('SELECT reported_by,project_id FROM social_issues WHERE id=$1',[id])
      const row=found.rows[0]
      if(!row)return fail('Signalement introuvable.',404)
      if(!auth.manager&&Number(row.reported_by)!==auth.user.id)return fail('Suppression réservée à son auteur.',403)
      if(!await canAccessProject(Number(row.project_id),auth.user.id,auth.manager))return fail('Accès au projet refusé.',403)
      await db.query('DELETE FROM social_issues WHERE id=$1',[id])
      return NextResponse.json({success:true})
    }
    if(action==='delete_evaluation'){
      const found=await db.query('SELECT user_id,project_id FROM social_evaluations WHERE id=$1',[id])
      const row=found.rows[0]
      if(!row)return fail('Évaluation introuvable.',404)
      if(!auth.manager&&Number(row.user_id)!==auth.user.id)return fail('Suppression réservée à son auteur.',403)
      if(row.project_id!==null&&!await canAccessProject(Number(row.project_id),auth.user.id,auth.manager))return fail('Accès au projet refusé.',403)
      await db.query('DELETE FROM social_evaluations WHERE id=$1',[id])
      return NextResponse.json({success:true})
    }
    return fail('Action inconnue.')
  }catch(error){
    console.error('[social-media] DELETE failed:',error)
    return fail('Suppression impossible.',500)
  }
}
