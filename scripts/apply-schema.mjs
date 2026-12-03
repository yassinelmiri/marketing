import fs from 'node:fs/promises'
import pg from 'pg'

const { Pool } = pg
if (!process.env.DATABASE_URL && !process.env.PGHOST) {
  throw new Error('Configurez DATABASE_URL ou PGHOST/PGDATABASE/PGUSER dans .env.local.')
}
const sql = await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')
const pool = new Pool({
  ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {}),
  ...(process.env.PGHOST ? { host: process.env.PGHOST } : {}),
  ...(process.env.PGPORT ? { port: Number(process.env.PGPORT) } : {}),
  ...(process.env.PGDATABASE ? { database: process.env.PGDATABASE } : {}),
  ...(process.env.PGUSER ? { user: process.env.PGUSER } : {}),
  ...(process.env.PGPASSWORD ? { password: process.env.PGPASSWORD } : {}),
})
try {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(sql)
    await client.query('COMMIT')
    process.stdout.write('Schéma PostgreSQL local créé avec succès.\n')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
} finally {
  await pool.end()
}
