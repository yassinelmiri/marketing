import {
  extractProspectionRecords,
  flattenProspectionRecord,
  isProspectionFilter,
  matchesProspectionFilter,
  type ProspectionFilter,
} from '@/lib/prospection/records'

export type ProspectionApiConfig = {
  base_url: string
  auth_type: 'none' | 'bearer' | 'api_key'
  auth_header: string
  encrypted_secret: string | null
}

type SearchRestApiOptions = {
  config: ProspectionApiConfig
  params: URLSearchParams
  decryptSecret: (value: string) => string
}

async function fetchWithRetry(input: URL | string, init: RequestInit, attempts = 3): Promise<Response> {
  let lastError: unknown

  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(input, { ...init, signal: AbortSignal.timeout(20000) })
      const retryable = response.status === 408 || response.status === 425 || response.status === 429
        || [500, 502, 503, 504].includes(response.status)

      if (!retryable || attempt === attempts - 1) return response

      const retryAfter = Number(response.headers.get('retry-after') || 0)
      const waitMs = retryAfter > 0 ? Math.min(10000, retryAfter * 1000) : 500 * (2 ** attempt)
      await new Promise(resolve => setTimeout(resolve, waitMs))
    } catch (error) {
      lastError = error
      if (attempt === attempts - 1) {
        const cause = error instanceof Error && error.cause instanceof Error ? error.cause : null
        const code = cause && 'code' in cause ? String(cause.code) : ''
        let host = 'hôte inconnu'
        try {
          host = input instanceof URL ? input.hostname : new URL(String(input)).hostname
        } catch {
          // Do not expose a malformed or credential-bearing URL in diagnostics.
        }
        const reason = [code, cause?.message || (error instanceof Error ? error.message : String(error))]
          .filter(Boolean)
          .join(': ')
        throw new Error('Connexion à l’API Prospection externe impossible (' + host + '): ' + reason)
      }
      await new Promise(resolve => setTimeout(resolve, 500 * (2 ** attempt)))
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Connexion externe indisponible après plusieurs tentatives.')
}

function buildApiHeaders(config: ProspectionApiConfig, decryptSecret: (value: string) => string) {
  const headers = new Headers({ Accept: 'application/json' })

  if (config.encrypted_secret) {
    const secret = decryptSecret(config.encrypted_secret)
    if (config.auth_type === 'bearer') headers.set('Authorization', `Bearer ${secret}`)
    if (config.auth_type === 'api_key') headers.set(config.auth_header || 'x-api-key', secret)
  }

  return headers
}

function readPositiveNumber(value: unknown): number | null {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

export async function searchRestApi({ config, params, decryptSecret }: SearchRestApiOptions) {
  const endpoint = new URL(config.base_url)
  if (endpoint.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(endpoint.hostname)) {
    throw new Error('L’API doit utiliser HTTPS.')
  }

  const page = Math.max(1, Math.min(10000, Number(params.get('page') || 1)))
  const pageSize = Math.max(1, Math.min(100, Number(params.get('pageSize') || 25)))
  const paginationMode = ['page', 'pageSize', 'offset', 'none'].includes(params.get('pagination') || '')
    ? params.get('pagination')!
    : 'page'
  const filterMode = ['query', 'filter', 'filters', 'none'].includes(params.get('filterMode') || '')
    ? params.get('filterMode')!
    : 'query'

  let filters: ProspectionFilter[]
  try {
    const parsed = JSON.parse(params.get('filters') || '[]')
    if (!Array.isArray(parsed) || parsed.length > 30 || parsed.some(filter => !isProspectionFilter(filter))) {
      throw new Error('Critères de recherche invalides.')
    }
    filters = parsed.map(filter => ({ ...filter, operator: filter.operator || 'contains' }))
  } catch (error) {
    throw error instanceof Error ? error : new Error('Critères de recherche invalides.')
  }

  // Only equality filters are sent upstream. Other operators are evaluated locally.
  for (const filter of filters) {
    if (!filter.value.trim() || filter.operator !== 'eq' || filterMode === 'none') continue
    const key = filterMode === 'filter'
      ? `filter[${filter.field}]`
      : filterMode === 'filters'
        ? `filters[${filter.field}]`
        : filter.field
    endpoint.searchParams.set(key, filter.value.trim().slice(0, 200))
  }

  if (paginationMode === 'page') {
    endpoint.searchParams.set('page', String(page))
    endpoint.searchParams.set('per_page', String(pageSize))
  } else if (paginationMode === 'pageSize') {
    endpoint.searchParams.set('page', String(page))
    endpoint.searchParams.set('pageSize', String(pageSize))
  } else if (paginationMode === 'offset') {
    endpoint.searchParams.set('limit', String(pageSize))
    endpoint.searchParams.set('offset', String((page - 1) * pageSize))
  }

  const headers = buildApiHeaders(config, decryptSecret)
  let upstream = await fetchWithRetry(endpoint, { headers, cache: 'no-store' })
  let payload: any = await upstream.json().catch(() => null)

  if (!upstream.ok && filters.some(filter => filter.operator === 'eq') && [400, 422].includes(upstream.status)) {
    const fallback = new URL(endpoint)
    for (const filter of filters) {
      fallback.searchParams.delete(filter.field)
      fallback.searchParams.delete(`filter[${filter.field}]`)
      fallback.searchParams.delete(`filters[${filter.field}]`)
    }
    upstream = await fetchWithRetry(fallback, { headers, cache: 'no-store' })
    payload = await upstream.json().catch(() => null)
  }

  if (!upstream.ok) {
    const message = upstream.status === 401
      ? 'Authentification refusée par l’API. Vérifiez le token.'
      : `L’API externe a répondu ${upstream.status}.`
    const error = new Error(message)
    Object.assign(error, { status: 502, details: payload })
    throw error
  }

  const rawRecords = extractProspectionRecords(payload).slice(0, 5000)
  const filteredRecords = rawRecords
    .map(record => ({ record, fields: flattenProspectionRecord(record) }))
    .filter(({ fields }) => filters.every(filter =>
      !filter.value.trim() || matchesProspectionFilter(
        String(fields[filter.field] ?? ''),
        filter.operator,
        filter.value,
      ),
    ))

  const records = filteredRecords.map(({ record }) => record)
  const fields = Array.from(new Set(filteredRecords.flatMap(({ fields: recordFields }) => Object.keys(recordFields)))).slice(0, 150)
  const first = filteredRecords[0]?.fields ?? {}
  const total = readPositiveNumber(upstream.headers.get('x-pagination-total') || payload?.meta?.total || payload?.total)
  const totalPages = readPositiveNumber(upstream.headers.get('x-pagination-pages') || payload?.meta?.last_page || payload?.totalPages)

  return {
    records,
    rawCount: rawRecords.length,
    rawFirstId: rawRecords[0] ? String(rawRecords[0].id ?? rawRecords[0].email ?? JSON.stringify(rawRecords[0])) : '',
    fields,
    page,
    pageSize,
    total,
    totalPages,
    paginationSupported: paginationMode !== 'none',
    source: 'rest',
    sample: first,
    paginationNote: totalPages ? null : 'Pagination fournie par défaut à l’API si elle la prend en charge.',
  }
}

