export function normalizeContactPagination(pageValue: string | null, pageSizeValue: string | null) {
  const page = Math.max(1, Math.min(100000, Number(pageValue) || 1))
  const pageSize = Math.max(10, Math.min(100, Number(pageSizeValue) || 50))
  return { page, pageSize, from: (page - 1) * pageSize, to: page * pageSize - 1 }
}

export function normalizeContactSearch(value: string | null) {
  return (value || '').trim().slice(0, 100).replace(/[,%()\\"]/g, ' ').replace(/\s+/g, ' ').trim()
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(value + 'T00:00:00.000Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function validateContactDateRange(dateFrom: string, dateTo: string) {
  return (!dateFrom || isValidDate(dateFrom)) && (!dateTo || isValidDate(dateTo)) && !(dateFrom && dateTo && dateFrom > dateTo)
}

export function getContactDateToExclusive(dateTo: string) {
  return dateTo ? new Date(Date.parse(dateTo + 'T00:00:00.000Z') + 86400000).toISOString() : null
}

export function normalizeContactIds(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(Number))]
}
