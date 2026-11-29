'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, Building2, CheckCircle2, Clock3, Download, FileSpreadsheet, Globe2, Loader2, Mail, MapPin, Phone, Play, RefreshCw, Search, ShieldAlert, Square, XCircle } from 'lucide-react'
import * as XLSX from 'xlsx'

type ScrapingMode = 'email' | 'phone' | 'website' | 'maps'
type ScrapingJob = { id: string; mode: ScrapingMode; status: 'queued'|'running'|'completed'|'failed'; progress: number; found: number; error?: string; created_at: string; query?: string }
type ScrapingRecord = { id: number; name?: string; email?: string; phone?: string; website?: string; address?: string; source?: string; company?: string; created_at?: string }
type ScrapingStats = { total: number; emails: number; phones: number; companies: number; jobs: number; running: number; queued: number; completed: number; failed: number }
const AGENT = process.env.NEXT_PUBLIC_SCRAPING_AGENT_URL || 'http://127.0.0.1:8765'
function isVercelHost() {
  if (typeof window === 'undefined') return false
  return process.env.NEXT_PUBLIC_VERCEL === '1' || window.location.hostname.endsWith('.vercel.app')
}
const modes: { id: ScrapingMode; title: string; description: string; icon: typeof Mail }[] = [
  { id: 'email', title: 'Scraping Email', description: 'Extraire les adresses e-mail publiques', icon: Mail },
  { id: 'phone', title: 'Scraping téléphonique', description: 'Récupérer les numéros professionnels publics', icon: Phone },
  { id: 'website', title: 'Scraping de sites web', description: 'Analyser des pages et domaines fournis', icon: Globe2 },
  { id: 'maps', title: 'Google Maps', description: 'Rechercher des établissements via Google Places API', icon: MapPin },
]
const emptyStats: ScrapingStats = { total: 0, emails: 0, phones: 0, companies: 0, jobs: 0, running: 0, queued: 0, completed: 0, failed: 0 }
const statusLabels = { queued: 'En attente', running: 'En cours', completed: 'Terminée', failed: 'Échouée' }

