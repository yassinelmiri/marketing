import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function authorize() {
  const user = await getCurrentUser()
  return user ?? null
}

function getDueDateWindow() {
  const today = new Date().toISOString().slice(0, 10)
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  return { today, tomorrow }
}

async function createTaskDueReminders(userId: number) {
  const { today, tomorrow } = getDueDateWindow()
  await db.query(
    `INSERT INTO notifications (user_id,type,title,body,task_id)
     SELECT $1,'task_due',
            CASE WHEN t.due_date=$2::date THEN 'Tâche à terminer aujourd’hui' ELSE 'Échéance proche' END,
            t.title,t.id
       FROM tasks t
       JOIN task_assignments a ON a.task_id=t.id
      WHERE a.user_id=$1
        AND t.due_date IN ($2::date,$3::date)
        AND t.status <> 'done'
        AND NOT EXISTS (
          SELECT 1 FROM notifications n
           WHERE n.user_id=$1 AND n.type='task_due' AND n.task_id=t.id
        )
     ON CONFLICT DO NOTHING`,
    [userId,today,tomorrow],
  )
}

export async function GET() {
  const user = await authorize()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  try {
    await createTaskDueReminders(user.id)
    const result = await db.query(
      `SELECT id,type,title,body,task_id,is_read,created_at
         FROM notifications WHERE user_id=$1
        ORDER BY created_at DESC LIMIT 40`,
      [user.id],
    )
    return NextResponse.json({ notifications: result.rows }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[notifications] PostgreSQL read failed:', error)
    return NextResponse.json({ error: 'Chargement des notifications impossible.' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const originCheck = sameOriginError(request, { missing: 'Origin manquant.', forbidden: 'Origin refusé.' })
  if (originCheck) return originCheck
  const user = await authorize()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })

  let body: { id?: number; all?: boolean }
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }
  if (body.all) {
    await db.query('UPDATE notifications SET is_read=true WHERE user_id=$1 AND is_read=false', [user.id])
    return NextResponse.json({ success: true })
  }
  const id = Number(body.id)
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: 'Identifiant notification invalide.' }, { status: 400 })
  const result = await db.query('UPDATE notifications SET is_read=true WHERE id=$1 AND user_id=$2', [id,user.id])
  if (!result.rowCount) return NextResponse.json({ error: 'Notification introuvable.' }, { status: 404 })
  return NextResponse.json({ success: true })
}
