import { NextResponse, type NextRequest } from 'next/server'

type OriginErrorMessages = {
  missing?: string
  forbidden?: string
  invalid?: string
}

/**
 * Resolve the canonical public origin from server configuration.
 * APP_URL may include an application path (for example /workspace); URL.origin
 * intentionally strips that path because the Origin header never contains it.
 */
function getExpectedOrigin(request: NextRequest): string | null {
  const configuredUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL

  if (configuredUrl) {
    try {
      const url = new URL(configuredUrl)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
      return url.origin
    } catch {
      return null
    }
  }

  // Keep local development convenient, but never guess the public origin in
  // production: reverse proxies can make request.nextUrl.origin an internal URL.
  return process.env.NODE_ENV === 'production' ? null : request.nextUrl.origin
}

/**
 * Reject state-changing browser requests that do not originate from this app.
 * The canonical public URL comes from trusted server configuration rather than
 * the request Host / forwarded headers. Authentication and authorization must
 * still be performed independently.
 */
export function sameOriginError(
  request: NextRequest,
  messages: OriginErrorMessages = {},
): NextResponse | null {
  const origin = request.headers.get('origin')
  if (!origin) {
    return NextResponse.json({ error: messages.missing ?? 'Origine manquante.' }, { status: 403 })
  }

  let receivedOrigin: string
  try {
    const parsedOrigin = new URL(origin)
    if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') {
      throw new Error('Unsupported origin protocol')
    }
    receivedOrigin = parsedOrigin.origin
  } catch {
    return NextResponse.json({ error: messages.invalid ?? 'Origine invalide.' }, { status: 403 })
  }

  const expectedOrigin = getExpectedOrigin(request)
  if (!expectedOrigin) {
    console.error('[request-security] Public origin configuration is missing or invalid.', {
      nodeEnv: process.env.NODE_ENV ?? '(unset)',
      requestOrigin: request.nextUrl.origin,
    })
    return NextResponse.json(
      { error: 'Configuration de l’origine publique manquante ou invalide.' },
      { status: 500 },
    )
  }

  if (receivedOrigin !== expectedOrigin) {
    // Keep this diagnostic limited to origin values; never log cookies,
    // authorization headers, tokens, or the full request headers.
    console.error('[request-security] Origin mismatch:', {
      receivedOrigin,
      expectedOrigin,
      requestOrigin: request.nextUrl.origin,
      nodeEnv: process.env.NODE_ENV ?? '(unset)',
    })
    return NextResponse.json({ error: messages.forbidden ?? 'Origine non autorisée.' }, { status: 403 })
  }

  return null
}
