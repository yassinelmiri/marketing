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
