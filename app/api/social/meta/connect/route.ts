import { NextResponse, type NextRequest } from 'next/server'
import { randomBytes } from 'node:crypto'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { getMetaOAuthConfig, hashOAuthState, type MetaOAuthConfig } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })
  }

  let config: MetaOAuthConfig
  try {
    config = await getMetaOAuthConfig()
  } catch {
    return NextResponse.json({ error: 'La configuration Meta doit être renseignée par un administrateur dans Paramètres.' }, { status: 503 })
  }

  const state = randomBytes(32).toString('base64url')
  await db.query('DELETE FROM social_oauth_states WHERE expires_at < now() OR consumed_at IS NOT NULL')
  await db.query(
    "INSERT INTO social_oauth_states(state_hash,project_id,user_id,expires_at) VALUES($1,NULL,$2,now()+interval '10 minutes')",
    [hashOAuthState(state), user.id],
  )

  const url = new URL(`https://www.facebook.com/${config.graphApiVersion}/dialog/oauth`)
  url.searchParams.set('client_id', config.appId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('state', state)
  url.searchParams.set('response_type', 'code')
  // Ask Meta to show permissions previously declined by this user again.
  url.searchParams.set('auth_type', 'rerequest')
  url.searchParams.set('scope', [
    'pages_show_list','pages_read_engagement','pages_read_user_content','pages_manage_posts','read_insights',
    'ads_read','ads_management','business_management',
    'instagram_basic','instagram_content_publish','instagram_manage_insights',
  ].join(','))
  return NextResponse.redirect(url)
}
