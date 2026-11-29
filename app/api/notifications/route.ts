import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type NotificationAuth = {
  admin: ReturnType<typeof createAdminClient>
  userId: number
}

async function authorize(): Promise<NotificationAuth | { response: NextResponse }> {
  const session = await createClient()
  const { data: auth, error } = await session.auth.getUser()

  if (error || !auth.user) {
    return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) }
  }

  const { data: profile, error: profileError } = await session
    .from('user_profiles')
    .select('id')
    .eq('auth_user_id', auth.user.id)
    .maybeSingle()

  if (profileError || !profile) {
    return { response: NextResponse.json({ error: 'Profil non autorisé.' }, { status: 403 }) }
  }

  try {
    return { admin: createAdminClient(), userId: Number(profile.id) }
  } catch {
    return { response: NextResponse.json({ error: 'Configuration serveur indisponible.' }, { status: 503 }) }
  }
}

function getDueDateWindow() {
  const today = new Date().toISOString().slice(0, 10)
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  return { today, tomorrow }
}

async function createTaskDueReminders(auth: NotificationAuth) {
  const { today, tomorrow } = getDueDateWindow()
  const { data: assignments } = await auth.admin
    .from('task_assignments')
    .select('task_id')
    .eq('user_id', auth.userId)

  const taskIds = [...new Set((assignments ?? []).map((row) => Number(row.task_id)).filter((id) => Number.isSafeInteger(id) && id > 0))]
  if (!taskIds.length) return

  const { data: tasks } = await auth.admin
    .from('tasks')
    .select('id,title,due_date,status')
    .in('id', taskIds)
    .in('due_date', [today, tomorrow])
    .neq('status', 'done')

  const dueTasks = tasks ?? []
  if (!dueTasks.length) return

  const { data: existing } = await auth.admin
    .from('notifications')
    .select('task_id')
    .eq('user_id', auth.userId)
    .eq('type', 'task_due')
    .in('task_id', dueTasks.map((task) => Number(task.id)))

  const existingTaskIds = new Set((existing ?? []).map((row) => Number(row.task_id)))
  const reminders = dueTasks
    .filter((task) => !existingTaskIds.has(Number(task.id)))
    .map((task) => ({
      user_id: auth.userId,
      type: 'task_due',
      title: task.due_date === today ? 'Tâche à terminer aujourd’hui' : 'Échéance proche',
      body: task.title,
      task_id: Number(task.id),
    }))

  if (reminders.length) await auth.admin.from('notifications').insert(reminders)
}

async function getNotifications(auth: NotificationAuth) {
  const { data, error } = await auth.admin
    .from('notifications')
    .select('id,type,title,body,task_id,is_read,created_at')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(40)

  if (error) {
    return NextResponse.json({ error: 'Chargement des notifications impossible.' }, { status: 500 })
  }

  return NextResponse.json({ notifications: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function GET() {
  const auth = await authorize()
  if ('response' in auth) return auth.response

  // Create one reminder per task due today or tomorrow when the member opens notifications.
  await createTaskDueReminders(auth)
  return getNotifications(auth)
}

export async function PATCH(request: NextRequest) {
  const originCheck = sameOriginError(request, { missing: 'Origin manquant.', forbidden: 'Origin refusé.' })
  if (originCheck) return originCheck

  const auth = await authorize()
  if ('response' in auth) return auth.response

  let body: { id?: number; all?: boolean }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  let query = auth.admin
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', auth.userId)
    .eq('is_read', false)

  if (!body.all) {
    const id = Number(body.id)
    if (!Number.isSafeInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'Identifiant notification invalide.' }, { status: 400 })
    }
    query = query.eq('id', id)
  }

  const { error } = await query
  if (error) return NextResponse.json({ error: 'Mise à jour notification impossible.' }, { status: 500 })

  return NextResponse.json({ success: true })
}
