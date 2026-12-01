import { createAdminClient } from '@/lib/supabase/admin'
import { withSqlConnection, validateSqlConnection } from '@/lib/prospection/sql'
type Filter = { field: string; operator: string; value: string }
function quoteIdentifier(value: string, provider: string) {
  if (!/^[\w$-]{1,128}$/.test(value)) throw new Error('Identifiant SQL invalide.')
  if (provider === 'mysql' || provider === 'mariadb') return String.fromCharCode(96) + value + String.fromCharCode(96)
  if (provider === 'sqlserver') return '[' + value.replace(/]/g, ']]') + ']'
  return '"' + value.replace(/"/g, '""') + '"'
}
export async function searchConfiguredSql(params: URLSearchParams, decryptSecret: (value: string) => string) {
  const admin = createAdminClient()
  const { data, error } = await admin.from('prospection_api_config').select('sql_provider,sql_host,sql_port,sql_database,sql_username,encrypted_sql_password,sql_ssl,sql_schema,sql_table,sql_mapping').eq('id', true).maybeSingle()
  if (error) {
    const code = (error as { code?: string }).code
    if (code === 'PGRST204' || code === 'PGRST205' || code === '42703') return null
    throw new Error('Configuration SQL inaccessible. Vérifiez la migration Prospection.')
  }
  if (!data || !data.sql_provider || data.sql_provider === 'rest') return null
  if (!data.sql_table || !data.encrypted_sql_password) throw new Error('Configurez la table et les identifiants SQL dans Paramètres.')
  const config = validateSqlConnection({ provider: data.sql_provider, host: data.sql_host, port: data.sql_port, database: data.sql_database, username: data.sql_username, password: decryptSecret(data.encrypted_sql_password), ssl: data.sql_ssl, schema: data.sql_schema })
  const provider = config.provider
  const schema = quoteIdentifier(config.schema, provider)
  const table = quoteIdentifier(String(data.sql_table), provider)
  const mapping = data.sql_mapping && typeof data.sql_mapping === 'object' ? data.sql_mapping as Record<string, string> : {}
  const page = Math.max(1, Math.min(10000, Number(params.get('page') || 1)))
  const pageSize = Math.max(1, Math.min(100, Number(params.get('pageSize') || 25)))
  const filters = JSON.parse(params.get('filters') || '[]') as Filter[]
  if (!Array.isArray(filters) || filters.length > 30 || filters.some(f => !f || typeof f.field !== 'string' || typeof f.value !== 'string')) throw new Error('Critères de recherche invalides.')
  return withSqlConnection(config, async connection => {
    const clauses: string[] = []
    const values: unknown[] = []
    for (const filter of filters) {
      if (!filter.value.trim()) continue
      const column = quoteIdentifier(mapping[filter.field] || filter.field, provider)
      const op = filter.operator || 'contains'
      if (!['eq','contains','starts_with','gt','gte','lt','lte'].includes(op)) continue
      const value = filter.value.trim().slice(0, 200)
      values.push(op === 'contains' ? '%' + value + '%' : op === 'starts_with' ? value + '%' : value)
      const p = '$' + values.length
      const textColumn = provider === 'mysql' || provider === 'mariadb' ? 'CAST(' + column + ' AS CHAR)' : provider === 'sqlserver' ? 'CAST(' + column + ' AS NVARCHAR(4000))' : 'CAST(' + column + ' AS TEXT)'
      const like = provider === 'postgres' || provider === 'supabase' ? textColumn + ' ILIKE ' + p : 'LOWER(' + textColumn + ') LIKE LOWER(' + p + ')'
      if (op === 'contains' || op === 'starts_with') clauses.push(like)
      else if (op === 'eq') clauses.push(column + ' = ' + p)
      else clauses.push(column + ' ' + ({gt:'>',gte:'>=',lt:'<',lte:'<='} as Record<string,string>)[op] + ' ' + p)
    }
    const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : ''
    const offset = (page - 1) * pageSize
    const pageValues = [...values]
    let query = 'SELECT * FROM ' + schema + '.' + table + where
    if (provider === 'sqlserver') {
      query += ' ORDER BY (SELECT NULL) OFFSET ' + (pageValues.length + 1) + ' ROWS FETCH NEXT ' + (pageValues.length + 2) + ' ROWS ONLY'
      pageValues.push(offset, pageSize)
    } else {
      query += ' LIMIT $' + (pageValues.length + 1) + ' OFFSET $' + (pageValues.length + 2)
      pageValues.push(pageSize, offset)
    }
    const results = await Promise.all([connection.query(query, pageValues), connection.query('SELECT COUNT(*) AS total FROM ' + schema + '.' + table + where, values)])
    const rawRecords = results[0].rows || []
    const aliases: Record<string, string> = { name: 'name', firstName: 'first_name', lastName: 'last_name', email: 'email', phone: 'phone', city: 'city', postalCode: 'postal_code', address: 'address', country: 'country' }
    const records = rawRecords.map((row: Record<string, unknown>) => {
      const normalized = { ...row }
      for (const [key, fallback] of Object.entries(aliases)) {
        const column = mapping[key] || fallback
        if (row[column] !== undefined && row[column] !== null) normalized[key] = row[column]
      }
      return normalized
    })
    const fields = Array.from(new Set(records.flatMap((row: Record<string, unknown>) => Object.keys(row)))).slice(0,150)
    const total = Number(results[1].rows?.[0]?.total || 0)
    return { records, rawCount: records.length, rawFirstId: records[0] ? String(records[0].id ?? records[0].email ?? JSON.stringify(records[0])) : '', fields, page, pageSize, total, totalPages: Math.ceil(total/pageSize), sample: records[0] || {}, paginationNote: null }
  })
}
