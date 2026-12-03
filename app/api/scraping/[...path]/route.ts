import { NextResponse, type NextRequest } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const AGENT_ORIGIN = `http://127.0.0.1:${process.env.SCRAPING_AGENT_PORT || '8765'}`

async function authorize(request: NextRequest, checkOrigin: boolean) {
  if (checkOrigin) {
    const originError = sameOriginError(request, { missing: 'Origin manquant.', forbidden: 'Origin refusé.' })
    if (originError) return originError
  }
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  return null
}

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const denied = await authorize(request, request.method !== 'GET')
  if (denied) return denied

  const { path } = await context.params
  const route = '/' + (path || []).join('/')
  const allowed =
    route === '/health' || route === '/jobs' || route === '/stats' || route === '/records' ||
    /^\/jobs\/[a-zA-Z0-9-]+\/cancel$/.test(route)
  if (!allowed) return NextResponse.json({ error: 'Route Scraping introuvable.' }, { status: 404 })

  const target = new URL(route, AGENT_ORIGIN)
  target.search = request.nextUrl.search

  try {
    const init: RequestInit = { method: request.method, cache: 'no-store' }
    if (request.method === 'POST') {
      init.headers = { 'Content-Type': 'application/json' }
      init.body = await request.text()
    }
    const upstream = await fetch(target, init)
    const body = await upstream.text()
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    })
  } catch (error) {
    console.error('[api/scraping] Agent indisponible:', error)
    return NextResponse.json(
      { error: 'Le service Scraping du serveur est indisponible. Vérifiez le processus scraping-agent.' },
      { status: 503 },
    )
  }
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context)
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context)
}
