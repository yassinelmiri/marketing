import pg from 'pg'
import { randomUUID } from 'node:crypto'

const { Pool } = pg
const pool = new Pool({
  ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {}),
  ...(process.env.PGHOST ? { host: process.env.PGHOST } : {}),
  ...(process.env.PGPORT ? { port: Number(process.env.PGPORT) } : {}),
  ...(process.env.PGDATABASE ? { database: process.env.PGDATABASE } : {}),
  ...(process.env.PGUSER ? { user: process.env.PGUSER } : {}),
  ...(process.env.PGPASSWORD ? { password: process.env.PGPASSWORD } : {}),
  max: 8,
  min: 0,
  connectionTimeoutMillis: 5000,
  application_name: 'g-marketing-db-concurrency-test',
})

const probeIds = Array.from({ length: 5 }, () => randomUUID())

async function claim(workerId) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query(
      `UPDATE background_jobs
          SET status='processing', locked_at=now(), locked_by=$1, attempts=attempts+1
        WHERE id=(
          SELECT id FROM background_jobs
           WHERE id=ANY($2::uuid[]) AND status='queued'
           ORDER BY created_at,id
           FOR UPDATE SKIP LOCKED LIMIT 1
        )
        RETURNING id`,
      [workerId, probeIds],
    )
    await client.query('COMMIT')
    return result.rows[0]?.id ?? null
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

try {
  const placeholders = probeIds.map((_, index) => {
    const offset = index * 5
    return `($${offset + 1}::uuid,'ci','ci.concurrency.probe','CI concurrency probe','queued')`
  }).join(',')
  await pool.query(
    `INSERT INTO background_jobs (id,module,job_type,title,status) VALUES ${placeholders}`,
    probeIds,
  )

  const claimed = await Promise.all(probeIds.map((_, index) => claim('ci-worker-' + (index + 1))))
  if (claimed.some((id) => !id) || new Set(claimed).size !== 5) {
    throw new Error('SKIP LOCKED concurrency check failed: five concurrent workers did not claim five distinct jobs.')
  }

  const indexes = await pool.query(
    `SELECT indexname FROM pg_indexes
      WHERE schemaname='public' AND indexname=ANY($1::text[])`,
    [[
      'contacts_created_id_desc_idx',
      'campagne_membres_user_campaign_idx',
      'campagne_listes_list_campaign_idx',
      'task_assignments_user_task_idx',
      'notifications_user_unread_created_idx',
      'email_unsubscribes_email_lower_idx',
      'email_campaigns_due_id_idx',
      'campagnes_updated_id_desc_idx',
      'campagnes_user_updated_idx',
      'commentaires_campaign_created_idx',
      'tasks_due_created_idx',
      'listes_created_id_desc_idx',
    ]],
  )
  if (indexes.rowCount !== 12) throw new Error('Expected 12 performance indexes; found ' + indexes.rowCount + '.')
  console.log('[db-test] Five concurrent workers claimed five distinct jobs; performance indexes verified.')
} finally {
  await pool.query('DELETE FROM background_jobs WHERE id=ANY($1::uuid[])', [probeIds]).catch(() => {})
  await pool.end()
}
