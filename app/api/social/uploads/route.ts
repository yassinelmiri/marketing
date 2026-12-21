import { NextResponse, type NextRequest } from 'next/server'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_FILE_SIZE = 100 * 1024 * 1024
const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
}

function getPublicBaseUrl(request: NextRequest) {
  const forwardedHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || request.nextUrl.host
  const forwardedProto = (request.headers.get('x-forwarded-proto') || 'https').split(',')[0].trim()
  const candidates = [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    forwardedProto + '://' + forwardedHost,
    'https://' + forwardedHost,
  ]

  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      const url = new URL(candidate.trim())
      const host = url.hostname.toLowerCase()
      const isLocal = host === 'localhost' || host === '::1' || host === '0.0.0.0'
        || /^127\\./.test(host) || /^10\\./.test(host)
        || /^192\\.168\\./.test(host) || /^172\\.(1[6-9]|2[0-9]|3[01])\\./.test(host)
      if (url.protocol === 'https:' && !isLocal) return url.origin
    } catch {
      // Ignore invalid or internal URL candidates and try the next public host.
    }
  }
  return null
}

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError

  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès au module refusé.' }, { status: 403 })
  }
  try {
    const formData = await request.formData()
    const files = formData.getAll('files').filter((value): value is File => value instanceof File)
    if (files.length === 0) return NextResponse.json({ error: 'Sélectionnez au moins un fichier.' }, { status: 400 })
    if (files.length > 10) return NextResponse.json({ error: 'Maximum 10 fichiers par envoi.' }, { status: 400 })

    // Validate the complete batch before writing anything, so one invalid file
    // cannot leave earlier files orphaned on the server.
    for (const file of files) {
      if (!MIME_EXTENSIONS[file.type]) {
        return NextResponse.json({ error: 'Format non autorisé : utilisez JPG, PNG, WEBP, GIF, MP4, MOV ou WEBM.' }, { status: 400 })
      }
      if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
        return NextResponse.json({ error: 'Chaque fichier doit peser plus de 0 octet et moins de 100 Mo.' }, { status: 400 })
      }
    }
    const validated = files.map(file => ({ file, extension: MIME_EXTENSIONS[file.type] }))

    const publicBaseUrl = getPublicBaseUrl(request)
    if (!publicBaseUrl) {
      return NextResponse.json({ error: 'URL publique HTTPS du site introuvable. Vérifiez APP_URL / NEXT_PUBLIC_APP_URL ou le proxy HTTPS avant de téléverser un média.' }, { status: 500 })
    }
    const uploadDirectory = path.join(process.cwd(), 'public', 'uploads', 'social', `user-${user.id}`)
    await mkdir(uploadDirectory, { recursive: true })
    const uploaded: Array<{ url: string; name: string; type: string; size: number }> = []
    const createdPaths: string[] = []

    try {
      for (const { file, extension } of validated) {
        const filename = randomUUID() + extension
        const filePath = path.join(uploadDirectory, filename)
        const buffer = Buffer.from(await file.arrayBuffer())
        await writeFile(filePath, buffer, { flag: 'wx' })
        createdPaths.push(filePath)
        uploaded.push({
          url: new URL(`/uploads/social/user-${user.id}/${filename}`, publicBaseUrl).toString(),
          name: file.name,
          type: file.type,
          size: file.size,
        })
      }
    } catch (error) {
      await Promise.all(createdPaths.map(filePath => rm(filePath, { force: true }).catch(() => undefined)))
      throw error
    }

    return NextResponse.json({ files: uploaded }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[social/uploads] POST:', error)
    return NextResponse.json({ error: 'Impossible de téléverser les médias.' }, { status: 500 })
  }
}
