import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { sameOriginError } from '@/lib/api/request-security'
import { authorizeEmailAccess } from '@/lib/api/email-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response
  try {
    const result = await db.query('SELECT id,name,subject,html_content,created_at FROM email_templates ORDER BY created_at DESC,id DESC')
    return NextResponse.json({ templates: result.rows }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[email/templates] GET failed:', error)
    return NextResponse.json({ error: 'Chargement des templates impossible.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response
  if (!auth.isAdmin) return NextResponse.json({ error: 'Seul un administrateur peut gérer les templates.' }, { status: 403 })
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }
  const name = typeof body.name === 'string' ? body.name.trim().slice(0,120) : ''
  const subject = typeof body.subject === 'string' ? body.subject.slice(0,250) : ''
  const html = typeof body.html_content === 'string' ? body.html_content.slice(0,50000) : ''
  if (!name) return NextResponse.json({ error: 'Le nom du template est obligatoire.' }, { status: 400 })
  try {
    const result = await db.query(
      'INSERT INTO email_templates (name,subject,html_content,content,created_by) VALUES ($1,$2,$3,$3,$4) RETURNING id,name,subject,html_content,created_at',
      [name,subject,html,auth.profile.id],
    )
    return NextResponse.json({ template: result.rows[0] }, { status: 201 })
  } catch (error) {
    console.error('[email/templates] POST failed:', error)
    return NextResponse.json({ error: 'Création du template impossible.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response
  if (!auth.isAdmin) return NextResponse.json({ error: 'Seul un administrateur peut gérer les templates.' }, { status: 403 })
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }
  const id = Number(body.id)
  const name = typeof body.name === 'string' ? body.name.trim().slice(0,120) : ''
  const subject = typeof body.subject === 'string' ? body.subject.slice(0,250) : ''
  const html = typeof body.html_content === 'string' ? body.html_content.slice(0,50000) : ''
  if (!Number.isSafeInteger(id) || id < 1 || !name) return NextResponse.json({ error: 'Identifiant ou nom du template invalide.' }, { status: 400 })
  try {
    const result = await db.query(
      'UPDATE email_templates SET name=$2,subject=$3,html_content=$4,content=$4,updated_at=now() WHERE id=$1 RETURNING id,name,subject,html_content,created_at',
      [id,name,subject,html],
    )
    if (!result.rowCount) return NextResponse.json({ error: 'Template introuvable.' }, { status: 404 })
    return NextResponse.json({ template: result.rows[0] })
  } catch (error) {
    console.error('[email/templates] PUT failed:', error)
    return NextResponse.json({ error: 'Modification du template impossible.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin
  const auth = await authorizeEmailAccess()
  if ('response' in auth) return auth.response
  if (!auth.isAdmin) return NextResponse.json({ error: 'Seul un administrateur peut gérer les templates.' }, { status: 403 })
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 }) }
  const id = Number(body.id)
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: 'Identifiant invalide.' }, { status: 400 })
  const result = await db.query('DELETE FROM email_templates WHERE id=$1',[id])
  if (!result.rowCount) return NextResponse.json({ error: 'Template introuvable.' }, { status: 404 })
  return NextResponse.json({ success: true })
}
