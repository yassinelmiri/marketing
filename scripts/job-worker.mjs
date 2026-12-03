import pg from 'pg'

const { Pool } = pg
const pool = new Pool({
  ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {}),
  ...(process.env.PGHOST ? { host: process.env.PGHOST } : {}),
  ...(process.env.PGPORT ? { port: Number(process.env.PGPORT) } : {}),
  ...(process.env.PGDATABASE ? { database: process.env.PGDATABASE } : {}),
  ...(process.env.PGUSER ? { user: process.env.PGUSER } : {}),
  ...(process.env.PGPASSWORD ? { password: process.env.PGPASSWORD } : {}),
  max: Math.max(2, Number(process.env.JOB_WORKER_CONCURRENCY) || 3),
})
const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '')
const cronSecret = process.env.CRON_SECRET
const workerId = process.env.JOB_WORKER_ID || 'job-worker-' + process.pid
const pollMs = Math.max(1000, Number(process.env.JOB_WORKER_POLL_MS) || 3000)
const concurrency = Math.max(1, Number(process.env.JOB_WORKER_CONCURRENCY) || 3)

if (!appUrl || !cronSecret || (!process.env.DATABASE_URL && !process.env.PGHOST)) {
  console.error('[job-worker] Required: PostgreSQL configuration, APP_URL and CRON_SECRET')
  process.exit(1)
}

let stopping = false
const active = new Set()

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function claimJob() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query(
      `UPDATE background_jobs SET status='processing',locked_at=now(),locked_by=$1,
       started_at=COALESCE(started_at,now()),attempts=attempts+1,updated_at=now()
       WHERE id=(
         SELECT id FROM background_jobs
          WHERE status='queued' AND available_at<=now() AND attempts<max_attempts
          ORDER BY priority DESC,created_at ASC
          FOR UPDATE SKIP LOCKED LIMIT 1
       ) RETURNING *`,
      [workerId],
    )
    await client.query('COMMIT')
    return result.rows[0] || null
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function updateProgress(job, processed, total, logs = null) {
  await pool.query(
    `UPDATE background_jobs SET processed_items=$2,total_items=COALESCE($3,total_items),
     progress=CASE WHEN COALESCE($3,total_items)>0 THEN LEAST(99,FLOOR($2::numeric/COALESCE($3,total_items)*100))::int ELSE progress END,
     logs=CASE WHEN $4::jsonb IS NULL THEN logs ELSE logs || $4::jsonb END,updated_at=now()
     WHERE id=$1 AND status='processing'`,
    [job.id, processed, total, logs ? JSON.stringify(logs) : null],
  )
}

