import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function authorize() {
  const user = await getCurrentUser()
  if (!user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) } as const
  const canReadAll = await hasPermission(user, 'campagne.read')
  if (!canReadAll) {
    const assigned = await db.query(
      'SELECT EXISTS(SELECT 1 FROM campagnes WHERE user_id=$1 UNION ALL SELECT 1 FROM campagne_membres WHERE user_id=$1) AS allowed',
      [user.id],
    )
    if (!assigned.rows[0]?.allowed) {
      return { response: NextResponse.json({ error: 'Accès aux campagnes refusé.' }, { status: 403 }) } as const
    }
  }
  return { user, canReadAll } as const
}

function validId(value: unknown) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

async function ensureDefaultCampaignTypes() {
  await db.query(
    `INSERT INTO type_campagnes (nom,code,description,icone,actif)
     VALUES
       ('E-mail','email','Campagne de communication par e-mail','Mail',true),
       ('SMS','sms','Campagne de communication par SMS','MessageSquare',true),
       ('Réseaux sociaux','social','Publication et promotion sur les réseaux sociaux','Share2',true),
       ('WhatsApp','whatsapp','Campagne WhatsApp','MessageCircle',true),
       ('Générale','general','Campagne marketing générale','Megaphone',true)
     ON CONFLICT (code) DO UPDATE SET actif=true`,
  )
}

async function resolveCampaignTypeId(value: unknown): Promise<number> {
  const requestedId = validId(value)
  if (requestedId) {
    const requested = await db.query(
      'SELECT id FROM type_campagnes WHERE id=$1 AND actif=true LIMIT 1',
      [requestedId],
    )
    if (requested.rows[0]) return Number(requested.rows[0].id)
  }

  const fallback = await db.query(
    'SELECT id FROM type_campagnes WHERE actif=true ORDER BY id ASC LIMIT 1',
  )
  if (fallback.rows[0]) return Number(fallback.rows[0].id)

  await ensureDefaultCampaignTypes()
  const created = await db.query(
    'SELECT id FROM type_campagnes WHERE code=$1 AND actif=true LIMIT 1',
    ['general'],
  )
  if (!created.rows[0]) throw new Error('Aucun type de campagne actif n’est disponible.')
  return Number(created.rows[0].id)
}

async function canManageCampaign(user: { id: number; role_id: number }, campaignId: number) {
  if (Number(user.role_id) === 1) return true
  const result = await db.query('SELECT user_id FROM campagnes WHERE id=$1',[campaignId])
  return result.rows.length > 0 && Number(result.rows[0].user_id) === Number(user.id)
}

