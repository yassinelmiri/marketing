import type { Campagne, Commentaire } from '@/lib/storage'

async function postMarketingAction<T = { success: boolean }>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/workspace/marketing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'Opération marketing impossible.')
  return data as T
}

export async function createCampagne(
  input: Omit<Campagne, 'id' | 'date_creation' | 'date_modification'>,
): Promise<Campagne> {
  const data = await postMarketingAction<{ campagne: Campagne }>({ action: 'create', ...input })
  if (!data.campagne) throw new Error('La campagne créée n’a pas été retournée.')
  return {
    ...data.campagne,
    id: Number(data.campagne.id),
    type_campagne_id: Number(data.campagne.type_campagne_id ?? 0),
    user_id: Number(data.campagne.user_id ?? 0),
    cible: data.campagne.cible ?? '',
    note: data.campagne.note ?? '',
  }
}

export async function updateCampagne(
  id: number,
  patch: Partial<Pick<Campagne, 'type_campagne_id' | 'titre' | 'cible' | 'note' | 'status'>>,
): Promise<void> {
  await postMarketingAction({ action: 'update', id, ...patch })
}

export async function deleteCampagne(id: number): Promise<void> {
  await postMarketingAction({ action: 'delete', id })
}

export async function setListeCampagnes(listeId: number, campagneIds: number[]): Promise<void> {
  await postMarketingAction({ action: 'set-list-campaigns', listeId, campagneIds })
}

export async function setCampagneListes(campagneId: number, listeIds: number[]): Promise<void> {
  await postMarketingAction({ action: 'set-campaign-lists', campagneId, listeIds })
}

export async function addCampagneComment(
  campagneId: number,
  _userId: number,
  contenu: string,
): Promise<Commentaire> {
  const data = await postMarketingAction<{ commentaire: Commentaire }>({ action: 'add-comment', campagneId, contenu })
  if (!data.commentaire) throw new Error('Le commentaire créé n’a pas été retourné.')
  return {
    ...data.commentaire,
    id: Number(data.commentaire.id),
    campagne_id: Number(data.commentaire.campagne_id),
    user_id: Number(data.commentaire.user_id ?? 0),
  }
}

export async function setCampagneMembres(campagneId: number, userIds: number[]): Promise<void> {
  await postMarketingAction({ action: 'set-campaign-members', campagneId, userIds })
}
