export function cleanTaskText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export function isTaskDate(value: unknown): value is string {
  return typeof value === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(value)
}

export function normalizeTaskRecurrenceInterval(value: unknown): number {
  return Math.max(1, Math.min(365, Number(value) || 1))
}

export function normalizeTaskAssigneeIds(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))]
}
