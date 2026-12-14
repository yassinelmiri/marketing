"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { RefreshCw, Eye, Users, MousePointerClick, Activity, AlertTriangle, ServerCrash } from "lucide-react"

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

const fmt = (v: number | null | undefined) =>
  v === null || v === undefined ? "N/D" : new Intl.NumberFormat("fr-FR").format(v)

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
}: {
  userId: number
  range: string
  refreshKey: number
  connectionsKey: string
}) {
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [endpointMissing, setEndpointMissing] = useState(false)
  const reqRef = useRef(0)

  const load = useCallback(() => {
    const reqId = ++reqRef.current
    if (!connectionsKey) {
      setData(null)
      setError("")
      setEndpointMissing(false)
      setLoading(false)
      return
    }
    setLoading(true)
    setError("")
    setEndpointMissing(false)

    safeJsonFetch(
      `/api/social/meta/facebook-pages?range=${encodeURIComponent(range)}&refresh=${refreshKey}`,
      { cache: "no-store", credentials: "same-origin" },
    )
      .then((result) => {
        if (reqRef.current !== reqId) return
        if (!result.ok) {
          // 404 / HTML → endpoint manquant : on n'affiche pas de carte rouge alarmante
          if (result.status === 404 || result.message.includes("pas du JSON")) {
            setEndpointMissing(true)
            setData(null)
            setError("")
            return
          }
          setError(result.message)
          setData(null)
          return
        }
        const payload = result.data as Payload
        // garde-fou : si la structure ne correspond pas, on bascule en "données indisponibles"
        if (!payload || !payload.summary || !Array.isArray(payload.pages)) {
          setError("Réponse API inattendue (structure non conforme).")
          setData(null)
          return
        }
        setData(payload)
      })
      .finally(() => {
        if (reqRef.current === reqId) setLoading(false)
      })
  }, [range, refreshKey, connectionsKey])

  useEffect(() => { load() }, [load])

  const donutData = useMemo(() => {
    if (!data) return []
    return [
      { label: "Pages OK", value: data.summary.successfulPages, color: "#22c55e" },
      { label: "Partielles", value: data.summary.incompletePages, color: "#f59e0b" },
      { label: "Échecs", value: data.summary.failedPages, color: "#ef4444" },
    ].filter((d) => d.value > 0)
  }, [data])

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
        <button type="button" className="sm-btn sm-btn--secondary sm-btn--sm" onClick={load} disabled={loading}>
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
              L'endpoint <code>/api/social/meta/facebook-pages</code> n'est pas encore déployé ou renvoie une page HTML.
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
              { label: "Vues de contenu", value: data.totals.impressions, icon: Eye, color: "#f97316" },
              { label: "Spectateurs uniques", value: data.totals.reach, icon: Users, color: "#a78bfa" },
              { label: "Interactions", value: data.totals.engagements, icon: Activity, color: "#22c55e" },
              { label: "Clics CTA", value: data.totals.clicks, icon: MousePointerClick, color: "#3b82f6" },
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
              Taux d'engagement global : <strong style={{ color: "var(--sm-orange-400)" }}>{data.engagementRate.toFixed(2)}%</strong>
            </p>
          )}

          <div className="sm-grid" style={{ marginTop: 20 }}>
            <div>
              <h4 style={{ margin: "0 0 12px", fontSize: 14 }}>Répartition des Pages</h4>
              <Donut
                data={donutData}
                size={168}
                centerLabel={`Page(s) / ${data.summary.connectedPages}`}
                centerValue={data.summary.successfulPages}
              />
            </div>

            <div>
              <h4 style={{ margin: "0 0 12px", fontSize: 14 }}>Détail par Page</h4>
              <div className="sm-bars">
                {data.pages.map((p) => {
                  const total = Math.max(1, ...data.pages.map((x) => Math.max(x.impressions ?? 0, x.engagements ?? 0)))
                  return (
                    <div key={p.connectionId}>
                      <div className="sm-bar-row">
                        <span title={p.pageName}>{p.pageName}</span>
                        <div className="sm-bar-track">
                          <i style={{ width: `${((p.impressions ?? 0) / total) * 100}%`, background: "linear-gradient(90deg,#f97316,#fb923c)" }} />
                        </div>
                        <strong>{fmt(p.impressions)}</strong>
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

          <div className="sm-pill-row">
            <span className="sm-status-pill">{data.summary.connectedPages} connectée(s)</span>
            <span className="sm-status-pill sm-status-pill--active">{data.summary.successfulPages} OK</span>
            {data.summary.incompletePages > 0 && (
              <span className="sm-status-pill sm-status-pill--paused">{data.summary.incompletePages} partielle(s)</span>
            )}
            {data.summary.failedPages > 0 && (
              <span className="sm-status-pill sm-status-pill--failed">{data.summary.failedPages} échec(s)</span>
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