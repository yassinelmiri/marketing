"use client"

import { useMemo, useState } from "react"
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, BrainCircuit, Eye, Gauge, Lightbulb, MousePointerClick, Sparkles, Users, ChevronDown, ChevronUp, Search } from "lucide-react"

type MetricKey = "impressions" | "reach" | "engagements" | "clicks"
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

const METRICS: Array<{ key: MetricKey; label: string; icon: typeof Eye }> = [
  { key: "impressions", label: "Vues", icon: Eye },
  { key: "reach", label: "Couverture", icon: Users },
  { key: "engagements", label: "Interactions", icon: Activity },
  { key: "clicks", label: "Clics", icon: MousePointerClick },
]
const number = (value: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)
const pct = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1).replace(".", ",")} %`

function trendFor(page: PageRow, metric: MetricKey) {
  if (page[metric] === null) return null
  const points = [...(page.daily ?? [])].sort((a, b) => a.date.localeCompare(b.date))
  if (points.length < 4) return null
  const split = Math.floor(points.length / 2)
  const previous = points.slice(0, split).reduce((sum, point) => sum + (point[metric] ?? 0), 0)
  const current = points.slice(split).reduce((sum, point) => sum + (point[metric] ?? 0), 0)
  if (previous <= 0) return null
  return { change: (current - previous) / previous * 100, previous, current }
}

export function MetaSmartAnalyst({ pages, range }: { pages: PageRow[]; range: string }) {
  const [pageSearch, setPageSearch] = useState("")
  const [showAllPages, setShowAllPages] = useState(false)
  const [expandedPage, setExpandedPage] = useState<number | null>(null)
  const analysis = useMemo(() => {
    const leaders = METRICS.map(metric => {
      const eligible = pages.filter(page => page[metric.key] !== null)
      const sorted = [...eligible].sort((a, b) => (b[metric.key] as number) - (a[metric.key] as number))
      return { ...metric, leader: sorted[0] ?? null, weakest: sorted.length > 1 ? sorted[sorted.length - 1] : null, count: eligible.length }
    })
    const alerts = pages.flatMap(page => METRICS.flatMap(metric => {
      const trend = trendFor(page, metric.key)
      if (!trend || Math.abs(trend.change) < 20) return []
      return [{ page, metric, trend }]
    })).sort((a, b) => Math.abs(b.trend.change) - Math.abs(a.trend.change))
    const pageNotes = pages.map(page => {
      const available = METRICS.filter(metric => page[metric.key] !== null)
      const strengths: string[] = []
      const actions: string[] = []
      for (const metric of METRICS) {
        const trend = trendFor(page, metric.key)
        if (trend && trend.change >= 20) strengths.push(`${metric.label.toLowerCase()} en hausse de ${pct(trend.change)} sur la seconde moitié de la période`)
        if (trend && trend.change <= -20) actions.push(`${metric.label.toLowerCase()} en baisse de ${pct(Math.abs(trend.change))} sur la seconde moitié : examiner les contenus et leur calendrier`)
      }
      if (page.engagementRate !== null) {
        if (page.engagementRate >= 5) strengths.push(`taux d’interaction élevé (${page.engagementRate.toFixed(2)} % de la portée)`)
        else if (page.engagementRate < 1) actions.push("taux d’interaction inférieur à 1 % : tester des formats qui suscitent des réponses, partages et commentaires")
      }
      if (page.impressions !== null && page.reach !== null && page.reach > 0) {
        const frequency = page.impressions / page.reach
        if (frequency > 3) actions.push(`fréquence de ${frequency.toFixed(1)} vues par personne : varier les créations pour limiter la répétition`)
      }
      if (page.clicks !== null && page.impressions !== null && page.impressions > 0) {
        const clickRate = page.clicks / page.impressions * 100
        if (clickRate < 0.5) actions.push(`taux clics/vues de ${clickRate.toFixed(2)} % : clarifier le bénéfice et rendre le lien ou CTA plus visible`)
        else if (clickRate >= 2) strengths.push(`bon taux clics/vues (${clickRate.toFixed(2)} %)`)
      }
      if (!strengths.length && available.length) strengths.push("données mesurées disponibles pour suivre la page")
      if (!actions.length && available.length) actions.push("poursuivre le suivi et comparer les prochaines périodes avant de modifier la stratégie")
      if (!available.length) actions.push("aucun indicateur exploitable pour cette page : vérifier les autorisations et la synchronisation Meta")
      // Score heuristique explicable : il résume les signaux disponibles, ce n'est pas un score fourni par Meta.
      let score = 50
      let scoredSignals = 0
      if (page.engagementRate !== null) {
        score += page.engagementRate >= 5 ? 10 : page.engagementRate < 1 ? -10 : 0
        scoredSignals++
      }
      if (page.clicks !== null && page.impressions !== null && page.impressions > 0) {
        const clickRate = page.clicks / page.impressions * 100
        score += clickRate >= 2 ? 10 : clickRate < 0.5 ? -10 : 0
        scoredSignals++
      }
      for (const metric of METRICS) {
        const trend = trendFor(page, metric.key)
        if (trend) {
          score += trend.change >= 20 ? 5 : trend.change <= -20 ? -5 : 0
          scoredSignals++
        }
      }
      score = scoredSignals ? Math.max(0, Math.min(100, Math.round(score))) : 0
      return { page, available: available.length, strengths, actions, score, scoredSignals }
    })
    return { leaders, alerts, pageNotes }
  }, [pages])

  const filteredPageNotes = analysis.pageNotes.filter(item => item.page.pageName.toLowerCase().includes(pageSearch.trim().toLowerCase()))
  const visiblePageNotes = showAllPages || pageSearch.trim() ? filteredPageNotes : filteredPageNotes.slice(0, 5)

  if (!pages.length) return (
    <section className="sm-panel sm-panel--tight" style={{ marginTop: 18 }}>
      <div className="sm-section-head"><div><h4>Meta Smart Analyst</h4><p>Analyse statistique automatique, sans API IA externe.</p></div><BrainCircuit size={22} /></div>
      <p className="sm-muted">Connectez une Page Facebook et synchronisez ses statistiques pour générer une analyse comparative.</p>
    </section>
  )

  return (
    <section className="sm-panel sm-panel--tight" style={{ marginTop: 18 }} aria-label="Meta Smart Analyst">
      <div className="sm-section-head">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <BrainCircuit size={21} style={{ color: "var(--sm-orange-400)" }} />
          <div><h4>Meta Smart Analyst</h4><p>Diagnostic statistique automatique fondé sur les données Meta réelles · {range === "last_7d" ? "7 jours" : range === "last_90d" ? "90 jours" : "30 jours"}</p></div>
        </div>
        <span className="sm-status-pill sm-status-pill--active">Analyse locale · sans API externe</span>
      </div>

      <div className="sm-kpi-grid" style={{ marginTop: 14 }}>
        <article className="sm-kpi" style={{ minHeight: 112 }}>
          <div className="sm-kpi__head"><span>Score indicatif moyen</span><Gauge size={15} /></div>
          <strong className="sm-kpi__value">{analysis.pageNotes.some(item => item.scoredSignals > 0) ? Math.round(analysis.pageNotes.filter(item => item.scoredSignals > 0).reduce((sum, item) => sum + item.score, 0) / analysis.pageNotes.filter(item => item.scoredSignals > 0).length) + "/100" : "N/D"}</strong>
          <p style={{ margin: "7px 0 0", color: "var(--sm-text-muted)", fontSize: 11.5 }}>Indice heuristique calculé à partir des signaux disponibles, pas un score officiel Meta.</p>
        </article>
        <article className="sm-kpi" style={{ minHeight: 112 }}>
          <div className="sm-kpi__head"><span>Complétude des données</span><Activity size={15} /></div>
          <strong className="sm-kpi__value">{Math.round(analysis.pageNotes.reduce((sum, item) => sum + item.available, 0) / Math.max(1, analysis.pageNotes.length * 4) * 100)}%</strong>
          <p style={{ margin: "7px 0 0", color: "var(--sm-text-muted)", fontSize: 11.5 }}>Part des 4 indicateurs principaux effectivement retournés par Meta.</p>
        </article>
        <article className="sm-kpi" style={{ minHeight: 112 }}>
          <div className="sm-kpi__head"><span>Alertes détectées</span><AlertTriangle size={15} /></div>
          <strong className="sm-kpi__value">{analysis.alerts.length}</strong>
          <p style={{ margin: "7px 0 0", color: "var(--sm-text-muted)", fontSize: 11.5 }}>Variations d'au moins 20 % entre les deux moitiés de la série quotidienne.</p>
        </article>
      </div>

      <div className="sm-panel sm-panel--tight" style={{ marginTop: 14 }}>
        <div className="sm-section-head"><div><h4><Lightbulb size={15} style={{ display: "inline", marginRight: 6 }} />Actions prioritaires</h4><p>Les premières actions sont classées selon les signaux négatifs détectés.</p></div></div>
        {analysis.pageNotes.some(item => item.actions.some(action => !action.startsWith("poursuivre le suivi") && !action.startsWith("aucun indicateur"))) ? (
          <ol style={{ margin: 0, paddingLeft: 19, display: "grid", gap: 8, color: "var(--sm-text-muted)", fontSize: 12, lineHeight: 1.55 }}>
            {analysis.pageNotes.flatMap(item => item.actions.filter(action => !action.startsWith("poursuivre le suivi") && !action.startsWith("aucun indicateur")).map(action => ({ pageName: item.page.pageName, action, score: item.score }))).sort((a, b) => a.score - b.score).slice(0, 3).map((item, index) => <li key={item.pageName + item.action}><strong style={{ color: "var(--sm-text)" }}>{item.pageName} :</strong> {item.action}</li>)}
          </ol>
        ) : <p className="sm-muted">Aucune action corrective prioritaire ne ressort des indicateurs disponibles. Continuez le suivi pour confirmer les tendances.</p>}
      </div>

      <div className="sm-kpi-grid" style={{ marginTop: 14 }}>
        {analysis.leaders.map(item => {
          const Icon = item.icon
          return <article className="sm-kpi" key={item.key} style={{ minHeight: 120 }}>
            <div className="sm-kpi__head"><span>Meilleure page · {item.label}</span><Icon size={15} /></div>
            <strong className="sm-kpi__value" style={{ fontSize: 16 }}>{item.leader?.pageName ?? "Pas de données"}</strong>
            <p style={{ margin: "8px 0 0", color: "var(--sm-text-muted)", fontSize: 11.5 }}>{item.leader ? `${number(item.leader[item.key] as number)} · ${item.count} page(s) comparée(s)` : "Aucune valeur Meta exploitable pour cet indicateur."}</p>
          </article>
        })}
      </div>

      <div className="sm-grid" style={{ marginTop: 16 }}>
        <div className="sm-panel sm-panel--tight">
          <div className="sm-section-head"><div><h4><Sparkles size={15} style={{ display: "inline", marginRight: 6 }} />Constats clés</h4><p>Comparaison des Pages sur chaque indicateur disponible.</p></div></div>
          <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 9, color: "var(--sm-text-muted)", fontSize: 12, lineHeight: 1.55 }}>
            {analysis.leaders.map(item => <li key={item.key}>{item.leader
              ? <><strong style={{ color: "var(--sm-text)" }}>{item.leader.pageName}</strong> est en tête pour {item.label.toLowerCase()} avec {number(item.leader[item.key] as number)}{item.weakest && item.weakest.connectionId !== item.leader.connectionId ? `; ${item.weakest.pageName} affiche le volume le plus faible (${number(item.weakest[item.key] as number)}).` : "."}</>
              : <>Comparaison {item.label.toLowerCase()} impossible : Meta n’a fourni aucune valeur exploitable.</>}</li>)}
          </ul>
        </div>
        <div className="sm-panel sm-panel--tight">
          <div className="sm-section-head"><div><h4><AlertTriangle size={15} style={{ display: "inline", marginRight: 6 }} />Alertes de tendance</h4><p>Variation entre la première et la seconde moitié de la période, calculée depuis la série quotidienne.</p></div></div>
          {analysis.alerts.length ? <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 9, color: "var(--sm-text-muted)", fontSize: 12, lineHeight: 1.55 }}>
            {analysis.alerts.slice(0, 8).map((item, index) => <li key={item.page.connectionId + item.metric.key}>
              <strong style={{ color: "var(--sm-text)" }}>{item.page.pageName}</strong> · {item.metric.label} : <span style={{ color: item.trend.change >= 0 ? "#22c55e" : "#f59e0b" }}>{item.trend.change >= 0 ? <ArrowUpRight size={13} style={{ display: "inline" }} /> : <ArrowDownRight size={13} style={{ display: "inline" }} />}{pct(item.trend.change)}</span>. {item.trend.change >= 0 ? "Progression observée : identifier les publications de cette période et reproduire leurs formats." : "Recul observé : vérifier le rythme de publication, les sujets et les formats récents."}
            </li>)}
          </ul> : <p className="sm-muted">Aucune variation supérieure à 20 % n’a pu être confirmée avec les séries quotidiennes disponibles. Cela ne signifie pas que les performances sont stables si la série est incomplète.</p>}
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <div className="sm-section-head" style={{ marginBottom: 10 }}>
          <div><h4>Diagnostic par Page</h4><p>Ouvrez une Page pour consulter ses points forts et ses recommandations.</p></div>
          <span className="sm-status-pill">{filteredPageNotes.length} Page(s)</span>
        </div>
        <div style={{ position: "relative", marginBottom: 10 }}>
          <Search size={15} style={{ position: "absolute", left: 12, top: 11, color: "var(--sm-text-muted)" }} />
          <input value={pageSearch} onChange={event => setPageSearch(event.target.value)} placeholder="Rechercher une Page Facebook..." aria-label="Rechercher une Page" style={{ width: "100%", height: 38, padding: "0 12px 0 36px", borderRadius: 9, border: "1px solid var(--sm-border, #303946)", background: "var(--sm-card, #151c25)", color: "var(--sm-text)", outline: "none", fontSize: 12 }} />
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {visiblePageNotes.map(({ page, available, strengths, actions, score, scoredSignals }) => {
            const isExpanded = expandedPage === page.connectionId
            return <article key={page.connectionId} className="sm-panel sm-panel--tight" style={{ padding: "12px 14px" }}>
              <button type="button" onClick={() => setExpandedPage(isExpanded ? null : page.connectionId)} aria-expanded={isExpanded} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: 0, border: 0, background: "transparent", color: "var(--sm-text)", textAlign: "left", cursor: "pointer" }}>
                <span style={{ minWidth: 0 }}>
                  <strong style={{ display: "block", fontSize: 12.5 }}>{page.pageName}</strong>
                  <span style={{ display: "block", marginTop: 4, color: "var(--sm-text-muted)", fontSize: 11 }}>{available}/4 indicateurs · {page.engagementRate !== null ? `Interaction : ${page.engagementRate.toFixed(2)} %` : "Interaction N/D"}</span>
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 9, flexShrink: 0 }}>
                  <span className="sm-status-pill">Score {scoredSignals ? `${score}/100` : "N/D"}</span>
                  {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </span>
              </button>
              {isExpanded && <div className="sm-grid" style={{ marginTop: 13, paddingTop: 12, borderTop: "1px solid var(--sm-border, #303946)" }}>
                <div><strong style={{ color: "#22c55e", fontSize: 12 }}>Points forts</strong><ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "var(--sm-text-muted)", fontSize: 11.5, lineHeight: 1.6 }}>{strengths.map((note, index) => <li key={index}>{note}</li>)}</ul></div>
                <div><strong style={{ color: "var(--sm-orange-400)", fontSize: 12 }}>Actions recommandées</strong><ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "var(--sm-text-muted)", fontSize: 11.5, lineHeight: 1.6 }}>{actions.map((note, index) => <li key={index}>{note}</li>)}</ul></div>
              </div>}
            </article>
          })}
          {!visiblePageNotes.length && <p className="sm-muted">Aucune Page ne correspond à cette recherche.</p>}
        </div>
        {!pageSearch.trim() && filteredPageNotes.length > 5 && <button type="button" onClick={() => setShowAllPages(value => !value)} style={{ marginTop: 10, width: "100%", minHeight: 36, border: "1px solid var(--sm-border, #303946)", borderRadius: 9, background: "transparent", color: "var(--sm-text)", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
          {showAllPages ? "Afficher moins de Pages" : `Afficher les ${filteredPageNotes.length - 5} autres Pages`}
        </button>}
      </div>
      <p className="sm-muted" style={{ margin: "12px 0 0", fontSize: 10.5 }}>Méthode : les classements utilisent uniquement les valeurs non nulles renvoyées par Meta. Le score est un indice heuristique explicable (taux d’interaction, clics/vues et tendances), pas une note officielle Meta. Les tendances comparent les sommes des deux moitiés de la série quotidienne ; aucune donnée manquante n’est remplacée par une estimation.</p>
    </section>
  )
}
