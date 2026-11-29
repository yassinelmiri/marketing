import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ACTIONS = new Set([
  'page_view', 'logout', 'campaign_created', 'campaign_updated',
  'campaign_deleted', 'campaign_members_updated', 'campaign_lists_updated',
  'campaign_comment_added', 'task_created', 'task_updated', 'task_completed', 'task_deleted',
])

async function authorize() {
  const session = await createClient()
  const { data: auth, error } = await session.auth.getUser()
  if (error || !auth.user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) }

  const { data: profile, error: profileError } = await session
    .from('user_profiles')
    .select('id, role_id, prenom, nom')
    .eq('auth_user_id', auth.user.id)
    .maybeSingle()

  if (profileError || !profile) return { response: NextResponse.json({ error: 'Profil introuvable.' }, { status: 403 }) }
  if (Number(profile.role_id) !== 1) return { response: NextResponse.json({ error: 'Accès administrateur requis.' }, { status: 403 }) }

  try {
    return { admin: createAdminClient(), profile }
  } catch {
    return { response: NextResponse.json({ error: 'Configuration serveur indisponible.' }, { status: 503 }) }
  }
}

export async function GET() {
  const auth = await authorize()
  if ('response' in auth) return auth.response

  const [logsResult, tasksResult, emailResult, whatsappResult] = await Promise.all([
    auth.admin.from('activity_logs')
      .select('id,user_id,action,description,entity_type,entity_id,created_at')
      .order('created_at', { ascending: false }).limit(100),
    auth.admin.from('tasks').select('id,status').neq('status', 'done'),
    auth.admin.from('email_campaigns').select('id,subject,status,created_at,sent_count,failed_count').order('created_at', { ascending: false }).limit(30),
    auth.admin.from('whatsapp_campaigns').select('id,name,status,updated_at,total_recipients').in('status', ['in_progress','paused']).order('updated_at', { ascending: false }).limit(30),
  ])

  if (logsResult.error) return NextResponse.json({ error: 'Historique indisponible. Appliquez la migration activity_logs.' }, { status: 503 })
  if (tasksResult.error || emailResult.error || whatsappResult.error) {
    return NextResponse.json({ error: 'État des opérations indisponible. Vérifiez les migrations Supabase.' }, { status: 503 })
  }

  const logs = logsResult.data ?? []
  const actorIds = [...new Set(logs.map((item) => Number(item.user_id)).filter((id) => Number.isSafeInteger(id) && id > 0))]
  const { data: actors } = actorIds.length
    ? await auth.admin.from('user_profiles').select('id,prenom,nom').in('id', actorIds)
    : { data: [] }
  const actorNames = new Map((actors ?? []).map((actor) => [Number(actor.id), [actor.prenom, actor.nom].filter(Boolean).join(' ') || 'Utilisateur']))
  const tasks = tasksResult.data ?? []
  const emailCampaigns = emailResult.data ?? []
  const whatsappCampaigns = whatsappResult.data ?? []
  return NextResponse.json({
    logs: logs.map((item) => ({ ...item, user_name: item.user_id ? actorNames.get(Number(item.user_id)) ?? 'Utilisateur' : 'Compte supprimé' })),
    operations: {
      activeTasks: tasks.length,
      inProgressTasks: tasks.filter((item) => item.status === 'in_progress').length,
      waitingTasks: tasks.filter((item) => item.status === 'waiting').length,
      emailCampaigns,
      whatsappCampaigns,
      activeWhatsapp: whatsappCampaigns.filter((item) => item.status === 'in_progress').length,
    },
  }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
}

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'Origin manquant.', forbidden: 'Origin refusé.' })
  if (originError) return originError

  const auth = await authorize()
  if ('response' in auth) return auth.response

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const action = String(body.action ?? '')
  const description = String(body.description ?? '').trim()
  if (!ACTIONS.has(action) || !description || description.length > 500) {
    return NextResponse.json({ error: 'Événement invalide.' }, { status: 400 })
  }

  const entityType = typeof body.entity_type === 'string' ? body.entity_type.slice(0, 60) : null
  const entityId = typeof body.entity_id === 'string' || typeof body.entity_id === 'number'
    ? String(body.entity_id).slice(0, 80) : null

  const { error } = await auth.admin.from('activity_logs').insert({
    user_id: Number(auth.profile.id),
    action,
    description,
    entity_type: entityType,
    entity_id: entityId,
  })
  if (error) return NextResponse.json({ error: 'Enregistrement de l’activité impossible.' }, { status: 500 })
  return NextResponse.json({ success: true }, { status: 201 })
}