async function importContacts(job) {
  const payload = job.payload || {}
  const listId = Number(payload.liste_id)
  const userId = Number(payload.user_id || job.created_by)
  const rows = Array.isArray(payload.rows) ? payload.rows : []
  if (!Number.isSafeInteger(listId) || listId <= 0 || !rows.length) throw new Error('Données d’import invalides.')
  const list = await pool.query('SELECT id FROM listes WHERE id=$1', [listId])
  if (!list.rowCount) throw new Error('Liste introuvable.')

  let created = 0
  const errors = []
  for (let index = 0; index < rows.length; index++) {
    if (stopping) throw new Error('Arrêt du worker demandé.')
    const row = rows[index] || {}
    const value = (key) => String(row[key] ?? '').trim()
    const nom = value('nom') || value('Nom')
    const email = value('email') || value('Email')
    if (!nom && !email) {
      errors.push('Ligne ' + (index + 1) + ': nom ou e-mail obligatoire.')
      continue
    }
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const inserted = await client.query(
        `INSERT INTO contacts (nom,prenom,reseau_social,telephone,mobile,address,code_postal,ville,email,profile,commentaire,created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [
          nom || null, value('prenom') || null, value('raison_sociale') || value('reseau_social') || null,
          value('telephone') || null, value('mobile') || null, value('address') || null,
          value('code_postal') || null, value('ville') || null, email || null,
          value('profile') || null, value('commentaire') || null, userId || null,
        ],
      )
      await client.query('INSERT INTO liste_contacts (liste_id,contact_id) VALUES ($1,$2)', [listId, inserted.rows[0].id])
      await client.query('COMMIT')
      created++
    } catch (error) {
      await client.query('ROLLBACK')
      errors.push('Ligne ' + (index + 1) + ': ' + (error instanceof Error ? error.message.slice(0, 180) : 'échec'))
    } finally {
      client.release()
    }
    if ((index + 1) % 100 === 0 || index + 1 === rows.length) {
      await updateProgress(job, index + 1, rows.length, [{ at: new Date().toISOString(), message: 'Import: ' + created + ' contact(s) créé(s).' }])
    }
  }
  return { created, errors: errors.slice(0, 1000) }
}

async function runWhatsAppCampaign(job) {
  const campaignId = Number(job.payload?.campaign_id)
  if (!Number.isSafeInteger(campaignId) || campaignId <= 0) throw new Error('Identifiant de campagne WhatsApp invalide.')
  let processed = 0
  const started = Date.now()
  while (!stopping && Date.now() - started < 50 * 60 * 1000) {
    const status = await pool.query('SELECT status FROM background_jobs WHERE id=$1', [job.id])
    if (!status.rows[0] || status.rows[0].status === 'cancelled') return { cancelled: true, processed }
    const response = await fetch(appUrl + '/api/whatsapp/campaigns/worker', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + cronSecret, 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaign_id: campaignId }),
      signal: AbortSignal.timeout(65000),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error || 'Erreur du worker WhatsApp.')
    if (result.completed || result.paused) return { ...result, processed }
    if (result.processed) processed++
    await updateProgress(job, processed, Number(job.total_items || 0))
    if (result.busy || !result.processed) await wait(1200)
  }
  throw new Error('Délai maximal du job WhatsApp atteint; le job pourra être relancé.')
}

async function runEmailTick() {
  const response = await fetch(appUrl + '/api/cron/email-campaigns', {
    headers: { Authorization: 'Bearer ' + cronSecret, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(65000),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error || 'Erreur du worker e-mail.')
  return body
}

async function processJob(job) {
  let result
  if (job.job_type === 'contacts.import') result = await importContacts(job)
  else if (job.job_type === 'whatsapp.campaign.send') result = await runWhatsAppCampaign(job)
  else if (job.job_type === 'email.campaign.tick') result = await runEmailTick()
  else throw new Error('Type de job non pris en charge: ' + job.job_type)

  await pool.query(
    `UPDATE background_jobs SET status='completed',progress=100,
     processed_items=COALESCE(total_items,processed_items),result=$2::jsonb,error_message=NULL,
     finished_at=now(),locked_at=NULL,locked_by=NULL,updated_at=now()
     WHERE id=$1 AND status='processing'`,
    [job.id, JSON.stringify(result ?? {})],
  )
  console.log('[job-worker] completed', job.id, job.job_type)
}

async function workerLoop(slot) {
  while (!stopping) {
    try {
      const job = await claimJob()
      if (!job) {
        await wait(pollMs)
        continue
      }
      console.log('[job-worker] claimed', job.id, job.job_type, 'slot=' + slot)
      try {
        await processJob(job)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error('[job-worker] failed', job.id, message)
        await pool.query(
          `UPDATE background_jobs SET status=CASE WHEN attempts<max_attempts THEN 'queued' ELSE 'failed' END,
           error_message=$2,available_at=now()+interval '30 seconds',locked_at=NULL,locked_by=NULL,
           finished_at=CASE WHEN attempts>=max_attempts THEN now() ELSE NULL END,updated_at=now()
           WHERE id=$1 AND status='processing'`,
          [job.id, message.slice(0, 2000)],
        )
        if (job.module === 'whatsapp' && Number(job.payload?.campaign_id) > 0) {
          await pool.query("UPDATE whatsapp_campaigns SET status='paused',updated_at=now() WHERE id=$1", [Number(job.payload.campaign_id)])
        }
      }
    } catch (error) {
      console.error('[job-worker] loop error:', error)
      await wait(pollMs)
    }
  }
}

async function main() {
  console.log('[job-worker] PostgreSQL worker started', { workerId, concurrency, pollMs })
  await Promise.all(Array.from({ length: concurrency }, (_, index) => workerLoop(index + 1)))
}

function stop(signal) {
  if (stopping) return
  stopping = true
  console.log('[job-worker] received ' + signal + ', shutting down')
}
process.on('SIGINT', () => stop('SIGINT'))
process.on('SIGTERM', () => stop('SIGTERM'))

main().catch((error) => {
  console.error('[job-worker] fatal error:', error)
  process.exitCode = 1
}).finally(async () => {
  await pool.end()
})
