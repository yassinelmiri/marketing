import 'server-only'

import { db } from '@/lib/db'

const DEFAULT_CAMPAIGN_TYPES = [
  ['E-mail', 'email', 'Campagne de communication par e-mail', 'Mail'],
  ['SMS', 'sms', 'Campagne de communication par SMS', 'MessageSquare'],
  ['Réseaux sociaux', 'social', 'Publication et promotion sur les réseaux sociaux', 'Share2'],
  ['WhatsApp', 'whatsapp', 'Campagne WhatsApp', 'MessageCircle'],
  ['Générale', 'general', 'Campagne marketing générale', 'Megaphone'],
] as const

export async function ensureDefaultCampaignTypes(): Promise<void> {
  await db.query(
    `INSERT INTO type_campagnes (nom,code,description,icone,actif)
     SELECT item.nom,item.code,item.description,item.icone,true
       FROM unnest($1::text[],$2::text[],$3::text[],$4::text[])
         AS item(nom,code,description,icone)
     ON CONFLICT (code) DO NOTHING`,
    [
      DEFAULT_CAMPAIGN_TYPES.map(([name]) => name),
      DEFAULT_CAMPAIGN_TYPES.map(([, code]) => code),
      DEFAULT_CAMPAIGN_TYPES.map(([, , description]) => description),
      DEFAULT_CAMPAIGN_TYPES.map(([, , , icon]) => icon),
    ],
  )
  const active = await db.query('SELECT 1 FROM type_campagnes WHERE actif=true LIMIT 1')
  if (!active.rowCount) {
    await db.query("UPDATE type_campagnes SET actif=true WHERE code='general'")
  }
}

export async function resolveCampaignTypeId(value: unknown): Promise<number> {
  const requestedId = Number(value)
  if (Number.isSafeInteger(requestedId) && requestedId > 0) {
    const requested = await db.query(
      'SELECT id FROM type_campagnes WHERE id=$1 AND actif=true LIMIT 1',
      [requestedId],
    )
    if (requested.rows[0]) return Number(requested.rows[0].id)
  }

  let fallback = await db.query(
    'SELECT id FROM type_campagnes WHERE actif=true ORDER BY id ASC LIMIT 1',
  )
  if (fallback.rows[0]) return Number(fallback.rows[0].id)

  await ensureDefaultCampaignTypes()
  fallback = await db.query(
    'SELECT id FROM type_campagnes WHERE code=$1 AND actif=true LIMIT 1',
    ['general'],
  )
  if (!fallback.rows[0]) throw new Error('Aucun type de campagne actif n’est disponible.')
  return Number(fallback.rows[0].id)
}
