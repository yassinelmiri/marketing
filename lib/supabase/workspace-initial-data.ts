import 'server-only'
import type { MarketingData } from '@/lib/supabase/marketing-data'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'

/** Charge les données initiales du workspace depuis PostgreSQL local. */
export async function loadWorkspaceInitialData(): Promise<MarketingData | null> {
  const user = await getCurrentUser()
  if (!user) return null

  try {
    const [campaigns, comments, lists, campaignLists, types, campaignMembers] = await Promise.all([
      db.query('SELECT id,type_campagne_id,user_id,titre,cible,note,status,date_creation,date_modification FROM campagnes ORDER BY date_modification DESC,id DESC'),
      db.query('SELECT id,campagne_id,user_id,contenu,date_creation FROM commentaires ORDER BY date_creation,id'),
      db.query('SELECT id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by FROM listes ORDER BY date_creation DESC,id DESC'),
      db.query('SELECT id,campagne_id,liste_id,date_ajout FROM campagne_listes ORDER BY id'),
      db.query('SELECT id,nom,code,description,icone,actif,date_creation,created_by FROM type_campagnes WHERE actif=true ORDER BY nom,id'),
      db.query('SELECT id,campagne_id,user_id FROM campagne_membres ORDER BY id'),
    ])

    return {
      campagnes: campaigns.rows.map((row) => ({
        ...row,
        id: Number(row.id),
        type_campagne_id: Number(row.type_campagne_id ?? 0),
        user_id: Number(row.user_id ?? 0),
        cible: row.cible ?? '',
        note: row.note ?? '',
        date_creation: new Date(row.date_creation).toISOString(),
        date_modification: new Date(row.date_modification).toISOString(),
        status: row.status as MarketingData['campagnes'][number]['status'],
      })),
      commentaires: comments.rows.map((row) => ({
        ...row,
        id: Number(row.id),
        campagne_id: Number(row.campagne_id),
        user_id: Number(row.user_id ?? 0),
        date_creation: new Date(row.date_creation).toISOString(),
      })),
      listes: lists.rows.map((row) => ({
        ...row,
        id: Number(row.id),
        description: row.description ?? '',
        cible: row.cible ?? '',
        note: row.note ?? '',
        ajoute_par_nom: row.ajoute_par_nom ?? '',
        created_by: Number(row.created_by ?? 0),
        date_creation: new Date(row.date_creation).toISOString(),
        date_modification: new Date(row.date_modification).toISOString(),
      })),
      campagneListes: campaignLists.rows.map((row) => ({
        ...row,
        id: Number(row.id),
        campagne_id: Number(row.campagne_id),
        liste_id: Number(row.liste_id),
        date_ajout: new Date(row.date_ajout).toISOString(),
      })),
      campagneMembres: campaignMembers.rows.map((row) => ({
        id: Number(row.id),
        campagne_id: Number(row.campagne_id),
        user_id: Number(row.user_id),
      })),
      typesCampagnes: types.rows.map((row) => ({
        ...row,
        id: Number(row.id),
        description: row.description ?? '',
        icone: row.icone ?? '',
        created_by: Number(row.created_by ?? 0),
        date_creation: new Date(row.date_creation).toISOString(),
      })),
    }
  } catch (error) {
    console.error('[workspace] PostgreSQL bootstrap failed:', error)
    return null
  }
}
