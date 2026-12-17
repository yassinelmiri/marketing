import pg from 'pg'

const { Pool } = pg

// PM2 and dotenv files can carry whitespace/CRLF into connection settings.
// Normalize values once so pg receives clean credentials and socket paths.
const envValue = (key) => {
  const value = process.env[key]
  return typeof value === 'string' ? value.replace(/\\r/g, '').trim() : ''
}
const concurrency = Math.min(4, Math.max(1, Number(process.env.JOB_WORKER_CONCURRENCY) || 3))
const databaseUrl = envValue('DATABASE_URL')
const pgHost = envValue('PGHOST')
const pgPort = envValue('PGPORT')
const pgDatabase = envValue('PGDATABASE')
const pgUser = envValue('PGUSER')
const pgPassword = envValue('PGPASSWORD')

const pool = new Pool({
  ...(databaseUrl ? { connectionString: databaseUrl } : {}),
  ...(pgHost ? { host: pgHost } : {}),
  ...(pgPort ? { port: Number(pgPort) } : {}),
  ...(pgDatabase ? { database: pgDatabase } : {}),
  ...(pgUser ? { user: pgUser } : {}),
  ...(pgPassword ? { password: pgPassword } : {}),
  max: Math.min(8, concurrency + 2),
  min: 0,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  keepAlive: true,
  application_name: 'g-marketing-job-worker',
})
const configuredPort = Number(envValue('PORT'))
const localAppUrl = Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65535
  ? `http://127.0.0.1:${configuredPort}`
  : ''
// Workers run beside the Next.js process on this deployment. Prefer the internal
// loopback URL to avoid depending on the public reverse-proxy/TLS endpoint.
// WORKER_APP_URL can explicitly override this when the worker runs elsewhere.
const appUrl = (
  envValue('WORKER_APP_URL') ||
  localAppUrl ||
  envValue('APP_URL') ||
  envValue('NEXT_PUBLIC_APP_URL') ||
  ''
).replace(/\/+$/, '')
const cronSecret = envValue('CRON_SECRET')
const workerId = process.env.JOB_WORKER_ID || 'job-worker-' + process.pid
const pollMs = Math.max(1000, Number(process.env.JOB_WORKER_POLL_MS) || 3000)

if (!appUrl || !cronSecret || (!databaseUrl && !pgHost)) {
  console.error('[job-worker] Required: PostgreSQL configuration, WORKER_APP_URL or APP_URL/PORT, and CRON_SECRET')
  process.exit(1)
}

let stopping = false
const active = new Set()

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function claimJob() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      `UPDATE background_jobs
          SET status=CASE WHEN attempts<max_attempts THEN 'queued' ELSE 'failed' END,
              locked_at=NULL,locked_by=NULL,
              finished_at=CASE WHEN attempts<max_attempts THEN NULL ELSE now() END,
              available_at=CASE WHEN attempts<max_attempts THEN now() ELSE available_at END,
              error_message=COALESCE(error_message,'Worker lease expired.'),updated_at=now()
        WHERE status='processing' AND locked_at < now()-interval '15 minutes'`,
    )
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

