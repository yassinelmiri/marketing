# Anntel Marketing — Local Scraping Agent

The Next.js/Vercel application is only the interface. Long-running collection runs in this local Python service and writes to SQLite on this computer.

## Requirements
- Python 3.10+
- No third-party Python packages required
- Google Places API key only for the Google Maps mode (official Places API; direct scraping of the Google Maps website is not used)

## Start on Windows
From the repository root:

```powershell
py -3 scraping-agent/agent.py
```

The agent listens only on `127.0.0.1:8765`. The SQLite database is created at `scraping-agent/data/scraping.sqlite3`.

## Optional configuration
Set allowed frontend origins before starting the agent. Add your deployed Vercel domain when using the hosted frontend:

```powershell
$env:SCRAPING_ALLOWED_ORIGINS="http://localhost:3000,https://your-marketing-domain.vercel.app"
$env:GOOGLE_PLACES_API_KEY="YOUR_GOOGLE_PLACES_API_KEY"
py -3 scraping-agent/agent.py
```

You may set `SCRAPING_DB_PATH` to move the SQLite file to another local folder.

## Supported endpoints
- `GET /health` — service/database status
- `POST /jobs` — enqueue a job; returns HTTP 202 immediately
- `GET /jobs` — recent job statuses and progress
- `POST /jobs/{id}/cancel` — request cancellation
- `GET /records?limit=500` — locally stored results
- `GET /stats` — dashboard KPIs

## Current collection behavior
- Email / phone: scan URLs explicitly supplied in the website list. Automatic domain discovery is intentionally not enabled.
- Website: crawl same-domain links from supplied start URLs, respecting robots.txt, with a page cap.
- Google Maps: query the official Google Places API. A Places API key and billing-enabled Google Cloud project are required.
- Only publicly accessible pages are fetched. Private/loopback network addresses are rejected. Collection should comply with website terms, robots.txt, applicable privacy law, and opt-out requests.

## Important deployment note
A Vercel-hosted web page can communicate with this service only while the browser can reach the user's own loopback agent and the browser permits that local-network request. The agent must be running on the same PC as the browser. If the product is later used by multiple remote users, deploy a worker and database per tenant/server instead of attempting to write into one user's PC.
