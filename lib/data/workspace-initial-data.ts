import 'server-only'
import type { MarketingData } from '@/lib/data/marketing-data'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { ensureDefaultCampaignTypes } from '@/lib/data/campaign-types'

// Seed/check default campaign types once per server process instead of on every
// workspace request. Reset on failure so a later request can retry safely.
let campaignTypesReady: Promise<void> | null = null
async function ensureCampaignTypesReady() {
  if (!campaignTypesReady) {
    campaignTypesReady = ensureDefaultCampaignTypes().catch((error) => {
      campaignTypesReady = null
      throw error
    })
  }
  await campaignTypesReady
}

/** Charge uniquement les données du workspace autorisées pour l’utilisateur connecté. */
export async function loadWorkspaceInitialData(): Promise<MarketingData | null> {
  const user = await getCurrentUser()
  if (!user) return null

  try {
    await ensureCampaignTypesReady()
    const canReadAllCampaigns = Number(user.role_id) === 1 || await hasPermission(user, 'campagne.read')
    const canReadAllLists = Number(user.role_id) === 1 || await hasPermission(user, 'listes.read')
    const campaigns = await db.query(
      `SELECT c.id,c.type_campagne_id,c.user_id,c.titre,c.cible,c.note,c.status,c.date_creation,c.date_modification
         FROM campagnes c
        WHERE $1::boolean OR c.user_id=$2 OR EXISTS (
          SELECT 1 FROM campagne_membres cm WHERE cm.campagne_id=c.id AND cm.user_id=$2
        )
        ORDER BY c.date_modification DESC,c.id DESC`,
      [canReadAllCampaigns,user.id],
    )
    const campaignIds = campaigns.rows.map((row) => Number(row.id))
    const lists = canReadAllLists
      ? await db.query('SELECT id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by FROM listes ORDER BY date_creation DESC,id DESC')
      : campaignIds.length
        ? await db.query(
          `SELECT DISTINCT l.id,l.nom,l.description,l.cible,l.note,l.ajoute_par_nom,l.date_creation,l.date_modification,l.created_by
             FROM listes l JOIN campagne_listes cl ON cl.liste_id=l.id
            WHERE cl.campagne_id=ANY($1::bigint[]) ORDER BY l.date_creation DESC,l.id DESC`,
          [campaignIds],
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

    return {
      campagnes: campaigns.rows.map((row) => ({
        ...row,id:Number(row.id),type_campagne_id:Number(row.type_campagne_id??0),user_id:Number(row.user_id??0),
        cible:row.cible??'',note:row.note??'',date_creation:new Date(row.date_creation).toISOString(),
        date_modification:new Date(row.date_modification).toISOString(),
        status:row.status as MarketingData['campagnes'][number]['status'],
      })),
      commentaires:comments.rows.map((row)=>({
        ...row,id:Number(row.id),campagne_id:Number(row.campagne_id),user_id:Number(row.user_id??0),
        date_creation:new Date(row.date_creation).toISOString(),
      })),
      listes:lists.rows.map((row)=>({
        ...row,id:Number(row.id),description:row.description??'',cible:row.cible??'',note:row.note??'',
        ajoute_par_nom:row.ajoute_par_nom??'',created_by:Number(row.created_by??0),
        date_creation:new Date(row.date_creation).toISOString(),date_modification:new Date(row.date_modification).toISOString(),
      })),
      campagneListes:campaignLists.rows.map((row)=>({
        ...row,id:Number(row.id),campagne_id:Number(row.campagne_id),liste_id:Number(row.liste_id),
        date_ajout:new Date(row.date_ajout).toISOString(),
      })),
      campagneMembres:campaignMembers.rows.map((row)=>({
        id:Number(row.id),campagne_id:Number(row.campagne_id),user_id:Number(row.user_id),
      })),
      typesCampagnes:types.rows.map((row)=>({
        ...row,id:Number(row.id),description:row.description??'',icone:row.icone??'',
        created_by:Number(row.created_by??0),date_creation:new Date(row.date_creation).toISOString(),
      })),
    }
  } catch (error) {
    console.error('[workspace] PostgreSQL bootstrap failed:',error)
    return null
  }
}
