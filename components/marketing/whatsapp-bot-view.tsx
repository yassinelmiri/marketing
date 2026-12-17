'use client'

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  AlertCircle, CheckCircle2, CircleHelp, ExternalLink, FileSpreadsheet,
  MessageCircle, Pause, Play, RefreshCw, SkipForward, Upload, Users, XCircle,
} from 'lucide-react'
import { parseWhatsAppImportFile, type WhatsAppImportContact, type WhatsAppContactStatus } from '@/lib/whatsapp/file-parser'
import { findNextWhatsAppContactIndex, getWhatsAppContactStats, getWhatsAppContactStatusLabel } from '@/lib/whatsapp/view-utils'
import { useWhatsAppCampaigns } from '@/hooks/use-whatsapp-campaigns'
import { normalizePhone } from '@/lib/whatsapp/contact-import'

type ContactStatus = WhatsAppContactStatus
type WhatsAppContact = WhatsAppImportContact

export function WhatsAppBotView() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [contacts, setContacts] = useState<WhatsAppContact[]>([])
  const [message, setMessage] = useState('')
  const [fileName, setFileName] = useState('')
  const [duplicates, setDuplicates] = useState(0)
  const [invalid, setInvalid] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [paused, setPaused] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [campaignId, setCampaignId] = useState<number | null>(null)
  const [savedCounts, setSavedCounts] = useState<{ total: number; sent: number; failed: number; skipped: number; pending: number } | null>(null)
  const [savedPage, setSavedPage] = useState(1)
  const [savedTotalPages, setSavedTotalPages] = useState(1)
  const [selectedSavedId, setSelectedSavedId] = useState('')
  const [saving, setSaving] = useState(false)
  const [crmLists, setCrmLists] = useState<{ id: number; nom: string }[]>([])
  const [crmListCounts, setCrmListCounts] = useState<Record<number, number>>({})
  const [crmListsLoading, setCrmListsLoading] = useState(false)
  const [selectedCrmListId, setSelectedCrmListId] = useState<number | null>(null)
  const [crmLoadingListId, setCrmLoadingListId] = useState<number | null>(null)
  const [nextDelaySeconds, setNextDelaySeconds] = useState(5)
  const [advanceCountdown, setAdvanceCountdown] = useState(false)
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [waStatus, setWaStatus] = useState<{ ready: boolean; connecting?: boolean; qr: string | null; error?: string | null; logs?: { at: string; level: 'info' | 'warn' | 'error'; message: string }[]; platform?: string; qrSupported?: boolean }>({ ready: false, connecting: false, qr: null, logs: [] })
  const [showQrModal, setShowQrModal] = useState(false)
  const [startingWhatsApp, setStartingWhatsApp] = useState(false)
  const [sending, setSending] = useState(false)

  const { savedCampaigns, loadingSaved, refreshSavedCampaigns } = useWhatsAppCampaigns(setError)

  useEffect(() => {
    let active = true
    async function loadCrmLists() {
      setCrmListsLoading(true)
      try {
        const [listsResponse, countsResponse] = await Promise.all([
          fetch('/api/lists', { cache: 'no-store' }),
          fetch('/api/contacts?counts=1', { cache: 'no-store' }),
        ])
        const listsData = await listsResponse.json().catch(() => ({}))
        if (!listsResponse.ok) throw new Error(listsData.error || 'Impossible de charger les listes CRM.')
        const lists = (listsData.listes ?? []).map((item: { id: number; nom: string }) => ({ id: Number(item.id), nom: String(item.nom ?? 'Liste sans nom') }))
        let counts: Record<number, number> = {}
        if (countsResponse.ok) {
          const countData = await countsResponse.json()
          counts = (countData.listCounts ?? {}) as Record<number, number>
        }
        if (active) {
          setCrmLists(lists)
          setCrmListCounts(counts)
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Impossible de charger les listes CRM.')
      } finally {
        if (active) setCrmListsLoading(false)
      }
    }
    void loadCrmLists()
    void refreshSavedCampaigns()
    return () => {
      active = false
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current)
    }
  }, [refreshSavedCampaigns])

  // Refresh recipient delivery states while a saved campaign is selected.
  // Bulk sends run in the background, so a one-time refresh after enqueue is not enough.
  useEffect(() => {
    if (!campaignId) return
    let active = true
    let inFlight = false

    const refreshCampaignProgress = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const response = await fetch(
          '/api/whatsapp/campaigns?id=' + campaignId + '&page=' + savedPage + '&pageSize=50',
          { cache: 'no-store' },
        )
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || 'Actualisation du suivi impossible.')
        if (!active) return

        const refreshed = (data.recipients ?? []).map((row: { id: number; contact_name: string; phone: string; status: ContactStatus }) => ({
          id: String(row.id),
          name: row.contact_name ?? '',
          phone: row.phone,
          status: row.status,
        })) as WhatsAppContact[]

        setContacts(refreshed)
        setSavedCounts(data.counts ?? null)
        setSavedTotalPages(Number(data.totalPages ?? 1))
        setPaused(data.campaign?.status === 'paused')
        if (data.campaign?.status === 'completed') {
          setNotice('Campagne terminée. Les statuts des destinataires sont actualisés.')
        }
      } catch (cause) {
        if (active) console.warn('[WhatsApp] campaign progress refresh failed:', cause)
      } finally {
        inFlight = false
      }
    }

    void refreshCampaignProgress()
    const timer = setInterval(refreshCampaignProgress, 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [campaignId, savedPage])

  useEffect(() => {
    let active = true
    async function pollStatus() {
      try {
        const res = await fetch('/api/whatsapp/status', { cache: 'no-store' })
        const data = await res.json()
        if (active) {
          setWaStatus(data)
          if (data.ready) setShowQrModal(false)
        }
      } catch {
        // تجاهل أخطاء الشبكة المؤقتة
      }
    }
    void pollStatus()
    const timer = setInterval(pollStatus, 2500)
    return () => { active = false; clearInterval(timer) }
  }, [showQrModal])

  const current = contacts[activeIndex] ?? null
  const localStats = useMemo(() => getWhatsAppContactStats(contacts), [contacts])
  const stats = campaignId && savedCounts ? savedCounts : localStats
  const progress = stats.total ? Math.round(((stats.sent + stats.failed + stats.skipped) / stats.total) * 100) : 0
  const completed = stats.total > 0 && stats.pending === 0

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    setNotice('')
    try {
      const { contacts: parsed, duplicates: duplicateCount, invalid: invalidCount } = await parseWhatsAppImportFile(file)
      setContacts(parsed)
      setCampaignId(null)
      setSavedCounts(null)
      setSavedPage(1)
      setSavedTotalPages(1)
      setSelectedSavedId('')
      setActiveIndex(0)
      setFileName(file.name)
      setDuplicates(duplicateCount)
      setInvalid(invalidCount)
      setConsentConfirmed(false)
      setPaused(false)
      setNotice(parsed.length + ' numéro(s) importé(s) avec succès.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de lire ce fichier.')
    } finally {
      event.target.value = ''
    }
  }

  async function persistRecipientStatus(contact: WhatsAppContact, status: ContactStatus) {
    if (!campaignId) return
    try {
      const response = await fetch('/api/whatsapp/campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign_id: campaignId, recipient_id: Number(contact.id), recipient_status: status }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Enregistrement du suivi impossible.')
      void refreshSavedCampaigns()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement du suivi impossible.')
    }
  }

  async function sendCurrentAutomatically() {
    if (!current || !campaignId || paused || !consentConfirmed || !message.trim() || sending) return
    setSending(true)
    setError('')
    try {
      const personalized = message
        .replaceAll('{nom}', current.name || '')
        .replaceAll('{tel}', '+' + current.phone)

      const res = await fetch('/api/whatsapp/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          phone: current.phone,
          message: personalized,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Échec de l\'envoi.')

      await completeCurrent('sent')
      setNotice('Message envoyé automatiquement.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Échec de l\'envoi.')
    } finally {
      setSending(false)
    }
  }

  async function sendAllAutomatically() {
    if (!campaignId || paused || !consentConfirmed || sending || !waStatus.ready) return
    setSending(true)
    setError('')
    try {
      const res = await fetch('/api/whatsapp/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_all', campaign_id: campaignId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Échec de l\'envoi groupé.')
      setNotice(data.queued ? `Campagne mise en file d’attente (${data.pending} destinataires). L’envoi continue en arrière-plan, même si vous changez de page.` : `Envoi terminé : ${data.sent} envoyés, ${data.failed} échecs.`)
      await loadSavedCampaign(campaignId)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Échec de l\'envoi groupé.')
    } finally {
      setSending(false)
    }
  }

  async function completeCurrent(status: 'sent' | 'failed' | 'skipped') {
    if (!current || !campaignId) return
    try {
      const response = await fetch('/api/whatsapp/campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign_id: campaignId, recipient_id: Number(current.id), recipient_status: status }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Enregistrement du suivi impossible.')
      setContacts((items) => items.map((item, index) => index === activeIndex ? { ...item, status } : item))
      if (data.counts) setSavedCounts(data.counts)
      const nextIndex = findNextWhatsAppContactIndex(contacts, activeIndex)
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current)
      if (nextIndex >= 0 || (savedPage < savedTotalPages && campaignId)) {
        setAdvanceCountdown(nextDelaySeconds > 0)
        advanceTimerRef.current = setTimeout(() => {
          if (nextIndex >= 0) setActiveIndex(nextIndex)
          else if (campaignId) void loadSavedCampaign(campaignId, savedPage + 1)
          setAdvanceCountdown(false)
          advanceTimerRef.current = null
        }, nextDelaySeconds * 1000)
      }
      setNotice(status === 'sent' ? 'Confirmation manuelle sauvegardée.' : status === 'failed' ? 'Contact marqué en échec.' : 'Contact ignoré.')
      void refreshSavedCampaigns()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement du suivi impossible.')
    }
  }

  async function loadSavedCampaign(id: number, page = 1) {
    setError('')
    try {
      const response = await fetch('/api/whatsapp/campaigns?id=' + id + '&page=' + page + '&pageSize=50', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Chargement de la campagne impossible.')
      const restored = (data.recipients ?? []).map((row: { id: number; contact_name: string; phone: string; status: ContactStatus }) => ({
        id: String(row.id), name: row.contact_name ?? '', phone: row.phone, status: row.status,
      })) as WhatsAppContact[]
      setCampaignId(Number(data.campaign.id))
      setSelectedSavedId(String(data.campaign.id))
      setContacts(restored)
      setSavedCounts(data.counts ?? null)
      setSavedPage(Number(data.page ?? page))
      setSavedTotalPages(Number(data.totalPages ?? 1))
      setMessage(data.campaign.message ?? '')
      setFileName(data.campaign.source_file || data.campaign.name)
      setConsentConfirmed(Boolean(data.campaign.consent_confirmed_at))
      setPaused(data.campaign.status === 'paused')
      const firstOpen = restored.findIndex((item) => item.status === 'pending' || item.status === 'opened')
      setActiveIndex(firstOpen >= 0 ? firstOpen : Math.max(0, restored.length - 1))
      if (firstOpen < 0 && page < Number(data.totalPages ?? 1)) {
        if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current)
        advanceTimerRef.current = setTimeout(() => {
          void loadSavedCampaign(id, page + 1)
          advanceTimerRef.current = null
        }, 0)
      }
      setDuplicates(0)
      setInvalid(0)
      setNotice('Campagne restaurée. Le suivi a été récupéré depuis PostgreSQL.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chargement de la campagne impossible.')
    }
  }

  async function loadCrmList(listId: number, listName: string) {
    setCrmLoadingListId(listId)
    setSelectedCrmListId(listId)
    setError('')
    setNotice('')
    try {
      const firstParams = new URLSearchParams({ listId: String(listId), page: '1', pageSize: '100' })
      const firstResponse = await fetch('/api/contacts?' + firstParams.toString(), { cache: 'no-store' })
      const firstData = await firstResponse.json()
      if (!firstResponse.ok) throw new Error(firstData.error || 'Chargement des contacts CRM impossible.')
      const allRows = [...(firstData.contacts ?? [])]
      const totalPages = Math.max(1, Number(firstData.totalPages ?? 1))
      for (let page = 2; page <= totalPages; page += 1) {
        const params = new URLSearchParams({ listId: String(listId), page: String(page), pageSize: '100' })
        const response = await fetch('/api/contacts?' + params.toString(), { cache: 'no-store' })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Chargement des contacts CRM impossible.')
        allRows.push(...(data.contacts ?? []))
      }

      const seen = new Set<string>()
      let invalidCount = 0
      let duplicateCount = 0
      const imported: WhatsAppContact[] = []
      allRows.forEach((row: { id: number; nom?: string | null; prenom?: string | null; mobile?: string | null; telephone?: string | null }) => {
        const phone = normalizePhone(row.mobile) ?? normalizePhone(row.telephone)
        if (!phone) {
          if (String(row.mobile ?? row.telephone ?? '').trim()) invalidCount += 1
          return
        }
        if (seen.has(phone)) {
          duplicateCount += 1
          return
        }
        seen.add(phone)
        imported.push({
          id: String(row.id) + '-' + phone,
          name: [row.prenom, row.nom].filter(Boolean).join(' ').trim(),
          phone,
          status: 'pending',
        })
      })
      if (!imported.length) throw new Error('Cette liste ne contient aucun numéro de téléphone valide.')

      setContacts(imported)
      setCampaignId(null)
      setSavedCounts(null)
      setSavedPage(1)
      setSavedTotalPages(1)
      setSelectedSavedId('')
      setActiveIndex(0)
      setFileName('CRM · ' + listName)
      setDuplicates(duplicateCount)
      setInvalid(invalidCount)
      setConsentConfirmed(false)
      setPaused(false)
      setNotice(imported.length + ' contact(s) chargé(s) depuis « ' + listName + ' ». Confirmez le consentement avant de créer la campagne.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chargement des contacts CRM impossible.')
    } finally {
      setCrmLoadingListId(null)
    }
  }

  async function saveCampaign() {
    if (!contacts.length || !message.trim() || !consentConfirmed || saving) return
    setSaving(true)
    setError('')
    try {
      if (campaignId) {
        const response = await fetch('/api/whatsapp/campaigns', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ campaign_id: campaignId, message }),
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Enregistrement du message impossible.')
        setNotice('Message de la campagne sauvegardé.')
      } else {
        const response = await fetch('/api/whatsapp/campaigns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: fileName.replace(/\.[^.]+$/, '') || 'Campagne WhatsApp',
            source_file: fileName,
            message,
            consent_confirmed: true,
            recipients: contacts.map((contact) => ({ name: contact.name, phone: contact.phone })),
          }),
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Création de la campagne impossible.')
        await loadSavedCampaign(Number(data.campaign.id))
        setNotice('Campagne enregistrée dans PostgreSQL. Vous pouvez commencer.')
      }
      void refreshSavedCampaigns()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement de la campagne impossible.')
    } finally {
      setSaving(false)
    }
  }

  async function togglePause() {
    if (!campaignId) return
    const nextPaused = !paused
    try {
      const response = await fetch('/api/whatsapp/campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign_id: campaignId, status: nextPaused ? 'paused' : 'in_progress' }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Modification de la campagne impossible.')
      setPaused(nextPaused)
      setNotice(nextPaused ? 'Campagne mise en pause et sauvegardée.' : 'Campagne reprise.')
      void refreshSavedCampaigns()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Modification de la campagne impossible.')
    }
  }

  async function startWhatsAppConnection() {
    setShowQrModal(true)
    setError('')
    if (waStatus.ready || waStatus.connecting || startingWhatsApp) return

    setStartingWhatsApp(true)
    try {
      const response = await fetch('/api/whatsapp/status', {
        method: 'POST',
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Impossible de démarrer WhatsApp.')
      setWaStatus(data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de démarrer WhatsApp.')
    } finally {
      setStartingWhatsApp(false)
    }
  }

  async function closeWhatsAppConnection() {
    setShowQrModal(false)
    if (waStatus.ready || (!startingWhatsApp && !waStatus.connecting && !waStatus.qr)) return

    try {
      const response = await fetch('/api/whatsapp/status', { method: 'DELETE', cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Impossible d’arrêter WhatsApp.')
      setWaStatus(data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’arrêter WhatsApp.')
    }
  }

  async function exportResults() {
    const XLSX = await import('xlsx')
    const rows = contacts.map((contact) => ({
      Nom: contact.name,
      Telephone: '+' + contact.phone,
      Statut: contact.status === 'sent' ? 'Envoyé (confirmé manuellement)' : contact.status === 'failed' ? 'Échec' : contact.status === 'skipped' ? 'Ignoré' : contact.status === 'opened' ? 'Conversation ouverte' : 'En attente',
    }))
    const sheet = XLSX.utils.json_to_sheet(rows)
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, sheet, 'Suivi WhatsApp')
    XLSX.writeFile(book, 'suivi-campagne-whatsapp.xlsx')
  }

  function resetCampaign() {
    setContacts([])
    setCampaignId(null)
    setSelectedSavedId('')
    setMessage('')
    setFileName('')
    setDuplicates(0)
    setInvalid(0)
    setActiveIndex(0)
    setPaused(false)
    setConsentConfirmed(false)
    setError('')
    setNotice('')
  }

  return (
    <section className="workspace-section wa-campaign">
      <div className="wa-hero">
        <div className="wa-hero-icon"><MessageCircle aria-hidden="true" /></div>
        <div className="wa-hero-copy">
          <span className="wa-eyebrow">MESSAGERIE · MODE ASSISTÉ</span>
          <h2>Campagnes WhatsApp</h2>
          <p>Importez vos contacts, préparez votre message et envoyez-le manuellement, un destinataire à la fois depuis WhatsApp Web.</p>
        </div>
        <span className="wa-mode-pill"><span /> {waStatus.ready ? 'Connecté' : 'Envoi manuel'}</span>
      </div>

      <div className="wa-notice">
        <CircleHelp aria-hidden="true" />
        <p>Cette intégration ouvre WhatsApp Web dans un autre onglet. Vous devez scanner le QR code si nécessaire, vérifier chaque conversation et cliquer vous-même sur <strong>Envoyer</strong>. Aucun message n’est envoyé automatiquement.</p>
      </div>

      {error && <div className="wa-alert wa-alert-error"><AlertCircle aria-hidden="true" />{error}<button type="button" onClick={() => setError('')} aria-label="Fermer"><XCircle /></button></div>}
      {notice && <div className="wa-alert wa-alert-success"><CheckCircle2 aria-hidden="true" />{notice}<button type="button" onClick={() => setNotice('')} aria-label="Fermer"><XCircle /></button></div>}

      <div className="workspace-panel wa-panel wa-saved-panel">
        <div className="wa-panel-heading">
          <div><span className="wa-step">00</span><div><h3>Mes campagnes sauvegardées</h3><p>Reprenez une campagne et son dernier état enregistré</p></div></div>
          <RefreshCw aria-hidden="true" />
        </div>
        <div className="wa-saved-row">
          <select value={selectedSavedId} onChange={(event) => setSelectedSavedId(event.target.value)}>
            <option value="">Choisir une campagne existante</option>
            {savedCampaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name} · {campaign.total_recipients} contacts · {campaign.status === 'paused' ? 'En pause' : campaign.status === 'completed' ? 'Terminée' : campaign.status === 'in_progress' ? 'En cours' : 'Brouillon'}</option>)}
          </select>
          <button type="button" className="wa-secondary-button" disabled={!selectedSavedId || loadingSaved} onClick={() => void loadSavedCampaign(Number(selectedSavedId))}>Charger la campagne</button>
          <button type="button" className="wa-icon-button" disabled={loadingSaved} onClick={() => void refreshSavedCampaigns()} aria-label="Actualiser"><RefreshCw /></button>
        </div>
        {savedCampaigns.length === 0 && <p className="wa-saved-empty">{loadingSaved ? 'Chargement…' : 'Aucune campagne sauvegardée pour le moment.'}</p>}
        <div className="wa-crm-lists">
          <div className="wa-crm-heading"><Users aria-hidden="true" /><div><strong>Listes &amp; contacts CRM</strong><span>Sélectionnez directement une liste pour charger ses contacts dans WhatsApp</span></div><span className="wa-crm-total">{crmLists.length} liste(s)</span></div>
          {crmListsLoading ? <p className="wa-saved-empty">Chargement des listes CRM…</p> : crmLists.length === 0 ? <p className="wa-saved-empty">Aucune liste CRM accessible avec votre compte.</p> : (
            <div className="wa-crm-select-wrap">
              <select
                id="wa-crm-list-select"
                aria-label="Choisir une liste CRM"
                value={selectedCrmListId === null ? '' : String(selectedCrmListId)}
                disabled={crmLoadingListId !== null}
                onChange={(event) => {
                  const listId = Number(event.target.value)
                  const selectedList = crmLists.find((list) => list.id === listId)
                  if (selectedList) void loadCrmList(selectedList.id, selectedList.nom)
                  else setSelectedCrmListId(null)
                }}
              >
                <option value="">Choisir une liste</option>
                {crmLists.map((list) => (
                  <option key={list.id} value={String(list.id)}>
                    {list.nom} · {Number(crmListCounts[list.id] ?? 0)} contact(s)
                  </option>
                ))}
              </select>
              {selectedCrmListId !== null && (
                <p className="wa-crm-selected-hint">
                  {crmLoadingListId === selectedCrmListId
                    ? 'Chargement des contacts…'
                    : 'Liste sélectionnée · ' + Number(crmListCounts[selectedCrmListId] ?? 0) + ' contact(s)'}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="wa-grid">
        <div className="workspace-panel wa-panel">
          <div className="wa-panel-heading">
            <div><span className="wa-step">01</span><div><h3>Importer les contacts</h3><p>Fichier Excel ou CSV</p></div></div>
            <FileSpreadsheet aria-hidden="true" />
          </div>
          <button type="button" className="wa-upload-zone" onClick={() => fileInput.current?.click()}>
            <span className="wa-upload-icon"><Upload aria-hidden="true" /></span>
            <strong>{fileName || 'Choisir un fichier'}</strong>
            <span>Formats acceptés : .xlsx, .xls, .csv · 15 Mo maximum</span>
            <small>Colonnes reconnues : Téléphone, Tél, Phone, Mobile, GSM, Numéro…</small>
          </button>
          <input ref={fileInput} className="wa-hidden-input" type="file" accept=".xlsx,.xls,.csv" onChange={importFile} />
          {contacts.length > 0 && (
            <div className="wa-import-summary">
              <div><strong>{stats.total}</strong><span>Numéros retenus</span></div>
              <div><strong>{duplicates}</strong><span>Doublons retirés</span></div>
              <div><strong>{invalid}</strong><span>Numéros invalides</span></div>
            </div>
          )}
        </div>

        <div className="workspace-panel wa-panel">
          <div className="wa-panel-heading">
            <div><span className="wa-step">02</span><div><h3>Préparer le message</h3><p>Personnalisez le texte si besoin</p></div></div>
            <MessageCircle aria-hidden="true" />
          </div>
          <label className="wa-field">
            <span>Votre message</span>
            <textarea rows={7} value={message} onChange={(event) => setMessage(event.target.value)} placeholder={'Bonjour {nom},\n\nNous vous contactons au sujet de...'} />
          </label>
          <div className="wa-token-hint">Variables disponibles : <code>{'{nom}'}</code> pour le nom · <code>{'{tel}'}</code> pour le numéro</div>
          <label className="wa-consent">
            <input type="checkbox" checked={consentConfirmed} onChange={(event) => setConsentConfirmed(event.target.checked)} />
            <span>Je confirme que ces contacts ont accepté de recevoir mes messages WhatsApp.</span>
          </label>
        </div>
      </div>

      <div className="workspace-panel wa-panel wa-connection-panel">
        <div className="wa-panel-heading">
          <div><span className="wa-step">03</span><div><h3>Connecter WhatsApp Web</h3><p>Statut de la connexion et QR code</p></div></div>
          <ExternalLink aria-hidden="true" />
        </div>
        <div className="wa-connect-row">
          <div>
            <strong>WhatsApp Web</strong>
            <span>
              {waStatus.ready
                ? '✅ Connecté — les envois automatiques sont possibles.'
                : waStatus.error
                  ? '❌ ' + waStatus.error
                  : waStatus.qr
                    ? '⚠️ En attente du scan du QR code.'
                    : waStatus.connecting
                      ? '⏳ Démarrage de Chrome et préparation de votre session personnelle…'
                      : 'Non connecté — cliquez sur « Afficher le QR code » pour démarrer.'}
            </span>
          </div>
          <button
            type="button"
            className="workspace-primary wa-action-button"
            onClick={() => void startWhatsAppConnection()}
            disabled={waStatus.ready || startingWhatsApp}
          >
            {waStatus.ready ? 'Connecté' : startingWhatsApp ? 'Ouverture de WhatsApp…' : 'Afficher le QR code'}
          </button>
        </div>
      </div>

      <details className="workspace-panel wa-panel">
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Diagnostic WhatsApp · Logs de connexion</summary>
        <div style={{ paddingTop: 12 }}>
          {waStatus.platform === 'serverless' && (
            <p role="alert">QR non pris en charge dans cet environnement serverless : WhatsApp Web nécessite un processus Node.js persistant.</p>
          )}
          {waStatus.error && <p role="alert"><strong>Erreur :</strong> {waStatus.error}</p>}
          {!waStatus.logs?.length && <p>Aucun événement enregistré pour le moment.</p>}
          {!!waStatus.logs?.length && (
            <ol style={{ maxHeight: 240, overflowY: 'auto', paddingLeft: 22 }}>
              {waStatus.logs.slice().reverse().map((entry, index) => (
                <li key={entry.at + index} style={{ marginBottom: 8 }}>
                  <time>{new Date(entry.at).toLocaleString('fr-FR')}</time> · <strong>{entry.level.toUpperCase()}</strong> · {entry.message}
                </li>
              ))}
            </ol>
          )}
        </div>
      </details>

      {showQrModal && !waStatus.ready && (
        <div className="wa-qr-modal-overlay">
          <div className="wa-qr-modal">
            <h3>Connecter WhatsApp</h3>
            <p>Ouvrez WhatsApp sur votre téléphone, allez dans « Appareils connectés » et scannez le QR code ci-dessous.</p>
            {waStatus.qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={waStatus.qr} alt="WhatsApp QR Code" width={300} height={300} />
            ) : (
              <p>{waStatus.error ? '❌ ' + waStatus.error : waStatus.connecting || startingWhatsApp ? '⏳ Ouverture de Chrome et connexion à WhatsApp… Cette étape peut prendre quelques instants.' : '⏳ En attente de la génération du QR code…'}</p>
            )}
            <button type="button" className="wa-secondary-button" onClick={() => void closeWhatsAppConnection()}>Fermer et arrêter</button>
          </div>
        </div>
      )}

      {contacts.length > 0 && (
        <div className="workspace-panel wa-panel wa-progress-panel">
          <div className="wa-progress-top">
            <div><span className="wa-step">04</span><div><h3>Suivi de la campagne</h3><p>{fileName} · {stats.total} destinataire(s)</p></div></div>
            <div className="wa-progress-actions">
              <button type="button" className="wa-secondary-button" onClick={() => void saveCampaign()} disabled={!consentConfirmed || !message.trim() || saving}>{saving ? 'Enregistrement…' : campaignId ? 'Sauvegarder le message' : 'Enregistrer la campagne'}</button>
              <button type="button" className="wa-secondary-button" onClick={() => void togglePause()} disabled={!campaignId}>{paused ? <Play /> : <Pause />}{paused ? 'Reprendre' : 'Pause'}</button>
              <button type="button" className="wa-secondary-button" onClick={exportResults}>Exporter le suivi</button>
              <button type="button" className="wa-icon-button" onClick={resetCampaign} aria-label="Réinitialiser"><RefreshCw /></button>
            </div>
          </div>
          <div className="wa-queue-settings">
            <label htmlFor="wa-next-delay">Délai avant le contact suivant</label>
            <div><input id="wa-next-delay" type="number" min={0} max={120} value={nextDelaySeconds} onChange={(event) => setNextDelaySeconds(Math.min(120, Math.max(0, Number(event.target.value) || 0)))} /><span>secondes</span></div>
            <small>Après votre confirmation manuelle, le contact suivant sera sélectionné automatiquement. L’envoi dans WhatsApp reste manuel.</small>
          </div>
          {campaignId && savedTotalPages > 1 && <div className="wa-batch-indicator">Lot {savedPage} / {savedTotalPages} · 50 destinataires maximum chargés à la fois</div>}
          <div className="wa-stat-row">
            <div><strong>{stats.total}</strong><span>Total</span></div>
            <div><strong>{stats.sent}</strong><span>Confirmés</span></div>
            <div><strong>{stats.failed}</strong><span>Échecs</span></div>
            <div><strong>{stats.skipped}</strong><span>Ignorés</span></div>
            <div><strong>{stats.pending}</strong><span>À traiter</span></div>
          </div>
          <div className="wa-progress-track"><span style={{ width: progress + '%' }} /></div>
          <div className="wa-progress-caption"><span>{progress}% traité</span><span>{completed ? 'Campagne terminée' : paused ? 'Campagne en pause' : 'Campagne en cours'}</span></div>

          {!completed && current && (
            <div className="wa-current-contact">
              <div className="wa-current-label">DESTINATAIRE ACTUEL · {(savedPage - 1) * 50 + activeIndex + 1} / {stats.total}</div>
              <div className="wa-current-details"><div className="wa-contact-avatar">{(current.name || '+').charAt(0).toUpperCase()}</div><div><strong>{current.name || 'Contact sans nom'}</strong><span>+{current.phone}</span></div><span className={'wa-status wa-status-' + current.status}>{current.status === 'opened' ? 'Conversation ouverte' : 'En attente'}</span></div>
              <div className="wa-current-actions">
                <button
                  type="button"
                  className="workspace-primary wa-action-button"
                  disabled={paused || !campaignId || !consentConfirmed || !message.trim() || sending || !waStatus.ready}
                  onClick={sendCurrentAutomatically}
                >
                  {sending ? 'Envoi…' : 'Envoyer automatiquement'}
                </button>
                <button
                  type="button"
                  className="workspace-primary wa-action-button"
                  disabled={paused || !campaignId || !consentConfirmed || sending || !waStatus.ready}
                  onClick={sendAllAutomatically}
                >
                  {sending ? 'Envoi en cours…' : 'Envoyer à tous'}
                </button>
                <button type="button" className="wa-secondary-button" disabled={paused || current.status !== 'opened'} onClick={() => completeCurrent('sent')}><CheckCircle2 /> Envoyé</button>
                <button type="button" className="wa-secondary-button" disabled={paused || current.status !== 'opened'} onClick={() => completeCurrent('failed')}><XCircle /> Échec</button>
                <button type="button" className="wa-secondary-button" disabled={paused} onClick={() => completeCurrent('skipped')}><SkipForward /> Ignorer</button>
              </div>
              {!consentConfirmed && <p className="wa-inline-warning">Confirmez le consentement des destinataires avant d’enregistrer la campagne.</p>}
              {!campaignId && <p className="wa-inline-warning">Enregistrez d’abord la campagne pour activer le suivi persistant et l’envoi automatique.</p>}
              {!waStatus.ready && <p className="wa-inline-warning">Connectez WhatsApp via le QR code avant d’envoyer automatiquement.</p>}
              {current.status === 'opened' && <p className="wa-inline-hint">Après avoir cliqué sur Envoyer dans WhatsApp, revenez ici et confirmez avec « Envoyé ».</p>}
              {advanceCountdown && <p className="wa-inline-hint">Contact suivant dans {nextDelaySeconds} seconde(s)…</p>}
            </div>
          )}
          {completed && <div className="wa-complete"><CheckCircle2 /><div><strong>Campagne terminée</strong><span>Vous pouvez exporter le résultat détaillé ci-dessus.</span></div></div>}
          <div className="wa-table-wrap">
            <table className="wa-table"><thead><tr><th>Contact</th><th>Téléphone</th><th>Statut</th></tr></thead><tbody>
              {contacts.slice(Math.max(0, activeIndex - 2), Math.min(contacts.length, activeIndex + 5)).map((contact) => (
                <tr key={contact.id} className={contact.id === current?.id ? 'is-current' : ''}><td>{contact.name || '—'}</td><td>+{contact.phone}</td><td><span className={'wa-status wa-status-' + contact.status}>{getWhatsAppContactStatusLabel(contact.status)}</span></td></tr>
              ))}
            </tbody></table>
          </div>
        </div>
      )}

      <p className="wa-footnote"><AlertCircle aria-hidden="true" /> WhatsApp Web et les automatisations non officielles peuvent être soumis à des restrictions. Utilisez uniquement des listes avec consentement et respectez les demandes de désinscription.</p>
    </section>
  )
}