import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { encryptMetaToken, hashOAuthState, metaGraphGet, metaGraphVersion } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type MetaToken = { access_token: string; expires_in?: number }
type MetaPage = { id: string; name: string; access_token: string; link?: string; instagram_business_account?: { id: string; username?: string } }

export async function GET(request: NextRequest) {
  const baseUrl = process.env.APP_URL || request.nextUrl.origin
  const origin = new URL(baseUrl).origin
  const workspaceUrl = new URL('/workspace', origin)
  const error = request.nextUrl.searchParams.get('error_description') || request.nextUrl.searchParams.get('error')
  if (error) {
    workspaceUrl.searchParams.set('social', 'meta-error')
    return NextResponse.redirect(workspaceUrl)
  }
  const code = request.nextUrl.searchParams.get('code')
  const state = request.nextUrl.searchParams.get('state')
  if (!code || !state) {
    workspaceUrl.searchParams.set('social', 'meta-error')
    return NextResponse.redirect(workspaceUrl)
  }

  const stateResult = await db.query(
    `UPDATE social_oauth_states SET consumed_at=now()
      WHERE state_hash=$1 AND consumed_at IS NULL AND expires_at>now()
      RETURNING project_id,user_id`,
    [hashOAuthState(state)],
  )
  const oauthState = stateResult.rows[0]
  if (!oauthState) {
    workspaceUrl.searchParams.set('social', 'meta-error')
    return NextResponse.redirect(workspaceUrl)
  }

  try {
    const appId = process.env.META_APP_ID
    const appSecret = process.env.META_APP_SECRET
    const redirectUri = process.env.META_REDIRECT_URI || new URL('/api/social/meta/callback', origin).toString()
    if (!appId || !appSecret) throw new Error('Configuration Meta manquante.')
    const tokenUrl = new URL(`https://graph.facebook.com/${metaGraphVersion()}/oauth/access_token`)
    tokenUrl.searchParams.set('client_id', appId)
    tokenUrl.searchParams.set('client_secret', appSecret)
    tokenUrl.searchParams.set('redirect_uri', redirectUri)
    tokenUrl.searchParams.set('code', code)
    const shortResponse = await fetch(tokenUrl, { cache: 'no-store' })
    const shortToken = await shortResponse.json() as MetaToken & { error?: { message?: string } }
    if (!shortResponse.ok || !shortToken.access_token) throw new Error(shortToken.error?.message || 'Échange du code OAuth impossible.')

    const longUrl = new URL(`https://graph.facebook.com/${metaGraphVersion()}/oauth/access_token`)
    longUrl.searchParams.set('grant_type', 'fb_exchange_token')
    longUrl.searchParams.set('client_id', appId)
    longUrl.searchParams.set('client_secret', appSecret)
    longUrl.searchParams.set('fb_exchange_token', shortToken.access_token)
    const longResponse = await fetch(longUrl, { cache: 'no-store' })
    const longToken = await longResponse.json() as MetaToken & { error?: { message?: string } }
    if (!longResponse.ok || !longToken.access_token) throw new Error(longToken.error?.message || 'Conversion du jeton longue durée impossible.')

    const [me, pages, adAccounts] = await Promise.all([
      metaGraphGet<{ id: string; name?: string }>('me?fields=id,name', longToken.access_token),
      metaGraphGet<{ data: MetaPage[] }>('me/accounts?fields=id,name,access_token,link,instagram_business_account{id,username}', longToken.access_token),
      metaGraphGet<{ data: Array<{ id: string; account_id: string; name: string; currency?: string; account_status?: number }> }>('me/adaccounts?fields=id,account_id,name,currency,account_status', longToken.access_token).catch(() => ({ data: [] })),
    ])

    const client = await db.connect()
    try {
      await client.query('BEGIN')
      const baseExpiry = longToken.expires_in ? new Date(Date.now() + longToken.expires_in * 1000) : null
      for (const page of pages.data ?? []) {
        await client.query(
          `INSERT INTO social_connections(project_id,platform,provider_account_id,account_name,account_url,encrypted_access_token,token_expires_at,status,metadata,connected_by,last_checked_at)
           VALUES($1,'facebook',$2,$3,$4,$5,$6,'connected',$7::jsonb,$8,now())
           ON CONFLICT(project_id,platform,provider_account_id,connected_by) DO UPDATE SET account_name=EXCLUDED.account_name,account_url=EXCLUDED.account_url,encrypted_access_token=EXCLUDED.encrypted_access_token,token_expires_at=EXCLUDED.token_expires_at,status='connected',metadata=EXCLUDED.metadata,connected_by=EXCLUDED.connected_by,updated_at=now(),last_checked_at=now()`,
          [oauthState.project_id,page.id,page.name,page.link ?? `https://facebook.com/${page.id}`,encryptMetaToken(page.access_token),baseExpiry,JSON.stringify({ source:'meta_oauth', pageId:page.id }),oauthState.user_id],
        )
        if (page.instagram_business_account?.id) {
          await client.query(
            `INSERT INTO social_connections(project_id,platform,provider_account_id,account_name,account_url,encrypted_access_token,token_expires_at,status,metadata,connected_by,last_checked_at)
             VALUES($1,'instagram',$2,$3,$4,$5,$6,'connected',$7::jsonb,$8,now())
             ON CONFLICT(project_id,platform,provider_account_id,connected_by) DO UPDATE SET account_name=EXCLUDED.account_name,account_url=EXCLUDED.account_url,encrypted_access_token=EXCLUDED.encrypted_access_token,token_expires_at=EXCLUDED.token_expires_at,status='connected',metadata=EXCLUDED.metadata,connected_by=EXCLUDED.connected_by,updated_at=now(),last_checked_at=now()`,
            [oauthState.project_id,page.instagram_business_account.id,page.instagram_business_account.username || page.name,`https://instagram.com/${page.instagram_business_account.username || ''}`,encryptMetaToken(page.access_token),baseExpiry,JSON.stringify({ source:'meta_oauth', pageId:page.id }),oauthState.user_id],
          )
        }
      }
      for (const account of adAccounts.data ?? []) {
        await client.query(
          `INSERT INTO social_connections(project_id,platform,provider_account_id,account_name,encrypted_access_token,token_expires_at,status,metadata,connected_by,last_checked_at)
           VALUES($1,'meta_ads',$2,$3,$4,$5,'connected',$6::jsonb,$7,now())
           ON CONFLICT(project_id,platform,provider_account_id,connected_by) DO UPDATE SET account_name=EXCLUDED.account_name,encrypted_access_token=EXCLUDED.encrypted_access_token,token_expires_at=EXCLUDED.token_expires_at,status='connected',metadata=EXCLUDED.metadata,connected_by=EXCLUDED.connected_by,updated_at=now(),last_checked_at=now()`,
          [oauthState.project_id,account.id,account.name,encryptMetaToken(longToken.access_token),baseExpiry,JSON.stringify({ accountId:account.account_id,currency:account.currency ?? null,accountStatus:account.account_status ?? null,source:'meta_oauth' }),oauthState.user_id],
        )
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally { client.release() }

    workspaceUrl.searchParams.set('social', 'meta-connected')
    workspaceUrl.searchParams.set('project', String(oauthState.project_id))
    return NextResponse.redirect(workspaceUrl)
  } catch (err) {
    console.error('[social/meta/callback] OAuth failed:', err)
    workspaceUrl.searchParams.set('social', 'meta-error')
    return NextResponse.redirect(workspaceUrl)
  }
}