async function updateProgress(job, processed, total, logs = null, progressOverride = null) {
  await pool.query(
    `UPDATE background_jobs SET processed_items=$2::integer,total_items=COALESCE($3::integer,total_items),
     progress=CASE
       WHEN $5::integer IS NOT NULL THEN GREATEST(progress, LEAST(99,$5::integer))
       WHEN COALESCE($3::integer,total_items)>0 THEN LEAST(99,FLOOR(($2::integer)::numeric/COALESCE($3::integer,total_items)*100))::int
       ELSE progress
     END,
     logs=CASE WHEN $4::jsonb IS NULL THEN logs ELSE logs || $4::jsonb END,locked_at=now(),updated_at=now()
     WHERE id=$1 AND status='processing'`,
    [job.id, processed, total, logs ? JSON.stringify(logs) : null, progressOverride],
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
  let processed = 0
  const errors = []

  // Reuse one PostgreSQL connection and one transaction per 100-row chunk.
  // Savepoints preserve row-level validation/database errors without opening
  // a new connection and transaction for every imported contact.
  for (let offset = 0; offset < rows.length; offset += 100) {
    if (stopping) throw new Error('Arrêt du worker demandé.')
    const current = await pool.query('SELECT status FROM background_jobs WHERE id=$1', [job.id])
    if (current.rows[0]?.status !== 'processing') {
      return { cancelled: true, created, processed, errors: errors.slice(0, 1000) }
    }

    const client = await pool.connect()
    let chunkCreated = 0
    try {
      await client.query('BEGIN')
      const chunk = rows.slice(offset, offset + 100)
      for (let index = 0; index < chunk.length; index++) {
        if (stopping) throw new Error('Arrêt du worker demandé.')
        const row = chunk[index] || {}
        const rowNumber = offset + index + 1
        const value = (key) => String(row[key] ?? '').trim()
        const nom = value('nom') || value('Nom')
        const email = value('email') || value('Email')

        if (!nom && !email) {
          errors.push('Ligne ' + rowNumber + ': nom ou e-mail obligatoire.')
          processed++
          continue
        }

        await client.query('SAVEPOINT import_contact_row')
        try {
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
          await client.query('RELEASE SAVEPOINT import_contact_row')
          created++
          chunkCreated++
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT import_contact_row')
          await client.query('RELEASE SAVEPOINT import_contact_row')
          errors.push('Ligne ' + rowNumber + ': ' + (error instanceof Error ? error.message.slice(0, 180) : 'échec'))
        }
        processed++
      }
      await client.query('COMMIT')
      if (processed % 100 === 0 || offset + chunk.length === rows.length) {
        await updateProgress(job, processed, rows.length, [{
          at: new Date().toISOString(),
          message: 'Import: ' + created + ' contact(s) créé(s).',
        }])
      }
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
    // Keep the local counter explicit for easier diagnostics when chunk sizes change.
    if (chunkCreated > 0) console.log('[job-worker] contacts imported', { jobId: job.id, chunkCreated, created })
  }

  return { created, processed, errors: errors.slice(0, 1000) }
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

async function runProspectionSearch(job) {
  const filters = Array.isArray(job.payload?.filters) ? job.payload.filters : []
  const pagination = ['page', 'pageSize', 'offset', 'none'].includes(job.payload?.paginationMode) ? job.payload.paginationMode : 'page'
  const filterMode = ['query', 'filter', 'filters', 'none'].includes(job.payload?.filterMode) ? job.payload.filterMode : 'query'
  const records = []
  let total = null
  let totalPages = null
  const pageSize = 100
  const maxPages = Math.max(1, Math.min(500, Number(job.payload?.max_pages) || 500))
  const maxRecords = Math.max(1, Math.min(50000, Number(job.payload?.max_records) || 50000))
  // Keep upstream traffic bounded; increase only after measuring the API's rate limits.
  const pageConcurrency = pagination === 'none' ? 1 : Math.max(1, Math.min(8, Number(process.env.PROSPECTION_PAGE_CONCURRENCY) || 4))

  async function fetchPage(page, requestedSize) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(requestedSize),
      pagination,
      filterMode,
      filters: JSON.stringify(filters),
    })
    let response
    try {
      response = await fetch(appUrl + '/api/prospection?' + params.toString(), {
        headers: { 'x-cron-secret': cronSecret, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(65000),
      })
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : null
      const code = cause && 'code' in cause ? String(cause.code) : ''
      const detail = [code, cause?.message || (error instanceof Error ? error.message : String(error))]
        .filter(Boolean)
        .join(': ')
      throw new Error('Connexion à l’API Prospection impossible (' + appUrl + '): ' + detail)
    }
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || 'Recherche Prospection impossible.')
    return {
      records: Array.isArray(data.records) ? data.records : [],
      rawCount: Number.isFinite(Number(data.rawCount)) ? Number(data.rawCount) : (Array.isArray(data.records) ? data.records.length : 0),
      paginationSupported: data.paginationSupported !== false,
      total: Number.isFinite(Number(data.total)) && Number(data.total) > 0 ? Number(data.total) : null,
      totalPages: Number.isFinite(Number(data.totalPages)) && Number(data.totalPages) > 0 ? Number(data.totalPages) : null,
    }
  }

  let nextPage = 1
  while (nextPage <= maxPages && records.length < maxRecords) {
    if (stopping) throw new Error('Arrêt du worker demandé.')
    const current = await pool.query('SELECT status FROM background_jobs WHERE id=$1', [job.id])
    if (current.rows[0]?.status !== 'processing') return { cancelled: true, records, total, rawCount: records.length }

    // Fetch a small batch concurrently, while preserving page order in the final result.
    const batch = Array.from({ length: Math.min(pageConcurrency, maxPages - nextPage + 1) }, (_, index) => {
      const page = nextPage + index
      const requestedSize = Math.min(pageSize, maxRecords - records.length - index * pageSize)
      return { page, requestedSize }
    }).filter(item => item.requestedSize > 0)

    const pages = await Promise.all(batch.map(item => fetchPage(item.page, item.requestedSize)))
    let stopAfterBatch = false
    for (let index = 0; index < pages.length; index++) {
      const pageResult = pages[index]
      records.push(...pageResult.records.slice(0, maxRecords - records.length))
      if (pageResult.total !== null) total = pageResult.total
      if (pageResult.totalPages !== null) totalPages = pageResult.totalPages
      // Stop only when the upstream page itself is short. Local filters can reduce records.
      const knownTotalPages = pageResult.totalPages
        ?? (pageResult.total !== null ? Math.ceil(pageResult.total / pageSize) : null)
      const isLastKnownPage = knownTotalPages !== null && batch[index].page >= knownTotalPages
      if (pageResult.rawCount === 0
        || (pageResult.rawCount < batch[index].requestedSize && isLastKnownPage)
        || (pagination === 'none' && !pageResult.paginationSupported)) {
        stopAfterBatch = true
      }
    }

    nextPage += pages.length
    // When the upstream API omits its total count, a fixed 50,000-record
    // denominator makes early progress round down to 0% for a long time.
    // Estimate progress from pages processed instead, while keeping it below
    // 100% until the worker has completed and persisted the final result.
    const estimatedProgress = total !== null
      ? Math.floor((records.length / Math.max(1, total)) * 100)
      : Math.min(95, Math.max(1, Math.round(100 * (1 - Math.exp(-nextPage / 80)))))
    await updateProgress(job, records.length, total || maxRecords, null, estimatedProgress)
    if (stopAfterBatch || (totalPages !== null && nextPage > totalPages)) break
  }

  const fields = [...new Set(records.flatMap((record) => Object.keys(record || {})))].slice(0, 150)
  return { records, fields, total, rawCount: records.length, truncated: Boolean(total && total > records.length) }
}

