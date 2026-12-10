import { NextResponse, type NextRequest } from 'next/server'
import { randomBytes } from 'node:crypto'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'
import { hashOAuthState } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })
  const projectId = Number(request.nextUrl.searchParams.get('projectId'))
  if (!Number.isSafeInteger(projectId) || projectId <= 0) return NextResponse.json({ error: 'Projet invalide.' }, { status: 400 })
  const membership = await db.query('SELECT EXISTS(SELECT 1 FROM social_projects p WHERE p.id=$1 AND ($2::boolean OR EXISTS(SELECT 1 FROM social_project_members m WHERE m.project_id=p.id AND m.user_id=$3))) AS allowed', [projectId,admin,user.id])
  if (!membership.rows[0]?.allowed) return NextResponse.json({ error: 'Ce projet ne vous est pas attribué.' }, { status: 403 })
  const appId = process.env.META_APP_ID
  const appSecret = process.env.META_APP_SECRET
  const redirectUri = process.env.META_REDIRECT_URI || `${process.env.APP_URL || request.nextUrl.origin}/api/social/meta/callback`
  if (!appId || !appSecret) return NextResponse.json({ error: 'Configuration Meta manquante : META_APP_ID et META_APP_SECRET.' }, { status: 503 })
  const state = randomBytes(32).toString('base64url')
  await db.query('DELETE FROM social_oauth_states WHERE expires_at < now() OR consumed_at IS NOT NULL')
  await db.query('INSERT INTO social_oauth_states(state_hash,project_id,user_id,expires_at) VALUES($1,$2,$3,now()+interval \'10 minutes\')', [hashOAuthState(state),projectId,user.id])
  const url = new URL('https://www.facebook.com/${' + 'process.env.META_GRAPH_API_VERSION || "v27.0"' + '}/dialog/oauth')
  url.searchParams.set('client_id', appId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('state', state)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', [
    'pages_show_list','pages_read_engagement','pages_manage_posts','read_insights',
    'ads_read','ads_management','business_management',
    'instagram_basic','instagram_content_publish','instagram_manage_insights',
  ].join(','))
  return NextResponse.redirect(url)
}
