import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { decryptMetaToken, metaGraphPost, metaGraphGet } from '@/lib/social/meta'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

type ClaimedPost = {
  id: number
  platform: 'facebook' | 'instagram' | 'linkedin' | 'tiktok'
  caption: string
  media_urls: string[] | string
  provider_account_id: string
  encrypted_access_token: string
  account_name: string
}

function mediaList(value: ClaimedPost['media_urls']): string[] {
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string')
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

function isImageUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && /\.(jpe?g|png)$/i.test(url.pathname)
  } catch {
    return false
  }
}

async function publishMetaPost(post: ClaimedPost, token: string, media: string[]) {
  if (media.length > 1) throw new Error('La publication automatique accepte actuellement un seul média par post. Les carrousels seront activés séparément.')
  if (media.length && !isImageUrl(media[0])) {
    throw new Error('Pour le moment, la publication automatique Meta accepte les images JPG, JPEG et PNG. Les vidéos doivent rester en brouillon.')
  }

  if (post.platform === 'facebook') {
    if (media.length === 1) {
      const result = await metaGraphPost<{ id?: string; post_id?: string }>(
        post.provider_account_id + '/photos',
        token,
        { url: media[0], caption: post.caption, published: 'true' },
      )
      return result.post_id || result.id || ''
    }
    const result = await metaGraphPost<{ id?: string }>(
      post.provider_account_id + '/feed',
      token,
      { message: post.caption },
    )
    return result.id || ''
  }

  if (post.platform === 'instagram') {
    if (media.length !== 1) throw new Error('Instagram nécessite une image JPG, JPEG ou PNG accessible publiquement en HTTPS.')
    const container = await metaGraphPost<{ id?: string }>(
      post.provider_account_id + '/media',
      token,
      { image_url: media[0], caption: post.caption },
    )
    if (!container.id) throw new Error('Meta n’a pas retourné d’identifiant de conteneur Instagram.')
    const deadline = Date.now() + 35000
    let status = ''
    while (Date.now() < deadline) {
      const state = await metaGraphGet<{ status_code?: string; status?: string }>(
        container.id + '?fields=status_code,status',
        token,
      )
      status = String(state.status_code || state.status || '')
      if (status === 'FINISHED') break
      if (status === 'ERROR' || status === 'EXPIRED') {
        throw new Error('Meta n’a pas pu préparer le média Instagram (' + status + ').')
      }
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
    if (status !== 'FINISHED') {
      throw new Error('Le média Instagram est encore en traitement chez Meta. Réessayez après vérification du statut du conteneur.')
    }
    const published = await metaGraphPost<{ id?: string }>(
      post.provider_account_id + '/media_publish',
      token,
      { creation_id: container.id },
    )
    return published.id || ''
  }

  throw new Error('La publication automatique n’est pas encore configurée pour ' + post.platform + '. Connectez son API officielle avant de programmer des publications.')
}

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.replace(/\r/g, '').trim()
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const client = await db.connect()
  let post: ClaimedPost | undefined
  try {
    await client.query('BEGIN')
    // Never blindly retry a stale publishing row: the remote platform may have
    // accepted the post just before a worker crash. Mark it for manual review
    // instead of risking a duplicate publication.
    await client.query(
      `UPDATE social_posts
          SET status='failed',
              error_message='Le worker s’est interrompu pendant la publication. Vérifiez le compte social avant toute nouvelle tentative.',
              updated_at=now()
        WHERE status='publishing'
          AND updated_at < now()-interval '15 minutes'
          AND external_post_id IS NULL`,
    )
    const claimed = await client.query(
      `WITH candidate AS (
         SELECT p.id
           FROM social_posts p
           JOIN social_connections c ON c.id=p.connection_id
          WHERE p.status='scheduled'
            AND p.scheduled_at<=now()
            AND c.status='connected'
            AND c.connected_by=p.created_by
          ORDER BY p.scheduled_at,p.id
          FOR UPDATE OF p SKIP LOCKED
          LIMIT 1
       )
       UPDATE social_posts p
          SET status='publishing',error_message=NULL,updated_at=now()
         FROM candidate x,social_connections c
        WHERE p.id=x.id AND c.id=p.connection_id
       RETURNING p.id,p.platform,p.caption,p.media_urls,c.provider_account_id,
                 c.encrypted_access_token,c.account_name`,
    )
    post = claimed.rows[0]
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    console.error('[social/publish-worker] claim failed:', error)
    return NextResponse.json({ error: 'Impossible de réserver une publication.' }, { status: 500 })
  } finally {
    client.release()
  }

  if (!post) return NextResponse.json({ processed: false, message: 'Aucune publication arrivée à échéance.' })

  try {
    if (!['facebook', 'instagram'].includes(post.platform)) {
      throw new Error('La publication automatique n’est pas encore configurée pour ' + post.platform + '.')
    }
    const media = mediaList(post.media_urls)
    const token = decryptMetaToken(post.encrypted_access_token)
    const externalId = await publishMetaPost(post, token, media)
    if (!externalId) throw new Error('La plateforme n’a pas retourné d’identifiant de publication.')
    const updated = await db.query(
      `UPDATE social_posts
          SET status='published',external_post_id=$2,published_at=now(),
              error_message=NULL,updated_at=now()
        WHERE id=$1 AND status='publishing'
        RETURNING id,status,external_post_id,published_at`,
      [post.id, externalId],
    )
    if (!updated.rows[0]) {
      console.error('[social/publish-worker] post published remotely but database state was not updated', post.id, externalId)
      return NextResponse.json({ processed: true, published: true, persisted: false, postId: post.id })
    }
    return NextResponse.json({ processed: true, published: true, post: updated.rows[0] })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue de publication.'
    await db.query(
      `UPDATE social_posts SET status='failed',error_message=$2,updated_at=now()
        WHERE id=$1 AND status='publishing'`,
      [post.id, message.slice(0, 1000)],
    )
    console.error('[social/publish-worker] publish failed:', post.id, message)
    return NextResponse.json({ processed: true, published: false, postId: post.id, error: message })
  }
}
