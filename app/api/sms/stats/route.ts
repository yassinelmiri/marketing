import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })

  const full = await hasFullWorkspaceAccess(user.role_id)
  if (!full && !(await hasPermission(user, 'sms.access'))) {
    return NextResponse.json({ error: 'Accès SMS refusé.' }, { status: 403 })
  }

  const result = await db.query<{ sent: string; pending: string; failed: string }>(
    `SELECT
       count(*) FILTER (WHERE status = 'sent')    AS sent,
       count(*) FILTER (WHERE status IN ('pending','claimed')) AS pending,
       count(*) FILTER (WHERE status = 'failed')  AS failed
     FROM sms_messages
     WHERE user_id = $1`,
    [user.id],
  )
  const r = result.rows[0]
  return NextResponse.json(
    {
      sent: Number(r?.sent ?? 0),
      pending: Number(r?.pending ?? 0),
      failed: Number(r?.failed ?? 0),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}