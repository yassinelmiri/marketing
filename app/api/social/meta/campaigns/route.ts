import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'
import { decryptMetaToken, metaGraphGet, metaGraphPost } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type MetaRow = Record<string, unknown>
type MetaResponse = { data?: MetaRow[] }

function validMetaId(value: unknown) {
  return typeof value === 'string' && /^[0-9]{5,40}$/.test(value)
}
function numeric(value: unknown) {
  const result = Number(value ?? 0)
  return Number.isFinite(result) ? result : 0
}
function performance(row: MetaRow) {
  const impressions = numeric(row.impressions)
  const reach = numeric(row.reach)
  const clicks = numeric(row.clicks)
  const spend = numeric(row.spend)
  const actions = Array.isArray(row.actions) ? row.actions as Array<{ action_type?: string; value?: string | number }> : []
  const preferred = ['lead', 'offsite_conversion', 'purchase', 'complete_registration', 'onsite_conversion.lead_grouped']
  const resultAction = preferred.map(key => actions.find(action => action.action_type === key)).find(Boolean)
  const results = numeric(resultAction?.value)
  return {
    impressions, reach, clicks, spend,
    ctr: numeric(row.ctr),
    cpc: numeric(row.cpc),
    cpm: impressions ? Number((spend / impressions * 1000).toFixed(2)) : 0,
    results,
    costPerResult: results ? Number((spend / results).toFixed(2)) : null,
  }
}

