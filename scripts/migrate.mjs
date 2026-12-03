import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import pg from 'pg'

const { Pool } = pg
if (!process.env.DATABASE_URL && !process.env.PGHOST) {
  throw new Error('Configurez DATABASE_URL ou PGHOST/PGDATABASE/PGUSER dans .env.local.')
}

const pool = new Pool({
  ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {}),
  ...(process.env.PGHOST ? { host: process.env.PGHOST } : {}),
  ...(process.env.PGPORT ? { port: Number(process.env.PGPORT) } : {}),
  ...(process.env.PGDATABASE ? { database: process.env.PGDATABASE } : {}),
  ...(process.env.PGUSER ? { user: process.env.PGUSER } : {}),
  ...(process.env.PGPASSWORD ? { password: process.env.PGPASSWORD } : {}),
  max: 1,
  connectionTimeoutMillis: 5000,
})

const migrationsDirectory = new URL('../db/migrations/', import.meta.url)
const lockId = 73190420261203

try {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock($1)', [lockId])
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `)

    const files = (await fs.readdir(migrationsDirectory))
      .filter((name) => name.endsWith('.sql'))
      .sort()

    for (const name of files) {
      const sql = await fs.readFile(new URL(name, migrationsDirectory), 'utf8')
      const checksum = createHash('sha256').update(sql).digest('hex')
      const applied = await client.query(
        'SELECT checksum FROM public.schema_migrations WHERE name = $1',
        [name],
      )

      if (applied.rowCount) {
        if (applied.rows[0].checksum !== checksum) {
          throw new Error(`Migration déjà appliquée mais son contenu a changé: ${name}`)
        }
        continue
      }

      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query(
          'INSERT INTO public.schema_migrations (name, checksum) VALUES ($1, $2)',
          [name, checksum],
        )
        await client.query('COMMIT')
        process.stdout.write(`Migration appliquée: ${name}\n`)
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      }
    }

    process.stdout.write('Migrations PostgreSQL terminées.\n')
  } finally {
    try { await client.query('SELECT pg_advisory_unlock($1)', [lockId]) } catch {}
    client.release()
  }
} finally {
  await pool.end()
}
