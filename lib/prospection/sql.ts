import { createRequire } from 'node:module'

export type SqlProvider = 'postgres' | 'supabase' | 'mysql' | 'mariadb' | 'sqlserver'
export type SqlConnection = {
  provider: SqlProvider
  host: string
  port: number
  database: string
  username: string
  password: string
  ssl: boolean
  schema: string
}

const require = createRequire(process.cwd() + '/package.json')

export function validateSqlConnection(value: unknown): SqlConnection {
  if (!value || typeof value !== 'object') throw new Error('Paramètres de connexion invalides.')
  const input = value as Record<string, unknown>
  const providers: SqlProvider[] = ['postgres', 'supabase', 'mysql', 'mariadb', 'sqlserver']
  if (!providers.includes(input.provider as SqlProvider)) throw new Error('Type de base de données non pris en charge.')
  const host = typeof input.host === 'string' ? input.host.trim() : ''
  const database = typeof input.database === 'string' ? input.database.trim() : ''
  const username = typeof input.username === 'string' ? input.username.trim() : ''
  const password = typeof input.password === 'string' ? input.password : ''
  const port = Number(input.port || (input.provider === 'sqlserver' ? 1433 : input.provider === 'mysql' || input.provider === 'mariadb' ? 3306 : 5432))
  if (!host || host.length > 255 || /[\s/\\]/.test(host)) throw new Error('Adresse du serveur invalide.')
  if (!database || database.length > 128 || !username || username.length > 128) throw new Error('Base de données et utilisateur sont obligatoires.')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Port invalide.')
  if (password.length > 4000) throw new Error('Mot de passe trop long.')
  return {
    provider: input.provider as SqlProvider, host, port, database, username, password,
    ssl: input.ssl === true,
    schema: typeof input.schema === 'string' && /^[\w$-]{1,63}$/.test(input.schema) ? input.schema : (input.provider === 'sqlserver' ? 'dbo' : input.provider === 'mysql' || input.provider === 'mariadb' ? database : 'public'),
  }
}

export async function withSqlConnection<T>(config: SqlConnection, callback: (connection: any) => Promise<T>): Promise<T> {
  if (config.provider === 'postgres' || config.provider === 'supabase') {
    const { Client } = require('pg')
    const client = new Client({
      host: config.host, port: config.port, database: config.database, user: config.username,
      password: config.password, ssl: config.ssl ? { rejectUnauthorized: true } : false,
      connectionTimeoutMillis: 10000, query_timeout: 15000,
    })
    await client.connect()
    try { return await callback({ query: (sql: string, params?: unknown[]) => client.query(sql, params) }) }
    finally { await client.end().catch(() => undefined) }
  }
  if (config.provider === 'mysql' || config.provider === 'mariadb') {
    const mysql = require('mysql2/promise')
    const connection = await mysql.createConnection({
      host: config.host, port: config.port, database: config.database, user: config.username,
      password: config.password, ssl: config.ssl ? { rejectUnauthorized: true } : undefined,
      connectTimeout: 10000, multipleStatements: false,
    })
    try { return await callback({ query: async (sql: string, params?: unknown[]) => {
      const translated = sql.replace(/\$(\d+)/g, '?')
      const [rows] = await connection.execute(translated, params || [])
      return { rows }
    } }) } finally { await connection.end().catch(() => undefined) }
  }
  const sql = require('mssql')
  const pool = await new sql.ConnectionPool({
    server: config.host, port: config.port, database: config.database, user: config.username, password: config.password,
    options: { encrypt: config.ssl, trustServerCertificate: false, enableArithAbort: true },
    connectionTimeout: 10000, requestTimeout: 15000, pool: { max: 2, min: 0, idleTimeoutMillis: 10000 },
  }).connect()
  try { return await callback({ query: async (statement: string, params?: unknown[]) => {
    const request = pool.request()
    ;(params || []).forEach((value, index) => request.input('p' + index, value))
    const translated = statement.replace(/\$(\d+)/g, (_match, n) => '@p' + (Number(n) - 1))
    const result = await request.query(translated)
    return { rows: result.recordset || [] }
  } }) } finally { await pool.close().catch(() => undefined) }
}

export async function testSqlConnection(config: SqlConnection) {
  return withSqlConnection(config, async (connection) => {
    const result = await connection.query('SELECT 1 AS connection_ok')
    return { success: true, serverCheck: Boolean(result.rows?.length) }
  })
}

export async function discoverSqlTables(config: SqlConnection) {
  return withSqlConnection(config, async (connection) => {
    let result
    if (config.provider === 'sqlserver') {
      result = await connection.query('SELECT TABLE_SCHEMA AS table_schema, TABLE_NAME AS table_name FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = \'BASE TABLE\' AND TABLE_SCHEMA = $1 ORDER BY TABLE_NAME', [config.schema])
    } else {
      result = await connection.query('SELECT table_schema, table_name FROM information_schema.tables WHERE table_type = \'BASE TABLE\' AND table_schema = $1 ORDER BY table_name', [config.schema])
    }
    return (result.rows || []).map((row: any) => ({ schema: row.table_schema, name: row.table_name }))
  })
}

export async function discoverSqlColumns(config: SqlConnection, table: string) {
  if (!/^[\w$-]{1,128}$/.test(table)) throw new Error('Nom de table invalide.')
  return withSqlConnection(config, async (connection) => {
    const sql = config.provider === 'sqlserver'
      ? 'SELECT COLUMN_NAME AS column_name, DATA_TYPE AS data_type FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = $1 AND TABLE_NAME = $2 ORDER BY ORDINAL_POSITION'
      : 'SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position'
    const result = await connection.query(sql, [config.schema, table])
    return (result.rows || []).map((row: any) => ({ name: row.column_name, type: row.data_type }))
  })
}
