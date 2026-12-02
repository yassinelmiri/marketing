import 'server-only'
import type { MarketingData } from '@/lib/supabase/marketing-data'
import { createClient } from '@/lib/supabase/server'

const PAGE_SIZE = 500

async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await fetchPage(offset, offset + PAGE_SIZE - 1)
    if (error) throw error
    const page = data ?? []
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}

/** User-scoped initial data fetched on the server for the workspace route. */
export async function loadWorkspaceInitialData(): Promise<MarketingData | null> {
  const supabase = await createClient()
  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) return null

  try {
    // Use stable, bounded pages instead of fixed LIMITs. The old 500/1,000/2,000
    // limits silently omitted older workspace records for larger accounts.
    const [
      campaignsRows,
      commentsRows,
      listsRows,
      campaignListsRows,
      typesRows,
      campaignMembersRows,
    ] = await Promise.all([
      fetchAllPages((from, to) => supabase
        .from('campagnes')
        .select('id,type_campagne_id,user_id,titre,cible,note,status,date_creation,date_modification')
        .order('date_modification', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)),
      fetchAllPages((from, to) => supabase
        .from('commentaires')
        .select('id,campagne_id,user_id,contenu,date_creation')
        .order('date_creation', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)),
      fetchAllPages((from, to) => supabase
        .from('listes')
        .select('id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by')
        .order('date_creation', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)),
      fetchAllPages((from, to) => supabase
        .from('campagne_listes')
        .select('id,campagne_id,liste_id,date_ajout')
        .order('id', { ascending: true })
        .range(from, to)),
      fetchAllPages((from, to) => supabase
        .from('type_campagnes')
        .select('id,nom,code,description,icone,actif,date_creation,created_by')
        .eq('actif', true)
        .order('nom', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)),
      fetchAllPages((from, to) => supabase
        .from('campagne_membres')
        .select('id,campagne_id,user_id')
        .order('id', { ascending: true })
        .range(from, to)),
    ])

    return {
      campagnes: campaignsRows.map((row) => ({
        ...row,
        id: Number(row.id),
        type_campagne_id: Number(row.type_campagne_id ?? 0),
        user_id: Number(row.user_id ?? 0),
        cible: row.cible ?? '',
        note: row.note ?? '',
        status: row.status as MarketingData['campagnes'][number]['status'],
      })),
      commentaires: commentsRows.map((row) => ({
        ...row,
        id: Number(row.id),
        campagne_id: Number(row.campagne_id),
        user_id: Number(row.user_id ?? 0),
      })),
      listes: listsRows.map((row) => ({
        ...row,
        id: Number(row.id),
        description: row.description ?? '',
        cible: row.cible ?? '',
        note: row.note ?? '',
        ajoute_par_nom: row.ajoute_par_nom ?? '',
        created_by: Number(row.created_by ?? 0),
      })),
      campagneListes: campaignListsRows.map((row) => ({
        ...row,
        id: Number(row.id),
        campagne_id: Number(row.campagne_id),
        liste_id: Number(row.liste_id),
      })),
      campagneMembres: campaignMembersRows.map((row) => ({
        id: Number(row.id),
        campagne_id: Number(row.campagne_id),
        user_id: Number(row.user_id),
      })),
      typesCampagnes: typesRows.map((row) => ({
        ...row,
        id: Number(row.id),
        description: row.description ?? '',
        icone: row.icone ?? '',
        created_by: Number(row.created_by ?? 0),
      })),
    }
  } catch (error) {
    console.error('[workspace] server bootstrap failed:', error instanceof Error ? error.message : error)
    return null
  }
}
