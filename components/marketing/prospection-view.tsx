'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, CheckCircle2, Eye, EyeOff, Filter, Loader2, Plus, Search, Trash2 } from 'lucide-react'
import { buildProspectionFieldMapping, getProspectionFieldLabel, PROSPECTION_CANONICAL_FIELDS, readProspectionField } from '@/lib/prospection/view-utils'
import { fetchJsonWithRetry } from './prospection/client'
import { PROSPECTION_FILTER_OPERATORS, type FieldFilter, type SearchResult } from './prospection/types'
import {
  control, divider, emptyFilter, errorBox, fieldLabelStyle, filterRow, heroIcon,
  iconButton, mappingGrid, mappingPanel, panel, primary, progressCircleWrap,
  progressPanel, resultStats, saveGrid, secondary, stepHeading, stepNumber, stepTitle, sub,
  successBox, td, th,
} from './prospection/styles'

export function ProspectionView({ onSaved, autoSave = false }: { onSaved?: () => void | Promise<void>; autoSave?: boolean }) {
  const [fields, setFields] = useState<string[]>([])
  const [filters, setFilters] = useState<FieldFilter[]>([])
  const [nextId, setNextId] = useState(1)
  const [result, setResult] = useState<SearchResult | null>(null)
  const [loadingFields, setLoadingFields] = useState(false)
  const [searching, setSearching] = useState(false)
  const [preparationProgress, setPreparationProgress] = useState(0)
  const [preparationPage, setPreparationPage] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [listName, setListName] = useState('')
  const [listDescription, setListDescription] = useState('')
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [showMapping, setShowMapping] = useState(false)
  const [paginationMode, setPaginationMode] = useState('page')
  const [filterMode, setFilterMode] = useState('query')
  const [tablePage, setTablePage] = useState(1)
  const [tablePageSize, setTablePageSize] = useState(10)
  const [selectedContactRows, setSelectedContactRows] = useState<Set<number>>(new Set())
  const tableScrollRef = useRef<HTMLDivElement>(null)

  const loadFields = useCallback(async () => {
    setLoadingFields(true); setError('')
    try {
      const data = await fetchJsonWithRetry('/api/prospection?page=1&pageSize=100')
      const detected = Array.isArray(data.fields) ? data.fields as string[] : []
      setFields(detected)
      setMapping(current => Object.keys(current).length ? current : buildProspectionFieldMapping(detected))
      if (!detected.length) throw new Error('Aucun champ détecté. Vérifiez l’URL et le format JSON de l’API.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Erreur de connexion.') }
    finally { setLoadingFields(false) }
  }, [])

  useEffect(() => { void loadFields() }, [loadFields])

  useEffect(() => {
    let active = true
    void fetchJsonWithRetry('/api/prospection?latestSearch=1')
      .then(data => {
        if (!active || !data.job) return
        const job = data.job
        if (job.status === 'completed' && Array.isArray(job.result?.records)) {
          const restoredFields = Array.isArray(job.result.fields) ? job.result.fields as string[] : []
          setFields(current => restoredFields.length ? restoredFields : current)
          setResult({ records: job.result.records as Record<string, unknown>[], fields: restoredFields, total: job.result.total ?? job.result.records.length, totalPages: job.result.totalPages ?? null, page: 1, pageSize: 100 })
          setPreparationProgress(100)
          setNotice('Dernier résultat de recherche restauré : ' + job.result.records.length.toLocaleString('fr-FR') + ' contact(s).')
        } else if (job.status === 'queued' || job.status === 'processing') {
          setPreparationProgress(Number(job.progress || 0))
          setPreparationPage(Math.ceil(Number(job.processed_items || 0) / 100))
          setNotice('Une recherche Prospection est toujours en cours en arrière-plan. Consultez le Centre des tâches pour son avancement.')
        }
      })
      .catch(() => {})
    return () => { active = false }
  }, [])


  const filterableFields = fields.filter(field => field.trim().toLowerCase() !== 'id')

  const addFilter = () => {
    const available = filterableFields.filter(field => !filters.some(filter => filter.field === field))
    if (!available.length) return
    setFilters(current => [...current, { id: nextId, field: available[0], operator: 'contains', value: '' }])
    setNextId(current => current + 1)
  }

  const updateFilter = (id: number, patch: Partial<FieldFilter>) => setFilters(current => current.map(filter => filter.id === id ? { ...filter, ...patch } : filter))
  const removeFilter = (id: number) => setFilters(current => current.filter(filter => filter.id !== id))
  const activeFilters = useMemo(() => filters.filter(filter => filter.value.trim()).map(({ field, operator, value }) => ({ field, operator, value })), [filters])

  async function saveGeneratedList(records: Record<string, unknown>[], detectedFields: string[]) {
    const generatedName = `Prospection — ${new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`
    const generatedMapping = buildProspectionFieldMapping(detectedFields)
    const response = await fetch('/api/prospection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save-list',
        name: generatedName,
        description: `Liste générée automatiquement à partir de ${activeFilters.length} critère(s) de recherche.`,
        mapping: generatedMapping,
        target: activeFilters.map(filter => `${getProspectionFieldLabel(filter.field)} ${filter.operator} ${filter.value}`).join(' · '),
        records,
      }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || 'Impossible de créer automatiquement la liste.')
    setNotice(`Liste « ${generatedName} » créée : import de ${Number(data.total ?? records.length).toLocaleString('fr-FR')} contacts lancé en arrière-plan.`)
    await onSaved?.()
  }

  async function searchAll() {
    setSearching(true); setPreparationProgress(0); setPreparationPage(0); setTablePage(1); setSelectedContactRows(new Set()); setError(''); setNotice('Recherche ajoutée à la file d’attente…'); setResult(null)
    try {
      const requestId = crypto.randomUUID()
      const queued = await fetchJsonWithRetry('/api/prospection', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'search-all', requestId, filters: activeFilters, paginationMode, filterMode }),
      })
      setNotice('Recherche en arrière-plan lancée. Vous pouvez quitter cette page : le worker continue le traitement.')
      let finished = false
      for (let attempt = 0; attempt < 1200; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 3000))
        let jobData: any
        try {
          jobData = await fetchJsonWithRetry('/api/prospection?jobId=' + encodeURIComponent(queued.jobId))
        } catch (pollError) {
          setNotice('Connexion temporairement instable. Reprise automatique du suivi de la recherche…')
          if (attempt < 1199) continue
          throw pollError
        }
        const job = jobData.job
        if (!job) continue
        setPreparationProgress(Number(job.progress || 0))
        setPreparationPage(Math.ceil(Number(job.processed_items || 0) / 100))
        if (job.status === 'failed') throw new Error(job.error_message || 'La recherche a échoué.')
        if (job.status === 'cancelled') throw new Error('La recherche a été annulée.')
        if (job.status === 'completed') {
          const records = Array.isArray(job.result?.records) ? job.result.records as Record<string, unknown>[] : []
          const detectedFields = Array.isArray(job.result?.fields) ? job.result.fields as string[] : fields
          setFields(detectedFields)
          setResult({ records, fields: detectedFields, total: job.result?.total ?? records.length, totalPages: job.result?.totalPages ?? null, page: 1, pageSize: 100 })
          setPreparationProgress(100)
          setNotice(records.length ? records.length.toLocaleString('fr-FR') + ' contact(s) récupéré(s).' : 'Aucun contact ne correspond aux critères sélectionnés.')
          if (autoSave && records.length) await saveGeneratedList(records, detectedFields)
          else if (!autoSave && records.length) setNotice(records.length.toLocaleString('fr-FR') + ' contact(s) récupéré(s). Vous pouvez maintenant enregistrer la liste.')
          finished = true
          break
        }
      }
      if (!finished) throw new Error('La recherche continue en arrière-plan. Consultez le Centre des tâches pour suivre son avancement.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Erreur de recherche.') }
    finally { setSearching(false) }
  }

  async function saveList() {
    if (!result?.records.length || !listName.trim()) return
    setSaving(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/prospection', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-list', name: listName.trim(), description: listDescription, mapping, target: activeFilters.map(filter => `${getProspectionFieldLabel(filter.field)} ${filter.operator} ${filter.value}`).join(' · '), records: result.records }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Impossible de lancer l’import.')
      setNotice(`Import de « ${listName} » lancé en arrière-plan avec ${data.total.toLocaleString('fr-FR')} contacts. Vous pouvez continuer à travailler.`)
      setListName(''); setListDescription('')
      await onSaved?.()
    } catch (err) { setError(err instanceof Error ? err.message : 'Erreur de sauvegarde.') }
    finally { setSaving(false) }
  }

  const tablePageCount = Math.max(1, Math.ceil((result?.records.length ?? 0) / tablePageSize))
  const safeTablePage = Math.min(tablePage, tablePageCount)
  const tableRows = result?.records.slice((safeTablePage - 1) * tablePageSize, safeTablePage * tablePageSize) ?? []
  const pageRowIndexes = tableRows.map((_, index) => (safeTablePage - 1) * tablePageSize + index)
  const selectedContactCount = selectedContactRows.size
  const allResultsSelected = Boolean(result?.records.length) && selectedContactCount === result!.records.length
  const pageResultsSelected = pageRowIndexes.length > 0 && pageRowIndexes.every(index => selectedContactRows.has(index))

  function toggleContactRow(index: number) {
    setSelectedContactRows(current => {
      const next = new Set(current)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  function toggleAllResultRows() {
    if (!result) return
    setSelectedContactRows(allResultsSelected ? new Set() : new Set(result.records.map((_, index) => index)))
  }

  function toggleCurrentPageRows() {
    setSelectedContactRows(current => {
      const next = new Set(current)
      if (pageResultsSelected) pageRowIndexes.forEach(index => next.delete(index))
      else pageRowIndexes.forEach(index => next.add(index))
      return next
    })
  }

  function deleteSelectedResults() {
    if (!result || !selectedContactRows.size) return
    const removed = selectedContactRows.size
    setResult(current => current ? {
      ...current,
      records: current.records.filter((_, index) => !selectedContactRows.has(index)),
      total: Math.max(0, current.records.length - removed),
    } : current)
    setSelectedContactRows(new Set())
    setTablePage(1)
    setNotice(`${removed.toLocaleString('fr-FR')} contact(s) supprimé(s) des résultats de recherche. Aucun contact déjà enregistré dans vos listes n’a été modifié.`)
  }
  return <section className="workspace-section prospection-page">
    <div className="prospection-panel" style={panel}>
      <header className="prospection-header" style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:14, flexWrap:'wrap', marginBottom:24 }}>
        <div style={{ display:'flex', alignItems:'center', gap:13 }}>
          <span style={heroIcon}><Search size={23}/></span>
          <div><h2 style={{ margin:0, color:'#172033', fontSize:23 }}>Préparation de fichier</h2><p style={sub}>Construisez une audience depuis votre source de données connectée, puis enregistrez-la dans vos listes.</p></div>
        </div>
      </header>

      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', margin:'18px 0 10px', gap:10 }}><strong style={{fontSize:14,color:'#344054'}}>Filtres de recherche</strong><button type="button" style={secondary} disabled={!fields.length || filters.length>=15} onClick={addFilter}><Plus size={15}/> Ajouter un critère</button></div>
      {filters.length === 0 ? <div style={emptyFilter}>Aucun critère ajouté. Vous pouvez lancer une recherche sans filtre ou ajouter des caractéristiques.</div> : <div style={{display:'grid',gap:10}}>
        {filters.map(filter=><div key={filter.id} style={filterRow}>
          <select aria-label="Champ" style={control} value={filter.field} onChange={event=>updateFilter(filter.id,{field:event.target.value})}>{filterableFields.map(field=><option key={field} value={field}>{getProspectionFieldLabel(field)} — {field}</option>)}</select>
          <select aria-label="Opérateur" style={control} value={filter.operator} onChange={event=>updateFilter(filter.id,{operator:event.target.value})}>{PROSPECTION_FILTER_OPERATORS.map(op=><option key={op.value} value={op.value}>{op.label}</option>)}</select>
          <input aria-label="Valeur" style={control} value={filter.value} placeholder="Valeur recherchée" onChange={event=>updateFilter(filter.id,{value:event.target.value})}/>
          <button type="button" style={iconButton} onClick={()=>removeFilter(filter.id)} aria-label="Supprimer le critère"><Trash2 size={16}/></button>
        </div>)}
      </div>}
      <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',marginTop:18}}>
        <button type="button" style={primary} disabled={searching||loadingFields||!fields.length} onClick={()=>void searchAll()}>{searching?<Loader2 size={16}/>:<Filter size={16}/>} {searching?'Recherche en cours…':'Lancer la recherche'}</button>
        <span style={{fontSize:12,color:'#7b8494'}}>Maximum 50 000 contacts par préparation.</span>
      </div>

      {(searching || (result !== null && preparationProgress === 100)) && <div style={progressPanel} role="status" aria-live="polite">
        <div style={progressCircleWrap}>
          <svg width="76" height="76" viewBox="0 0 76 76" aria-label={`Préparation à ${preparationProgress}%`}>
            <circle cx="38" cy="38" r="31" fill="none" stroke="#ece9f8" strokeWidth="7" />
            <circle cx="38" cy="38" r="31" fill="none" stroke="#7655d9" strokeWidth="7" strokeLinecap="round" strokeDasharray={String(2*Math.PI*31)} strokeDashoffset={String(2*Math.PI*31*(1-preparationProgress/100))} transform="rotate(-90 38 38)" style={{transition:'stroke-dashoffset .35s ease'}} />
            <text x="38" y="42" textAnchor="middle" fill="#263047" fontSize="15" fontWeight="700">{preparationProgress}%</text>
          </svg>
        </div>
        <div style={{flex:1,minWidth:180}}><strong style={{fontSize:14,color:'#263047'}}>{preparationProgress === 100 ? 'Préparation terminée !' : 'Préparation de votre audience…'}</strong><p style={{...sub,marginTop:4}}>{preparationProgress === 100 ? `${result?.records.length.toLocaleString('fr-FR') ?? 0} contacts prêts à être enregistrés.` : `Page ${preparationPage} · Les données sont récupérées et analysées.`}</p><p style={{...sub,marginTop:3}}>{preparationProgress === 100 ? 'Vous pouvez maintenant consulter les résultats et enregistrer la liste.' : 'La recherche se déroule sur cette page. Une fois la liste enregistrée, son import continue en arrière-plan.'}</p></div>
      </div>}

      {error && <div role="alert" style={errorBox}>{error}</div>}
      {notice && <div role="status" style={successBox}>{notice}</div>}

      {result && <>
        <div style={divider}/>
        <div style={stepHeading}><span style={stepNumber}>2</span><div><h3 style={stepTitle}>Résultats de la requête</h3><p style={sub}>Aperçu des données récupérées depuis l’API avant leur enregistrement.</p></div></div>
        <div className="prospection-result-stats" style={{...resultStats,display:'flex',alignItems:'center',flexWrap:'wrap',gap:'8px 14px',padding:'12px 16px'}}>
          <span><strong>{result.records.length.toLocaleString('fr-FR')}</strong> : Contacts récupérés</span>
          <span aria-hidden="true" style={{color:'#98a2b3'}}>|</span>
          <span><strong>{result.fields.length.toLocaleString('fr-FR')}</strong> : Champs disponibles</span>
          <span aria-hidden="true" style={{color:'#98a2b3'}}>|</span>
          <span><strong>{activeFilters.length.toLocaleString('fr-FR')}</strong> : Critères appliqués</span>
        </div>
        {!autoSave && (
          <div style={{display:'flex',justifyContent:'flex-end',marginTop:12}}>
            <button type="button" onClick={()=>setShowMapping(current=>!current)} aria-expanded={showMapping} aria-controls="prospection-contact-mapping" style={{...secondary,display:'inline-flex',alignItems:'center',gap:8}}>
              {showMapping ? <EyeOff size={16}/> : <Eye size={16}/>}
              {showMapping ? 'Masquer la correspondance' : 'Afficher la correspondance des champs'}
            </button>
          </div>
        )}
        {!autoSave && showMapping && (
          <div id="prospection-contact-mapping" className="prospection-mapping-panel" style={mappingPanel}>
            <strong style={{fontSize:13,color:'#344054'}}>Correspondance des champs de contacts</strong>
            <p style={sub}>Associez les champs de l’API aux champs de votre base. Les correspondances automatiques peuvent être modifiées.</p>
            <div style={mappingGrid}>{PROSPECTION_CANONICAL_FIELDS.map(item=><label key={item.key} style={fieldLabelStyle}>{item.label}<select style={control} value={mapping[item.key] ?? ''} onChange={event=>setMapping(current=>({...current,[item.key]:event.target.value}))}><option value="">Non disponible / ignorer</option>{result.fields.map(field=><option key={field} value={field}>{field}</option>)}</select></label>)}</div>
          </div>
        )}
        {!autoSave && <div className="prospection-selection-toolbar" style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',padding:'12px 14px',marginTop:14,border:'1px solid #454950',borderRadius:12,background:'#30343a',color:'#f1f5f9'}}>
          <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
            <label style={{display:'inline-flex',alignItems:'center',gap:8,fontSize:13,fontWeight:650,color:'#f1f5f9',cursor:'pointer'}}>
              <input className="prospection-selection-checkbox" type="checkbox" checked={allResultsSelected} onChange={toggleAllResultRows} />
              Sélectionner tous les contacts ({result.records.length.toLocaleString('fr-FR')})
            </label>
            <span className="prospection-selection-count" style={{fontSize:12,color:'#cbd5e1'}}>{selectedContactCount.toLocaleString('fr-FR')} sélectionné(s)</span>
          </div>
          <button className="prospection-selection-delete" type="button" onClick={deleteSelectedResults} disabled={!selectedContactCount} style={{...secondary,display:'inline-flex',alignItems:'center',gap:8,color:selectedContactCount?'#fecaca':'#cbd5e1',borderColor:selectedContactCount?'#9f4545':'#59616b',background:selectedContactCount?'#512b30':'#41464e',opacity:1}}>
            <Trash2 size={15}/> Supprimer la sélection
          </button>
        </div>}
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',marginTop:16,marginBottom:10}}>
          <p style={{fontSize:12,color:'#667085',margin:0}}>Affichage de {result.records.length ? ((safeTablePage - 1) * tablePageSize + 1).toLocaleString('fr-FR') : 0} à {Math.min(safeTablePage * tablePageSize,result.records.length).toLocaleString('fr-FR')} sur {result.records.length.toLocaleString('fr-FR')} contacts · {result.fields.length} colonnes</p>
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#536075'}}>Lignes par page
            <select aria-label="Lignes par page" style={{...control,width:90,minHeight:34}} value={tablePageSize} onChange={event=>{setTablePageSize(Number(event.target.value));setTablePage(1)}}>
              <option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option>
            </select>
          </label>
        </div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',marginBottom:8}}>
          <span style={{fontSize:12,color:'#667085'}}>Le tableau contient {result.fields.length} colonnes. Faites défiler horizontalement pour voir les colonnes à droite.</span>
          <div style={{display:'flex',gap:8}}>
            <button type="button" style={secondary} onClick={()=>tableScrollRef.current?.scrollBy({left:-650,behavior:'smooth'})}><ChevronLeft size={15}/> Vers la gauche</button>
            <button type="button" style={secondary} onClick={()=>tableScrollRef.current?.scrollBy({left:650,behavior:'smooth'})}>Vers la droite <ChevronRight size={15}/></button>
          </div>
        </div>
        <div ref={tableScrollRef} className="prospection-preview-table" tabIndex={0} aria-label="Tableau des résultats, défilement horizontal possible" style={{display:'block',width:'100%',maxWidth:'100%',minWidth:0,overflowX:'auto',overflowY:'auto',overscrollBehaviorX:'contain',WebkitOverflowScrolling:'touch',border:'1px solid #e7eaf0',borderRadius:12,scrollbarWidth:'auto'}}>
          <table style={{width:'max-content',minWidth:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'#f8f9fc',textAlign:'left'}}>{!autoSave && <th style={{...th,minWidth:54}}><input aria-label="Sélectionner les contacts de cette page" type="checkbox" checked={pageResultsSelected} onChange={toggleCurrentPageRows}/></th>}{result.fields.map(field=><th key={field} style={{...th,whiteSpace:'nowrap',minWidth:150}} title={field}>{getProspectionFieldLabel(field)}</th>)}</tr></thead>
            <tbody>{tableRows.map((record,index)=>{const rowIndex=pageRowIndexes[index];return <tr key={String(record.id??record.email??record.phone??rowIndex)} style={{borderTop:'1px solid #edf0f5',background:selectedContactRows.has(rowIndex)?'#fff7ed':undefined}}>{!autoSave && <td style={td}><input aria-label={`Sélectionner le contact ${rowIndex+1}`} type="checkbox" checked={selectedContactRows.has(rowIndex)} onChange={()=>toggleContactRow(rowIndex)}/></td>}{result.fields.map(field=>{const value=readProspectionField(record,field);return <td key={field} style={{...td,minWidth:150}} title={value == null ? '' : String(value)}>{value == null || value === '' ? '—' : String(value)}</td>})}</tr>})}</tbody>
          </table>
        </div>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap',marginTop:12}}>
          <span style={{fontSize:12,color:'#7b8494'}}>Page {safeTablePage} / {tablePageCount}</span>
          <div style={{display:'flex',gap:8}}>
            <button type="button" style={secondary} disabled={safeTablePage<=1} onClick={()=>setTablePage(1)}>Première</button>
            <button type="button" style={secondary} disabled={safeTablePage<=1} onClick={()=>setTablePage(current=>Math.max(1,current-1))}>Précédent</button>
            <button type="button" style={secondary} disabled={safeTablePage>=tablePageCount} onClick={()=>setTablePage(current=>Math.min(tablePageCount,current+1))}>Suivant</button>
            <button type="button" style={secondary} disabled={safeTablePage>=tablePageCount} onClick={()=>setTablePage(tablePageCount)}>Dernière</button>
          </div>
        </div>

        {!autoSave && <>
          <div style={divider}/>
          <div style={stepHeading}><span style={stepNumber}>3</span><div><h3 style={stepTitle}>Enregistrer comme liste</h3><p style={sub}>La liste sera disponible dans le module Listes pour l’ajouter ensuite à une campagne.</p></div></div>
          <div className="prospection-save-grid" style={saveGrid}>
            <label style={fieldLabelStyle}>Nom de la liste<input style={control} value={listName} onChange={event=>setListName(event.target.value)} placeholder="Ex. Prospects Casablanca — Décembre"/></label>
            <label style={fieldLabelStyle}>Description (facultatif)<input style={control} value={listDescription} onChange={event=>setListDescription(event.target.value)} placeholder="Description de la cible"/></label>
          </div>
          <div style={{display:'flex',justifyContent:'flex-end',marginTop:16}}><button type="button" style={primary} disabled={saving||!listName.trim()||!result.records.length} onClick={()=>void saveList()}>{saving?<Loader2 size={16}/>:<CheckCircle2 size={16}/>} {saving?'Enregistrement…':'Sauvegarder dans mes listes'} <ArrowRight size={15}/></button></div>
        </>}
      </>}
    </div>
  </section>
}

