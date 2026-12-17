import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { getNextRecurringDueDate } from '@/lib/tasks/recurrence'
import { cleanTaskText, isTaskDate, normalizeTaskAssigneeIds, normalizeTaskRecurrenceInterval } from '@/lib/tasks/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type TaskStatus = 'todo' | 'in_progress' | 'waiting' | 'done'
type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'
type RecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'

const validStatus = (v: unknown): v is TaskStatus => ['todo','in_progress','waiting','done'].includes(String(v))
const validPriority = (v: unknown): v is TaskPriority => ['low','medium','high','urgent'].includes(String(v))
const validRecurrence = (v: unknown): v is RecurrenceFrequency => ['none','daily','weekly','monthly','yearly'].includes(String(v))
async function currentAccess() {
  const user = await getCurrentUser()
  if (!user) return null
  const admin = await hasFullWorkspaceAccess(user.role_id)
  const canAccessTasks = admin || await hasPermission(user, 'tasks.access')
  return { user, admin, canAccessTasks }
}
function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

async function createNextOccurrence(client: import('pg').PoolClient, task: Record<string, any>) {
  if (task.recurrence_frequency === 'none' || !task.due_date) return
  const nextDue = getNextRecurringDueDate(
    String(task.due_date).slice(0,10),
    task.recurrence_frequency,
    normalizeTaskRecurrenceInterval(task.recurrence_interval),
  )
  if (task.recurrence_until && nextDue > String(task.recurrence_until).slice(0,10)) return

  const seriesId = Number(task.recurrence_series_id ?? task.id)
  const inserted = await client.query(
    `INSERT INTO tasks (title,description,priority,status,due_date,created_by,recurrence_frequency,recurrence_interval,recurrence_until,recurrence_series_id)
     VALUES ($1,$2,$3,'todo',$4,$5,$6,$7,$8,$9)
     ON CONFLICT (recurrence_series_id,due_date) WHERE recurrence_series_id IS NOT NULL AND due_date IS NOT NULL DO NOTHING
     RETURNING id`,
    [task.title,task.description,task.priority,nextDue,task.created_by,task.recurrence_frequency,task.recurrence_interval,task.recurrence_until,seriesId],
  )
  const nextId = inserted.rows[0]?.id
  if (!nextId) return
  const assignments = await client.query('SELECT user_id FROM task_assignments WHERE task_id=$1', [task.id])
  const userIds = assignments.rows.map((row) => Number(row.user_id))
  for (const userId of userIds) {
    await client.query('INSERT INTO task_assignments (task_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [nextId,userId])
    await client.query(
      `INSERT INTO notifications (user_id,type,title,body,task_id)
       VALUES ($1,'task_assigned','Nouvelle occurrence de tâche',$2,$3)`,
      [userId,task.title,nextId],
    )
  }
}

export async function GET() {
  const access = await currentAccess()
  if (!access) return bad('Connexion requise.', 401)
  if (!access.canAccessTasks) return bad('Accès à la gestion des tâches refusé.', 403)
  try {
    const tasks = access.admin
      ? await db.query(`SELECT * FROM tasks ORDER BY due_date ASC NULLS LAST,created_at DESC,id ASC`)
      : await db.query(
          `SELECT t.* FROM tasks t JOIN task_assignments a ON a.task_id=t.id
            WHERE a.user_id=$1
            ORDER BY t.due_date ASC NULLS LAST,t.created_at DESC,t.id ASC`,
          [access.user.id],
        )
    const taskIds = tasks.rows.map((row) => Number(row.id))
    const assignments = taskIds.length
      ? await db.query(
          `SELECT task_id,user_id FROM task_assignments WHERE task_id=ANY($1::bigint[]) ORDER BY task_id,user_id`,
          [taskIds],
        )
      : { rows: [] }
    const assigneeIdsByTask = new Map<number, number[]>()
    const allMemberIds = new Set<number>()
    for (const row of assignments.rows) {
      const taskId = Number(row.task_id)
      const userId = Number(row.user_id)
      const ids = assigneeIdsByTask.get(taskId) ?? []
      ids.push(userId)
      assigneeIdsByTask.set(taskId,ids)
      allMemberIds.add(userId)
    }
    const memberIds = access.admin ? null : [...allMemberIds]
    const members = access.admin
      ? await db.query('SELECT id,prenom,nom,email FROM user_profiles WHERE is_active=true ORDER BY prenom,id')
      : memberIds?.length
        ? await db.query('SELECT id,prenom,nom,email FROM user_profiles WHERE id=ANY($1::bigint[]) ORDER BY prenom,id',[memberIds])
        : { rows: [] }
    const profiles = new Map(members.rows.map((member) => [Number(member.id),member]))
    const rows = tasks.rows.map((task) => {
      const ids = assigneeIdsByTask.get(Number(task.id)) ?? []
      return {
        ...task,
        assignee_ids: ids,
        assignees: ids.map((id) => profiles.get(id)).filter(Boolean),
      }
    })
    return NextResponse.json({ tasks: rows, members: access.admin ? members.rows : [] }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[tasks] PostgreSQL GET failed:', error)
    return bad('Chargement des tâches impossible.', 500)
  }
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if (origin) return origin
  const access = await currentAccess()
  if (!access) return bad('Connexion requise.',401)
  if (!access.canAccessTasks) return bad('Accès à la gestion des tâches refusé.',403)
  if (!access.admin) return bad('Seul un administrateur peut créer et affecter des tâches.',403)

  let body: Record<string,unknown>
  try { body = await request.json() } catch { return bad('Requête invalide.') }
  const title = cleanTaskText(body.title,160)
  const description = cleanTaskText(body.description,5000)
  const priority = body.priority
  const status = body.status
  const dueDate = isTaskDate(body.due_date) ? body.due_date : null
  const recurrenceFrequency = body.recurrence_frequency ?? 'none'
  const recurrenceInterval = normalizeTaskRecurrenceInterval(body.recurrence_interval)
  const recurrenceUntil = isTaskDate(body.recurrence_until) ? body.recurrence_until : null
  const assigneeIds = normalizeTaskAssigneeIds(body.assignee_ids)

  if (!title) return bad('Le titre de la tâche est obligatoire.')
  if (!validPriority(priority) || !validStatus(status) || !validRecurrence(recurrenceFrequency)) return bad('Priorité ou statut invalide.')
  if (recurrenceFrequency !== 'none' && !dueDate) return bad('Une date limite est obligatoire pour une tâche répétitive.')
  if (recurrenceUntil && dueDate && recurrenceUntil < dueDate) return bad('La date de fin doit être après la première échéance.')
  if (!assigneeIds.length) return bad('Affectez la tâche à au moins un membre.')

  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const members = await client.query('SELECT id FROM user_profiles WHERE id=ANY($1::bigint[]) AND is_active=true',[assigneeIds])
    if (members.rowCount !== assigneeIds.length) throw new Error('Un ou plusieurs membres sont introuvables.')
    const task = await client.query(
      `INSERT INTO tasks (title,description,priority,status,due_date,created_by,recurrence_frequency,recurrence_interval,recurrence_until)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [title,description,priority,status,dueDate,access.user.id,recurrenceFrequency,recurrenceInterval,recurrenceUntil],
    )
    const taskId = Number(task.rows[0].id)
    if (recurrenceFrequency !== 'none') {
      await client.query('UPDATE tasks SET recurrence_series_id=$1 WHERE id=$1',[taskId])
    }
    for (const userId of assigneeIds) {
      await client.query('INSERT INTO task_assignments (task_id,user_id) VALUES ($1,$2)',[taskId,userId])
      await client.query(
        `INSERT INTO notifications (user_id,type,title,body,task_id)
         VALUES ($1,'task_assigned','Nouvelle tâche assignée',$2,$3)`,
        [userId,title,taskId],
      )
    }
    await client.query('COMMIT')
    return NextResponse.json({ task: task.rows[0] },{status:201})
  } catch (error) {
    await client.query('ROLLBACK')
    console.error('[tasks] PostgreSQL create failed:',error)
    return bad(error instanceof Error ? error.message : 'Création de tâche impossible.',400)
  } finally { client.release() }
}

export async function PATCH(request: NextRequest) {
  const origin = sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if (origin) return origin
  const access = await currentAccess()
  if (!access) return bad('Connexion requise.',401)
  if (!access.canAccessTasks) return bad('Accès à la gestion des tâches refusé.',403)
  let body: Record<string,unknown>
  try { body = await request.json() } catch { return bad('Requête invalide.') }
  const id = Number(body.id)
  if (!Number.isSafeInteger(id) || id <= 0) return bad('Identifiant invalide.')

  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const found = await client.query('SELECT * FROM tasks WHERE id=$1 FOR UPDATE',[id])
    const task = found.rows[0]
    if (!task) { await client.query('ROLLBACK'); return bad('Tâche introuvable.',404) }

    if (!access.admin) {
      const assigned = await client.query('SELECT 1 FROM task_assignments WHERE task_id=$1 AND user_id=$2',[id,access.user.id])
      if (!assigned.rowCount) { await client.query('ROLLBACK'); return bad('Cette tâche ne vous est pas assignée.',403) }
      if (!validStatus(body.status)) { await client.query('ROLLBACK'); return bad('Statut invalide.') }
      await client.query('UPDATE tasks SET status=$2,updated_at=now() WHERE id=$1',[id,body.status])
      if (task.status !== 'done' && body.status === 'done') await createNextOccurrence(client,task)
      if (task.created_by && Number(task.created_by) !== access.user.id) {
        await client.query(
          `INSERT INTO notifications (user_id,type,title,body,task_id)
           VALUES ($1,'task_status','Statut de tâche modifié',$2,$3)`,
          [task.created_by,task.title,id],
        )
      }
      await client.query('COMMIT')
      return NextResponse.json({success:true})
    }

    const title = cleanTaskText(body.title,160)
    const description = cleanTaskText(body.description,5000)
    const recurrenceFrequency = body.recurrence_frequency ?? task.recurrence_frequency ?? 'none'
    const recurrenceInterval = normalizeTaskRecurrenceInterval(body.recurrence_interval ?? task.recurrence_interval)
    const recurrenceUntil = isTaskDate(body.recurrence_until) ? body.recurrence_until : body.recurrence_until === null ? null : task.recurrence_until
    const dueDate = isTaskDate(body.due_date) ? body.due_date : null
    const assigneeIds = normalizeTaskAssigneeIds(body.assignee_ids)
    if (!title || !validPriority(body.priority) || !validStatus(body.status) || !validRecurrence(recurrenceFrequency)) throw new Error('Titre, priorité ou statut invalide.')
    if (recurrenceFrequency !== 'none' && !dueDate) throw new Error('Une date limite est obligatoire pour une tâche répétitive.')
    if (recurrenceUntil && dueDate && recurrenceUntil < dueDate) throw new Error('La date de fin doit être après la première échéance.')
    if (!assigneeIds.length) throw new Error('Affectez au moins un membre.')
    const members = await client.query('SELECT id FROM user_profiles WHERE id=ANY($1::bigint[]) AND is_active=true',[assigneeIds])
    if (members.rowCount !== assigneeIds.length) throw new Error('Membres invalides.')

    const previous = await client.query('SELECT user_id FROM task_assignments WHERE task_id=$1',[id])
    const previousIds = new Set(previous.rows.map((row) => Number(row.user_id)))
    await client.query(
      `UPDATE tasks SET title=$2,description=$3,priority=$4,status=$5,due_date=$6,
       recurrence_frequency=$7,recurrence_interval=$8,recurrence_until=$9,
       recurrence_series_id=$10,updated_at=now() WHERE id=$1`,
      [id,title,description,body.priority,body.status,dueDate,recurrenceFrequency,recurrenceInterval,recurrenceUntil,recurrenceFrequency === 'none' ? null : (task.recurrence_series_id ?? task.id)],
    )
    await client.query('DELETE FROM task_assignments WHERE task_id=$1',[id])
    for (const userId of assigneeIds) {
      await client.query('INSERT INTO task_assignments (task_id,user_id) VALUES ($1,$2)',[id,userId])
    }
    if (task.status !== 'done' && body.status === 'done') await createNextOccurrence(client,{...task, title, description, priority:body.priority, due_date:dueDate, recurrence_frequency:recurrenceFrequency, recurrence_interval:recurrenceInterval, recurrence_until:recurrenceUntil, recurrence_series_id:task.recurrence_series_id ?? task.id})
    for (const userId of assigneeIds.filter((value) => !previousIds.has(value))) {
      await client.query(
        `INSERT INTO notifications (user_id,type,title,body,task_id)
         VALUES ($1,'task_assigned','Tâche mise à jour',$2,$3)`,
        [userId,title,id],
      )
    }
    await client.query('COMMIT')
    return NextResponse.json({success:true})
  } catch (error) {
    await client.query('ROLLBACK')
    console.error('[tasks] PostgreSQL update failed:',error)
    return bad(error instanceof Error ? error.message : 'Modification de tâche impossible.',400)
  } finally { client.release() }
}

export async function DELETE(request: NextRequest) {
  const origin = sameOriginError(request,{missing:'Origin manquant.',forbidden:'Origin refusé.'})
  if (origin) return origin
  const access = await currentAccess()
  if (!access) return bad('Connexion requise.',401)
  if (!access.canAccessTasks) return bad('Accès à la gestion des tâches refusé.',403)
  if (!access.admin) return bad('Accès administrateur requis.',403)
  let body: {id?:number}
  try { body = await request.json() } catch { return bad('Requête invalide.') }
  const id = Number(body.id)
  if (!Number.isSafeInteger(id) || id <= 0) return bad('Identifiant invalide.')
  const result = await db.query('DELETE FROM tasks WHERE id=$1',[id])
  if (!result.rowCount) return bad('Tâche introuvable.',404)
  return NextResponse.json({success:true})
}
