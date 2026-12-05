import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

/**
 * POST /api/sms/send
 * Body option A (فردي): { to: "+2126...", body: "..." }
 * Body option B (قائمة): { listId: 12, body: "...", name?: "..." }
 */
export async function POST(request: NextRequest) {
  const origin = sameOriginError(request)
  if (origin) return origin

  const user = await getCurrentUser()
  if (!user) return bad('Connexion requise.', 401)
  const full = await hasFullWorkspaceAccess(user.role_id)
  if (!full && !(await hasPermission(user, 'sms.access'))) return bad('Accès SMS refusé.', 403)

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return bad('Requête invalide.') }

  const text = String(body.body ?? '').trim()
  if (!text) return bad('Message vide.')
  if (text.length > 1000) return bad('Message trop long (1000 caractères max).')

  // حالة فردية
  if (body.to) {
    const to = String(body.to).trim()
    if (!/^\+?[0-9\s-]{6,20}$/.test(to)) return bad('Numéro invalide.')
    const result = await db.query<{ id: string }>(
      `INSERT INTO sms_messages(user_id, to_number, body)
       VALUES ($1,$2,$3) RETURNING id`,
      [user.id, to, text],
    )
    return NextResponse.json({ queued: 1, messageId: result.rows[0].id }, { status: 201 })
  }

  // حالة قائمة
  const listId = Number(body.listId)
  if (!listId) return bad('Liste ou numéro requis.')

  const contacts = await db.query<{ phone: string }>(
    `SELECT phone FROM contacts WHERE list_id = $1 AND phone IS NOT NULL`,
    [listId],
  )
  if (!contacts.rowCount) return bad('Aucun contact dans cette liste.', 404)

  const campaignName = String(body.name ?? `Campagne ${new Date().toISOString()}`)
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const campaign = await client.query<{ id: string }>(
      `INSERT INTO sms_campaigns(user_id, name, body, list_id, status, total)
       VALUES ($1,$2,$3,$4,'queued',$5) RETURNING id`,
      [user.id, campaignName, text, listId, contacts.rowCount],
    )
    const campaignId = campaign.rows[0].id
    for (const c of contacts.rows) {
      await client.query(
        `INSERT INTO sms_messages(user_id, campaign_id, to_number, body)
         VALUES ($1,$2,$3,$4)`,
        [user.id, campaignId, c.phone, text],
      )
    }
    await client.query('COMMIT')
    return NextResponse.json({ campaignId, total: contacts.rowCount }, { status: 201 })
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    client.release()
  }
}