import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  try {
    const canReadAllLists = Number(user.role_id) === 1 || await hasPermission(user, 'listes.read')
    const lists = await db.query(
      `SELECT id,nom,description,cible,note,ajoute_par_nom,date_creation,date_modification,created_by
         FROM listes
        WHERE $1::boolean OR created_by=$2
        ORDER BY date_creation DESC,id DESC`,
      [canReadAllLists,user.id],
    )
    return NextResponse.json({
      campagnes: [],
      commentaires: [],
      listes: lists.rows,
      campagneListes: [],
      typesCampagnes: [],
      campagneMembres: [],
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[workspace/marketing] list loading failed:',error)
    return NextResponse.json({ error: 'Impossible de charger les listes.' }, { status: 500 })
  }
}

export async function POST() {
  return NextResponse.json(
    { error: 'La gestion des campagnes manuelles a été retirée. Utilisez les modules E-mail, WhatsApp et SMS pour lancer un envoi.' },
    { status: 410 },
  )
}
