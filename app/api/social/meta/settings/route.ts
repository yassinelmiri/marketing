import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'
import { encryptMetaSecret } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function adminAccess() {
  const user = await getCurrentUser()
  if (!user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) } as const
  if (!(await hasFullWorkspaceAccess(user.role_id))) {
    return { response: NextResponse.json({ error: 'Réservé aux administrateurs.' }, { status: 403 }) } as const
  }
  return { user } as const
}

export async function GET() {
  const auth = await adminAccess()
  if ('response' in auth) return auth.response
  try {
    const result = await db.query(
      `SELECT app_id, redirect_uri, graph_api_version, updated_at,
              (encrypted_app_secret <> '') AS secret_configured
         FROM public.social_meta_settings WHERE id = 1 LIMIT 1`,
    )
    const row = result.rows[0]
    return NextResponse.json({
      configured: Boolean(row),
      settings: row ? {
        appId: row.app_id,
        redirectUri: row.redirect_uri,
        graphApiVersion: row.graph_api_version,
        secretConfigured: Boolean(row.secret_configured),
        updatedAt: row.updated_at,
      } : null,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[social/meta/settings] GET failed:', error)
    return NextResponse.json({ error: 'Impossible de charger la configuration Meta.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  const auth = await adminAccess()
  if ('response' in auth) return auth.response

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const appId = typeof body.appId === 'string' ? body.appId.trim() : ''
  const appSecret = typeof body.appSecret === 'string' ? body.appSecret : ''
  const redirectUri = typeof body.redirectUri === 'string' ? body.redirectUri.trim() : ''
  const graphApiVersion = typeof body.graphApiVersion === 'string' ? body.graphApiVersion.trim() : ''

  if (!/^\d{8,24}$/.test(appId)) {
    return NextResponse.json({ error: 'App ID Meta invalide.' }, { status: 400 })
  }
  try {
    const redirect = new URL(redirectUri)
    if (redirect.protocol !== 'https:' || redirect.pathname !== '/api/social/meta/callback') {
      return NextResponse.json({ error: 'Utilisez l’URL HTTPS exacte de callback /api/social/meta/callback.' }, { status: 400 })
    }
  } catch {
    return NextResponse.json({ error: 'URL de callback invalide.' }, { status: 400 })
  }
  if (!/^v\d+\.0$/.test(graphApiVersion)) {
    return NextResponse.json({ error: 'Version Graph API invalide (ex. v27.0).' }, { status: 400 })
  }

  try {
    const existing = await db.query(
      'SELECT encrypted_app_secret FROM public.social_meta_settings WHERE id = 1',
    )
    const encryptedSecret = appSecret
      ? encryptMetaSecret(appSecret)
      : existing.rows[0]?.encrypted_app_secret
    if (!encryptedSecret) {
      return NextResponse.json({ error: 'Le Meta App Secret est obligatoire lors de la première configuration.' }, { status: 400 })
    }
    await db.query(
      `INSERT INTO public.social_meta_settings
         (id, app_id, encrypted_app_secret, redirect_uri, graph_api_version, updated_by, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, now())
       ON CONFLICT (id) DO UPDATE SET
         app_id = EXCLUDED.app_id,
         encrypted_app_secret = EXCLUDED.encrypted_app_secret,
         redirect_uri = EXCLUDED.redirect_uri,
         graph_api_version = EXCLUDED.graph_api_version,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()`,
      [appId, encryptedSecret, redirectUri, graphApiVersion, auth.user.id],
    )
    return NextResponse.json({ success: true, message: 'Configuration Meta enregistrée.' }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('[social/meta/settings] PUT failed:', error)
    return NextResponse.json({ error: 'Enregistrement impossible. Vérifiez la clé de chiffrement META_TOKEN_ENCRYPTION_KEY côté serveur.' }, { status: 500 })
  }
}
