import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import { encryptMetaSecret } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  try {
    const result = await db.query(
      `SELECT app_id, redirect_uri, graph_api_version, updated_at,
              (encrypted_app_secret <> '') AS secret_configured
         FROM public.social_meta_member_settings WHERE user_id = $1 LIMIT 1`,
      [user.id],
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
    return NextResponse.json({ error: 'Impossible de charger votre configuration Meta.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const appId = typeof body.appId === 'string' ? body.appId.trim() : ''
  const appSecret = typeof body.appSecret === 'string' ? body.appSecret : ''
  const redirectUri = typeof body.redirectUri === 'string' ? body.redirectUri.trim() : ''
  const graphApiVersion = typeof body.graphApiVersion === 'string' ? body.graphApiVersion.trim() : ''

  if (!/^\d{8,24}$/.test(appId)) {
    return NextResponse.json({ error: 'Meta App ID invalide.' }, { status: 400 })
  }
  try {
    const redirect = new URL(redirectUri)
    if (redirect.protocol !== 'https:' || redirect.pathname !== '/api/social/meta/callback' || redirect.search || redirect.hash) {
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
      'SELECT encrypted_app_secret FROM public.social_meta_member_settings WHERE user_id = $1',
      [user.id],
    )
    const encryptedSecret = appSecret.trim()
      ? encryptMetaSecret(appSecret.trim())
      : existing.rows[0]?.encrypted_app_secret
    if (!encryptedSecret) {
      return NextResponse.json({ error: 'Votre Meta App Secret est obligatoire lors de la première configuration.' }, { status: 400 })
    }
    const saved = await db.query<{ user_id: number; app_id: string; updated_at: string }>(
      `INSERT INTO public.social_meta_member_settings
         (user_id, app_id, encrypted_app_secret, redirect_uri, graph_api_version, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (user_id) DO UPDATE SET
         app_id = EXCLUDED.app_id,
         encrypted_app_secret = EXCLUDED.encrypted_app_secret,
         redirect_uri = EXCLUDED.redirect_uri,
         graph_api_version = EXCLUDED.graph_api_version,
         updated_at = now()
       RETURNING user_id, app_id, updated_at`,
      [user.id, appId, encryptedSecret, redirectUri, graphApiVersion],
    )
    const savedRow = saved.rows[0]
    if (!savedRow || Number(savedRow.user_id) !== Number(user.id)) {
      console.error('[social/meta/settings] PUT persistence verification failed:', {
        authenticatedUserId: user.id,
        returnedUserId: savedRow?.user_id ?? null,
      })
      return NextResponse.json({ error: 'La configuration Meta n’a pas pu être confirmée en base. Réessayez.' }, { status: 500 })
    }
    return NextResponse.json({
      success: true,
      message: 'Votre configuration Meta personnelle a été enregistrée.',
      settings: {
        appId: savedRow.app_id,
        updatedAt: savedRow.updated_at,
        secretConfigured: true,
      },
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('[social/meta/settings] PUT failed:', {
      authenticatedUserId: user.id,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ error: 'Enregistrement impossible. Vérifiez la configuration de chiffrement côté serveur ou consultez les logs.' }, { status: 500 })
  }
}
