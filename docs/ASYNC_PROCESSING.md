# Asynchronous processing

## Email campaigns

Campaign creation is a short HTTP operation. Both `POST /api/email/campaigns` and the legacy `POST /api/email/send` now validate and persist a campaign plus its recipient queue in Supabase, then return without sending SMTP messages in that request.

The worker endpoint is:

- `GET /api/cron/email-campaigns`
- Authentication: `Authorization: Bearer $CRON_SECRET`
- Runtime: Node.js; each invocation processes a bounded amount of work and releases its campaign lock.
- Queue state, schedules, recipient progress and delivery logs remain in Supabase, not process memory.

### Required environment

- `CRON_SECRET`: a long random secret shared by the scheduler and the app.
- `APP_URL` or `NEXT_PUBLIC_APP_URL`: absolute public origin, used for worker self-calls and tracking links.
- Existing Supabase and SMTP environment variables remain required.

### Running on Vercel

Vercel Functions are request-scoped and have a maximum execution duration. The worker therefore processes bounded batches and must be invoked repeatedly; do not use detached promises or `setTimeout` to keep a function alive after returning a response.

The current `vercel.json` keeps a daily cron so deployments remain compatible with Vercel Hobby's daily-cron restriction. That schedule is only a fallback and is **not frequent enough for near-real-time campaigns**.

For a Vercel Pro/Enterprise project, change the email cron schedule in `vercel.json` to:

```json
{
  "crons": [
    { "path": "/api/cron/email-campaigns", "schedule": "* * * * *" }
  ]
}
```

For Vercel Hobby, keep the daily schedule and configure an external scheduler to request the worker endpoint every minute (or at a cadence appropriate to the account's limits), with the Bearer secret. Never put `CRON_SECRET` in client-side code or a public URL.

### Running on a future VPS / dedicated server

Run the app normally, then run the separate polling process:

```bash
APP_URL=https://your-domain.example CRON_SECRET=your-secret npm run worker:email
```

The process calls the same authenticated worker endpoint sequentially, so it does not overlap its own requests. Use a process manager such as systemd or PM2 to restart it after a crash and on boot. Alternatively, schedule `GET /api/cron/email-campaigns` with system cron. The database queue and worker HTTP contract stay the same when moving away from Vercel.

## WhatsApp

The current WhatsApp integration is intentionally **assisted/manual**: it opens WhatsApp Web and the user checks the conversation and clicks Send. The database persists campaign and recipient progress asynchronously, but there is no official WhatsApp Business API/provider integration or server-side send operation in this repository. A background worker must not claim to send WhatsApp messages until a real provider/session adapter is configured. This preserves the existing manual-consent and user-confirmation workflow.

## Other API operations

Database reads/writes and external API calls already use asynchronous I/O (`async/await`). Interactive reads such as Prospection search remain request/response because the UI needs the search results before it can display/filter them. Converting those to background jobs requires a separate job-status/polling UI and is not the same as simply adding `async` to the function.
