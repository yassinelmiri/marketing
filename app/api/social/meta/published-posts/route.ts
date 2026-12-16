import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { decryptMetaToken, metaGraphGetAll } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type MetaPost = {
  id?: string
  message?: string
  caption?: string
  created_time?: string
  timestamp?: string
  permalink_url?: string
  permalink?: string
  full_picture?: string
  media_url?: string
  thumbnail_url?: string
  media_type?: string
  is_published?: boolean
  attachments?: { data?: Array<{ media?: { image?: { src?: string }; source?: string }; type?: string; url?: string; subattachments?: { data?: Array<{ media?: { image?: { src?: string }; source?: string }; type?: string; url?: string }> } }> }
}


export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès au module refusé.' }, { status: 403 })
  }

  try {
    // Admin sees one connection per real Page/account; members only see their own connections.
    const result = await db.query(
      `SELECT DISTINCT ON (platform, provider_account_id)
              id, platform, provider_account_id, account_name, encrypted_access_token
         FROM social_connections
        WHERE platform IN ('facebook','instagram')
          AND status='connected'
          AND ($1::boolean OR connected_by=$2)
        ORDER BY platform, provider_account_id, updated_at DESC NULLS LAST, id DESC`,
      [admin, user.id],
    )

    const posts: Array<{
      id: string
      connection_id: number
      platform: 'facebook' | 'instagram'
      account_name: string
      caption: string
      published_at: string | null
      permalink: string | null
      media_url: string | null
      media_type: string | null
      thumbnail_url: string | null
      media_items: Array<{ url: string; thumbnail_url: string | null; media_type: string | null }>
    }> = []
    const errors: Array<{ connectionId: number; platform: string; accountName: string; error: string }> = []

    await Promise.all(result.rows.map(async (connection: {
      id: number
      platform: 'facebook' | 'instagram'
      provider_account_id: string
      account_name: string
      encrypted_access_token: string
    }) => {
      try {
        const token = decryptMetaToken(connection.encrypted_access_token)
        const path = connection.platform === 'facebook'
          ? `${connection.provider_account_id}/feed?fields=id,message,created_time,permalink_url,full_picture,is_published,attachments{media,type,url,subattachments.limit(18){media,type,url}}&limit=50`
          : `${connection.provider_account_id}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=25`
        const response = await metaGraphGetAll<MetaPost>(path, token)
        for (const item of response.data) {
          if (!item.id || (connection.platform === 'facebook' && item.is_published === false)) continue
          const attachmentItems = (item.attachments?.data ?? []).flatMap(attachment => [
            attachment,
            ...(attachment.subattachments?.data ?? []),
          ])
          const mediaItems = attachmentItems
            .map(attachment => {
              const url = attachment.media?.source ?? attachment.media?.image?.src
              if (!url) return null
              return {
                url,
                thumbnail_url: attachment.media?.image?.src ?? url,
                media_type: attachment.type ?? null,
              }
            })
            .filter((media): media is { url: string; thumbnail_url: string; media_type: string | null } => Boolean(media))
            .filter((media, index, all) => all.findIndex(candidate => candidate.url === media.url) === index)
          const primaryMediaUrl = item.media_url ?? item.full_picture ?? mediaItems[0]?.url ?? null
          const normalizedMediaItems = mediaItems.length > 0
            ? mediaItems
            : primaryMediaUrl
              ? [{ url: primaryMediaUrl, thumbnail_url: item.thumbnail_url ?? item.full_picture ?? primaryMediaUrl, media_type: item.media_type ?? null }]
              : []
          posts.push({
            id: `meta:${connection.platform}:${item.id}`,
            connection_id: connection.id,
            platform: connection.platform,
            account_name: connection.account_name,
            caption: item.message ?? item.caption ?? '',
            published_at: item.created_time ?? item.timestamp ?? null,
            permalink: item.permalink_url ?? item.permalink ?? null,
            media_url: primaryMediaUrl,
            media_type: item.media_type ?? (item.full_picture ? 'IMAGE' : null),
            thumbnail_url: item.thumbnail_url ?? item.full_picture ?? item.media_url ?? mediaItems[0]?.thumbnail_url ?? null,
            media_items: normalizedMediaItems,
          })
        }
      } catch (error) {
        errors.push({
          connectionId: connection.id,
          platform: connection.platform,
          accountName: connection.account_name,
          error: error instanceof Error ? error.message : 'Lecture des publications impossible.',
        })
      }
    }))

    posts.sort((a, b) => new Date(b.published_at ?? 0).getTime() - new Date(a.published_at ?? 0).getTime())
    return NextResponse.json({
      posts,
      errors,
      accountsChecked: result.rows.length,
      syncedAt: new Date().toISOString(),
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('[social/meta/published-posts] GET:', error)
    return NextResponse.json({ error: 'Impossible de synchroniser les publications Meta.' }, { status: 500 })
  }
}
