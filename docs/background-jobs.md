# Background jobs architecture

## Queue persistence
Supabase `background_jobs` is the durable queue. Each record stores module/type, title, payload, priority, progress, attempt counters, timestamps, worker lease, error, result, and bounded logs. The migration includes an atomic `claim_background_job` RPC using `FOR UPDATE SKIP LOCKED`.

## API and UI
- `GET /api/jobs`: admin-only list and optional status/module filters.
- `PATCH /api/jobs`: admin-only cancel queued/running jobs or retry failed jobs within their retry budget.
- `POST /api/jobs`: admin endpoint to enqueue the supported `email.campaign.tick` job.
- Workspace admin navigation includes “Tâches en arrière-plan”, which refreshes every 7 seconds and displays status, progress, logs, cancellation, and retry.

## Worker
Run on a persistent Node.js host with environment variables:
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL` (or `NEXT_PUBLIC_APP_URL`), and `CRON_SECRET`.
Start with `npm run worker:jobs`. `APP_URL` must resolve to the persistent Node.js app host for WhatsApp; a Vercel serverless endpoint cannot keep the WhatsApp Web/Puppeteer session alive. It loads `.env` and `.env.local` for local runs (existing process environment variables take precedence), claims jobs via the RPC, and supports `email.campaign.tick`, `whatsapp.campaign.send`, and `prospection.list.save`. Email ticks call the existing authenticated campaign processor and are queued periodically. WhatsApp bulk sends are enqueued by the campaign API, require campaign consent confirmation, process recipients one-by-one through a protected internal route, record sent/failed status, support pause via campaign status and cancellation/retry via Jobs UI. WhatsApp delay defaults to 10 seconds and can be set using `WHATSAPP_JOB_DELAY_MS` (minimum 5 seconds). Jobs worker concurrency defaults to 3 (`JOB_WORKER_CONCURRENCY`). The WhatsApp job renews its lock while running; stale processing locks can be reclaimed after 10 minutes. Configure `EMAIL_JOB_INTERVAL_MS` (default 15000), `JOB_WORKER_POLL_MS` (default 3000), and `JOB_WORKER_ID` as needed.

## Rollout and limitations
This is the foundation, not a completed migration of every module. Registered handlers currently include email queue ticks, WhatsApp campaigns, and Prospection list imports. Contact bulk operations outside the Prospection import, scraping, social publishing, reporting, and other long-running operations still require module-specific handlers and API/UI migration. Apply the migration before starting the worker. Keep the existing email worker/cron running during initial verification, but avoid running duplicate schedulers long-term after validating this worker. Do not deploy until the migration is applied and the worker is configured.

## Staging smoke-test checklist

Run only after applying the migration in a staging Supabase project and configuring the persistent Node worker. Do not use a production WhatsApp session for initial testing.

1. Open the admin Jobs view; verify list loads and filters.
2. Enqueue an email campaign tick; verify queued → processing → completed (or a clear failed state) and logs update.
3. Create a WhatsApp test campaign with a small recipient set and explicit consent; enqueue it and verify recipient statuses and progress.
4. Pause the WhatsApp campaign; confirm progress stops and the job remains recoverable. Resume and verify processing continues.
5. Cancel a queued test job and verify it stays cancelled. Retry a failed test job only when the retry budget permits.
6. Stop the worker during a test job, restart it, and verify an expired lease can be reclaimed without losing the job.
7. Check DB rows and worker logs for errors; verify duplicate active jobs are rejected.

**Migrated in this branch:** Prospection API list save/import is queued as `prospection.list.save`; the worker creates the list, imports contacts in batches of 100, updates progress and checkpoints, reuses existing contacts by email/phone/name, and links contacts to the list. The API responds HTTP 202 with a Job ID. **Not yet migrated:** contact bulk operations outside Prospection list import, scraping, social publishing, and reporting. These remain synchronous or use their existing mechanisms until handlers and APIs are migrated.

## Prospection list import

- API `POST /api/prospection` with `action=save-list` validates up to 5,000 records and queues a `prospection.list.save` job; it returns HTTP 202 and the job ID.
- The persistent worker processes batches of 100, checks cancellation between batches, records progress/checkpoints in the job result, and logs each batch.
- Existing CRM contacts are reused by email, phone, or name when a match is found, and only missing list links are inserted.
- UI confirms queueing and shows the Job ID; it does not claim that the list is already complete.
- Initial tests should use a small staging list. The worker does not provide transactional rollback for partial imports; inspect failed jobs and their linked list before retrying.
