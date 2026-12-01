# Background jobs architecture

## Queue persistence
Supabase `background_jobs` is the durable queue. Each record stores module/type, title, payload, priority, progress, attempt counters, timestamps, worker lease, error, result, and bounded logs. The migration includes an atomic `claim_background_job` RPC using `FOR UPDATE SKIP LOCKED`.

## API and UI
- `GET /api/jobs`: admin-only list and optional status/module filters.
- `PATCH /api/jobs`: admin-only cancel queued/running jobs or retry failed jobs within their retry budget.
- `POST /api/jobs`: currently enqueues the supported `email.campaign.tick` job.
- Workspace admin navigation includes “Tâches en arrière-plan”, which refreshes every 7 seconds and displays status, progress, logs, cancellation, and retry.

## Worker
Run on a persistent Node.js host with environment variables:
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL` (or `NEXT_PUBLIC_APP_URL`), and `CRON_SECRET`.
Start with `npm run worker:jobs`. It claims jobs via the RPC and currently supports `email.campaign.tick`, which calls the existing authenticated email campaign cron endpoint. It periodically queues a tick when no tick is queued or processing. Configure `EMAIL_JOB_INTERVAL_MS` (default 15000), `JOB_WORKER_POLL_MS` (default 3000), and `JOB_WORKER_ID` as needed.

## Rollout and limitations
This is the foundation, not a completed migration of every module. Only the email queue tick has a registered handler; WhatsApp bulk sending, prospection, contact imports/exports, scraping, social publishing, and reporting still require module-specific handler implementations and API/UI migration. Apply the migration before starting the worker. Keep the existing email worker/cron running during initial verification, but avoid running duplicate schedulers long-term after validating this worker. Do not deploy until the migration is applied and the worker is configured.
