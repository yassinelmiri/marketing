import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function authorize() {
  const user = await getCurrentUser()
  if (!user) return { response: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) } as const
  const allowed = await hasPermission(user, 'listes.read')
  if (!allowed) return { response: NextResponse.json({ error: 'Accès aux listes refusé.' }, { status: 403 }) } as const
  return { user } as const
}
function clean(value: unknown, max = 2000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}
function validId(value: unknown) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  const access = await authorize()
  if ('response' in access) return access.response

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }
  const action = clean(body.action, 30)
  const id = validId(body.id)

  try {
    if (action === 'create') {
      const nom = clean(body.nom, 200)
      if (!nom) return NextResponse.json({ error: 'Le nom de la liste est obligatoire.' }, { status: 400 })
      const result = await db.query(
        `INSERT INTO listes (nom,description,cible,note,ajoute_par_nom,created_by)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by`,
        [nom,clean(body.description),clean(body.cible),clean(body.note),clean(body.ajoute_par_nom,160) || null,access.user.id],
      )
      return NextResponse.json({ liste: result.rows[0] }, { status: 201 })
    }

    if (action === 'update') {
      if (!id) return NextResponse.json({ error: 'Identifiant de liste invalide.' }, { status: 400 })
      const allowed = ['nom','description','cible','note','ajoute_par_nom'] as const
      const entries = allowed.filter((field) => field in body).map((field) => [field, clean(body[field], field === 'nom' ? 200 : 2000)] as const)
      if (!entries.length) return NextResponse.json({ success: true })
      if (entries.some(([field,value]) => field === 'nom' && !value)) return NextResponse.json({ error: 'Le nom de la liste est obligatoire.' }, { status: 400 })
      const assignments = entries.map(([field], index) => `${field}=$${index + 2}`).join(',')
      const result = await db.query(
        `UPDATE listes SET ${assignments},date_modification=now() WHERE id=$1 RETURNING id`,
        [id,...entries.map((entry) => entry[1] || null)],
      )
      if (!result.rowCount) return NextResponse.json({ error: 'Liste introuvable.' }, { status: 404 })
      return NextResponse.json({ success: true })
    }

    if (action === 'delete') {
      if (!id) return NextResponse.json({ error: 'Identifiant de liste invalide.' }, { status: 400 })
      const result = await db.query('DELETE FROM listes WHERE id=$1 RETURNING id', [id])
      if (!result.rowCount) return NextResponse.json({ error: 'Liste introuvable.' }, { status: 404 })
      return NextResponse.json({ success: true })
    }
    return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23503') return NextResponse.json({ error: 'Cette liste est encore utilisée par des données associées.' }, { status: 409 })
    console.error('[lists] PostgreSQL operation failed:', error)
    return NextResponse.json({ error: 'Opération sur la liste impossible.' }, { status: 500 })
  }
}
