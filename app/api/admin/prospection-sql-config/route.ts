import { NextResponse, type NextRequest } from 'next/server'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sameOriginError } from '@/lib/api/request-security'
import { validateSqlConnection } from '@/lib/prospection/sql'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function crypt(value: string, decrypt = false) {
  const raw = process.env.PROSPECTION_CONFIG_ENCRYPTION_KEY
  if (!raw) throw new Error('La variable PROSPECTION_CONFIG_ENCRYPTION_KEY est absente.')
  const key = Buffer.from(raw, 'base64')
  if (key.length !== 32) throw new Error('La clé de chiffrement doit contenir 32 octets.')
  if (!decrypt) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
    return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.')
  }
  const [iv, tag, encrypted] = value.split('.')
  if (!iv || !tag || !encrypted) throw new Error('Mot de passe enregistré illisible.')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8')
}

async function adminOnly() {
  const session = await createClient()
  const { data: auth } = await session.auth.getUser()
  if (!auth.user) return { response: NextResponse.json({ error: 'Authentification requise.' }, { status: 401 }) } as const
  const { data: profile } = await session.from('user_profiles').select('id,role_id').eq('auth_user_id', auth.user.id).maybeSingle()
  if (!profile || Number(profile.role_id) !== 1) return { response: NextResponse.json({ error: 'Réservé à l’administrateur.' }, { status: 403 }) } as const
  return { profile } as const
}

export async function GET() {
  const auth = await adminOnly()
  if ('response' in auth) return auth.response
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.from('prospection_api_config')
      .select('sql_provider,sql_host,sql_port,sql_database,sql_username,encrypted_sql_password,sql_ssl,sql_schema,sql_table,sql_mapping,updated_at')
      .eq('id', true).maybeSingle()
    if (error) throw error
    return NextResponse.json({ config: {
      provider: data?.sql_provider ?? 'rest', host: data?.sql_host ?? '', port: data?.sql_port ?? 5432,
      database: data?.sql_database ?? '', username: data?.sql_username ?? '', passwordConfigured: Boolean(data?.encrypted_sql_password),
      ssl: data?.sql_ssl ?? true, schema: data?.sql_schema ?? 'public', table: data?.sql_table ?? '',
      mapping: data?.sql_mapping ?? {}, updatedAt: data?.updated_at ?? null,
    } }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('[prospection-sql-config] read failed:', error)
    return NextResponse.json({ error: 'Configuration SQL indisponible. Vérifiez la migration SQL Prospection.' }, { status: 503 })
  }
}

export async function PUT(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  const auth = await adminOnly()
  if ('response' in auth) return auth.response
  try {
    const body = await request.json()
    const password = typeof body.password === 'string' ? body.password.slice(0, 4000) : ''
    const currentConfig = validateSqlConnection({ ...body, password: password || 'temporary-validation' })
    const table = typeof body.table === 'string' ? body.table.trim() : ''
    if (!table || !/^[\w$-]{1,128}$/.test(table)) return NextResponse.json({ error: 'Choisissez une table source avant d’enregistrer.' }, { status: 400 })
    const rawMapping = body.mapping && typeof body.mapping === 'object' && !Array.isArray(body.mapping) ? body.mapping as Record<string, unknown> : {}
    const mapping: Record<string, string> = {}
    for (const [key, value] of Object.entries(rawMapping)) {
      if (!['name','firstName','lastName','email','phone','city','postalCode','address','country'].includes(key)) continue
      if (typeof value === 'string' && value && /^[\w$-]{1,128}$/.test(value)) mapping[key] = value
    }
    const admin = createAdminClient()
    const { data: current, error: readError } = await admin.from('prospection_api_config').select('encrypted_sql_password').eq('id', true).maybeSingle()
    if (readError) throw readError
    const encryptedPassword = password ? crypt(password) : current?.encrypted_sql_password ?? null
    if (!encryptedPassword) return NextResponse.json({ error: 'Le mot de passe de connexion est obligatoire.' }, { status: 400 })
    const { error } = await admin.from('prospection_api_config').upsert({
      id: true, sql_provider: currentConfig.provider, sql_host: currentConfig.host, sql_port: currentConfig.port,
      sql_database: currentConfig.database, sql_username: currentConfig.username, encrypted_sql_password: encryptedPassword,
      sql_ssl: currentConfig.ssl, sql_schema: currentConfig.schema, sql_table: table || null,
      sql_mapping: mapping, updated_by: Number(auth.profile.id), updated_at: new Date().toISOString(),
    }, { onConflict: 'id' })
    if (error) throw error
    return NextResponse.json({ success: true, passwordConfigured: true })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Enregistrement impossible.' }, { status: 400 })
  }
}

export async function DELETE(request: NextRequest) {
  const originError = sameOriginError(request)
  if (originError) return originError
  const auth = await adminOnly()
  if ('response' in auth) return auth.response
  const admin = createAdminClient()
  const { error } = await admin.from('prospection_api_config').update({ sql_provider: 'rest', sql_host: null, sql_port: null, sql_database: null, sql_username: null, encrypted_sql_password: null, sql_table: null, sql_mapping: {} }).eq('id', true)
  if (error) return NextResponse.json({ error: 'Impossible de désactiver la connexion SQL.' }, { status: 500 })
  return NextResponse.json({ success: true })
}
