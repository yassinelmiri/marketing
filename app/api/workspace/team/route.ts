import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const currentUser = await getCurrentUser()
  if (!currentUser) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })

  try {
    const roleResult = await db.query('SELECT nom FROM roles WHERE id=$1 LIMIT 1', [currentUser.role_id])
    const roleName = String(roleResult.rows[0]?.nom ?? '').trim().toLocaleLowerCase('fr')
    const canReadTeam = Number(currentUser.role_id) === 1 || roleName === 'manager' || roleName === 'gestionnaire'
    const [roles, members] = await Promise.all([
      db.query('SELECT id, nom, description FROM roles ORDER BY id'),
      canReadTeam
        ? db.query('SELECT id,prenom,nom,email,telephone,address,role_id,date_creation,date_dernier_login,ip_address FROM user_profiles ORDER BY date_creation DESC')
        : db.query('SELECT id,prenom,nom,email,telephone,address,role_id,date_creation,date_dernier_login,ip_address FROM user_profiles WHERE id=$1', [currentUser.id]),
    ])

    return NextResponse.json({
      roles: roles.rows.map((role) => ({
        id: Number(role.id), nom: role.nom, description: role.description ?? '',
      })),
      users: members.rows.map((member) => ({
        id: Number(member.id),
        prenom: member.prenom ?? '',
        nom: member.nom ?? '',
        email: member.email ?? '',
        telephone: member.telephone ?? '',
        address: member.address ?? '',
        role_id: Number(member.role_id ?? 3),
        date_creation: new Date(member.date_creation).toISOString(),
        date_dernier_login: member.date_dernier_login ? new Date(member.date_dernier_login).toISOString() : null,
        ip_address: member.ip_address ?? null,
        permissions: [],
      })),
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[workspace/team] PostgreSQL query failed:', error)
    return NextResponse.json({ error: 'Impossible de charger les membres de l’équipe.' }, { status: 500 })
  }
}
