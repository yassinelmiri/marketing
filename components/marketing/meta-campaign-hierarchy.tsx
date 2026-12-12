'use client'

import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

type Ad = { id: string; name: string; status: string; creative?: { name?: string; thumbnail_url?: string } }
type AdSet = { id: string; name: string; status: string; daily_budget?: string; lifetime_budget?: string }
type Group = { adset: AdSet; ads: Ad[] }

export function MetaCampaignHierarchy({ connectionId, campaignId }: { connectionId: number; campaignId: string }) {
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/social/meta/campaigns?level=adsets&connectionId=' + connectionId + '&campaignId=' + encodeURIComponent(campaignId), { cache: 'no-store', credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Ensembles publicitaires indisponibles.')
      const adsets: AdSet[] = Array.isArray(data.adsets) ? data.adsets : []
      const next = await Promise.all(adsets.map(async adset => {
        const adsResponse = await fetch('/api/social/meta/campaigns?level=ads&connectionId=' + connectionId + '&campaignId=' + encodeURIComponent(campaignId) + '&adSetId=' + encodeURIComponent(adset.id), { cache: 'no-store', credentials: 'same-origin' })
        const adsData = await adsResponse.json()
        if (!adsResponse.ok) throw new Error(adsData.error || 'Annonces indisponibles.')
        return { adset, ads: Array.isArray(adsData.ads) ? adsData.ads as Ad[] : [] }
      }))
      setGroups(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger la structure publicitaire.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [connectionId, campaignId])

  return <section style={{ gridColumn: '1 / -1', padding: 14, border: '1px solid var(--border,#334155)', borderRadius: 12, marginTop: 8 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <div><h3 style={{ fontSize: 14, margin: 0 }}>Ensembles publicitaires & annonces</h3><p style={{ fontSize: 11, color: 'var(--muted-foreground,#94a3b8)', margin: '4px 0 0' }}>Structure récupérée directement depuis Meta Ads.</p></div>
      <button type="button" className="workspace-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={14} /> Actualiser</button>
    </div>
    {loading ? <p style={{ fontSize: 12 }}>Chargement des ensembles et annonces…</p> : error ? <p role="alert" style={{ fontSize: 12, color: '#ef4444' }}>{error}</p> : groups.length === 0 ? <p style={{ fontSize: 12, color: 'var(--muted-foreground,#94a3b8)' }}>Aucun ensemble publicitaire retourné par Meta pour cette campagne.</p> : <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      {groups.map(group => <div key={group.adset.id} style={{ padding: 12, borderRadius: 10, background: 'rgba(148,163,184,.05)' }}>
        <strong style={{ fontSize: 13 }}>{group.adset.name}</strong><small style={{ display: 'block', color: 'var(--muted-foreground,#94a3b8)', marginTop: 3 }}>Ad Set · {group.adset.status} · {group.ads.length} annonce(s)</small>
        {group.ads.length > 0 && <div style={{ display: 'grid', gap: 6, marginTop: 9 }}>
          {group.ads.map(ad => <div key={ad.id} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: 8, border: '1px solid var(--border,#334155)', borderRadius: 8 }}>
            {ad.creative?.thumbnail_url && <img src={ad.creative.thumbnail_url} alt="Aperçu de la création publicitaire" style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 6 }} />}
            <span><strong style={{ display: 'block', fontSize: 12 }}>{ad.name}</strong><small style={{ color: 'var(--muted-foreground,#94a3b8)' }}>Ad · {ad.status}</small></span>
          </div>)}
        </div>}
      </div>)}
    </div>}
  </section>
}
