# High-volume processing — 10,000+ records

This document records the current scalability work on the `chatgpt` branch. The target is to process datasets above 10,000 records without loading every database page into one PostgREST response or running long imports inside a user-facing request.

## Implemented

| Module | Current behavior |
| --- | --- |
| Workspace datasets | Campaigns, comments, lists, campaign/list links, campaign types and memberships load in stable pages of 500 rows in both the client refresh path and the server bootstrap. The bootstrap no longer silently truncates at fixed 500/1,000/2,000-row limits. |
| Contacts | The contacts API remains server-paginated (10–100 rows per page). Bulk deletion accepts up to 50,000 IDs and executes in 500-ID batches. |
| Contacts import | Background imports accept up to 50,000 rows and insert contacts plus list links in 100-row batches. |
| E-mail campaigns | Campaign preparation reads list associations and unsubscribe records in 1,000-row pages, reads contact details in 500-ID batches, deduplicates normalized e-mail addresses, and supports up to 100,000 recipients. Recipient rows are inserted in batches of 500. |
| E-mail tracking | Open/click events are read in 1,000-row pages. Campaign failure handling writes delivery logs in bounded pages; the campaign JSON summary keeps at most 1,000 failed addresses while the recipient table retains full detail. |
| Prospection | Background search supports up to 50,000 records across 500 pages (100 records per page). Saving a result to a list accepts up to 50,000 records and writes in 100-row batches. |
| WhatsApp campaigns | Campaign creation accepts up to 50,000 recipients and inserts recipient rows in batches of 500. Delivery remains queued and processed by the background worker. Each recipient is now claimed atomically with `FOR UPDATE SKIP LOCKED`, marked `processing`, and finalized only while still in that state. A `processing` lease older than five minutes can be reclaimed after a worker crash. |
| Tasks | The tasks API reads admin tasks, assignments and member profiles in stable 500-row pages. Non-admin users first page only their assigned task IDs, then load those tasks and their co-assignees in bounded batches instead of scanning the full task table. The existing UI still paginates the loaded task array locally. |

## Runtime requirements

Run the persistent worker on the Node.js server:

```bash
npm run worker:jobs
```

Keep the existing environment variables configured: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL` (or `NEXT_PUBLIC_APP_URL`) and `CRON_SECRET`. Use PM2 or systemd so the worker restarts after a server reboot. The default worker concurrency is 3; tune `JOB_WORKER_CONCURRENCY` only after checking database and SMTP capacity.

## Important limitations

- The tasks endpoint now avoids Supabase's single-response row cap, but it still returns the full visible task collection to the browser. The list/board filters and page controls operate client-side; true server-side task search, filters, statistics and Kanban columns are a separate UI/data-layer migration.

- Workspace business collections are still accumulated in application memory after bounded database reads because existing screens consume shared arrays. This removes response truncation but is not true server-side pagination for campaigns, comments or lists; a future UI/data-layer migration should load those collections by page as the datasets grow.

- These are bounded-page and background-batch improvements, not unlimited processing. Current application limits are 50,000 rows for imports/Prospection/WhatsApp and 100,000 recipients for e-mail campaigns.
- Contact and Prospection imports currently keep the uploaded row array in the `background_jobs.payload` JSONB value. Workers insert in batches and checkpoint progress, but a process crash in the narrow interval after a batch insert and before its progress update can cause that batch to be retried. Strict exactly-once import recovery needs a staging table plus a transactional batch RPC; do not treat the current resume behavior as exactly-once.
- Some import payloads and Prospection results are still stored in the `background_jobs` JSONB record. For substantially larger files or hundreds of thousands of rows, the next architectural step is staging data in Supabase Storage or a dedicated staging table and having workers read it incrementally.
- E-mail throughput is also limited by SMTP provider quotas, mailbox reputation, configured batch size/delay and server runtime. A larger recipient count does not mean the provider will accept the entire campaign immediately.
- WhatsApp processing is subject to the configured delay and platform restrictions; a 50,000-recipient queue can take a long time to complete. If the external send succeeds but the worker crashes before recording the success in Postgres, the stale lease may be retried; the provider send and database acknowledgement cannot share one transaction.
- Apply the existing Supabase migrations for the background job and recipient queue tables before deploying code that uses them. Do not run two independent schedulers for the same campaign queue.

## Verification still required on the deployment server

Run these commands on the server after pulling the branch:

```bash
git checkout chatgpt
git pull origin chatgpt
npm run typecheck
npm run build
pm2 restart all
```

Then test with a controlled import/campaign above 10,000 rows, verify the final processed count and failed-row details, and confirm that a worker restart resumes queued work.
