import { NextResponse, type NextRequest } from 'next/server'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { db } from '@/lib/db'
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

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError

  const projectId = Number(request.nextUrl.searchParams.get('projectId'))
  if (!Number.isSafeInteger(projectId) || projectId <= 0) {
    return NextResponse.json({ error: 'Projet invalide.' }, { status: 400 })
  }

  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const admin = await hasFullWorkspaceAccess(user.role_id)
  if (!admin && !(await hasPermission(user, 'social-media.access'))) {
    return NextResponse.json({ error: 'Accès au module refusé.' }, { status: 403 })
  }
  const allowed = await db.query(
    'SELECT EXISTS(SELECT 1 FROM social_projects p WHERE p.id=$1 AND ($2::boolean OR EXISTS(SELECT 1 FROM social_project_members m WHERE m.project_id=p.id AND m.user_id=$3))) AS allowed',
    [projectId, admin, user.id],
  )
  if (!allowed.rows[0]?.allowed) return NextResponse.json({ error: 'Projet non attribué.' }, { status: 403 })

  try {
    const formData = await request.formData()
    const files = formData.getAll('files').filter((value): value is File => value instanceof File)
    if (files.length === 0) return NextResponse.json({ error: 'Sélectionnez au moins un fichier.' }, { status: 400 })
    if (files.length > 10) return NextResponse.json({ error: 'Maximum 10 fichiers par envoi.' }, { status: 400 })

    const uploadDirectory = path.join(process.cwd(), 'public', 'uploads', 'social', String(projectId))
    await mkdir(uploadDirectory, { recursive: true })
    const uploaded: Array<{ url: string; name: string; type: string; size: number }> = []

    for (const file of files) {
      const extension = MIME_EXTENSIONS[file.type]
      if (!extension) return NextResponse.json({ error: 'Format non autorisé : utilisez JPG, PNG, WEBP, GIF, MP4, MOV ou WEBM.' }, { status: 400 })
      if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
        return NextResponse.json({ error: 'Chaque fichier doit peser moins de 100 Mo.' }, { status: 400 })
      }
      const filename = randomUUID() + extension
      const buffer = Buffer.from(await file.arrayBuffer())
      await writeFile(path.join(uploadDirectory, filename), buffer, { flag: 'wx' })
      uploaded.push({
        url: new URL(`/uploads/social/${projectId}/${filename}`, request.nextUrl.origin).toString(),
        name: file.name,
        type: file.type,
        size: file.size,
      })
    }

    return NextResponse.json({ files: uploaded }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[social/uploads] POST:', error)
    return NextResponse.json({ error: 'Impossible de téléverser les médias.' }, { status: 500 })
  }
}
