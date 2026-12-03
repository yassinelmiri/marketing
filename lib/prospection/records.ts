export type ProspectionFilter = {
  field: string
  operator: 'contains' | 'eq' | 'starts_with' | 'gt' | 'gte' | 'lt' | 'lte'
  value: string
}

export const PROSPECTION_FILTER_OPERATORS = new Set([
  'contains', 'eq', 'starts_with', 'gt', 'gte', 'lt', 'lte',
])

export function isProspectionFilter(value: unknown): value is ProspectionFilter {
  if (!value || typeof value !== 'object') return false
  const filter = value as Record<string, unknown>
  return typeof filter.field === 'string'
    && /^[\w.$-]{1,120}$/.test(filter.field)
    && typeof filter.value === 'string'
    && PROSPECTION_FILTER_OPERATORS.has(String(filter.operator || 'contains'))
}

export function flattenProspectionRecord(
  value: unknown,
  prefix = '',
  output: Record<string, string> = {},
): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    if (prefix) output[prefix] = value == null ? '' : String(value)
    return output
  }

  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (child && typeof child === 'object' && !Array.isArray(child)) {
      flattenProspectionRecord(child, path, output)
    } else {
      output[path] = child == null ? '' : Array.isArray(child) ? child.join(', ') : String(child)
    }
  }
  return output
}

export function extractProspectionRecords(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
  if (!payload || typeof payload !== 'object') return []

  const object = payload as Record<string, unknown>
  for (const key of ['data', 'results', 'items', 'records', 'contacts', 'users', 'leads']) {
    const value = object[key]
    if (Array.isArray(value)) return extractProspectionRecords(value)
    if (value && typeof value === 'object') {
      const nested = extractProspectionRecords(value)
      if (nested.length) return nested
    }
  }
  return []
}

export function matchesProspectionFilter(
  actual: string,
  operator: ProspectionFilter['operator'],
  expected: string,
): boolean {
  const normalizedActual = actual.trim().toLocaleLowerCase()
  const normalizedExpected = expected.trim().toLocaleLowerCase()

  if (operator === 'contains') return normalizedActual.includes(normalizedExpected)
  if (operator === 'starts_with') return normalizedActual.startsWith(normalizedExpected)

  if (operator === 'gt' || operator === 'gte' || operator === 'lt' || operator === 'lte') {
    const actualNumber = Number(actual)
    const expectedNumber = Number(expected)
    if (!Number.isFinite(actualNumber) || !Number.isFinite(expectedNumber)) return false
    if (operator === 'gt') return actualNumber > expectedNumber
    if (operator === 'gte') return actualNumber >= expectedNumber
    if (operator === 'lt') return actualNumber < expectedNumber
    return actualNumber <= expectedNumber
  }

  return normalizedActual === normalizedExpected
}
