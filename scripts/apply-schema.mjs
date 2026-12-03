import fs from 'node:fs/promises'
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

try {
  const client = await pool.connect()
  try {
    const existing = await client.query(
      "SELECT to_regclass('public.roles') AS roles_table"
    )
    if (existing.rows[0]?.roles_table) {
      throw new Error(
        'La base contient déjà les tables de G-Marketing. Pour appliquer uniquement les migrations sûres, utilisez: npm run db:migrate. db:setup est réservé à une base vide.'
      )
    }

    const sql = await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')
    await client.query('BEGIN')
    try {
      await client.query(sql)
      await client.query('COMMIT')
      process.stdout.write('Schéma PostgreSQL initial créé avec succès.\n')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  } finally {
    client.release()
  }
} finally {
  await pool.end()
}