export function ScrapingView() {
  const [mode, setMode] = useState<ScrapingMode>('email')
  const [target, setTarget] = useState('B2B')
  const [sector, setSector] = useState('')
  const [country, setCountry] = useState('Maroc')
  const [city, setCity] = useState('')
  const [urls, setUrls] = useState('')
  const [keywords, setKeywords] = useState('')
  const [wantEmails, setWantEmails] = useState(true)
  const [wantPhones, setWantPhones] = useState(true)
  const [wantWebsites, setWantWebsites] = useState(true)
  const [maxPages, setMaxPages] = useState(30)
  const [agentOnline, setAgentOnline] = useState(false)
  const [isVercelDeployment, setIsVercelDeployment] = useState(false)
  const [showVercelNotice, setShowVercelNotice] = useState(false)
  const [databasePath, setDatabasePath] = useState('')
  const [jobs, setJobs] = useState<ScrapingJob[]>([])
  const [records, setRecords] = useState<ScrapingRecord[]>([])
  const [recordsTotal, setRecordsTotal] = useState(0)
  const [recordsPage, setRecordsPage] = useState(0)
  const [stats, setStats] = useState(emptyStats)
  const [filter, setFilter] = useState('')
  const [recordType, setRecordType] = useState('all')
  const recordsPageSize = 50
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    if (isVercelHost()) {
      setAgentOnline(false)
      setDatabasePath('')
      setJobs([])
      setStats(emptyStats)
      setRecords([])
      setRecordsTotal(0)
      return
    }
    try {
      const [health, jobsResponse, statsResponse] = await Promise.all([
        fetch(AGENT + '/health', { cache: 'no-store' }),
        fetch(AGENT + '/jobs', { cache: 'no-store' }),
        fetch(AGENT + '/stats', { cache: 'no-store' }),
      ])
      if (![health, jobsResponse, statsResponse].every(response => response.ok)) throw new Error('Agent local indisponible.')
      const [healthData, jobsData, statsData] = await Promise.all([health.json(), jobsResponse.json(), statsResponse.json()])
      setAgentOnline(Boolean(healthData.ok))
      setDatabasePath(typeof healthData.database_path === 'string' ? healthData.database_path : healthData.database || '')
      setJobs(Array.isArray(jobsData.jobs) ? jobsData.jobs : [])
      setStats({ ...emptyStats, ...statsData })
      setError('')
    } catch {
      setAgentOnline(false)
      setError('Agent local non connecté. Démarrez le service scraping sur votre PC pour accéder à la base SQLite locale.')
    }
  }, [])

  useEffect(() => {
    if (isVercelHost()) {
      setIsVercelDeployment(true)
      setShowVercelNotice(true)
      setAgentOnline(false)
      return
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 5000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const filteredRecords = records

  const loadRecords = useCallback(async () => {
    if (isVercelHost()) return
    try {
      const params = new URLSearchParams({
        limit: String(recordsPageSize),
        offset: String(recordsPage * recordsPageSize),
        q: filter.trim(),
        type: recordType,
      })
      const response = await fetch(AGENT + '/records?' + params.toString(), { cache: 'no-store' })
      if (!response.ok) throw new Error('Impossible de charger les résultats locaux.')
      const data = await response.json()
      setRecords(Array.isArray(data.records) ? data.records : [])
      setRecordsTotal(Number(data.total) || 0)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de lecture des résultats.')
    }
  }, [filter, recordType, recordsPage, recordsPageSize])

  useEffect(() => {
    if (!agentOnline || isVercelDeployment) return
    const timer = window.setTimeout(() => void loadRecords(), 250)
    return () => window.clearTimeout(timer)
  }, [agentOnline, isVercelDeployment, loadRecords])

  useEffect(() => {
    if (!agentOnline || isVercelDeployment) return
    const timer = window.setInterval(() => void loadRecords(), 5000)
    return () => window.clearInterval(timer)
  }, [agentOnline, isVercelDeployment, loadRecords])

  async function launch() {
    if (isVercelDeployment || isVercelHost()) { setShowVercelNotice(true); return }
    if (!agentOnline) { setError('Agent local non connecté. Lancez py -3 scraping-agent/agent.py dans un terminal, puis réessayez.'); return }
    if (mode !== 'maps' && !urls.trim()) { setError('Ajoutez au moins une URL de site public à analyser.'); return }
    if (mode === 'maps' && !sector.trim() && !keywords.trim()) { setError('Indiquez un secteur ou des mots-clés pour la recherche Google Maps.'); return }
    setLoading(true); setError(''); setNotice('')
    try {
      const response = await fetch(AGENT + '/jobs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, target, sector, country, city, urls: urls.split(/\r?\n/).map(value => value.trim()).filter(Boolean), keywords, fields: { emails: wantEmails, phones: wantPhones, websites: wantWebsites }, max_pages: maxPages }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Impossible de créer la tâche.')
      setNotice('Tâche ajoutée à la file. La collecte continue en arrière-plan sur votre PC.')
      await refresh()
    } catch (err) { setError(err instanceof Error ? err.message : 'Erreur au lancement.') }
    finally { setLoading(false) }
  }

  async function cancelJob(id: string) {
    try { await fetch(AGENT + '/jobs/' + encodeURIComponent(id) + '/cancel', { method: 'POST' }); await refresh() }
    catch { setError('Impossible d’arrêter cette tâche.') }
  }

  async function getExportRows() {
    const allRows: ScrapingRecord[] = []
    const pageSize = 1000
    let offset = 0
    while (true) {
      const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset), q: filter.trim(), type: recordType })
      const response = await fetch(AGENT + '/records?' + params.toString(), { cache: 'no-store' })
      if (!response.ok) throw new Error('Impossible de lire la base locale pour l’export.')
      const data = await response.json()
      const page: ScrapingRecord[] = Array.isArray(data.records) ? data.records : []
      allRows.push(...page)
      if (page.length < pageSize) break
      offset += page.length
    }
    return allRows.map(record => ({
      'Entreprise / Nom': record.company || record.name || '',
      'E-mail': record.email || '',
      'Téléphone': record.phone || '',
      'Site web': record.website || '',
      'Adresse': record.address || '',
      'Source': record.source || '',
      'Date de collecte': record.created_at || '',
    }))
  }

  async function exportFile(format: 'csv' | 'xlsx') {
    try {
      const rows = await getExportRows()
      if (!rows.length) { setError('Aucune donnée à exporter avec les filtres actuels.'); return }
      const sheet = XLSX.utils.json_to_sheet(rows)
      const book = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(book, sheet, 'Scraping')
      if (format === 'xlsx') XLSX.writeFile(book, 'scraping-local.xlsx')
      else {
        const csv = XLSX.utils.sheet_to_csv(sheet, { FS: ';' })
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url; link.download = 'scraping-local.csv'; link.click()
        URL.revokeObjectURL(url)
      }
      setNotice(rows.length.toLocaleString('fr-FR') + ' ligne(s) exportée(s) depuis la base locale.')
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur pendant l’export.')
    }
  }

  const kpis = [
    { label: 'Données collectées', value: stats.total, icon: Building2 },
    { label: 'E-mails récupérés', value: stats.emails, icon: Mail },
    { label: 'Téléphones récupérés', value: stats.phones, icon: Phone },
    { label: 'Entreprises trouvées', value: stats.companies, icon: Building2 },
    { label: 'Tâches effectuées', value: stats.jobs, icon: Activity },
    { label: 'En attente', value: stats.queued, icon: Clock3 },
    { label: 'En cours', value: stats.running, icon: Loader2 },
    { label: 'Terminées', value: stats.completed, icon: CheckCircle2 },
    { label: 'Échouées', value: stats.failed, icon: XCircle },
  ]
  return <section className="workspace-section scraping-page">
    <div className="scraping-hero">
      <div><span className="scraping-eyebrow">COLLECTE LOCALE · TRAITEMENT ASYNCHRONE</span><h2>Centre de scraping</h2><p>Configurez vos recherches, lancez les collectes en arrière-plan et conservez les résultats dans la base locale de votre PC.</p></div>
      <span className={agentOnline ? 'scraping-agent online' : 'scraping-agent'}><i />{agentOnline ? 'Agent local connecté' : 'Agent local déconnecté'}</span>
    </div>

    {agentOnline && <div className="scraping-database-location"><span><Building2 size={15}/> Base de données locale</span><code>{databasePath || 'scraping-agent/data/scraping.sqlite3'}</code><small>Les données restent enregistrées sur cet ordinateur.</small></div>}
    {isVercelDeployment ? <div className="scraping-alert"><ShieldAlert size={18}/><div><strong>Module local non disponible sur Vercel</strong><span>Vercel héberge l’interface web, mais ne peut pas accéder à la base SQLite et à l’agent Python installés sur votre PC. Ouvrez ce module depuis localhost ou votre propre serveur avec l’agent configuré.</span></div></div> : !agentOnline && <div className="scraping-alert"><ShieldAlert size={18}/><div><strong>Connexion à la base locale indisponible</strong><span>La page est prête, mais les tâches et les données nécessitent l’agent local Python. Adresse actuelle : {AGENT}</span></div></div>}
    {error && <p className="scraping-error" role="alert">{error}</p>}
    {notice && <p className="scraping-notice" role="status">{notice}</p>}

    <div className="scraping-mode-grid">
      {modes.map(item => { const Icon = item.icon; return <button type="button" key={item.id} className={'scraping-mode-card' + (mode === item.id ? ' active' : '')} onClick={() => setMode(item.id)}><span className="scraping-mode-icon"><Icon size={20}/></span><strong>{item.title}</strong><small>{item.description}</small></button> })}
    </div>

    <div className="scraping-panel">
      <div className="scraping-panel-heading"><div><span className="scraping-step">01 · PARAMÉTRAGE</span><h3>Définir votre cible</h3></div><span className="scraping-local-tag">Stockage SQLite local</span></div>
      <div className="scraping-form-grid">
        <label>Type de cible<select value={target} onChange={event => setTarget(event.target.value)}><option>B2B</option><option>B2C</option><option>C2C</option></select></label>
        <label>Secteur d’activité<input value={sector} onChange={event => setSector(event.target.value)} placeholder="Ex. : restaurants, immobilier…"/></label>
        <label>Pays<input value={country} onChange={event => setCountry(event.target.value)} placeholder="Pays"/></label>
        <label>Ville / région<input value={city} onChange={event => setCity(event.target.value)} placeholder="Ex. : Casablanca"/></label>
        <label className="scraping-wide">Mots-clés de recherche<input value={keywords} onChange={event => setKeywords(event.target.value)} placeholder="Ex. : agence immobilière, grossiste, restaurant"/></label>
        {mode !== 'maps' && <label className="scraping-wide">URLs des sites publics à analyser (une URL par ligne)<textarea value={urls} onChange={event => setUrls(event.target.value)} placeholder={'https://exemple.ma\nhttps://autre-site.com'} rows={4}/><small>Obligatoire : indiquez au moins une URL de départ. Pour Email et Téléphone, le collecteur analyse ces sites afin d’y détecter les coordonnées publiques.</small></label>}
        {mode === 'maps' && <div className="scraping-wide scraping-info">Google Maps utilise l’API officielle Google Places. Une clé API Places doit être configurée dans l’agent local ; aucune extraction automatisée de l’interface Google Maps n’est effectuée.</div>}
        <fieldset className="scraping-wide"><legend>Données à récupérer</legend><div className="scraping-checks"><label><input type="checkbox" checked={wantEmails} onChange={event => setWantEmails(event.target.checked)}/> E-mails</label><label><input type="checkbox" checked={wantPhones} onChange={event => setWantPhones(event.target.checked)}/> Téléphones</label><label><input type="checkbox" checked={wantWebsites} onChange={event => setWantWebsites(event.target.checked)}/> Sites web</label></div></fieldset>
        <label>Limite de pages / résultats<input type="number" min="1" max="500" value={maxPages} onChange={event => setMaxPages(Math.max(1, Math.min(500, Number(event.target.value) || 1)))}/></label>
      </div>
      <div className="scraping-actions"><span>Les tâches sont ajoutées à une file locale et exécutées indépendamment de l’interface.</span><button type="button" disabled={loading || (!isVercelDeployment && (!agentOnline || (mode !== 'maps' && !urls.trim())))} onClick={() => void launch()}>{loading ? <Loader2 size={16} className="scraping-spin"/> : <Play size={16}/>} Lancer le scraping</button></div>
    </div>

    <div className="scraping-panel">
      <div className="scraping-panel-heading"><div><span className="scraping-step">02 · SUIVI</span><h3>Historique des tâches</h3></div><button type="button" className="scraping-refresh" onClick={() => void refresh()}><RefreshCw size={15}/> Actualiser</button></div>
      {jobs.length ? <div className="scraping-jobs">{jobs.slice(0,20).map(job => <article className="scraping-job" key={job.id}><div className="scraping-job-main"><strong>{modes.find(item => item.id === job.mode)?.title ?? job.mode}</strong><small>{job.query || job.created_at}</small></div><span className={'scraping-status ' + job.status}>{statusLabels[job.status]}</span><div className="scraping-progress"><i style={{ width: Math.max(0, Math.min(100, job.progress)) + '%' }}/></div><small>{job.progress}% · {job.found} résultat(s)</small>{job.error && <small className="scraping-job-error">{job.error}</small>}{['queued','running'].includes(job.status) && <button type="button" aria-label="Arrêter la tâche" onClick={() => void cancelJob(job.id)}><Square size={14}/></button>}</article>)}</div> : <div className="scraping-empty">Aucune tâche pour le moment. Configurez une recherche pour commencer.</div>}
    </div>

    <div className="scraping-panel">
      <div className="scraping-panel-heading"><div><span className="scraping-step">03 · DONNÉES LOCALES</span><h3>Résultats collectés</h3></div><div className="scraping-export-actions"><button type="button" className="scraping-export secondary" onClick={() => void exportFile('csv')} disabled={!stats.total}><Download size={15}/> CSV</button><button type="button" className="scraping-export" onClick={() => void exportFile('xlsx')} disabled={!stats.total}><FileSpreadsheet size={15}/> Excel</button></div></div>
      <div className="scraping-record-toolbar"><label><Search size={16}/><input value={filter} onChange={event => { setFilter(event.target.value); setRecordsPage(0) }} placeholder="Rechercher dans les résultats…"/></label><select value={recordType} onChange={event => { setRecordType(event.target.value); setRecordsPage(0) }}><option value="all">Toutes les données</option><option value="email">Avec e-mail</option><option value="phone">Avec téléphone</option><option value="company">Entreprises</option></select><span>{recordsTotal.toLocaleString('fr-FR')} résultat(s)</span></div>
      <div className="scraping-table-wrap"><table><thead><tr><th>Entreprise / Nom</th><th>E-mail</th><th>Téléphone</th><th>Site web</th><th>Adresse</th><th>Source</th></tr></thead><tbody>{filteredRecords.slice(0,100).map(record => <tr key={record.id}><td>{record.company || record.name || '—'}</td><td>{record.email || '—'}</td><td>{record.phone || '—'}</td><td>{record.website || '—'}</td><td>{record.address || '—'}</td><td>{record.source || '—'}</td></tr>)}</tbody></table>{!filteredRecords.length && <div className="scraping-empty">Aucun résultat pour ces filtres. Modifiez la recherche ou lancez une collecte.</div>}</div>
      <div className="scraping-pagination"><span>Page {recordsPage + 1} sur {Math.max(1, Math.ceil(recordsTotal / recordsPageSize))}</span><div><button type="button" disabled={recordsPage === 0} onClick={() => setRecordsPage(page => Math.max(0, page - 1))}>Précédent</button><button type="button" disabled={(recordsPage + 1) * recordsPageSize >= recordsTotal} onClick={() => setRecordsPage(page => page + 1)}>Suivant</button></div></div>
    </div>

    <div className="scraping-kpi-grid">{kpis.map(item => { const Icon = item.icon; return <article className="scraping-kpi" key={item.label}><span><Icon size={18}/></span><small>{item.label}</small><strong>{item.value.toLocaleString('fr-FR')}</strong></article> })}</div>

    {showVercelNotice && isVercelDeployment && <div className="scraping-modal-backdrop" role="presentation" onClick={() => setShowVercelNotice(false)}><div className="scraping-environment-modal" role="dialog" aria-modal="true" aria-labelledby="scraping-vercel-title" onClick={event => event.stopPropagation()}><span className="scraping-modal-icon"><ShieldAlert size={23}/></span><h3 id="scraping-vercel-title">Scraping non disponible sur Vercel</h3><p>Ce module utilise un agent Python et une base de données SQLite enregistrée localement. Vercel héberge uniquement l’interface web : il ne peut pas accéder aux fichiers de votre PC ni lancer cet agent local.</p><p><strong>Où le module fonctionne :</strong> sur <code>localhost</code> ou sur votre propre serveur, avec Python, SQLite et l’agent Scraping démarrés.</p><button type="button" onClick={() => setShowVercelNotice(false)}>J’ai compris</button></div></div>}
  </section>
}