async function authorizedAccount(connectionId: number, userId: number, admin: boolean) {
  const result = await db.query(
    "SELECT id,provider_account_id,account_name,encrypted_access_token,metadata FROM social_connections WHERE id=$1 AND platform='meta_ads' AND status='connected' AND ($2::boolean OR connected_by=$3) LIMIT 1",
    [connectionId, admin, userId],
  )
  return result.rows[0] ?? null
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })

  const level = request.nextUrl.searchParams.get('level')
  const connectionId = Number(request.nextUrl.searchParams.get('connectionId'))
  const campaignId = request.nextUrl.searchParams.get('campaignId') ?? ''
  const adSetId = request.nextUrl.searchParams.get('adSetId') ?? ''

  if (level === 'adsets' || level === 'ads') {
    if (!Number.isSafeInteger(connectionId) || connectionId <= 0 || !validMetaId(campaignId) || (level === 'ads' && !validMetaId(adSetId))) {
      return NextResponse.json({ error: 'Paramètres de détail publicitaire invalides.' }, { status: 400 })
    }
    const account = await authorizedAccount(connectionId, user.id, admin)
    if (!account) return NextResponse.json({ error: 'Compte publicitaire introuvable ou non autorisé.' }, { status: 404 })
    try {
      const token = decryptMetaToken(account.encrypted_access_token)
      const path = level === 'adsets'
        ? campaignId + '/adsets?fields=id,name,status,daily_budget,lifetime_budget,start_time,end_time,optimization_goal,billing_event&limit=100'
        : adSetId + '/ads?fields=id,name,status,creative{id,name,thumbnail_url,object_story_spec}&limit=100'
      const result = await metaGraphGet<MetaResponse>(path, token)
      return NextResponse.json({ [level]: result.data ?? [], source: 'meta_marketing_api', syncedAt: new Date().toISOString() }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Détails Meta indisponibles.' }, { status: 502 })
    }
  }

  const requestedRange = request.nextUrl.searchParams.get('range') ?? 'last_30d'
  const datePreset = ['last_7d', 'last_30d', 'last_90d'].includes(requestedRange) ? requestedRange : 'last_30d'
  const accounts = await db.query(
    "SELECT id,provider_account_id,account_name,encrypted_access_token,metadata FROM social_connections WHERE platform='meta_ads' AND status='connected' AND ($1::boolean OR connected_by=$2) ORDER BY account_name",
    [admin, user.id],
  )
  const campaigns: Array<Record<string, unknown>> = []
  const errors: string[] = []
  for (const account of accounts.rows) {
    try {
      const accountId = String(account.provider_account_id).replace(/^act_/, '')
      const token = decryptMetaToken(account.encrypted_access_token)
      const data = await metaGraphGet<MetaResponse>(`act_${accountId}/campaigns?fields=id,name,objective,status,daily_budget,lifetime_budget,start_time,stop_time&limit=100`, token)
      const report = await metaGraphGet<MetaResponse>(
        `act_${accountId}/insights?fields=campaign_id,impressions,reach,clicks,spend,ctr,cpc,actions&level=campaign&date_preset=${datePreset}&limit=500`,
        token,
      ).catch(error => {
        errors.push(`${account.account_name}: statistiques des campagnes indisponibles — ${error instanceof Error ? error.message : 'Erreur API'}`)
        return { data: [] } as MetaResponse
      })
      const metricsByCampaign = new Map<string, ReturnType<typeof performance>>()
      for (const row of report.data ?? []) {
        const id = String(row.campaign_id ?? '')
        if (id) metricsByCampaign.set(id, performance(row))
      }
      for (const campaign of data.data ?? []) {
        const id = String(campaign.id ?? '')
        campaigns.push({
          ...campaign,
          connectionId: Number(account.id),
          accountName: String(account.account_name),
          currency: typeof account.metadata?.currency === 'string' ? account.metadata.currency : null,
          performance: metricsByCampaign.get(id) ?? null,
        })
      }
    } catch (error) {
      errors.push(`${account.account_name}: ${error instanceof Error ? error.message : 'Erreur API'}`)
    }
  }
  return NextResponse.json({ campaigns, errors, range: datePreset, source: 'meta_marketing_api', syncedAt: new Date().toISOString() }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }
  const connectionId = Number(body.connectionId)
  const campaignId = body.campaignId
  const action = body.action
  if (!Number.isSafeInteger(connectionId) || connectionId <= 0) return NextResponse.json({ error: 'Compte publicitaire invalide.' }, { status: 400 })
  const account = await authorizedAccount(connectionId, user.id, admin)
  if (!account) return NextResponse.json({ error: 'Compte publicitaire introuvable ou non autorisé.' }, { status: 404 })

  if (action === 'pause' || action === 'resume' || action === 'archive' || action === 'edit') {
    if (!validMetaId(campaignId)) return NextResponse.json({ error: 'Identifiant de campagne invalide.' }, { status: 400 })
    const fields: Record<string, string> = {}
    if (action === 'pause') fields.status = 'PAUSED'
    if (action === 'resume') fields.status = 'ACTIVE'
    if (action === 'archive') fields.status = 'ARCHIVED'
    if (action === 'edit') {
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 240) : ''
      if (!name) return NextResponse.json({ error: 'Le nom de campagne est obligatoire.' }, { status: 400 })
      fields.name = name
    }
    try {
      const token = decryptMetaToken(account.encrypted_access_token)
      await metaGraphPost(String(campaignId), token, fields)
      if (action !== 'edit') {
        await db.query('UPDATE social_ad_campaigns SET status=$1,updated_at=now() WHERE connection_id=$2 AND external_campaign_id=$3', [fields.status, connectionId, campaignId])
      } else {
        await db.query('UPDATE social_ad_campaigns SET name=$1,updated_at=now() WHERE connection_id=$2 AND external_campaign_id=$3', [fields.name, connectionId, campaignId])
      }
      return NextResponse.json({ success: true, action, status: fields.status ?? null, name: fields.name ?? null })
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Modification Meta impossible.' }, { status: 502 })
    }
  }

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 240) : ''
  const objective = String(body.objective ?? '')
  const allowedObjectives = ['OUTCOME_AWARENESS', 'OUTCOME_TRAFFIC', 'OUTCOME_ENGAGEMENT', 'OUTCOME_LEADS', 'OUTCOME_SALES', 'OUTCOME_APP_PROMOTION']
  if (!name || !allowedObjectives.includes(objective)) return NextResponse.json({ error: 'Paramètres de campagne invalides.' }, { status: 400 })
  try {
    const accountId = String(account.provider_account_id).replace(/^act_/, '')
    const token = decryptMetaToken(account.encrypted_access_token)
    const created = await metaGraphPost<{ id: string }>(`act_${accountId}/campaigns`, token, { name, objective, status: 'PAUSED', special_ad_categories: '[]' })
    const local = await db.query(
      `INSERT INTO social_ad_campaigns(project_id,connection_id,external_campaign_id,name,objective,status,created_by)
       VALUES(NULL,$1,$2,$3,$4,'PAUSED',$5) RETURNING id,name,objective,status,external_campaign_id`,
      [connectionId, created.id, name, objective, user.id],
    )
    return NextResponse.json({ campaign: local.rows[0], message: 'Campagne créée dans Meta et laissée en pause.' }, { status: 201 })
  } catch (error) {
    console.error('[social/meta/campaigns] create failed:', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Création Meta impossible.' }, { status: 502 })
  }
}
