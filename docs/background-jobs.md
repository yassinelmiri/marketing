# Background jobs architecture

## Queue and database

The durable queue is stored in the local PostgreSQL `background_jobs` table. Jobs contain their type, title, payload, priority, progress, retry counters, timestamps, worker lease, result, error and logs.

Workers claim jobs in short transactions with `FOR UPDATE SKIP LOCKED`, so multiple worker processes do not claim the same queued row. Expired processing leases are recovered after 15 minutes. Failed jobs are retried within their configured `max_attempts` budget.

Use `npm run db:migrate` to apply additive migrations to an existing database. `npm run db:setup` is only for a completely empty database; do not run it on an existing installation.

## Worker configuration

Start the persistent worker with:

```bash
npm run worker:jobs
```

It requires PostgreSQL configuration (`DATABASE_URL` or `PGHOST` and related `PG*` variables), `CRON_SECRET`, and an internal app URL. Set `WORKER_APP_URL` when the worker runs on a different host; otherwise it prefers the local `PORT` loopback URL, then `APP_URL` / `NEXT_PUBLIC_APP_URL`.

Useful limits:

- `JOB_WORKER_CONCURRENCY`: defaults to 3 and is capped at 4.
- `JOB_WORKER_POLL_MS`: defaults to 3000 ms, with a 1000 ms minimum.
- `PGPOOL_MAX`: web PostgreSQL pool maximum, defaults to 10 and is clamped to 2–30.
- `PROSPECTION_PAGE_CONCURRENCY`: defaults to 4 and is capped at 8.
- `JOB_WORKER_ID`: optional worker identifier for diagnostics.

Keep concurrency conservative on a small server. Increase it only after monitoring CPU, RAM, PostgreSQL connections and job latency.

## Supported job types

- `contacts.import`: imports up to 50,000 rows. It processes 100-row chunks, reuses one PostgreSQL connection per chunk and uses savepoints to retain row-level errors.
- `prospection.list.import`: creates a list and imports contacts in 100-row transactions.
- `prospection.search`: fetches paginated results with bounded page concurrency, up to 500 pages / 50,000 records by default.
- `whatsapp.campaign.send`: processes recipients through the protected internal WhatsApp worker endpoint. A PostgreSQL advisory lock serializes sends per WhatsApp account, including when multiple campaigns are active.
- `email.campaign.tick`: calls `GET /api/cron/email-campaigns` to process the e-mail queue.

The separate e-mail polling worker remains available:

```bash
npm run worker:email
```

It calls the same protected GET endpoint on a 15-second default interval. Avoid running multiple independent e-mail schedulers unless that is intentional; database campaign leases prevent duplicate claims, but unnecessary pollers add load.

## API and interface

- `GET /api/jobs`: admin-only metadata list, limited to the latest 100 jobs. Large job payloads and results are intentionally excluded from this response.
- `POST /api/jobs`: queues supported contact imports and e-mail queue ticks.
- `PATCH /api/jobs`: admin-only cancel or retry operations.
- The global background-job indicator polls periodically and shows progress without downloading import payloads.
- The workspace presence endpoint refreshes the current user's heartbeat and returns active members. A member is considered online for 90 seconds after the last heartbeat.
- The admin health endpoint uses PostgreSQL table statistics for approximate row counts instead of running full table scans on every dashboard refresh.

## Operational verification

Before restarting the production processes:

```bash
npm run db:migrate
npm run typecheck
npm run build
```

Restart the app and workers only after these commands succeed. Monitor the worker logs, failed/retried jobs, PostgreSQL connection usage, CPU and RAM during real usage.

The CI workflow validates worker JavaScript syntax, applies the schema and migrations on PostgreSQL 14, runs TypeScript validation and performs a production build. This is not a substitute for a real multi-user load test: verify with several concurrent sessions and representative import / campaign volumes before raising worker limits.

## Current scope

Background processing currently covers Contacts imports, Prospection searches and list imports, WhatsApp campaigns, and e-mail queue ticks. Other long-running features (for example exports, general scraping, social publishing and reporting) should be moved to dedicated job handlers before being treated as asynchronous.
