import type { Contact } from '@/lib/storage'

async function post<T = { success: boolean }>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/contacts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'Opération contact impossible.')
  return data as T
}

export async function createContact(
  input: Omit<Contact, 'id' | 'date_creation' | 'date_modification'>,
): Promise<Contact> {
  const data = await post<{ contact: Contact }>({ action: 'create', ...input })
  if (!data.contact) throw new Error('Le contact créé n’a pas été retourné.')
  return {
    ...data.contact,
    id: Number(data.contact.id),
    created_by: Number(data.contact.created_by ?? 0),
    nom: data.contact.nom ?? '',
    prenom: data.contact.prenom ?? '',
    reseau_social: data.contact.reseau_social ?? '',
    telephone: data.contact.telephone ?? '',
    mobile: data.contact.mobile ?? '',
    address: data.contact.address ?? '',
    code_postal: data.contact.code_postal ?? '',
    ville: data.contact.ville ?? '',
    pays: data.contact.pays ?? '',
    email: data.contact.email ?? '',
    profile: data.contact.profile ?? '',
    commentaire: data.contact.commentaire ?? '',
  }
}

export async function setContactListes(contactId: number, listeIds: number[]): Promise<void> {
  await post({ action: 'set-lists', id: contactId, listeIds: [...new Set(listeIds)] })
}

export async function updateContact(
  id: number,
  patch: Partial<Omit<Contact, 'id' | 'date_creation' | 'date_modification'>>,
): Promise<void> {
  await post({ action: 'update', id, ...patch })
}

export async function deleteContact(id: number): Promise<void> {
  const response = await fetch('/api/contacts', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ ids: [id] }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'Suppression du contact impossible.')
}

export async function importContactsToListe(
  listeId: number,
  _userId: number,
  rows: Record<string, string>[],
): Promise<{ created: number; errors: string[] }> {
  return post({ action: 'import', listeId, rows })
}
