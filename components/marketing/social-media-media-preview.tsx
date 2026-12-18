'use client'

import { useEffect, useState } from 'react'

export function MediaFilePreview({ file }: { file: File }) {
  const [previewUrl, setPreviewUrl] = useState('')

  useEffect(() => {
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  if (!previewUrl) return null

  return file.type.startsWith('video/')
    ? <video src={previewUrl} controls muted playsInline style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 10, background: '#000' }} />
    : <img src={previewUrl} alt={file.name} style={{ display: 'block', width: '100%', height: 'auto', maxHeight: 520, objectFit: 'contain', objectPosition: 'center', borderRadius: 10, background: 'rgba(148,163,184,.12)' }} />
}
