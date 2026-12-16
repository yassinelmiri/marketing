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
    config = await getMetaOAuthConfig(user.id)
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError'
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.error('[social/meta/connect] OAuth configuration lookup failed:', {
      authenticatedUserId: user.id,
      errorName,
      errorMessage,
    })

    const missingConfiguration =
      errorMessage.includes('renseigner votre propre Meta App ID') ||
      errorMessage.includes('configuration Meta est incomplète')

    return NextResponse.json({
      error: missingConfiguration
        ? 'Aucune configuration Meta complète n’a été trouvée pour votre compte. Enregistrez vos paramètres personnels puis réessayez.'
        : 'Votre configuration Meta existe peut-être, mais le serveur ne peut pas la lire. Contactez l’administrateur avec l’heure de cette tentative.',
    }, { status: 503 })
  }

  const state = randomBytes(32).toString('base64url')
  await db.query('DELETE FROM social_oauth_states WHERE expires_at < now() OR consumed_at IS NOT NULL')
  const stateInsert = await db.query(
    `INSERT INTO social_oauth_states
       (state_hash,project_id,user_id,meta_app_config_user_id,meta_app_config_updated_at,expires_at)
     SELECT $1,NULL,$2,user_id,updated_at,now()+interval '10 minutes'
       FROM public.social_meta_member_settings WHERE user_id=$2`,
    [hashOAuthState(state), user.id],
  )
  if (!stateInsert.rowCount) {
    return NextResponse.json({ error: 'Votre configuration Meta personnelle est introuvable. Enregistrez-la puis réessayez.' }, { status: 409 })
  }

  const url = new URL(`https://www.facebook.com/${config.graphApiVersion}/dialog/oauth`)
  url.searchParams.set('client_id', config.appId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('state', state)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('auth_type', 'rerequest')
  url.searchParams.set('scope', [
    'pages_show_list','pages_read_engagement','pages_read_user_content','pages_manage_posts','read_insights',
    'ads_read','ads_management','business_management',
    'instagram_basic','instagram_content_publish','instagram_manage_insights',
  ].join(','))
  return NextResponse.redirect(url)
}