export async function GET() {
  const access = await authorize()
  if ('response' in access) return access.response
  try {
    await ensureDefaultCampaignTypes()
    const campaignFilter = access.canReadAll ? '' : 'WHERE c.user_id=$1 OR EXISTS (SELECT 1 FROM campagne_membres cm WHERE cm.campagne_id=c.id AND cm.user_id=$1)'
    const values = access.canReadAll ? [] : [access.user.id]
    const campaigns = await db.query(
      `SELECT c.id,c.type_campagne_id,c.user_id,c.titre,c.cible,c.note,c.status,c.date_creation,c.date_modification
       FROM campagnes c ${campaignFilter} ORDER BY c.date_modification DESC,c.id DESC`,values,
    )
    const campaignIds = campaigns.rows.map((row) => Number(row.id))
    const lists = access.canReadAll
      ? await db.query('SELECT id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by FROM listes ORDER BY date_creation DESC,id DESC')
      : campaignIds.length
        ? await db.query(
          `SELECT DISTINCT l.id,l.nom,l.description,l.cible,l.note,l.ajoute_par_nom,l.date_creation,l.date_modification,l.created_by
           FROM listes l JOIN campagne_listes cl ON cl.liste_id=l.id WHERE cl.campagne_id=ANY($1::bigint[])
           ORDER BY l.date_creation DESC,l.id DESC`,[campaignIds],
        )
        : { rows: [] as any[] }
    const listIds = lists.rows.map((row) => Number(row.id))
    const [comments,campaignLists,types,campaignMembers] = await Promise.all([
      campaignIds.length
        ? db.query('SELECT id,campagne_id,user_id,contenu,date_creation FROM commentaires WHERE campagne_id=ANY($1::bigint[]) ORDER BY date_creation,id',[campaignIds])
        : { rows: [] as any[] },
      campaignIds.length && listIds.length
        ? db.query('SELECT id,campagne_id,liste_id,date_ajout FROM campagne_listes WHERE campagne_id=ANY($1::bigint[]) AND liste_id=ANY($2::bigint[]) ORDER BY id',[campaignIds,listIds])
        : { rows: [] as any[] },
      db.query('SELECT id,nom,code,description,icone,actif,date_creation,created_by FROM type_campagnes WHERE actif=true ORDER BY nom,id'),
      campaignIds.length
        ? db.query('SELECT id,campagne_id,user_id FROM campagne_membres WHERE campagne_id=ANY($1::bigint[]) ORDER BY id',[campaignIds])
        : { rows: [] as any[] },
    ])
    return NextResponse.json({
      campagnes: campaigns.rows,
      commentaires: comments.rows,
      listes: lists.rows,
      campagneListes: campaignLists.rows,
      typesCampagnes: types.rows,
      campagneMembres: campaignMembers.rows,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[workspace/marketing] GET failed:', error)
    return NextResponse.json({ error: 'Impossible de charger les données marketing.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'En-tête Origin manquant.', forbidden: 'Origine non autorisée.' })
  if (originError) return originError
  const access = await authorize()
  if ('response' in access) return access.response

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }
  const action = typeof body.action === 'string' ? body.action : ''

  try {
    if (action === 'create') {
      const titre = typeof body.titre === 'string' ? body.titre.trim().slice(0, 200) : ''
      if (!titre) return NextResponse.json({ error: 'Le titre est obligatoire.' }, { status: 400 })
      const typeId = await resolveCampaignTypeId(body.type_campagne_id)
      const result = await db.query(
        `INSERT INTO campagnes (type_campagne_id,user_id,titre,cible,note,status)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id,type_campagne_id,user_id,titre,cible,note,status,date_creation,date_modification`,
        [typeId, access.user.id, titre, typeof body.cible === 'string' ? body.cible : '', typeof body.note === 'string' ? body.note : '', typeof body.status === 'string' ? body.status : 'brouillon'],
      )
      return NextResponse.json({ campagne: result.rows[0] }, { status: 201 })
    }

    if (action === 'update') {
      const id = validId(body.id)
      if (!id) return NextResponse.json({ error: 'Identifiant de campagne invalide.' }, { status: 400 })
      if (!(await canManageCampaign(access.user,id))) return NextResponse.json({ error: 'Vous ne pouvez modifier que vos propres campagnes.' }, { status: 403 })
      const titre = typeof body.titre === 'string' ? body.titre.trim().slice(0, 200) : null
      if (titre !== null && !titre) return NextResponse.json({ error: 'Le titre est obligatoire.' }, { status: 400 })
      const result = await db.query(
        `UPDATE campagnes
            SET type_campagne_id=COALESCE($2,type_campagne_id),
                titre=COALESCE($3,titre),
                cible=COALESCE($4,cible),
                note=COALESCE($5,note),
                status=COALESCE($6,status),
                date_modification=now()
          WHERE id=$1 RETURNING id`,
        [id, validId(body.type_campagne_id), titre, typeof body.cible === 'string' ? body.cible : null, typeof body.note === 'string' ? body.note : null, typeof body.status === 'string' ? body.status : null],
      )
      if (!result.rowCount) return NextResponse.json({ error: 'Campagne introuvable.' }, { status: 404 })
      return NextResponse.json({ success: true })
    }

    if (action === 'delete') {
      const id = validId(body.id)
      if (!id) return NextResponse.json({ error: 'Identifiant de campagne invalide.' }, { status: 400 })
      if (!(await canManageCampaign(access.user,id))) return NextResponse.json({ error: 'Vous ne pouvez supprimer que vos propres campagnes.' }, { status: 403 })
      const result = await db.query('DELETE FROM campagnes WHERE id=$1', [id])
      if (!result.rowCount) return NextResponse.json({ error: 'Campagne introuvable.' }, { status: 404 })
      return NextResponse.json({ success: true })
    }

    if (action === 'set-campaign-lists' || action === 'set-list-campaigns' || action === 'set-campaign-members') {
      const campaignId = validId(body.campagneId)
      const listId = validId(body.listeId)
      if (action !== 'set-list-campaigns' && !campaignId) return NextResponse.json({ error: 'Identifiant de campagne invalide.' }, { status: 400 })
      if (action === 'set-list-campaigns' && !listId) return NextResponse.json({ error: 'Identifiant de liste invalide.' }, { status: 400 })
      const raw = action === 'set-list-campaigns' ? body.campagneIds : action === 'set-campaign-members' ? body.userIds : body.listeIds
      if (!Array.isArray(raw)) return NextResponse.json({ error: 'Liste d’identifiants invalide.' }, { status: 400 })
      const ids = [...new Set(raw.map(validId).filter((value): value is number => value !== null))]
      const client = await db.connect()
      try {
        await client.query('BEGIN')
        if (action === 'set-campaign-members') {
          if (!(await canManageCampaign(access.user,campaignId!))) throw new Error('Vous ne pouvez gérer que vos propres campagnes.')
          await client.query('DELETE FROM campagne_membres WHERE campagne_id=$1', [campaignId])
          for (const userId of ids) await client.query('INSERT INTO campagne_membres (campagne_id,user_id) VALUES ($1,$2)', [campaignId,userId])
        } else if (action === 'set-list-campaigns') {
          if (Number(access.user.role_id) !== 1) throw new Error('Seul un administrateur peut réorganiser les campagnes d’une liste.')
          await client.query('DELETE FROM campagne_listes WHERE liste_id=$1', [listId])
          for (const id of ids) await client.query('INSERT INTO campagne_listes (campagne_id,liste_id) VALUES ($1,$2)', [id,listId])
        } else {
          if (!(await canManageCampaign(access.user,campaignId!))) throw new Error('Vous ne pouvez gérer que vos propres campagnes.')
          await client.query('DELETE FROM campagne_listes WHERE campagne_id=$1', [campaignId])
          for (const id of ids) await client.query('INSERT INTO campagne_listes (campagne_id,liste_id) VALUES ($1,$2)', [campaignId,id])
        }
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'add-comment') {
      const campagneId = validId(body.campagneId)
      const contenu = typeof body.contenu === 'string' ? body.contenu.trim().slice(0, 10000) : ''
      if (!campagneId || !contenu) return NextResponse.json({ error: 'Campagne et commentaire obligatoires.' }, { status: 400 })
      const visible = await db.query(
        'SELECT 1 FROM campagnes c WHERE c.id=$1 AND ($2::boolean OR c.user_id=$3 OR EXISTS (SELECT 1 FROM campagne_membres cm WHERE cm.campagne_id=c.id AND cm.user_id=$3))',
        [campagneId,access.canReadAll,access.user.id],
      )
      if (!visible.rowCount) return NextResponse.json({ error: 'Accès à cette campagne refusé.' }, { status: 403 })
      const result = await db.query(
        'INSERT INTO commentaires (campagne_id,user_id,contenu) VALUES ($1,$2,$3) RETURNING id,campagne_id,user_id,contenu,date_creation',
        [campagneId, access.user.id, contenu],
      )
      return NextResponse.json({ commentaire: result.rows[0] }, { status: 201 })
    }

    return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 })
  } catch (error) {
    console.error('[workspace/marketing] POST failed:', error)
    const message = error instanceof Error ? error.message : 'Opération impossible.'
    const forbidden = message.includes('Seul un administrateur') || message.includes('Vous ne pouvez')
    return NextResponse.json({ error: message }, { status: forbidden ? 403 : 500 })
  }
}
