import 'server-only'
import type { MarketingData } from '@/lib/data/marketing-data'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'

/** Charge les listes de contacts indépendamment de tout système de campagne manuel. */
export async function loadWorkspaceInitialData(): Promise<MarketingData | null> {
  const user = await getCurrentUser()
  if (!user) return null
  try {
    const canReadAllLists = Number(user.role_id) === 1 || await hasPermission(user, 'listes.read')
    const lists = await db.query(
      `SELECT id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by
         FROM listes
        WHERE $1::boolean OR created_by=$2
        ORDER BY date_creation DESC,id DESC`,
      [canReadAllLists,user.id],
    )
    return {
      campagnes: [],
      commentaires: [],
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
      campagneListes: [],
      campagneMembres: [],
      typesCampagnes: [],
    }
  } catch (error) {
    console.error('[workspace] PostgreSQL bootstrap failed:',error)
    return null
  }
}
