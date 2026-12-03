export async function fetchJsonWithRetry<T = any>(
  url: string,
  options: RequestInit = {},
  attempts = 4,
): Promise<T> {
  let lastError: unknown

  for (let attempt = 0; attempt < attempts; attempt++) {
    let response: Response
    try {
      response = await fetch(url, {
        ...options,
        cache: 'no-store',
        signal: options.signal ?? AbortSignal.timeout(20000),
      })
    } catch (error) {
      lastError = error
      if (attempt === attempts - 1) break
      await new Promise(resolve => setTimeout(resolve, 500 * (2 ** attempt)))
      continue
    }

    const retryable = response.status === 408 || response.status === 425 || response.status === 429
      || [500, 502, 503, 504].includes(response.status)
    if (retryable && attempt < attempts - 1) {
      const retryAfter = Number(response.headers.get('retry-after') || 0)
      const delay = retryAfter > 0 ? Math.min(10000, retryAfter * 1000) : 500 * (2 ** attempt)
      await new Promise(resolve => setTimeout(resolve, delay))
      continue
    }

    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || 'Erreur HTTP ' + response.status)
    return data as T
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Connexion temporairement indisponible. Réessayez dans quelques instants.')
}
