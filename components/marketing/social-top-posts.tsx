'use client'

import { useEffect, useState } from 'react'
import { RefreshCw, TrendingUp } from 'lucide-react'

type RankedPost = {
  id: number; platform: string; accountName: string; caption: string; publishedAt: string | null
  mediaUrl: string | null; metrics: { impressions: number | null; reach: number | null; engagements: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null }
  engagementRate: number | null
}

export function SocialTopPosts({ range }: { range: string }) {
  const [posts, setPosts] = useState<RankedPost[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [sampled, setSampled] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      setLoading(true)
      setError('')
      try {
        const response = await fetch('/api/social/top-posts?range=' + encodeURIComponent(range), {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Classement des publications indisponible.')

        setPosts(Array.isArray(data.posts) ? data.posts : [])
        setWarnings(Array.isArray(data.errors) ? data.errors : [])
        setSampled(Number(data.sampledPosts || 0))
      } catch (e) {
        if (controller.signal.aborted) return
        setError(e instanceof Error ? e.message : 'Impossible de charger le classement.')
        setPosts([])
        setWarnings([])
        setSampled(0)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void load()
    return () => controller.abort()
  }, [range, refreshKey])

  const number = (value: number | null) => value === null ? 'N/D' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)
  return <section style={{ marginTop: 18, padding: 16, border: '1px solid var(--border,#334155)', borderRadius: 14 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <div><h3 style={{ margin: 0, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}><TrendingUp size={17}/> Publications les plus performantes</h3><p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--muted-foreground,#94a3b8)' }}>Classement selon les interactions réellement remontées par Meta · {sampled} publications analysées.</p></div>
      <button type="button" className="workspace-secondary" onClick={() => setRefreshKey(value => value + 1)} disabled={loading} aria-label="Actualiser le classement"><RefreshCw size={14}/> Actualiser</button>
    </div>
    {loading ? <p role="status" aria-live="polite" style={{ fontSize: 12 }}>Analyse des publications publiées…</p> : error ? <p role="alert" style={{ color: '#ef4444', fontSize: 12 }}>{error}</p> : posts.length === 0 ? <div style={{ marginTop: 12, padding: 14, borderRadius: 10, background: 'rgba(148,163,184,.06)' }}><strong style={{ fontSize: 13 }}>Aucune donnée de classement disponible</strong><p style={{ margin: '5px 0 0', fontSize: 12, color: 'var(--muted-foreground,#94a3b8)' }}>Le classement apparaîtra lorsque des publications Facebook ou Instagram auront été publiées via la plateforme et que Meta autorisera leurs statistiques.</p></div> : <div style={{ display: 'grid', gap: 9, marginTop: 13 }}>
      {posts.map((post, index) => <article key={post.id} style={{ display: 'grid', gridTemplateColumns: 'auto 54px minmax(0,1fr) auto', alignItems: 'center', gap: 11, padding: 11, border: '1px solid var(--border,#334155)', borderRadius: 11 }}>
        <strong style={{ width: 27, height: 27, borderRadius: 8, display: 'grid', placeItems: 'center', background: 'rgba(59,130,246,.10)', fontSize: 12 }}>#{index + 1}</strong>
        {post.mediaUrl ? <img src={post.mediaUrl} alt="Média de la publication" loading="lazy" decoding="async" style={{ width: 54, height: 54, objectFit: 'cover', borderRadius: 8 }} /> : <div aria-hidden="true" style={{ width: 54, height: 54, borderRadius: 8, display: 'grid', placeItems: 'center', background: 'rgba(148,163,184,.1)', fontSize: 10 }}>Post</div>}
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: 12 }}>{post.accountName} · {post.platform === 'instagram' ? 'Instagram' : 'Facebook'}</strong>
          <p style={{ margin: '4px 0', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--muted-foreground,#94a3b8)' }}>{post.caption}</p>
          <small style={{ color: 'var(--muted-foreground,#94a3b8)' }}>{post.publishedAt ? new Date(post.publishedAt).toLocaleDateString('fr-FR') : 'Date non disponible'}</small>
        </div>
        <div style={{ textAlign: 'right', fontSize: 11, display: 'grid', gap: 3 }}><strong style={{ fontSize: 14 }}>{number(post.metrics.engagements)}</strong><span>Interactions</span><span>Couverture {number(post.metrics.reach)}</span><span>Engagement {post.engagementRate === null ? 'N/D' : post.engagementRate + '%'}</span></div>
      </article>)}
    </div>}
    {warnings.length > 0 && <details style={{ marginTop: 10, fontSize: 11, color: 'var(--muted-foreground,#94a3b8)' }}><summary>{warnings.length} publication(s) sans statistiques accessibles</summary><ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></details>}
  </section>
}
