# Background jobs architecture

## Queue persistence
Supabase `background_jobs` is the durable queue. Each record stores module/type, title, payload, priority, progress, attempt counters, timestamps, worker lease, error, result, and bounded logs. The migration includes an atomic `claim_background_job` RPC using `FOR UPDATE SKIP LOCKED`.

## API and UI
- `GET /api/jobs`: admin-only list and optional status/module filters.
- `PATCH /api/jobs`: admin-only cancel queued/running jobs or retry failed jobs within their retry budget.
- `POST /api/jobs`: enqueues the email campaign tick and CSV/XLSX Contacts imports (`contacts.import`). Prospection list saves enqueue `prospection.list.import`; full paginated API searches enqueue `prospection.search` through `/api/prospection`. Search results and progress are persisted on the job and the latest completed result is restored when reopening the Prospection page.
- Workspace admin navigation includes “Tâches en arrière-plan”, which refreshes every 7 seconds and displays status, progress, logs, cancellation, and retry. The workspace header now includes a global status chip that polls every 8 seconds, displays active task count and average progress, opens the Jobs view on click, and emits toast notifications when monitored tasks finish or fail.

## Worker
Run on a persistent Node.js host with environment variables:
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL` (or `NEXT_PUBLIC_APP_URL`), and `CRON_SECRET`.
Start with `npm run worker:jobs`. `APP_URL` must resolve to the persistent Node.js app host for WhatsApp; a Vercel serverless endpoint cannot keep the WhatsApp Web/Puppeteer session alive. It claims jobs via the RPC and supports `email.campaign.tick`, `whatsapp.campaign.send`, `contacts.import`, `prospection.list.import`, and `prospection.search`. Prospection searches page through up to 50 pages / 5,000 records, persist progress and results, and can continue after the user leaves the page. Contact imports and Prospection list saves run in 25-row batches, persist progress and results, and are visible in the Jobs Center/global progress indicator. Email ticks call the existing authenticated campaign processor and are queued periodically. WhatsApp bulk sends are enqueued by the campaign API, require campaign consent confirmation, process recipients one-by-one through a protected internal route, record sent/failed status, support pause via campaign status and cancellation/retry via Jobs UI. WhatsApp delay defaults to 10 seconds and can be set using `WHATSAPP_JOB_DELAY_MS` (minimum 5 seconds). Jobs worker concurrency defaults to 3 (`JOB_WORKER_CONCURRENCY`). The WhatsApp job renews its lock while running; stale processing locks can be reclaimed after 10 minutes. Configure `EMAIL_JOB_INTERVAL_MS` (default 15000), `JOB_WORKER_POLL_MS` (default 3000), and `JOB_WORKER_ID` as needed.

## Rollout and limitations
This is the foundation, not a completed migration of every module. The worker-backed imports are now migrated for Contacts and Prospection list saving. Prospection API search/preparation remains page-driven; contact exports, scraping, social publishing, reporting, and other long-running operations still require module-specific handlers and API/UI migration. Apply the migration before starting the worker. Keep the existing email worker/cron running during initial verification, but avoid running duplicate schedulers long-term after validating this worker. Do not deploy until the migration is applied and the worker is configured.
