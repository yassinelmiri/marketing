import 'server-only'

import { Pool } from 'pg'

const globalForPg = globalThis as typeof globalThis & { marketingPgPool?: Pool }

function getPoolMax() {
  const configured = Number(process.env.PGPOOL_MAX ?? 10)
  if (!Number.isFinite(configured)) return 10
  return Math.min(30, Math.max(2, Math.floor(configured)))
}

function createPool() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString && !process.env.PGHOST) {
    throw new Error('Configuration PostgreSQL manquante: définissez DATABASE_URL ou PGHOST/PGDATABASE/PGUSER.')
  }

  return new Pool({
    ...(connectionString ? { connectionString } : {}),
    ...(process.env.PGHOST ? { host: process.env.PGHOST } : {}),
    ...(process.env.PGPORT ? { port: Number(process.env.PGPORT) } : {}),
    ...(process.env.PGDATABASE ? { database: process.env.PGDATABASE } : {}),
    ...(process.env.PGUSER ? { user: process.env.PGUSER } : {}),
    ...(process.env.PGPASSWORD ? { password: process.env.PGPASSWORD } : {}),
    max: getPoolMax(),
    min: 0,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: false,
    keepAlive: true,
    application_name: 'g-marketing-web',
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: true } : undefined,
  })
}

export const db = globalForPg.marketingPgPool ?? createPool()

if (process.env.NODE_ENV !== 'production') {
  globalForPg.marketingPgPool = db
}
