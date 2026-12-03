export type FieldFilter = {
  id: number
  field: string
  operator: string
  value: string
}

export type SearchResult = {
  records: Record<string, unknown>[]
  fields: string[]
  total: number | null
  totalPages: number | null
  page: number
  pageSize: number
  rawCount?: number
}

export const PROSPECTION_FILTER_OPERATORS = [
  { value: 'contains', label: 'Contient' },
  { value: 'eq', label: 'Égal à' },
  { value: 'starts_with', label: 'Commence par' },
  { value: 'gt', label: 'Supérieur à' },
  { value: 'gte', label: 'Supérieur ou égal' },
  { value: 'lt', label: 'Inférieur à' },
  { value: 'lte', label: 'Inférieur ou égal' },
] as const

export type ProspectionPaginationMode = 'page' | 'pageSize' | 'offset' | 'none'
export type ProspectionFilterMode = 'query' | 'filter' | 'filters' | 'none'
