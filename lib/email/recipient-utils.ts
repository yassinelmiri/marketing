const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function normalizeEmailAddress(value: unknown): string {
  return String(value ?? '').trim().toLowerCase()
}

export function isValidEmailAddress(value: string): boolean {
  return EMAIL_PATTERN.test(value)
}

export function normalizeUniqueRecipients(values: unknown[]): string[] {
  return Array.from(new Set(values.map(normalizeEmailAddress).filter(isValidEmailAddress)))
}
