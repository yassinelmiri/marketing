import type { ListeContact } from '@/lib/storage'

async function post<T = { success: boolean }>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/lists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'Opération liste impossible.')
  return data as T
}

export async function createListe(
  input: Pick<ListeContact, 'nom' | 'description' | 'cible' | 'note' | 'ajoute_par_nom'> & { created_by: number },
): Promise<ListeContact> {
  const data = await post<{ liste: ListeContact }>({ action: 'create', ...input })
  if (!data.liste) throw new Error('La liste créée n’a pas été retournée.')
  return {
    ...data.liste,
    id: Number(data.liste.id),
    description: data.liste.description ?? '',
    cible: data.liste.cible ?? '',
    note: data.liste.note ?? '',
    ajoute_par_nom: data.liste.ajoute_par_nom ?? '',
    created_by: Number(data.liste.created_by ?? 0),
  }
}

export async function updateListe(
  id: number,
  patch: Partial<Pick<ListeContact, 'nom' | 'description' | 'cible' | 'note' | 'ajoute_par_nom'>>,
): Promise<void> {
  await post({ action: 'update', id, ...patch })
}

export async function deleteListe(id: number): Promise<number> {
  const data = await post<{ success: boolean; deletedContacts?: number }>({ action: 'delete', id })
  return Number(data.deletedContacts ?? 0)
}
