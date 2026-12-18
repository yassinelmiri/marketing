export async function uploadSocialMediaFiles(projectId: number, files: File[]): Promise<string[]> {
  if (!files.length) return []

  const formData = new FormData()
  files.forEach(file => formData.append('files', file))

  const response = await fetch('/api/social/uploads?projectId=' + projectId, {
    method: 'POST',
    body: formData,
    credentials: 'same-origin',
  })
  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.error || 'Téléversement des médias impossible.')
  }

  return (data.files ?? []).map((file: { url: string }) => file.url)
}

export type SocialMediaJsonResult =
  | { ok: true; data: any }
  | { ok: false; error: string }

export async function fetchSocialMediaJson(url: string): Promise<SocialMediaJsonResult> {
  try {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' })
    const contentType = response.headers.get('content-type') || ''
    if (!contentType.includes('json')) {
      return {
        ok: false,
        error: `Réponse non-JSON (HTTP ${response.status}) pour ${url.split('?')[0]}`,
      }
    }

    const data = await response.json()
    if (!response.ok) {
      return { ok: false, error: data?.error || `HTTP ${response.status}` }
    }

    return { ok: true, data }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Erreur réseau',
    }
  }
}
