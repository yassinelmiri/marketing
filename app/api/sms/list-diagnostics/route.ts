import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { hasFullWorkspaceAccess } from '@/lib/api/workspace-access'
import { sameOriginError } from '@/lib/api/request-security'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 })
  const isAdmin = await hasFullWorkspaceAccess(user.role_id)
  if (!isAdmin && !(await hasPermission(user, 'sms.access'))) return NextResponse.json({ error: 'Accès SMS refusé.' }, { status: 403 })
  const listId = Number(request.nextUrl.searchParams.get('listId') || 0)
  if (!Number.isSafeInteger(listId) || listId < 1) return NextResponse.json({ error: 'Liste invalide.' }, { status: 400 })
  const canReadAllLists = await hasPermission(user, 'listes.read')
  const access = await db.query(
    `SELECT id FROM listes WHERE id=$1 AND ($2::boolean OR created_by=$3 OR EXISTS (
       SELECT 1 FROM campagne_listes cl JOIN campagnes c ON c.id=cl.campagne_id
       LEFT JOIN campagne_membres cm ON cm.campagne_id=c.id AND cm.user_id=$3
       WHERE cl.liste_id=listes.id AND (c.user_id=$3 OR cm.user_id=$3)))`,
    [listId, isAdmin || canReadAllLists, user.id],
  )
  if (!access.rowCount) return NextResponse.json({ error: 'Liste introuvable ou accès refusé.' }, { status: 404 })
  const result = await db.query(
    `WITH members AS (
       SELECT c.id,
         EXISTS (SELECT 1 FROM sms_contact_consents sc WHERE sc.contact_id=c.id AND sc.status='granted' AND sc.consented_at IS NOT NULL AND sc.revoked_at IS NULL) AS consent_ok,
         EXISTS (
           SELECT 1 FROM sms_suppressions s
           WHERE regexp_replace(trim(coalesce(s.phone_e164,'')), '[[:space:]().-]', '', 'g') IN (
             regexp_replace(trim(coalesce(c.mobile,'')), '[[:space:]().-]', '', 'g'),
             regexp_replace(trim(coalesce(c.telephone,'')), '[[:space:]().-]', '', 'g')
           )
         ) AS suppressed,
         EXISTS (
           SELECT 1 FROM (VALUES (trim(coalesce(c.mobile,''))), (trim(coalesce(c.telephone,'')))) p(phone)
           WHERE regexp_replace(p.phone, '[[:space:]().-]', '', 'g') ~ '^\\+[1-9][0-9]{7,14}
       FROM contacts c JOIN liste_contacts lc ON lc.contact_id=c.id WHERE lc.liste_id=$1
     )
     SELECT count(*)::int AS total,
       count(*) FILTER (WHERE has_e164)::int AS valid_e164,
       count(*) FILTER (WHERE has_local_ma)::int AS local_moroccan_format,
       count(*) FILTER (WHERE consent_ok)::int AS consent_active,
       count(*) FILTER (WHERE suppressed)::int AS suppressed,
       count(*) FILTER (WHERE has_e164 AND consent_ok AND NOT suppressed)::int AS eligible
     FROM members`, [listId],
  )
  return NextResponse.json({ diagnostics: result.rows[0] }, { headers: { 'Cache-Control': 'private, no-store' } })
}

         ) AS has_e164,
         EXISTS (
           SELECT 1 FROM (VALUES (trim(coalesce(c.mobile,''))), (trim(coalesce(c.telephone,'')))) p(phone)
           WHERE regexp_replace(p.phone, '[^0-9]', '', 'g') ~ '^0[5-7][0-9]{8}
       FROM contacts c JOIN liste_contacts lc ON lc.contact_id=c.id WHERE lc.liste_id=$1
     )
     SELECT count(*)::int AS total,
       count(*) FILTER (WHERE has_e164)::int AS valid_e164,
       count(*) FILTER (WHERE has_local_ma)::int AS local_moroccan_format,
       count(*) FILTER (WHERE consent_ok)::int AS consent_active,
       count(*) FILTER (WHERE suppressed)::int AS suppressed,
       count(*) FILTER (WHERE has_e164 AND consent_ok AND NOT suppressed)::int AS eligible
     FROM members`, [listId],
  )
  return NextResponse.json({ diagnostics: result.rows[0] }, { headers: { 'Cache-Control': 'private, no-store' } })
}

         ) AS has_local_ma
       FROM contacts c JOIN liste_contacts lc ON lc.contact_id=c.id WHERE lc.liste_id=$1
     )
     SELECT count(*)::int AS total,
       count(*) FILTER (WHERE has_e164)::int AS valid_e164,
       count(*) FILTER (WHERE has_local_ma)::int AS local_moroccan_format,
       count(*) FILTER (WHERE consent_ok)::int AS consent_active,
       count(*) FILTER (WHERE suppressed)::int AS suppressed,
       count(*) FILTER (WHERE has_e164 AND consent_ok AND NOT suppressed)::int AS eligible
     FROM members`, [listId],
  )
  return NextResponse.json({ diagnostics: result.rows[0] }, { headers: { 'Cache-Control': 'private, no-store' } })
}
