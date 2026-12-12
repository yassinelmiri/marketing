"use client"

import { useEffect, useRef, useState } from "react"

type PageRow = {
  connectionId: number
  pageId: string
  pageName: string
  impressions: number | null
  reach: number | null
  engagements: number | null
  clicks: number | null
  engagementRate: number | null
  availableMetrics: number
  errors: string[]
}
type Payload = {
  range: string
  since: string
  until: string
  totals: { impressions: number; reach: number; engagements: number; clicks: number }
  engagementRate: number | null
  pages: PageRow[]
  summary: { connectedPages: number; successfulPages: number; incompletePages: number; failedPages: number }
  errors: string[]
  syncedAt: string
}

export function FacebookPagePerformance({ userId, range, refreshKey, connectionsKey }: { userId: number; range: string; refreshKey: number; connectionsKey: string }) {
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [cacheLabel, setCacheLabel] = useState("")
  const previousRefreshKey = useRef(refreshKey)
  const number = (value: number | null) => value === null ? "N/D" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value)
  const cacheKey = "marketflow:meta-page-performance:" + userId + ":" + range + ":" + connectionsKey

  useEffect(() => {
    let active = true
    const maxAge = 15 * 60 * 1000
    const forceRefresh = previousRefreshKey.current !== refreshKey
    previousRefreshKey.current = refreshKey
    const load = async () => {
      setError("")
      if (!forceRefresh) {
        try {
          const raw = window.localStorage.getItem(cacheKey)
          if (raw) {
            const cached = JSON.parse(raw) as { savedAt: number; data: Payload }
            if (cached.data && Date.now() - cached.savedAt < maxAge) {
              setData(cached.data)
              setCacheLabel("Cache local · " + new Date(cached.data.syncedAt).toLocaleString("fr-FR"))
              return
            }
          }
        } catch { /* Cache unavailable: fetch fresh data. */ }
      }
      setLoading(true)
      try {
        const response = await fetch("/api/social/meta/pages-performance?range=" + encodeURIComponent(range), { cache: "no-store", credentials: "same-origin" })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || "Statistiques Facebook indisponibles.")
        if (!active) return
        setData(result)
        setCacheLabel("Mis à jour · " + new Date(result.syncedAt).toLocaleString("fr-FR"))
        try { window.localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), data: result })) } catch { /* Storage quota or privacy mode: keep data in memory. */ }
        if (Array.isArray(result.errors) && result.errors.length) setError(result.errors.slice(0, 4).join(" · "))
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Erreur de chargement.")
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [cacheKey, range, refreshKey])

  return (
    <section className="social-dashboard-panel" style={{ marginTop: 16, padding: 16, border: "1px solid var(--border,#334155)", borderRadius: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <span className="settings-eyebrow">PERFORMANCE ORGANIQUE FACEBOOK</span>
          <h3 style={{ margin: "5px 0" }}>Comparaison de toutes les Pages Facebook</h3>
          <p style={{ margin: 0, fontSize: 12, color: "var(--muted-foreground,#94a3b8)" }}>Classement par engagements réels, avec le taux d’engagement pour mesurer l’efficacité de chaque page.</p>
        </div>
        <span style={{ fontSize: 11, color: "var(--muted-foreground,#94a3b8)" }}>{loading ? "Synchronisation Meta…" : cacheLabel}</span>
      </div>
      {data && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 9, marginTop: 14 }}>
        {[
          { label: "Pages connectées", value: data.summary.connectedPages },
          { label: "Pages avec données", value: data.summary.successfulPages },
          { label: "Engagements", value: number(data.totals.engagements) },
          { label: "Taux d’engagement", value: data.engagementRate === null ? "N/D" : data.engagementRate.toFixed(2) + "%" },
        ].map(item => <div key={item.label} style={{ padding: 12, border: "1px solid var(--border,#334155)", borderRadius: 11 }}>
          <small style={{ color: "var(--muted-foreground,#94a3b8)" }}>{item.label}</small>
          <strong style={{ display: "block", fontSize: 21, marginTop: 5 }}>{item.value}</strong>
        </div>)}
      </div>}
      {error && <div role="alert" style={{ marginTop: 12, padding: 10, borderRadius: 10, border: "1px solid rgba(245,158,11,.35)", background: "rgba(245,158,11,.07)", fontSize: 12 }}>{error}</div>}
      {loading && !data && <p style={{ fontSize: 13, marginTop: 14 }}>Chargement de toutes les Pages Facebook…</p>}
      {!loading && !data && <p style={{ fontSize: 13, marginTop: 14, color: "var(--muted-foreground,#94a3b8)" }}>Aucune donnée disponible. Vérifiez les Pages Facebook connectées.</p>}
      {data && data.pages.length > 0 && <div style={{ overflowX: "auto", marginTop: 14 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 680 }}>
          <thead><tr>{["Rang", "Page Facebook", "Impressions", "Couverture", "Engagements", "Clics", "Engagement rate", "Données"].map(label =>
            <th key={label} style={{ padding: "10px 8px", textAlign: "left", borderBottom: "1px solid var(--border,#334155)", color: "var(--muted-foreground,#94a3b8)", whiteSpace: "nowrap" }}>{label}</th>
          )}</tr></thead>
          <tbody>{data.pages.map((page, index) => <tr key={page.connectionId}>
            <td style={{ padding: "11px 8px", borderBottom: "1px solid var(--border,#334155)" }}>{index === 0 && page.engagements !== null ? "🏆 1" : index + 1}</td>
            <td style={{ padding: "11px 8px", borderBottom: "1px solid var(--border,#334155)", fontWeight: 650 }}>{page.pageName}</td>
            <td style={{ padding: "11px 8px", borderBottom: "1px solid var(--border,#334155)" }}>{number(page.impressions)}</td>
            <td style={{ padding: "11px 8px", borderBottom: "1px solid var(--border,#334155)" }}>{number(page.reach)}</td>
            <td style={{ padding: "11px 8px", borderBottom: "1px solid var(--border,#334155)" }}>{number(page.engagements)}</td>
            <td style={{ padding: "11px 8px", borderBottom: "1px solid var(--border,#334155)" }}>{number(page.clicks)}</td>
            <td style={{ padding: "11px 8px", borderBottom: "1px solid var(--border,#334155)" }}>{page.engagementRate === null ? "N/D" : page.engagementRate.toFixed(2) + "%"}</td>
            <td style={{ padding: "11px 8px", borderBottom: "1px solid var(--border,#334155)", color: page.availableMetrics === 4 ? "#16a34a" : "#d97706" }}>{page.availableMetrics}/4</td>
          </tr>)}</tbody>
        </table>
        <p style={{ fontSize: 11, color: "var(--muted-foreground,#94a3b8)", marginTop: 9 }}>Le classement privilégie le volume d’engagements, puis le taux d’engagement. N/D signifie que Meta n’a pas fourni la métrique. Les dépenses, le CTR et le CPC restent analysés séparément via les comptes publicitaires.</p>
      </div>}
      {data && data.summary.failedPages > 0 && <p style={{ fontSize: 11, color: "#d97706", marginTop: 9 }}>{data.summary.failedPages} page(s) sans métrique exploitable : vérifiez les autorisations Meta.</p>}
    </section>
  )
}
