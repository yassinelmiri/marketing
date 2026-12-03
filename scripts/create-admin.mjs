import { randomBytes, scryptSync } from 'node:crypto'
import pg from 'pg'

const { Pool } = pg
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
const rootAdminEmail = (process.env.ROOT_ADMIN_EMAIL || '').trim().toLowerCase()
const password = process.env.ADMIN_PASSWORD ?? ''
const prenom = process.env.ADMIN_FIRST_NAME?.trim() ?? ''
const nom = process.env.ADMIN_LAST_NAME?.trim() ?? ''

if (!process.env.DATABASE_URL && !process.env.PGHOST) {
  throw new Error('Configurez DATABASE_URL ou PGHOST/PGDATABASE/PGUSER dans .env.local.')
}
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !prenom || !nom) {
  throw new Error('Définissez ADMIN_EMAIL, ADMIN_FIRST_NAME et ADMIN_LAST_NAME dans .env.local.')
}
if (!rootAdminEmail || rootAdminEmail !== email) {
  throw new Error('ROOT_ADMIN_EMAIL doit correspondre exactement à ADMIN_EMAIL pour protéger le premier Admin.')
}
if (password.length < 12 || password.length > 128) {
  throw new Error('ADMIN_PASSWORD doit contenir entre 12 et 128 caractères.')
}

const pool = new Pool({
  ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {}),
  ...(process.env.PGHOST ? { host: process.env.PGHOST } : {}),
  ...(process.env.PGPORT ? { port: Number(process.env.PGPORT) } : {}),
  ...(process.env.PGDATABASE ? { database: process.env.PGDATABASE } : {}),
  ...(process.env.PGUSER ? { user: process.env.PGUSER } : {}),
  ...(process.env.PGPASSWORD ? { password: process.env.PGPASSWORD } : {}),
})

const client = await pool.connect()
try {
  await client.query('BEGIN')
  const count = await client.query('SELECT count(*)::int AS total FROM user_profiles')
  if (count.rows[0].total !== 0) {
    throw new Error('Un compte existe déjà. La création initiale est verrouillée; utilisez la gestion des utilisateurs Admin.')
  }

  const role = await client.query("SELECT id FROM roles WHERE id = 1 AND nom = 'Admin'")
  if (!role.rowCount) throw new Error('Le rôle Admin est absent. Exécutez db/schema.sql avant ce script.')

  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(password, salt, 64).toString('hex')
  const passwordHash = `scrypt$${salt}$${derived}`

  await client.query(
    `INSERT INTO user_profiles (prenom, nom, email, password_hash, role_id, is_active)
     VALUES ($1, $2, $3, $4, 1, true)`,
    [prenom, nom, email, passwordHash],
  )
  await client.query('COMMIT')
  process.stdout.write('Premier compte Admin créé. Gardez ADMIN_PASSWORD secret et retirez-le de .env.local après utilisation.\n')
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await pool.end()
}
