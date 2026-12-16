import { NextResponse, type NextRequest } from 'next/server'
import type { PoolClient } from 'pg'
import { db } from '@/lib/db'
import { encryptMetaToken, getMetaOAuthConfig, hashOAuthState, metaGraphGet } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type MetaToken = { access_token: string; expires_in?: number }
type MetaPage = { id: string; name: string; access_token: string; link?: string; tasks?: string[]; instagram_business_account?: { id: string; username?: string } }

async function saveConnection(
  client: PoolClient,
  userId: number,
  platform: 'facebook' | 'instagram' | 'meta_ads',
  accountId: string,
  accountName: string,
  accountUrl: string,
  token: string,
  expiresAt: Date | null,
  metadata: Record<string, unknown>,
) {
  const values = [platform, accountId, accountName, accountUrl, token, expiresAt, JSON.stringify(metadata), userId]
  const updated = await client.query(
    `UPDATE social_connections
        SET project_id=NULL,account_name=$3,account_url=$4,encrypted_access_token=$5,
            token_expires_at=$6,status='connected',metadata=$7::jsonb,
            updated_at=now(),last_checked_at=now()
      WHERE id=(
        SELECT id FROM social_connections
         WHERE connected_by=$8 AND platform=$1 AND provider_account_id=$2
         ORDER BY updated_at DESC NULLS LAST,id DESC LIMIT 1
      )`,
    values,
  )
  if ((updated.rowCount ?? 0) > 0) return
  await client.query(
    `INSERT INTO social_connections(project_id,platform,provider_account_id,account_name,account_url,
       encrypted_access_token,token_expires_at,status,metadata,connected_by,last_checked_at)
     VALUES(NULL,$1,$2,$3,$4,$5,$6,'connected',$7::jsonb,$8,now())`,
    values,
  )
}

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
    `UPDATE social_oauth_states AS oauth SET consumed_at=now()
      WHERE oauth.state_hash=$1 AND oauth.consumed_at IS NULL AND oauth.expires_at>now()
        AND oauth.meta_app_config_updated_at IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.social_meta_member_settings AS settings
           WHERE settings.user_id=oauth.meta_app_config_user_id
             AND settings.updated_at=oauth.meta_app_config_updated_at
        )
      RETURNING oauth.user_id, oauth.meta_app_config_user_id`,
    [hashOAuthState(state)],
  )
  const oauthState = stateResult.rows[0]
  if (!oauthState || !oauthState.user_id || !oauthState.meta_app_config_user_id ||
      Number(oauthState.user_id) !== Number(oauthState.meta_app_config_user_id)) {
    workspaceUrl.searchParams.set('social', 'meta-error')
    return NextResponse.redirect(workspaceUrl)
  }

  try {
    // The callback must use the exact member configuration recorded when OAuth started.
    const config = await getMetaOAuthConfig(Number(oauthState.meta_app_config_user_id))

    const tokenUrl = new URL(`https://graph.facebook.com/${config.graphApiVersion}/oauth/access_token`)
    tokenUrl.searchParams.set('client_id', config.appId)
    tokenUrl.searchParams.set('client_secret', config.appSecret)
    tokenUrl.searchParams.set('redirect_uri', config.redirectUri)
    tokenUrl.searchParams.set('code', code)
    const shortResponse = await fetch(tokenUrl, { cache: 'no-store' })
    const shortToken = await shortResponse.json() as MetaToken & { error?: { message?: string } }
    if (!shortResponse.ok || !shortToken.access_token) throw new Error(shortToken.error?.message || 'Échange du code OAuth impossible.')

    const longUrl = new URL(`https://graph.facebook.com/${config.graphApiVersion}/oauth/access_token`)
    longUrl.searchParams.set('grant_type', 'fb_exchange_token')
    longUrl.searchParams.set('client_id', config.appId)
    longUrl.searchParams.set('client_secret', config.appSecret)
    longUrl.searchParams.set('fb_exchange_token', shortToken.access_token)
    const longResponse = await fetch(longUrl, { cache: 'no-store' })
    const longToken = await longResponse.json() as MetaToken & { error?: { message?: string } }
    if (!longResponse.ok || !longToken.access_token) throw new Error(longToken.error?.message || 'Conversion du jeton longue durée impossible.')

    const [pages, adAccounts, permissionResponse] = await Promise.all([
      metaGraphGet<{ data: MetaPage[] }>('me/accounts?fields=id,name,access_token,link,tasks,instagram_business_account{id,username}', longToken.access_token),
      metaGraphGet<{ data: Array<{ id: string; account_id: string; name: string; currency?: string; account_status?: number }> }>('me/adaccounts?fields=id,account_id,name,currency,account_status', longToken.access_token).catch(() => ({ data: [] })),
      metaGraphGet<{ data: Array<{ permission: string; status: string }> }>('me/permissions', longToken.access_token).catch(() => ({ data: [] })),
    ])
    const grantedPermissions = (permissionResponse.data ?? [])
      .filter(item => item.status === 'granted')
      .map(item => item.permission)

    const client = await db.connect()
    try {
      await client.query('BEGIN')
      const baseExpiry = longToken.expires_in ? new Date(Date.now() + longToken.expires_in * 1000) : null
      for (const page of pages.data ?? []) {
        await saveConnection(client, Number(oauthState.user_id), 'facebook', page.id, page.name,
          page.link ?? `https://facebook.com/${page.id}`, encryptMetaToken(page.access_token), baseExpiry,
          { source: 'meta_oauth', pageId: page.id, grantedPermissions, pageTasks: page.tasks ?? [] })
        if (page.instagram_business_account?.id) {
          const username = page.instagram_business_account.username || page.name
          await saveConnection(client, Number(oauthState.user_id), 'instagram', page.instagram_business_account.id, username,
            `https://instagram.com/${page.instagram_business_account.username || ''}`, encryptMetaToken(page.access_token), baseExpiry,
            { source: 'meta_oauth', pageId: page.id })
        }
      }
      for (const account of adAccounts.data ?? []) {
        await saveConnection(client, Number(oauthState.user_id), 'meta_ads', account.id, account.name, '',
          encryptMetaToken(longToken.access_token), baseExpiry,
          { accountId: account.account_id, currency: account.currency ?? null, accountStatus: account.account_status ?? null, source: 'meta_oauth', grantedPermissions })
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }

    workspaceUrl.searchParams.set('social', 'meta-connected')
    return NextResponse.redirect(workspaceUrl)
  } catch (err) {
    console.error('[social/meta/callback] OAuth failed:', err)
    workspaceUrl.searchParams.set('social', 'meta-error')
    return NextResponse.redirect(workspaceUrl)
  }
}
