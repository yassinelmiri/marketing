"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { RefreshCw, Eye, Users, MousePointerClick, Activity, AlertTriangle, ServerCrash } from "lucide-react"
import { readSessionCache, writeSessionCache } from "@/lib/session-cache"
import { MetaSmartAnalyst } from "./meta-smart-analyst"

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
  daily: Array<{ date: string; impressions: number; reach: number; engagements: number; clicks: number }>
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

const fmt = (v: number | null | undefined) =>
  v === null || v === undefined ? "N/D" : new Intl.NumberFormat("fr-FR").format(v)

const PAGE_ANALYTICS_CACHE_TTL = 15 * 60 * 1000

/* ---------- Fetch robuste : gère les réponses HTML (404 / 500 / login) ---------- */
async function safeJsonFetch(url: string, init?: RequestInit): Promise<{ ok: true; data: unknown } | { ok: false; status: number; message: string }> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible. Vérifiez votre connexion." }
  }

  const contentType = res.headers.get("content-type") || ""
  const isJson = contentType.includes("application/json") || contentType.includes("+json")

  // Réponse non-JSON → on lit un extrait pour diagnostiquer
  if (!isJson) {
    let snippet = ""
    try {
      const text = await res.text()
      snippet = text.slice(0, 180).replace(/\s+/g, " ").trim()
    } catch { /* ignore */ }

    if (res.status === 404 || snippet.startsWith("<!DOCTYPE") || snippet.startsWith("<html")) {
      return {
        ok: false,
        status: res.status || 404,
        message:
          `L'endpoint ${url} ne renvoie pas du JSON (HTTP ${res.status || "?"}). ` +
          `Il est probablement absent ou renvoie une page d'erreur HTML. ` +
          `Vérifiez que la route API existe côté serveur.`,
      }
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: res.status, message: "Session expirée ou accès refusé. Reconnectez-vous." }
    }
    if (res.status >= 500) {
      return { ok: false, status: res.status, message: `Erreur serveur (HTTP ${res.status}). Consultez les logs Next.js.` }
    }
    return { ok: false, status: res.status, message: `Réponse inattendue (HTTP ${res.status}).` }
  }

  try {
    const data = await res.json()
    if (!res.ok) {
      const msg = (data && typeof data === "object" && "error" in data && typeof (data as { error?: unknown }).error === "string")
        ? (data as { error: string }).error
        : `Erreur HTTP ${res.status}.`
      return { ok: false, status: res.status, message: msg }
    }
    return { ok: true, data }
  } catch {
    return { ok: false, status: res.status, message: "JSON invalide renvoyé par le serveur." }
  }
}

