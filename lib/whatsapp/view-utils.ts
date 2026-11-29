import type { WhatsAppContactStatus } from './file-parser'

export type WhatsAppContactStats = {
  total: number
  sent: number
  failed: number
  skipped: number
  pending: number
}

export function getWhatsAppContactStats(
  contacts: readonly { status: WhatsAppContactStatus }[],
): WhatsAppContactStats {
  return contacts.reduce<WhatsAppContactStats>((counts, contact) => {
    counts.total += 1

    switch (contact.status) {
      case 'sent':
        counts.sent += 1
        break
      case 'failed':
        counts.failed += 1
        break
      case 'skipped':
        counts.skipped += 1
        break
      case 'pending':
      case 'opened':
        counts.pending += 1
        break
    }

    return counts
  }, { total: 0, sent: 0, failed: 0, skipped: 0, pending: 0 })
}


export function getWhatsAppContactStatusLabel(status: WhatsAppContactStatus): string {
  switch (status) {
    case 'sent': return 'Confirmé'
    case 'failed': return 'Échec'
    case 'skipped': return 'Ignoré'
    case 'opened': return 'Ouvert'
    default: return 'En attente'
  }
}

export function findNextWhatsAppContactIndex(
  contacts: readonly { status: WhatsAppContactStatus }[],
  currentIndex: number,
): number {
  for (let index = currentIndex + 1; index < contacts.length; index += 1) {
    const status = contacts[index].status
    if (status === 'pending' || status === 'opened') return index
  }

  return currentIndex < contacts.length - 1 ? currentIndex + 1 : -1
}
