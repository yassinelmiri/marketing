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

// Historical campaign/consent migrations are optional on fresh installs.
// The current SMS feature intentionally retains only device pairing/presence.
const legacySmsPrerequisites = {
  '20261204100000_sms_individual_history_dashboard.sql': [
    'sms_campaigns',
    'sms_campaign_recipients',
    'sms_message_events',
  ],
  '20261204120000_sms_phone_level_consent.sql': [
    'sms_campaign_recipients',
    'user_profiles',
  ],
  '20261204133000_sms_permissions_opt_out.sql': [
    'sms_phone_consents',
    'sms_contact_consents',
    'sms_suppressions',
    'contacts',
  ],
}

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
          // This legacy migration was applied before its SQL was made safe for
          // installations where social_daily_reports has already been removed.
          // It is already recorded as applied, so never execute it again.
          const knownLegacyChecksumDrift = new Set([
            '20261206200000_social_media_report_metrics.sql',
            '20261210180000_social_media_ads_manager.sql',
          ])
          if (knownLegacyChecksumDrift.has(name)) {
            process.stdout.write(`Migration historique déjà appliquée (checksum ancien conservé): ${name}\n`)
            continue
          }
          throw new Error(`Migration déjà appliquée mais son contenu a changé: ${name}`)
        }
        continue
      }

      const prerequisites = legacySmsPrerequisites[name]
      if (prerequisites) {
        const available = await client.query(
          `SELECT count(*)::int AS count
             FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name = ANY($1::text[])`,
          [prerequisites],
        )
        if (Number(available.rows[0]?.count ?? 0) !== prerequisites.length) {
          await client.query('BEGIN')
          try {
            await client.query(
              'INSERT INTO public.schema_migrations (name, checksum) VALUES ($1, $2)',
              [name, checksum],
            )
            await client.query('COMMIT')
            process.stdout.write(`Migration historique ignorée (tables SMS retirées): ${name}\n`)
          } catch (error) {
            await client.query('ROLLBACK')
            throw error
          }
          continue
        }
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
