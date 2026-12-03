# Anntel Marketing — Scraping Agent

The Next.js application runs on the server. This Python worker performs user-requested public-data collection asynchronously and stores results in the persistent SQLite database at `scraping-agent/data/scraping.sqlite3`.

## Linux server installation

From the project root on the server:

```bash
cd ~/marketflow-main
python3 --version
```

Python 3.10+ is required. No third-party Python packages are needed for the standard website/email/phone collector.

Start the agent with PM2 so it stays running after the SSH session closes:

```bash
pm2 start scraping-agent/agent.py --name scraping-agent --interpreter python3
pm2 save
```

The agent listens only on `127.0.0.1:8765`. Do not expose port 8765 publicly. The Next.js API route `/api/scraping/*` proxies authenticated requests to this loopback service, so browsers do not connect to the agent directly.

Check its status and logs:

```bash
pm2 status
pm2 logs scraping-agent --lines 50
curl http://127.0.0.1:8765/health
```

After a code deployment, restart both services:

```bash
pm2 restart scraping-agent --update-env
pm2 restart marketing --update-env
```

## Google Maps (optional)

Google Maps uses the official Google Places API. A Google Cloud project with Places API enabled and billing configured is required. Set the key in the environment used to start the agent:

```bash
export GOOGLE_PLACES_API_KEY="YOUR_GOOGLE_PLACES_API_KEY"
pm2 restart scraping-agent --update-env
```

For a persistent setup, store this variable in the server's protected PM2 ecosystem configuration or service environment. Do not commit API keys to Git.

## Supported endpoints

The agent exposes these loopback-only endpoints; the web app accesses them through its authenticated Next.js proxy:
- `GET /health` — service and database status
- `POST /jobs` — enqueue a job and return HTTP 202
- `GET /jobs` — recent job statuses and progress
- `POST /jobs/{id}/cancel` — request cancellation
- `GET /records?limit=500` — locally stored results
- `GET /stats` — dashboard KPIs

## Collection behavior and safeguards

- Email / phone: scan public URLs explicitly supplied by the user. Automatic domain discovery is not enabled.
- Website: crawl same-domain links from supplied start URLs, respecting robots.txt, with a page cap.
- Google Maps: query the official Google Places API; scraping the Google Maps website itself is not used.
- Only publicly accessible HTTP(S) pages are fetched. Private, loopback, and link-local network addresses are rejected.
- Follow website terms, robots.txt, applicable privacy law, and opt-out requests.

## Database persistence

SQLite is stored in `scraping-agent/data/scraping.sqlite3`. Keep this folder on persistent server storage and do not delete it during deployments. Back it up separately from the application code.
