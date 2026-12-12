import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function getAccess() {
  const user = await getCurrentUser()
  if (!user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) } as const
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return { response: NextResponse.json({ error: 'Accès au module refusé.' }, { status: 403 }) } as const
  }
  return { user, admin } as const
}

export async function GET(request: NextRequest) {
  const auth = await getAccess()
  if ('response' in auth) return auth.response
  const projectId = Number(request.nextUrl.searchParams.get('projectId') || 1)
  if (!Number.isSafeInteger(projectId) || projectId !== 1) {
    return NextResponse.json({ error: 'Projet Social Media invalide.' }, { status: 400 })
  }
  try {
    const result = await db.query(
      `SELECT p.id,p.project_id,p.connection_id,p.platform,p.caption,p.media_urls,p.status,p.scheduled_at,p.published_at,p.external_post_id,p.error_message,p.created_at,
              c.account_name
         FROM social_posts p
         LEFT JOIN social_connections c ON c.id=p.connection_id AND c.connected_by=p.created_by
        WHERE p.created_by=$1
          AND (p.project_id=$2 OR p.project_id IS NULL)
        ORDER BY CASE WHEN p.status='scheduled' THEN 0 ELSE 1 END,p.scheduled_at ASC NULLS LAST,p.created_at DESC
        LIMIT 100`,
      [auth.user.id, projectId],
    )
    return NextResponse.json({ posts: result.rows }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('[social/posts] GET:', error)
    return NextResponse.json({ error: 'Impossible de charger les publications.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }

  const projectId = Number(body.projectId)
  const connectionId = Number(body.connectionId)
  const caption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 5000) : ''
  const platform = typeof body.platform === 'string' ? body.platform : ''
  const scheduledAt = typeof body.scheduledAt === 'string' && body.scheduledAt ? new Date(body.scheduledAt) : null
  const mediaUrls = Array.isArray(body.mediaUrls)
    ? body.mediaUrls.filter((value): value is string => typeof value === 'string' && /^https:\/\//i.test(value)).slice(0, 10)
    : []

  if (!Number.isSafeInteger(projectId) || projectId !== 1) {
    return NextResponse.json({ error: 'Projet Social Media invalide.' }, { status: 400 })
  }
  if (!Number.isSafeInteger(connectionId) || connectionId <= 0) {
    return NextResponse.json({ error: 'Compte invalide.' }, { status: 400 })
  }
  if (!['facebook', 'instagram', 'linkedin', 'tiktok'].includes(platform) || !caption) {
    return NextResponse.json({ error: 'Choisissez une plateforme et saisissez le texte du post.' }, { status: 400 })
  }
  if (scheduledAt && (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) {
    return NextResponse.json({ error: 'La date de programmation doit être dans le futur.' }, { status: 400 })
  }
  if (platform === 'instagram' && mediaUrls.length === 0) {
    return NextResponse.json({ error: 'Instagram nécessite au moins une URL HTTPS de média pour préparer la publication.' }, { status: 400 })
  }
  if (scheduledAt && !['facebook', 'instagram'].includes(platform)) {
    return NextResponse.json({ error: 'La programmation automatique est actuellement disponible pour Facebook et Instagram uniquement. Vous pouvez enregistrer les autres plateformes en brouillon.' }, { status: 400 })
  }
  if (scheduledAt && (mediaUrls.length > 1 || (mediaUrls.length === 1 && !/\.(jpe?g|png)(?:[?#]|$)/i.test(mediaUrls[0])))) {
    return NextResponse.json({ error: 'La programmation Meta accepte actuellement une seule image JPG, JPEG ou PNG par publication.' }, { status: 400 })
  }

  const auth = await getAccess()
  if ('response' in auth) return auth.response
  try {
    const connection = await db.query(
      `SELECT id FROM social_connections
        WHERE id=$1 AND platform=$2 AND status='connected'
          AND connected_by=$3
        LIMIT 1`,
      [connectionId, platform, auth.user.id],
    )
    if (!connection.rows[0]) return NextResponse.json({ error: 'Ce compte connecté ne correspond pas à la plateforme ou au projet sélectionné.' }, { status: 400 })

    const status = scheduledAt ? 'scheduled' : 'draft'
    const result = await db.query(
      `INSERT INTO social_posts(project_id,connection_id,platform,caption,media_urls,status,scheduled_at,created_by)
       VALUES(NULL,$1,$2,$3,$4::jsonb,$5,$6,$7)
       RETURNING id,project_id,connection_id,platform,caption,media_urls,status,scheduled_at,created_at`,
      [connectionId, platform, caption, JSON.stringify(mediaUrls), status, scheduledAt?.toISOString() ?? null, auth.user.id],
    )
    return NextResponse.json({
      post: result.rows[0],
      message: scheduledAt
        ? 'Publication programmée. Le worker l’enverra à l’heure prévue si le service worker est actif et si la plateforme autorise la publication.'
        : 'Brouillon enregistré.',
    }, { status: 201 })
  } catch (error) {
    console.error('[social/posts] POST:', error)
    return NextResponse.json({ error: 'Impossible d’enregistrer la publication.' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }

  const id = Number(body.id)
  const projectId = Number(body.projectId)
  const caption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 5000) : ''
  const scheduledAt = typeof body.scheduledAt === 'string' && body.scheduledAt ? new Date(body.scheduledAt) : null
  const mediaUrls = Array.isArray(body.mediaUrls)
    ? body.mediaUrls.filter((value): value is string => typeof value === 'string' && /^https:\/\//i.test(value)).slice(0, 10)
    : []

  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(projectId) || projectId !== 1) {
    return NextResponse.json({ error: 'Publication ou projet invalide.' }, { status: 400 })
  }
  if (!caption) return NextResponse.json({ error: 'Le texte de la publication est obligatoire.' }, { status: 400 })
  if (scheduledAt && (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) {
    return NextResponse.json({ error: 'La date de programmation doit être dans le futur.' }, { status: 400 })
  }

  const auth = await getAccess()
  if ('response' in auth) return auth.response
  try {
    const existing = await db.query(
      `SELECT p.platform
         FROM social_posts p
        WHERE p.id=$1 AND p.created_by=$2
          AND (p.project_id=$3 OR p.project_id IS NULL)
          AND p.status IN ('draft','scheduled','failed')
          AND p.external_post_id IS NULL
          AND EXISTS (
            SELECT 1 FROM social_connections c
             WHERE c.id=p.connection_id AND c.platform=p.platform
               AND c.connected_by=$2
          )
        LIMIT 1`,
      [id, auth.user.id, projectId],
    )
    if (!existing.rows[0]) {
      return NextResponse.json({ error: 'Modification impossible : publication introuvable, non autorisée ou déjà publiée.' }, { status: 404 })
    }
    if (existing.rows[0].platform === 'instagram' && mediaUrls.length === 0) {
      return NextResponse.json({ error: 'Instagram nécessite au moins un média HTTPS.' }, { status: 400 })
    }
    if (scheduledAt && !['facebook', 'instagram'].includes(existing.rows[0].platform)) {
      return NextResponse.json({ error: 'La programmation automatique est actuellement disponible pour Facebook et Instagram uniquement.' }, { status: 400 })
    }
    if (scheduledAt && (mediaUrls.length > 1 || (mediaUrls.length === 1 && !/\.(jpe?g|png)(?:[?#]|$)/i.test(mediaUrls[0])))) {
      return NextResponse.json({ error: 'La programmation Meta accepte actuellement une seule image JPG, JPEG ou PNG par publication.' }, { status: 400 })
    }
    const result = await db.query(
      `UPDATE social_posts p
          SET caption=$1, media_urls=$2::jsonb, scheduled_at=$3, status=$4
        WHERE p.id=$5 AND p.created_by=$6
          AND (p.project_id=$7 OR p.project_id IS NULL)
          AND p.status IN ('draft','scheduled','failed')
          AND p.external_post_id IS NULL
          AND EXISTS (
            SELECT 1 FROM social_connections c
             WHERE c.id=p.connection_id AND c.platform=p.platform
               AND c.connected_by=$6
          )
        RETURNING p.id,p.project_id,p.connection_id,p.platform,p.caption,p.media_urls,p.status,p.scheduled_at,p.published_at,p.created_at`,
      [caption, JSON.stringify(mediaUrls), scheduledAt?.toISOString() ?? null, scheduledAt ? 'scheduled' : 'draft', id, auth.user.id, projectId],
    )
    if (!result.rows[0]) {
      return NextResponse.json({ error: 'Modification impossible : publication introuvable, non autorisée ou déjà publiée.' }, { status: 404 })
    }
    return NextResponse.json({ post: result.rows[0], message: scheduledAt ? 'Publication mise à jour et reprogrammée dans le calendrier.' : 'Brouillon mis à jour.' })
  } catch (error) {
    console.error('[social/posts] PATCH:', error)
    return NextResponse.json({ error: 'Impossible de modifier la publication.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }

  const id = Number(body.id)
  const projectId = Number(body.projectId)
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(projectId) || projectId !== 1) {
    return NextResponse.json({ error: 'Publication ou projet invalide.' }, { status: 400 })
  }

  const auth = await getAccess()
  if ('response' in auth) return auth.response
  try {
    const result = await db.query(
      `DELETE FROM social_posts p
        WHERE p.id=$1 AND p.created_by=$2
          AND (p.project_id=$3 OR p.project_id IS NULL)
          AND p.status IN ('draft','scheduled','failed')
          AND p.external_post_id IS NULL
          AND EXISTS (
            SELECT 1 FROM social_connections c
             WHERE c.id=p.connection_id AND c.platform=p.platform
               AND c.connected_by=$2
          )
        RETURNING p.id`,
      [id, auth.user.id, projectId],
    )
    if (!result.rows[0]) {
      return NextResponse.json({ error: 'Suppression impossible : seule une publication non envoyée que vous possédez peut être supprimée.' }, { status: 404 })
    }
    return NextResponse.json({ message: 'Publication supprimée.' })
  } catch (error) {
    console.error('[social/posts] DELETE:', error)
    return NextResponse.json({ error: 'Impossible de supprimer la publication.' }, { status: 500 })
  }
}
