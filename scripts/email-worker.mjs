// Prefer the private loopback address when the worker and Next.js app share a host.
// Override with EMAIL_WORKER_URL if the app listens on a different local address/port.
const baseUrl = (
  process.env.EMAIL_WORKER_URL ||
  process.env.INTERNAL_APP_URL ||
  'http://127.0.0.1:3010'
).replace(/\/+$/, '')
const secret = process.env.CRON_SECRET
const intervalMs = Math.max(5_000, Number(process.env.EMAIL_WORKER_INTERVAL_MS) || 15_000)

if (!secret) {
  console.error('[email-worker] CRON_SECRET is required.')
  process.exit(1)
}

let stopping = false
let activeRequest = null

async function runOnce() {
  const controller = new AbortController()
  activeRequest = controller
  const timeout = setTimeout(() => controller.abort(), 70_000)
  try {
    const response = await fetch(baseUrl + '/api/cron/email-campaigns', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + secret, Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    })
    const body = await response.text()
    if (!response.ok) {
      console.error('[email-worker] HTTP ' + response.status + ': ' + body.slice(0, 1000))
      return
    }
    console.log('[email-worker] ' + new Date().toISOString() + ' ' + body)
  } catch (error) {
    console.error('[email-worker] request failed:', error)
  } finally {
    clearTimeout(timeout)
    activeRequest = null
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function main() {
  console.log('[email-worker] polling ' + baseUrl + ' every ' + intervalMs + 'ms')
  while (!stopping) {
    await runOnce()
    if (!stopping) await wait(intervalMs)
  }
}

function stop(signal) {
  if (stopping) return
  stopping = true
  console.log('[email-worker] received ' + signal + ', shutting down')
  activeRequest?.abort()
}

process.on('SIGINT', () => stop('SIGINT'))
process.on('SIGTERM', () => stop('SIGTERM'))

main().catch((error) => {
  console.error('[email-worker] fatal error:', error)
  process.exitCode = 1
})