async function importProspectionList(job) {
  const payload = job.payload || {}
  const rows = Array.isArray(payload.rows) ? payload.rows : []
  if (!rows.length) throw new Error('Aucun contact à importer.')
  const client = await pool.connect()
  let listId
  let created = 0
  const createdIds = []
  try {
    await client.query('BEGIN')
    const list = await client.query(
      'INSERT INTO listes (nom,description,cible,note,ajoute_par_nom,created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [String(payload.name || 'Prospection').slice(0, 200), String(payload.description || '').slice(0, 500), String(payload.target || '').slice(0, 240), String(payload.note || '').slice(0, 1000), String(payload.author || '').slice(0, 160), Number(payload.created_by || job.created_by) || null],
    )
    listId = Number(list.rows[0].id)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  for (let offset = 0; offset < rows.length; offset += 100) {
    const current = await pool.query('SELECT status FROM background_jobs WHERE id=$1',[job.id])
    if (current.rows[0]?.status !== 'processing') {
      if (createdIds.length) await pool.query('DELETE FROM contacts WHERE id=ANY($1::bigint[])',[createdIds])
      await pool.query('DELETE FROM listes WHERE id=$1',[listId])
      return { cancelled: true, liste_id: listId, created: 0 }
    }
    const chunk = rows.slice(offset, offset + 100)
    const transaction = await pool.connect()
    try {
      await transaction.query('BEGIN')
      for (const row of chunk) {
        const inserted = await transaction.query(
          `INSERT INTO contacts (nom,prenom,email,telephone,mobile,ville,code_postal,address,pays,age,commentaire,created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
          [row.nom || 'Contact', row.prenom || null, row.email || null, row.telephone || null, row.mobile || null,
           row.ville || null, row.code_postal || null, row.address || null, row.pays || null,
           Number.isInteger(row.age) ? row.age : null, row.commentaire || null, Number(payload.created_by || job.created_by) || null],
        )
        await transaction.query('INSERT INTO liste_contacts (liste_id,contact_id) VALUES ($1,$2)', [listId, inserted.rows[0].id])
        createdIds.push(Number(inserted.rows[0].id))
        created++
      }
      await transaction.query('COMMIT')
    } catch (error) {
      await transaction.query('ROLLBACK')
      throw error
    } finally {
      transaction.release()
    }
    await updateProgress(job, created, rows.length)
  }
  return { liste_id: listId, created }
}

async function runEmailTick() {
  // The cron endpoint exposes GET (same contract as scripts/email-worker.mjs).
  const response = await fetch(appUrl + '/api/cron/email-campaigns', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + cronSecret, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(65000),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error || 'Erreur du worker e-mail.')
  return body
}

async function runSocialPublishTick() {
  const response = await fetch(appUrl + '/api/social/posts/worker', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + cronSecret, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(55000),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Erreur du worker Social Media.')
  if (result.processed) {
    console.log('[job-worker] social publication tick', {
      postId: result.postId || result.post?.id,
      published: Boolean(result.published),
      persisted: result.persisted !== false,
      error: result.error || null,
    })
  }
  return result
}

// A PostgreSQL session-level advisory lock guarantees that only one
// Social Media scheduler runs across all PM2 worker processes on this database.
const SOCIAL_SCHEDULER_LOCK_NAMESPACE = 741205
const SOCIAL_SCHEDULER_LOCK_ID = 1

async function socialSchedulerLoop() {
  console.log('[job-worker] Social Media scheduler waiting for its database lock')

  while (!stopping) {
    let lockClient
    let ownsLock = false
    try {
      lockClient = await pool.connect()
      const lockResult = await lockClient.query(
        'SELECT pg_try_advisory_lock($1, $2) AS locked',
        [SOCIAL_SCHEDULER_LOCK_NAMESPACE, SOCIAL_SCHEDULER_LOCK_ID],
      )
      ownsLock = lockResult.rows[0]?.locked === true

      if (!ownsLock) {
        lockClient.release()
        lockClient = undefined
        console.log('[job-worker] Social Media scheduler is active in another process; this instance will retry.')
        await wait(15000)
        continue
      }

      console.log('[job-worker] Social Media scheduler lock acquired')
      while (!stopping && ownsLock) {
        // Keep the lock-owning PostgreSQL session healthy. If it disconnects,
        // PostgreSQL releases the lock and this process must reacquire it.
        await lockClient.query('SELECT 1')
        try {
          await runSocialPublishTick()
        } catch (error) {
          console.error('[job-worker] social publish tick failed:', error)
        }
        // One tick handles at most one post. This loop remains independent from
        // queue workers so long-running imports/campaigns cannot starve publishing.
        await wait(5000)
      }
    } catch (error) {
      console.error('[job-worker] Social Media scheduler lock error:', error)
      await wait(5000)
    } finally {
      if (lockClient) {
        if (ownsLock) {
          try {
            await lockClient.query(
              'SELECT pg_advisory_unlock($1, $2)',
              [SOCIAL_SCHEDULER_LOCK_NAMESPACE, SOCIAL_SCHEDULER_LOCK_ID],
            )
          } catch {
            // A disconnected PostgreSQL session releases its advisory lock.
          }
        }
        lockClient.release()
      }
    }
  }
}

async function processJob(job) {
  let result
  if (job.job_type === 'contacts.import') result = await importContacts(job)
  else if (job.job_type === 'whatsapp.campaign.send') result = await runWhatsAppCampaign(job)
  else if (job.job_type === 'email.campaign.tick') result = await runEmailTick()
  else if (job.job_type === 'prospection.search') result = await runProspectionSearch(job)
  else if (job.job_type === 'prospection.list.import') result = await importProspectionList(job)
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
  console.log('[job-worker] PostgreSQL worker started', {
    workerId,
    concurrency,
    pollMs,
    appUrl,
    port: process.env.PORT || null,
    workerAppUrlConfigured: Boolean(process.env.WORKER_APP_URL),
  })
  await Promise.all([
    ...Array.from({ length: concurrency }, (_, index) => workerLoop(index + 1)),
    socialSchedulerLoop(),
  ])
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
