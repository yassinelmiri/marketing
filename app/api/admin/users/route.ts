import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hashPassword } from '@/lib/auth'
import { sameOriginError } from '@/lib/api/request-security'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ADMIN_ROLE_ID = 1
const ROOT_EMAIL = 'createyves@gmail.com'
const MODULE_PERMISSION_CODES = [
  'campagne.read',
  'prospection.access',
  'tasks.access',
  'equipe.read',
  'whatsapp.access',
  'email.access',
  'sms.access',
  'listes.read',
  'social-media.access',
] as const

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

async function requireAdmin() {
  const user = await getCurrentUser()
  if (!user) {
    return { response: NextResponse.json({ error: 'Authentification requise. Reconnectez-vous.' }, { status: 401 }) } as const
  }
  if (!(await hasFullWorkspaceAccess(user.role_id))) {
    return { response: NextResponse.json({ error: 'Accès administrateur requis.' }, { status: 403 }) } as const
  }
  return { user } as const
}

export async function GET() {
  try {
    const access = await requireAdmin()
    if ('response' in access) return access.response

    const [users, roles, permissions, roleLinks, userLinks] = await Promise.all([
      db.query(`SELECT id, prenom, nom, email, telephone, address, role_id, date_creation
                  FROM user_profiles ORDER BY date_creation DESC`),
      db.query('SELECT id, nom, description FROM roles ORDER BY id'),
      db.query('SELECT id, code FROM permissions WHERE code = ANY($1::text[])', [[...MODULE_PERMISSION_CODES]]),
      db.query('SELECT role_id, permission_id FROM role_permissions'),
      db.query('SELECT user_id, permission_id, granted FROM user_permissions'),
    ])

    const permissionIds = new Map<string, number>(permissions.rows.map((p) => [String(p.code), Number(p.id)] as const))
    const rolePermissions = new Map<number, Set<number>>()
    for (const link of roleLinks.rows) {
      const set = rolePermissions.get(Number(link.role_id)) ?? new Set<number>()
      set.add(Number(link.permission_id))
      rolePermissions.set(Number(link.role_id), set)
    }
    const overrides = new Map<number, Map<number, boolean>>()
    for (const link of userLinks.rows) {
      const set = overrides.get(Number(link.user_id)) ?? new Map<number, boolean>()
      set.set(Number(link.permission_id), Boolean(link.granted))
      overrides.set(Number(link.user_id), set)
    }

    const result = users.rows.map((user) => {
      const roleName = String(roles.rows.find((role) => Number(role.id) === Number(user.role_id))?.nom ?? '').trim().toLocaleLowerCase('fr')
      const manager = roleName === 'manager' || roleName === 'gestionnaire'
      const inherited = rolePermissions.get(Number(user.role_id))
      const own = overrides.get(Number(user.id))
      const effective = manager ? [...MODULE_PERMISSION_CODES] : MODULE_PERMISSION_CODES.filter((code) => {
        const id = permissionIds.get(code)
        if (id === undefined) return false
        return own?.has(id) ? own.get(id) === true : inherited?.has(id) ?? false
      })
      return { ...user, permissions: effective, is_root: Boolean(ROOT_EMAIL) && String(user.email).toLowerCase() === ROOT_EMAIL }
    })

    return NextResponse.json(
      { users: result, roles: roles.rows, permission_codes: MODULE_PERMISSION_CODES },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    )
  } catch (error) {
    console.error('[admin/users] GET failed:', error)
    return NextResponse.json({ error: 'Erreur serveur pendant le chargement des utilisateurs.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'En-tête Origin manquant.', forbidden: 'Origine non autorisée.' })
  if (originError) return originError
  const access = await requireAdmin()
  if ('response' in access) return access.response

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const prenom = text(body.prenom, 80)
  const nom = text(body.nom, 80)
  const email = text(body.email, 254).toLowerCase()
  const telephone = text(body.telephone, 40)
  const address = text(body.address, 240)
  const password = typeof body.password === 'string' ? body.password : ''
  const roleId = Number(body.role_id ?? 3)

  if (!prenom || !nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Prénom, nom et e-mail valides obligatoires.' }, { status: 400 })
  }
  if (password.length < 12 || password.length > 128) {
    return NextResponse.json({ error: 'Mot de passe: 12 à 128 caractères requis.' }, { status: 400 })
  }
  if (!Number.isSafeInteger(roleId) || roleId <= ADMIN_ROLE_ID) {
    return NextResponse.json({ error: 'Rôle non autorisé.' }, { status: 400 })
  }

  try {
    const role = await db.query('SELECT id FROM roles WHERE id = $1', [roleId])
    if (!role.rowCount) return NextResponse.json({ error: 'Rôle inconnu.' }, { status: 400 })
    const passwordHash = await hashPassword(password)
    const created = await db.query(
      `INSERT INTO user_profiles (prenom, nom, email, password_hash, telephone, address, role_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, prenom, nom, email, telephone, address, role_id, date_creation`,
      [prenom, nom, email, passwordHash, telephone || null, address || null, roleId],
    )
    return NextResponse.json({ user: created.rows[0] }, { status: 201 })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') return NextResponse.json({ error: 'Cette adresse e-mail existe déjà.' }, { status: 409 })
    console.error('[admin/users] POST failed:', error)
    return NextResponse.json({ error: 'Création de l’utilisateur impossible.' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'En-tête Origin manquant.', forbidden: 'Origine non autorisée.' })
  if (originError) return originError
  const access = await requireAdmin()
  if ('response' in access) return access.response

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const id = Number(body.id)
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: 'Identifiant invalide.' }, { status: 400 })

  const targetResult = await db.query('SELECT id, email, role_id FROM user_profiles WHERE id = $1', [id])
  const target = targetResult.rows[0]
  if (!target) return NextResponse.json({ error: 'Utilisateur introuvable.' }, { status: 404 })
  if (ROOT_EMAIL && String(target.email).toLowerCase() === ROOT_EMAIL) {
    return NextResponse.json({ error: 'Administrateur principal protégé.' }, { status: 403 })
  }

  const prenom = text(body.prenom, 80)
  const nom = text(body.nom, 80)
  const email = text(body.email, 254).toLowerCase()
  const telephone = text(body.telephone, 40)
  const address = text(body.address, 240)
  const roleId = Number(body.role_id ?? target.role_id)
  const password = typeof body.password === 'string' ? body.password : ''

  if (!prenom || !nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !Number.isSafeInteger(roleId) || roleId <= ADMIN_ROLE_ID) {
    return NextResponse.json({ error: 'Prénom, nom, e-mail ou rôle invalide.' }, { status: 400 })
  }
  if (password && (password.length < 12 || password.length > 128)) {
    return NextResponse.json({ error: 'Mot de passe: 12 à 128 caractères requis.' }, { status: 400 })
  }

  const role = await db.query('SELECT id FROM roles WHERE id = $1', [roleId])
  if (!role.rowCount) return NextResponse.json({ error: 'Rôle inconnu.' }, { status: 400 })

  const client = await db.connect()
  try {
    await client.query('BEGIN')
    if (password) {
      const passwordHash = await hashPassword(password)
      await client.query(
        `UPDATE user_profiles
            SET prenom=$2, nom=$3, email=$4, telephone=$5, address=$6, role_id=$7, password_hash=$8
          WHERE id=$1`,
        [id, prenom, nom, email, telephone || null, address || null, roleId, passwordHash],
      )
      await client.query('DELETE FROM user_sessions WHERE user_id = $1', [id])
    } else {
      await client.query(
        `UPDATE user_profiles
            SET prenom=$2, nom=$3, email=$4, telephone=$5, address=$6, role_id=$7
          WHERE id=$1`,
        [id, prenom, nom, email, telephone || null, address || null, roleId],
      )
    }

    if (Array.isArray(body.permission_codes)) {
      const requested = body.permission_codes.filter((code): code is string =>
        typeof code === 'string' && MODULE_PERMISSION_CODES.includes(code as typeof MODULE_PERMISSION_CODES[number]),
      )
      if (requested.length !== body.permission_codes.length) throw new Error('PERMISSION_CODES_INVALID')
      const catalog = await client.query('SELECT id, code FROM permissions WHERE code = ANY($1::text[])', [[...MODULE_PERMISSION_CODES]])
      if (catalog.rowCount !== MODULE_PERMISSION_CODES.length) throw new Error('PERMISSION_CATALOG_INCOMPLETE')
      const selected = new Set(requested)
      for (const permission of catalog.rows) {
        await client.query(
          `INSERT INTO user_permissions (user_id, permission_id, granted)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id, permission_id)
           DO UPDATE SET granted = EXCLUDED.granted, updated_at = now()`,
          [id, permission.id, selected.has(permission.code)],
        )
      }
    }
    await client.query('COMMIT')
    return NextResponse.json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK')
    if (error instanceof Error && error.message === 'PERMISSION_CODES_INVALID') {
      return NextResponse.json({ error: 'Une ou plusieurs autorisations sont invalides.' }, { status: 400 })
    }
    console.error('[admin/users] PATCH failed:', error)
    const pgError = error as { code?: string }
    if (pgError.code === '23505') return NextResponse.json({ error: 'Cette adresse e-mail existe déjà.' }, { status: 409 })
    return NextResponse.json({ error: 'Modification impossible.' }, { status: 500 })
  } finally {
    client.release()
  }
}

export async function DELETE(request: NextRequest) {
  const originError = sameOriginError(request, { missing: 'En-tête Origin manquant.', forbidden: 'Origine non autorisée.' })
  if (originError) return originError
  const access = await requireAdmin()
  if ('response' in access) return access.response

  let body: { id?: unknown }
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }
  const id = Number(body.id)
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: 'Identifiant invalide.' }, { status: 400 })
  if (id === Number(access.user.id)) return NextResponse.json({ error: 'Impossible de supprimer votre propre compte.' }, { status: 403 })

  const target = await db.query('SELECT email FROM user_profiles WHERE id = $1', [id])
  if (!target.rowCount) return NextResponse.json({ error: 'Utilisateur introuvable.' }, { status: 404 })
  if (ROOT_EMAIL && String(target.rows[0].email).toLowerCase() === ROOT_EMAIL) {
    return NextResponse.json({ error: 'Administrateur principal protégé.' }, { status: 403 })
  }
  await db.query('DELETE FROM user_profiles WHERE id = $1', [id])
  return NextResponse.json({ success: true })
}
