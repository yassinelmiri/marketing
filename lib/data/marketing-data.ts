import type {
  Campagne,
  CampagneListe,
  Commentaire,
  ListeContact,
  TypeCampagne,
} from '@/lib/storage'

export interface MarketingData {
  campagnes: Campagne[]
  commentaires: Commentaire[]
  listes: ListeContact[]
  campagneListes: CampagneListe[]
  typesCampagnes: TypeCampagne[]
  campagneMembres: { id: number; campagne_id: number; user_id: number }[]
}

export async function loadMarketingData(): Promise<MarketingData> {
  const response = await fetch('/api/workspace/marketing', { cache: 'no-store', credentials: 'same-origin' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'Impossible de charger les données marketing.')

  return {
    campagnes: (data.campagnes ?? []).map((row: Record<string, unknown>) => ({
      ...row,
      id: Number(row.id),
      type_campagne_id: Number(row.type_campagne_id ?? 0),
      user_id: Number(row.user_id ?? 0),
      cible: String(row.cible ?? ''),
      note: String(row.note ?? ''),
      date_creation: new Date(String(row.date_creation)).toISOString(),
      date_modification: new Date(String(row.date_modification)).toISOString(),
      status: row.status as Campagne['status'],
    })),
    commentaires: (data.commentaires ?? []).map((row: Record<string, unknown>) => ({
      ...row,
      id: Number(row.id),
      campagne_id: Number(row.campagne_id),
      user_id: Number(row.user_id ?? 0),
      date_creation: new Date(String(row.date_creation)).toISOString(),
    })),
    listes: (data.listes ?? []).map((row: Record<string, unknown>) => ({
      ...row,
      id: Number(row.id),
      description: String(row.description ?? ''),
      cible: String(row.cible ?? ''),
      note: String(row.note ?? ''),
      ajoute_par_nom: String(row.ajoute_par_nom ?? ''),
      created_by: Number(row.created_by ?? 0),
      date_creation: new Date(String(row.date_creation)).toISOString(),
      date_modification: new Date(String(row.date_modification)).toISOString(),
    })),
    campagneListes: (data.campagneListes ?? []).map((row: Record<string, unknown>) => ({
      ...row,
      id: Number(row.id),
      campagne_id: Number(row.campagne_id),
      liste_id: Number(row.liste_id),
      date_ajout: new Date(String(row.date_ajout)).toISOString(),
    })),
    typesCampagnes: (data.typesCampagnes ?? []).map((row: Record<string, unknown>) => ({
      ...row,
      id: Number(row.id),
      description: String(row.description ?? ''),
      icone: String(row.icone ?? ''),
      actif: Boolean(row.actif),
      created_by: Number(row.created_by ?? 0),
      date_creation: new Date(String(row.date_creation)).toISOString(),
    })),
    campagneMembres: (data.campagneMembres ?? []).map((row: Record<string, unknown>) => ({
      id: Number(row.id),
      campagne_id: Number(row.campagne_id),
      user_id: Number(row.user_id),
    })),
  }
}

export {
  createCampagne,
  updateCampagne,
  deleteCampagne,
  setListeCampagnes,
  setCampagneListes,
  addCampagneComment,
  setCampagneMembres,
} from './campaign-data'

export {
  createContact,
  setContactListes,
  updateContact,
  deleteContact,
  importContactsToListe,
} from './contact-data'

export {
  createListe,
  updateListe,
  deleteListe,
} from './list-data'
