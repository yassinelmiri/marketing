import type {
  Campagne,
  CampagneListe,
  Commentaire,
  ListeContact,
  TypeCampagne,
} from '@/lib/storage'
import { createClient } from '@/lib/supabase/client'

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const pageSize = 500
  const rows: T[] = []
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await fetchPage(offset, offset + pageSize - 1)
    throwIfError(error)
    const page = data ?? []
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

export interface MarketingData {
  campagnes: Campagne[]
  commentaires: Commentaire[]
  listes: ListeContact[]
  campagneListes: CampagneListe[]
  typesCampagnes: TypeCampagne[]
  campagneMembres: { id: number; campagne_id: number; user_id: number }[]
}

export async function loadMarketingData(): Promise<MarketingData> {
  const supabase = createClient()

  // PostgREST applies a maximum response size. Fetch every table in stable,
  // bounded pages so workspace data is never silently truncated at 1,000 rows.
  const [
    campagnesRows,
    commentairesRows,
    listesRows,
    campagneListesRows,
    typesRows,
    campagneMembresRows,
  ] = await Promise.all([
    fetchAllPages((from, to) => supabase.from('campagnes').select('id, type_campagne_id, user_id, titre, cible, note, status, date_creation, date_modification').order('date_modification', { ascending: false }).order('id', { ascending: false }).range(from, to)),
    fetchAllPages((from, to) => supabase.from('commentaires').select('id, campagne_id, user_id, contenu, date_creation').order('date_creation', { ascending: true }).order('id', { ascending: true }).range(from, to)),
    fetchAllPages((from, to) => supabase.from('listes').select('id, nom, description, cible, note, ajoute_par_nom, date_creation, date_modification, created_by').order('date_creation', { ascending: false }).order('id', { ascending: false }).range(from, to)),
    fetchAllPages((from, to) => supabase.from('campagne_listes').select('id, campagne_id, liste_id, date_ajout').order('id', { ascending: true }).range(from, to)),
    fetchAllPages((from, to) => supabase.from('type_campagnes').select('id, nom, code, description, icone, actif, date_creation, created_by').eq('actif', true).order('nom').order('id', { ascending: true }).range(from, to)),
    fetchAllPages((from, to) => supabase.from('campagne_membres').select('id, campagne_id, user_id').order('id', { ascending: true }).range(from, to)),
  ])

  return {
    campagnes: campagnesRows.map((row) => ({
      ...row,
      id: Number(row.id),
      type_campagne_id: Number(row.type_campagne_id ?? 0),
      user_id: Number(row.user_id ?? 0),
      cible: row.cible ?? '',
      note: row.note ?? '',
      status: row.status as Campagne['status'],
    })),
    commentaires: commentairesRows.map((row) => ({
      ...row,
      id: Number(row.id),
      campagne_id: Number(row.campagne_id),
      user_id: Number(row.user_id ?? 0),
    })),
    listes: listesRows.map((row) => ({
      ...row,
      id: Number(row.id),
      description: row.description ?? '',
      cible: row.cible ?? '',
      note: row.note ?? '',
      ajoute_par_nom: row.ajoute_par_nom ?? '',
      created_by: Number(row.created_by ?? 0),
    })),
    campagneListes: campagneListesRows.map((row) => ({
      ...row,
      id: Number(row.id),
      campagne_id: Number(row.campagne_id),
      liste_id: Number(row.liste_id),
    })),
    campagneMembres: campagneMembresRows.map((row) => ({ id: Number(row.id), campagne_id: Number(row.campagne_id), user_id: Number(row.user_id) })),
    typesCampagnes: typesRows.map((row) => ({
      ...row,
      id: Number(row.id),
      description: row.description ?? '',
      icone: row.icone ?? '',
      created_by: Number(row.created_by ?? 0),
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