/* ---------- Donut SVG réutilisable ---------- */
export function Donut({
  data,
  size = 168,
  thickness = 18,
  centerLabel,
  centerValue,
}: {
  data: Array<{ label: string; value: number; color: string }>
  size?: number
  thickness?: number
  centerLabel?: string
  centerValue?: string | number
}) {
  const total = data.reduce((s, d) => s + Math.max(0, d.value), 0)
  const radius = (size - thickness) / 2
  const circ = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className="sm-donut-wrap">
      <div className="sm-donut" style={{ width: size, height: size }}>
        <svg width={size} height={size} role="img" aria-label={centerLabel ? `Diagramme: ${centerLabel}` : "Diagramme circulaire"}>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(148,163,184,.14)" strokeWidth={thickness} />
          {total > 0 &&
            data.map((d, i) => {
              const frac = Math.max(0, d.value) / total
              const len = frac * circ
              const dash = `${len} ${circ - len}`
              const el = (
                <circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={d.color}
                  strokeWidth={thickness}
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  style={{ transition: "stroke-dasharray .5s ease" }}
                >
                  <title>{`${d.label}: ${fmt(d.value)} (${(frac * 100).toFixed(1)}%)`}</title>
                </circle>
              )
              offset += len
              return el
            })}
        </svg>
        <div className="sm-donut__center">
          <strong>{centerValue ?? fmt(total)}</strong>
          {centerLabel && <span>{centerLabel}</span>}
        </div>
      </div>
      <div className="sm-legend">
        {data.map((d, i) => {
          const pct = total > 0 ? (Math.max(0, d.value) / total) * 100 : 0
          return (
            <div className="sm-legend__item" key={i}>
              <span className="sm-legend__dot" style={{ background: d.color }} />
              <span className="sm-legend__label" title={d.label}>{d.label}</span>
              <span className="sm-legend__value">{fmt(d.value)} · {pct.toFixed(0)}%</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function FacebookPagePerformance({
  userId,
  range,
  refreshKey,
  connectionsKey,
  selectedConnectionId,
}: {
  userId: number
  range: string
  refreshKey: number
  connectionsKey: string
  selectedConnectionId: string
}) {
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [endpointMissing, setEndpointMissing] = useState(false)
  const [chartMetric, setChartMetric] = useState<"impressions" | "reach" | "engagements" | "clicks">("impressions")
  const [chartGrouping, setChartGrouping] = useState<"day" | "week" | "month">("day")
  const reqRef = useRef(0)
  const lastRefreshKeyRef = useRef(refreshKey)

  const load = useCallback((force = false) => {
    const reqId = ++reqRef.current
    const parentRequestedRefresh = lastRefreshKeyRef.current !== refreshKey
    lastRefreshKeyRef.current = refreshKey
    if (!connectionsKey) {
      setData(null)
      setError("")
      setEndpointMissing(false)
      setLoading(false)
      return
    }

    const cacheKey = `social-page-performance:v5:${userId}:${connectionsKey}:${range}`
    let hasCachedData = false
    let cachedNeedsPermissionRefresh = false
    try {
      const cached = readSessionCache<Payload>(cacheKey)
      if (cached) {
        cachedNeedsPermissionRefresh = cached.errors?.some(message =>
          /pages_read_engagement|pages_read_user_content|impersonating a user's page/i.test(message),
        ) ?? false
        if (!cachedNeedsPermissionRefresh) {
          setData(cached)
          setError("")
          hasCachedData = true
        }
      }
    } catch { /* cache is optional */ }
    setLoading(!hasCachedData)
    setError("")
    setEndpointMissing(false)

    safeJsonFetch(
      `/api/social/meta/pages-performance?range=${encodeURIComponent(range)}&refresh=${force || parentRequestedRefresh || cachedNeedsPermissionRefresh ? 1 : 0}`,
      { cache: "no-store", credentials: "same-origin" },
    )
      .then((result) => {
        if (reqRef.current !== reqId) return
        if (!result.ok) {
          if (result.status === 404 || result.message.includes("pas du JSON")) {
            setEndpointMissing(true)
            if (!hasCachedData) setData(null)
            setError("")
            return
          }
          setError(result.message)
          if (!hasCachedData) setData(null)
          return
        }
        const payload = result.data as Payload
        if (!payload || !payload.summary || !Array.isArray(payload.pages)) {
          setError("Réponse API inattendue (structure non conforme).")
          if (!hasCachedData) setData(null)
          return
        }
        setData(payload)
        writeSessionCache(cacheKey, payload, PAGE_ANALYTICS_CACHE_TTL)
      })
      .finally(() => {
        if (reqRef.current === reqId) setLoading(false)
      })
  }, [range, refreshKey, connectionsKey, userId])

  useEffect(() => { load() }, [load])

  const visiblePages = useMemo(() => {
    const filtered = data?.pages.filter(page => selectedConnectionId === "all" || String(page.connectionId) === selectedConnectionId) ?? []
    const unique = new Map<string, PageRow>()
    for (const page of filtered) {
      const current = unique.get(String(page.pageId))
      if (!current || page.availableMetrics > current.availableMetrics) unique.set(String(page.pageId), page)
    }
    return Array.from(unique.values())
  }, [data, selectedConnectionId])
  const visibleTotals = useMemo(() => visiblePages.reduce((acc, page) => {
    for (const key of ["impressions", "reach", "engagements", "clicks"] as const) {
      if (page[key] !== null) acc[key] += page[key] as number
    }
    return acc
  }, { impressions: 0, reach: 0, engagements: 0, clicks: 0 }), [visiblePages])
  const chartData = useMemo(() => {
    if (!data) return []
    const byDate = new Map<string, { date: string; value: number }>()
    for (const page of visiblePages) {
      for (const point of page.daily ?? []) {
        const date = new Date(point.date + "T12:00:00Z")
        if (!Number.isFinite(date.getTime())) continue
        if (chartGrouping === "week") {
          const day = (date.getUTCDay() + 6) % 7
          date.setUTCDate(date.getUTCDate() - day)
        } else if (chartGrouping === "month") {
          date.setUTCDate(1)
        }
        const key = date.toISOString().slice(0, 10)
        const row = byDate.get(key) ?? { date: key, value: 0 }
        row.value += point[chartMetric] ?? 0
        byDate.set(key, row)
      }
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date))
  }, [data, visiblePages, chartMetric, chartGrouping])
  const chartMax = Math.max(1, ...chartData.map(point => point.value))

  const donutData = useMemo(() => {
    if (!data) return []
    const ok = visiblePages.filter(page => page.availableMetrics === 4).length
    const failed = visiblePages.filter(page => page.availableMetrics === 0).length
    const incomplete = visiblePages.length - ok - failed
    return [
      { label: "Pages OK", value: ok, color: "#22c55e" },
      { label: "Partielles", value: incomplete, color: "#f59e0b" },
      { label: "Échecs", value: failed, color: "#ef4444" },
    ].filter((d) => d.value > 0)
  }, [data, visiblePages])

  if (!connectionsKey) {
    return (
      <div className="sm-empty" style={{ marginTop: 16 }}>
        <h3>Aucune Page Facebook connectée</h3>
        <p style={{ margin: 0 }}>Connectez Meta Business pour importer vos Pages et afficher leurs performances organiques.</p>
      </div>
    )
  }

  return (
    <section className="sm-panel sm-panel--tight" style={{ marginTop: 16 }} aria-label="Performance des Pages Facebook">
      <div className="sm-section-head">
        <div>
          <h4>Performance des Pages Facebook</h4>
          <p>Données organiques Meta Insights · {range === "last_7d" ? "7 jours" : range === "last_90d" ? "90 jours" : "30 jours"}</p>
        </div>
        <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={() => load(true)} disabled={loading}>
          <RefreshCw size={13} /> {loading ? "Sync…" : "Actualiser"}
        </button>
      </div>

      {/* Endpoint manquant : message doux, pas de carte rouge alarmante */}
      {endpointMissing && (
        <div className="sm-alert" style={{ background: "rgba(148,163,184,.08)", border: "1px solid var(--sm-border-strong)", color: "var(--sm-text-muted)", marginTop: 12 }}>
          <ServerCrash size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong style={{ display: "block", fontSize: 12.5, color: "var(--sm-text)", marginBottom: 4 }}>
              Statistiques de Pages indisponibles
            </strong>
            <span style={{ fontSize: 11.5, lineHeight: 1.55 }}>
              L'endpoint <code>/api/social/meta/pages-performance</code> n'est pas encore déployé ou renvoie une page HTML.
              Les autres données Meta Ads restent disponibles ci-dessous.
            </span>
          </div>
        </div>
      )}

      {/* Vraie erreur (401, 500, JSON invalide…) */}
      {error && !endpointMissing && (
        <div className="sm-alert sm-alert--error" role="alert">
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            {error}
            <p style={{ margin: "6px 0 0", fontSize: 11.5, color: "var(--sm-text-muted)" }}>
              Vérifiez l'autorisation read_insights et le rôle d'analyse sur vos Pages.
            </p>
          </div>
        </div>
      )}

      {loading && !data && !endpointMissing && <p className="sm-muted" style={{ marginTop: 14 }}>Chargement des statistiques…</p>}

      {data && (
        <>
          <div className="sm-kpi-grid" style={{ marginTop: 16 }}>
            {[
              { label: "Vues de contenu", value: visiblePages.some(page => page.impressions !== null) ? visibleTotals.impressions : null, icon: Eye, color: "#f97316" },
              { label: "Spectateurs uniques", value: visiblePages.some(page => page.reach !== null) ? visibleTotals.reach : null, icon: Users, color: "#a78bfa" },
              { label: "Interactions", value: visiblePages.some(page => page.engagements !== null) ? visibleTotals.engagements : null, icon: Activity, color: "#22c55e" },
              { label: "Clics sur les publications", value: visiblePages.some(page => page.clicks !== null) ? visibleTotals.clicks : null, icon: MousePointerClick, color: "#3b82f6" },
            ].map((kpi) => {
              const Icon = kpi.icon
              return (
                <div key={kpi.label} className="sm-kpi" style={{ ["--kpi-color" as string]: kpi.color }}>
                  <div className="sm-kpi__head">
                    <span>{kpi.label}</span>
                    <Icon size={15} style={{ opacity: 0.7 }} />
                  </div>
                  <strong className="sm-kpi__value">{fmt(kpi.value)}</strong>
                </div>
              )
            })}
          </div>

          {data.engagementRate !== null && (
            <p className="sm-muted" style={{ marginTop: 10 }}>
              Taux d'engagement global : <strong style={{ color: "var(--sm-orange-400)" }}>{((visibleTotals.engagements / visibleTotals.reach) * 100).toFixed(2)}%</strong>
            </p>
          )}

          <section className="sm-panel sm-panel--tight" style={{ marginTop: 18 }} aria-label="Évolution des performances des Pages Facebook">
            <div className="sm-section-head">
              <div><h4>Évolution des Pages</h4><p>Comparaison des données organiques sur la période sélectionnée</p></div>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                <select aria-label="Indicateur du graphique" value={chartMetric} onChange={e => setChartMetric(e.target.value as typeof chartMetric)}>
                  <option value="impressions">Vues</option><option value="reach">Couverture</option><option value="engagements">Interactions</option><option value="clicks">Clics</option>
                </select>
                <div role="group" aria-label="Regroupement du graphique" style={{ display: "flex", gap: 4 }}>
                  <button type="button" className={"sm-btn sm-btn--sm " + (chartGrouping === "day" ? "sm-btn--primary" : "sm-btn--secondary")} onClick={() => setChartGrouping("day")}>Jour</button>
                  <button type="button" className={"sm-btn sm-btn--sm " + (chartGrouping === "week" ? "sm-btn--primary" : "sm-btn--secondary")} onClick={() => setChartGrouping("week")}>Semaine</button>
                  <button type="button" className={"sm-btn sm-btn--sm " + (chartGrouping === "month" ? "sm-btn--primary" : "sm-btn--secondary")} onClick={() => setChartGrouping("month")}>Mois</button>
                </div>
              </div>
            </div>
            {chartData.length ? <>
              <div className="sm-daily-chart" style={{ height: 190, gap: 6 }}>
                {chartData.map(point => <div key={point.date} className="sm-daily-column" title={point.date + " · " + fmt(point.value)}>
                  <div className="sm-daily-bars"><i style={{ height: Math.max(3, point.value / chartMax * 100) + "%" }} /></div>
                  <small>{chartGrouping === "month" ? new Date(point.date + "T12:00:00Z").toLocaleDateString("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" }) : new Date(point.date + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "2-digit", month: "short", timeZone: "UTC" })}</small>
                </div>)}
              </div>
              <div className="sm-chart-legend"><span><i />{chartMetric === "impressions" ? "Vues" : chartMetric === "reach" ? "Couverture" : chartMetric === "engagements" ? "Interactions" : "Clics"}</span><span>{chartData.length} {chartGrouping === "day" ? "jours" : chartGrouping === "week" ? "semaines" : "mois"} · Total : <strong>{fmt(chartData.reduce((sum, point) => sum + point.value, 0))}</strong></span></div>
            </> : <p className="sm-chart-empty">Meta n’a retourné aucune série quotidienne pour ces Pages sur cette période.</p>}
          </section>

          <div className="sm-grid" style={{ marginTop: 20 }}>
            <div>
              <h4 style={{ margin: "0 0 12px", fontSize: 14 }}>Classement des Pages · interactions</h4>
              <Donut
                data={donutData}
                size={168}
                centerLabel={`Page(s) / ${visiblePages.length}`}
                centerValue={visiblePages.filter(page => page.availableMetrics > 0).length}
              />
            </div>

            <div>
              <h4 style={{ margin: "0 0 12px", fontSize: 14 }}>Détail par Page</h4>
              <div className="sm-bars">
                {[...visiblePages].sort((a, b) => (b.engagements ?? -1) - (a.engagements ?? -1) || (b.engagementRate ?? -1) - (a.engagementRate ?? -1)).map((p, index) => {
                  const total = Math.max(1, ...visiblePages.map((x) => x.engagements ?? 0))
                  return (
                    <div key={p.connectionId}>
                      <div className="sm-bar-row">
                        <span title={p.pageName}><strong style={{ color: index < 3 ? "#fb923c" : "var(--sm-text-muted)", marginRight: 6 }}>#{index + 1}</strong>{p.pageName}</span>
                        <div className="sm-bar-track">
                          <i style={{ width: `${((p.engagements ?? 0) / total) * 100}%`, background: "linear-gradient(90deg,#f97316,#fb923c)" }} />
                        </div>
                        <strong>{fmt(p.engagements)} interactions</strong>
                      </div>
                      {p.errors.length > 0 && (
                        <p style={{ margin: "4px 0 0", fontSize: 10.5, color: "var(--sm-amber)" }}>
                          {p.errors.join(" · ")}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          <MetaSmartAnalyst pages={visiblePages} range={range} />

          <div className="sm-pill-row">
            <span className="sm-status-pill">{visiblePages.length} connectée(s)</span>
            <span className="sm-status-pill sm-status-pill--active">{visiblePages.filter(page => page.availableMetrics > 0).length} OK</span>
            {data.summary.incompletePages > 0 && (
              <span className="sm-status-pill sm-status-pill--paused">{visiblePages.filter(page => page.availableMetrics > 0 && page.availableMetrics < 4).length} partielle(s)</span>
            )}
            {data.summary.failedPages > 0 && (
              <span className="sm-status-pill sm-status-pill--failed">{visiblePages.filter(page => page.availableMetrics === 0).length} échec(s)</span>
            )}
          </div>

          {data.errors.length > 0 && (
            <details style={{ marginTop: 12, fontSize: 11.5, color: "var(--sm-text-muted)" }}>
              <summary style={{ cursor: "pointer" }}>{data.errors.length} avertissement(s) Meta · données partielles</summary>
              <ul style={{ margin: "8px 0 0 16px", padding: 0 }}>
                {data.errors.map((e, i) => <li key={i} style={{ marginBottom: 4 }}>{e}</li>)}
              </ul>
            </details>
          )}

          {data.errors.some(message => /pages_read_engagement|pages_read_user_content|impersonating a user's page/i.test(message)) && (
            <div className="sm-alert sm-alert--warn" role="alert" style={{ marginTop: 12, alignItems: "center" }}>
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ display: "block", marginBottom: 4 }}>Autorisation Facebook manquante</strong>
                <span>
                  Le jeton Meta actuel ne dispose pas des autorisations nécessaires pour lire les statistiques des Pages.
                  Reconnectez Meta et acceptez pages_read_engagement, pages_read_user_content et read_insights.
                  Si Meta ne les accorde pas, vérifiez leur accès avancé et l’autorisation de l’application dans Meta for Developers.
                </span>
              </div>
              <a className="sm-btn sm-btn--primary sm-btn--sm" href="/api/social/meta/connect" style={{ flexShrink: 0, textDecoration: "none" }}>
                Réautoriser Meta
              </a>
            </div>
          )}

          {data.syncedAt && (
            <small style={{ display: "block", marginTop: 12, color: "var(--sm-text-dim)", fontSize: 11 }}>
              Synchronisé le {new Date(data.syncedAt).toLocaleString("fr-FR")} · {data.since} → {data.until}
            </small>
          )}
        </>
      )}
    </section>
  )
}