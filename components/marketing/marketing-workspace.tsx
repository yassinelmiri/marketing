
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Clock3, LayoutDashboard, LogOut, X } from 'lucide-react'

import { DashboardView } from './dashboard-view'
import { CampagnesView } from './campagnes-view'
import { ListesView } from './listes-view'
import { AdminUsersView } from './admin-users-view'
import { WhatsAppBotView } from './whatsapp-bot-view'
import { EmailSenderView } from './email-sender-view'
import { SmsSenderView } from './sms-sender-view'
import { SettingsView } from './settings-view'
import { NotificationBell } from './notification-bell'
import { TasksView } from './tasks-view'
import { ProspectionView } from './prospection-view'
import { ScrapingView } from './scraping-view'
import { BackgroundJobsIndicator } from './background-jobs-indicator'
import { SocialMediaView } from './social-media-view'

import {
  type Campagne,
  type Commentaire,
  type ListeContact,
  type TypeCampagne,
  type Role,
  type User,
} from '@/lib/storage'
import {
  loadMarketingData,
  createCampagne,
  updateCampagne,
  deleteCampagne,
  setCampagneListes,
  setCampagneMembres,
  addCampagneComment,
} from '@/lib/data/marketing-data'

import { type ViewKey } from '@/lib/permissions'
import { resolveWorkspacePermissions } from '@/lib/permissions/workspace'
import { NAV_ITEMS, PAGE_TITLES } from './workspace-config'

import { loadWorkspaceTeamData } from '@/lib/data/workspace-team-data'
import { useToast } from '@/components/ui/toast'
import { readSessionCache, writeSessionCache } from '@/lib/session-cache'


export function MarketingWorkspace({ initialData = null }: { initialData?: Awaited<ReturnType<typeof import('@/lib/data/workspace-initial-data').loadWorkspaceInitialData>> | null }) {
  const router = useRouter()
  const toast = useToast()

  const [mounted, setMounted] = useState(false)
  const [currentTime, setCurrentTime] = useState<Date | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState<string | null>(null)

  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [roleName, setRoleName] = useState('Membre')

  const [activeView, setActiveView] = useState<string>('dashboard')
  // Conserver les écrans déjà ouverts montés pour préserver leur état lors de la navigation.
  const [visitedViews, setVisitedViews] = useState<string[]>(['dashboard'])
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const initialDataHydrated = useRef(false)
  const [campagnes, setCampagnes] = useState<Campagne[]>(initialData?.campagnes ?? [])
  const [commentaires, setCommentaires] = useState<Commentaire[]>(initialData?.commentaires ?? [])
  const [listes, setListes] = useState<ListeContact[]>(initialData?.listes ?? [])
  const [contactsCount, setContactsCount] = useState(0)
  const [contactListCounts, setContactListCounts] = useState<Record<number, number>>({})
  const [typesCampagnes, setTypesCampagnes] = useState<TypeCampagne[]>(initialData?.typesCampagnes ?? [])
  const [campagneListes, setCampagneListesState] = useState<{ id: number; campagne_id: number; liste_id: number; date_ajout: string }[]>(initialData?.campagneListes ?? [])
  const [campagneMembres, setCampagneMembresState] = useState<{ id: number; campagne_id: number; user_id: number }[]>(initialData?.campagneMembres ?? [])
  const [teamRoles, setTeamRoles] = useState<Role[]>([])
  const [teamUsers, setTeamUsers] = useState<User[]>([])
  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([])

  // ============================================================
  // INITIALISATION
  // ============================================================

  useEffect(() => {
    setMounted(true)
    setCurrentTime(new Date())
    const clockInterval = window.setInterval(() => setCurrentTime(new Date()), 1000)
    return () => window.clearInterval(clockInterval)
  }, [])

  // ============================================================
  // AUTHENTIFICATION LOCALE — POSTGRESQL
  // ============================================================

  useEffect(() => {
    let active = true

    async function initializeAuth() {
      try {
        const response = await fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' })
        if (response.status === 401) {
          if (active) {
            setCurrentUser(null)
            setAuthLoading(false)
            router.replace('/login')
          }
          return
        }
        const data = await response.json().catch(() => ({}))
        if (!response.ok || !data.user) throw new Error(data.error ?? 'Impossible de vérifier votre session.')

        const profile = data.user
        const roleId = Number(profile.role_id)
        const resolvedPermissions = resolveWorkspacePermissions(
          roleId,
          data.roleLinks ?? [],
          data.userLinks ?? [],
          data.permissions ?? [],
          data.roleName ?? '',
        )
        const workspaceUser: User = {
          id: Number(profile.id),
          prenom: profile.prenom ?? '',
          nom: profile.nom ?? '',
          email: profile.email ?? '',
          telephone: profile.telephone ?? '',
          address: profile.address ?? '',
          role_id: ['manager', 'gestionnaire'].includes(String(data.roleName ?? '').trim().toLocaleLowerCase('fr')) ? 1 : roleId,
          date_creation: profile.date_creation ?? new Date().toISOString(),
          date_dernier_login: profile.date_dernier_login ?? null,
          ip_address: profile.ip_address ?? null,
          permissions: resolvedPermissions,
        }

        if (!active) return
        setCurrentUser(workspaceUser)
        setRoleName(data.roleName ?? 'Membre')
        setAuthError(null)
      } catch (error) {
        if (!active) return
        console.error('[Workspace] Local authentication failed:', error)
        setCurrentUser(null)
        setAuthError(error instanceof Error ? error.message : 'Impossible de charger votre profil.')
      } finally {
        if (active) setAuthLoading(false)
      }
    }

    void initializeAuth()
    return () => { active = false }
  }, [router])

  // Présence en ligne : heartbeat toutes les 30 secondes, expiration après 90 secondes.
  useEffect(() => {
    if (!currentUser) return
    let active = true
    const sendHeartbeat = async () => {
      try {
        const response = await fetch('/api/workspace/presence', { method: 'POST', cache: 'no-store', credentials: 'same-origin' })
        const data = await response.json().catch(() => ({}))
        if (active && response.ok && Array.isArray(data.onlineUserIds)) {
          setOnlineUserIds(data.onlineUserIds.map((id: unknown) => Number(id)).filter((id: number) => Number.isSafeInteger(id) && id > 0))
        }
      } catch (error) {
        console.warn('[Workspace] Présence indisponible:', error)
      }
    }
    void sendHeartbeat()
    const interval = window.setInterval(() => { void sendHeartbeat() }, 30_000)
    return () => { active = false; window.clearInterval(interval) }
  }, [currentUser?.id])

  // ============================================================
  // DONNÉES MÉTIER — POSTGRESQL LOCAL
  // ============================================================

  async function refresh() {
    if (!currentUser) return

    const useInitialData = Boolean(initialData) && !initialDataHydrated.current
    if (useInitialData) initialDataHydrated.current = true

    const marketingPromise = useInitialData ? Promise.resolve(null) : loadMarketingData()
    const contactsCacheKey = `${currentUser.id}:dashboard:contact-counts`
    const cachedContactCounts = readSessionCache<{ total?: number; listCounts?: Record<number, number> }>(contactsCacheKey)
    const contactsCountPromise = cachedContactCounts
      ? Promise.resolve(cachedContactCounts)
      : fetch('/api/contacts?counts=1', { cache: 'no-store' })
          .then(async (response) => {
            const data = await response.json()
            if (!response.ok) throw new Error(data.error ?? 'Statistiques des contacts indisponibles.')
            const counts = data as { total?: number; listCounts?: Record<number, number> }
            writeSessionCache(contactsCacheKey, counts, 60_000)
            return counts
          })
          .catch((error) => {
            console.error('[Workspace] Erreur pendant le chargement des statistiques des contacts:', error)
            return null
          })

    try {
      const [marketingData, countData, teamData] = await Promise.all([
        marketingPromise,
        contactsCountPromise,
        loadWorkspaceTeamData(currentUser),
      ])

      if (marketingData) {
        setCampagnes(Array.isArray(marketingData.campagnes) ? marketingData.campagnes : [])
        setCommentaires(Array.isArray(marketingData.commentaires) ? marketingData.commentaires : [])
        setListes(Array.isArray(marketingData.listes) ? marketingData.listes : [])
        setTypesCampagnes(Array.isArray(marketingData.typesCampagnes) ? marketingData.typesCampagnes : [])
        setCampagneListesState(Array.isArray(marketingData.campagneListes) ? marketingData.campagneListes : [])
        setCampagneMembresState(Array.isArray(marketingData.campagneMembres) ? marketingData.campagneMembres : [])
      }

      if (countData) {
        setContactsCount(Number(countData.total ?? 0))
        setContactListCounts(countData.listCounts ?? {})
      }

      setTeamRoles(teamData.roles)
      setTeamUsers(teamData.users)
    } catch (error) {
      toast.error('Erreur de chargement', error instanceof Error ? error.message : 'Impossible de charger les données.')
    }
  }

  useEffect(() => {
    if (currentUser) void refresh()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id])

  // ============================================================
  // STATISTIQUES
  // ============================================================

  const stats = useMemo(() => {
    const campaignCounts = campagnes.reduce(
      (counts, campagne) => {
        if (campagne.status === 'en_cours') counts.enCours += 1
        else if (campagne.status === 'terminee') counts.terminees += 1
        else if (campagne.status === 'brouillon') counts.brouillons += 1
        return counts
      },
      { enCours: 0, terminees: 0, brouillons: 0 },
    )

    return {
      total: campagnes.length,
      ...campaignCounts,
      listes: listes.length,
      contacts: contactsCount,
      membres: teamUsers.length,
    }
  }, [campagnes, listes.length, contactsCount, teamUsers.length])

  // ============================================================
  // NAVIGATION & PERMISSIONS
  // ============================================================

  const normalizedRoleName = roleName.trim().toLocaleLowerCase('fr')
  const isAdmin = currentUser?.role_id === 1 || normalizedRoleName === 'manager' || normalizedRoleName === 'gestionnaire'

  const visibleNav = useMemo(() => {
    if (!currentUser) return []

    if (isAdmin) return NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin)

    const permissionSet = new Set(currentUser.permissions)
    return NAV_ITEMS.filter((item) => {
      if (item.adminOnly) return false
      if (item.key === 'prospection') return true

      return permissionSet.has(item.key as ViewKey)
    })
  }, [currentUser, isAdmin])

  const visibleNavGroups = useMemo(() => {
    const groups: { section: string; items: typeof visibleNav }[] = []

    for (const item of visibleNav) {
      let group = groups.find((entry) => entry.section === item.section)
      if (!group) {
        group = { section: item.section, items: [] }
        groups.push(group)
      }
      group.items.push(item)
    }

    return groups
  }, [visibleNav])

  // Si l'utilisateur n'a plus accès à une page, revenir au dashboard.
  useEffect(() => {
    if (!currentUser) return

    const allowed = visibleNav.some(
      (item) => item.key === activeView,
    )

    if (!allowed) {
      setActiveView('dashboard')
    }
  }, [currentUser, visibleNav, activeView])

  const currentPage = PAGE_TITLES[activeView] ?? PAGE_TITLES.dashboard

  const userName = currentUser
    ? `${currentUser.prenom} ${currentUser.nom}`.trim()
    : 'Invité'

  async function logWorkspaceActivity(action: string, description: string, entityType?: string, entityId?: string | number) {
    if (!isAdmin) return
    try {
      await fetch('/api/admin/command-center', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, description, entity_type: entityType, entity_id: entityId == null ? undefined : String(entityId) }),
      })
    } catch (error) {
      console.warn('[Workspace] Historique indisponible:', error)
    }
  }

  // ============================================================
  // CAMPAGNES
  // ============================================================

  async function handleCreateCampagne(
    data: Omit<Campagne, 'id' | 'user_id' | 'date_creation' | 'date_modification'>,
  ): Promise<Campagne | null> {
    if (!currentUser) return null
    try {
      const created = await createCampagne({ ...data, user_id: currentUser.id })
      await logWorkspaceActivity('campaign_created', `Campagne créée : ${data.titre}`, 'campagne', created.id)
      await refresh()
      return created
    } catch (error) {
      toast.error('Création impossible', error instanceof Error ? error.message : 'Erreur PostgreSQL.')
      return null
    }
  }

  async function handleUpdateCampagne(
    id: number,
    patch: Partial<Pick<Campagne, 'type_campagne_id' | 'titre' | 'cible' | 'note' | 'status'>>,
  ) {
    try {
      await updateCampagne(id, patch)
      await logWorkspaceActivity('campaign_updated', `Campagne #${id} modifiée`, 'campagne', id)
      await refresh()
    } catch (error) {
      toast.error('Modification impossible', error instanceof Error ? error.message : 'Erreur PostgreSQL.')
    }
  }

  async function handleDeleteCampagne(id: number) {
    try {
      await deleteCampagne(id)
      await logWorkspaceActivity('campaign_deleted', `Campagne #${id} supprimée`, 'campagne', id)
      await refresh()
    } catch (error) {
      toast.error('Suppression impossible', error instanceof Error ? error.message : 'Erreur PostgreSQL.')
    }
  }

  async function handleSetCampagneMembres(campagneId: number, userIds: number[]) {
    try {
      await setCampagneMembres(campagneId, userIds)
      await logWorkspaceActivity('campaign_members_updated', `Affectation des membres modifiée pour la campagne #${campagneId}`, 'campagne', campagneId)
      await refresh()
    } catch (error) {
      toast.error('Affectation des membres impossible', error instanceof Error ? error.message : 'Erreur PostgreSQL.')
    }
  }

  async function handleSetCampagneListes(campagneId: number, listeIds: number[]) {
    try {
      await setCampagneListes(campagneId, listeIds)
      await logWorkspaceActivity('campaign_lists_updated', `Listes associées modifiées pour la campagne #${campagneId}`, 'campagne', campagneId)
      await refresh()
    } catch (error) {
      toast.error('Affectation impossible', error instanceof Error ? error.message : 'Erreur PostgreSQL.')
      throw error
    }
  }

  async function handleAddComment(campagneId: number, contenu: string) {
    if (!currentUser) return
    try {
      await addCampagneComment(campagneId, currentUser.id, contenu)
      await logWorkspaceActivity('campaign_comment_added', `Commentaire ajouté à la campagne #${campagneId}`, 'campagne', campagneId)
      await refresh()
    } catch (error) {
      toast.error('Commentaire non publié', error instanceof Error ? error.message : 'Erreur PostgreSQL.')
    }
  }

  // ============================================================
  // DÉCONNEXION LOCALE
  // ============================================================

  async function handleLogout() {
    await logWorkspaceActivity('logout', 'Déconnexion de l’espace marketing')
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error ?? 'Déconnexion impossible.')
      setCurrentUser(null)
      toast.info('Déconnexion', 'Vous êtes déconnecté.')
      router.replace('/login')
    } catch (error) {
      toast.error('Déconnexion impossible', error instanceof Error ? error.message : 'Erreur serveur.')
    }
  }

  // ============================================================
  // ÉTATS DE CHARGEMENT
  // ============================================================

  if (!mounted || authLoading) {
    return (
      <div className="workspace-root">
        <aside className="workspace-sidebar">
          <div className="workspace-brand">
            <img className="workspace-brand-logo" src="/g-marketing.svg" alt="G-Marketing" />
          </div>
        </aside>

        <main className="workspace-main">
          <div className="workspace-content">
            <p style={{ padding: '2rem', color: '#64748b' }}>
              Chargement de votre espace…
            </p>
          </div>
        </main>
      </div>
    )
  }

  // ============================================================
  // ERREUR DE PROFIL
  // ============================================================

  if (authError || !currentUser) {
    return (
      <div className="workspace-root">
        <main
          className="workspace-main"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2rem',
          }}
        >
          <div
            className="workspace-panel"
            style={{ maxWidth: '520px', width: '100%', padding: '2rem' }}
          >
            <h2>Impossible de charger votre espace</h2>

            <p style={{ color: '#64748b', marginTop: '1rem' }}>
              {authError ?? 'Utilisateur non connecté.'}
            </p>

            <button
              type="button"
              className="workspace-logout"
              style={{ marginTop: '1.5rem' }}
              onClick={handleLogout}
            >
              <LogOut aria-hidden="true" />
              <span>Se déconnecter</span>
            </button>
          </div>
        </main>
      </div>
    )
  }

  // ============================================================
  // WORKSPACE
  // ============================================================

  return (
    <div className="workspace-root">
      {mobileNavOpen && (
        <button
          type="button"
          className="workspace-overlay"
          aria-label="Fermer la navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside
        className={`workspace-sidebar${mobileNavOpen ? ' is-open' : ''}`}
      >
        <div className="workspace-brand">
          <img className="workspace-brand-logo" src="/g-marketing.svg" alt="G-Marketing" />
          <button
            type="button"
            className="workspace-sidebar-close"
            aria-label="Fermer le menu"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              setMobileNavOpen(false)
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="workspace-user">
          <div>
            <strong>{userName}</strong>
            <span>{roleName}</span>
          </div>

          <ChevronDown aria-hidden="true" />
        </div>

        <nav
          className="workspace-nav"
          aria-label="Navigation principale"
        >
          {visibleNavGroups.map((group) => (
            <div className="workspace-nav-group" key={group.section}>
              <div className="workspace-nav-heading">{group.section}</div>
              {group.items.map((item) => {
                const Icon = item.icon
                const active = activeView === item.key

                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`workspace-nav-item${active ? ' is-active' : ''}`}
                    onClick={() => {
                      setActiveView(item.key)
                      setVisitedViews((current) => current.includes(item.key) ? current : [...current, item.key])
                      setMobileNavOpen(false)
                    }}
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="workspace-sidebar-footer">
          <div className="workspace-live-clock" aria-label="Heure actuelle au Maroc" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '13px 14px', marginBottom: '12px', borderRadius: '14px', background: 'rgba(139, 92, 246, 0.09)', border: '1px solid rgba(139, 92, 246, 0.16)' }}>
            <span style={{ width: '36px', height: '36px', display: 'grid', placeItems: 'center', flexShrink: 0, borderRadius: '11px', color: '#a78bfa', background: 'rgba(139, 92, 246, 0.15)' }}>
              <Clock3 size={18} aria-hidden="true" />
            </span>
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
              <span style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground, #94a3b8)' }}>Heure actuelle</span>
              <strong style={{ fontSize: '20px', lineHeight: 1.2, fontVariantNumeric: 'tabular-nums', color: 'var(--foreground, #f8fafc)' }}>
                {currentTime ? currentTime.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--:--:--'}
              </strong>
              <span style={{ fontSize: '11px', textTransform: 'capitalize', color: 'var(--muted-foreground, #94a3b8)' }}>
                {currentTime ? currentTime.toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca', weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) : 'Chargement…'}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="workspace-logout"
            onClick={handleLogout}
          >
            <LogOut aria-hidden="true" />
            <span>Se déconnecter</span>
          </button>
        </div>
      </aside>

      <main className="workspace-main">
        <header className="workspace-topbar">
          <div className="workspace-topbar-left">
            <button
              type="button"
              className="workspace-menu-toggle"
              aria-label="Ouvrir la navigation"
              onClick={() => setMobileNavOpen((value) => !value)}
            >
              <LayoutDashboard aria-hidden="true" />
            </button>

            <div>
              <h1>{currentPage.title}</h1>
              <p>{currentPage.subtitle}</p>
            </div>
          </div>
          <div className="workspace-topbar-actions">
            <NotificationBell userId={currentUser.id} onNavigate={(view) => { setActiveView(view); setVisitedViews((current) => current.includes(view) ? current : [...current, view]); setMobileNavOpen(false) }} />
            {isAdmin && <BackgroundJobsIndicator onNavigate={(view) => { setActiveView(view); setVisitedViews((current) => current.includes(view) ? current : [...current, view]); setMobileNavOpen(false) }} />}
            <div className="workspace-topbar-user"><span>{userName}</span><small>{roleName}</small></div>
          </div>
        </header>

        <div className="workspace-content">
          {visitedViews.includes('dashboard') && (
            <div hidden={activeView !== 'dashboard'}>
            <DashboardView
              user={currentUser}
              typesCampagnes={typesCampagnes}
              teamUsers={teamUsers}
              teamRoles={teamRoles}
              onlineUserIds={onlineUserIds}
              stats={stats}
              campagnes={campagnes}
              campagneMembres={campagneMembres}
              commentaires={commentaires}
              onAddComment={handleAddComment}
              onNavigate={(view) => {
                setActiveView(view)
                setVisitedViews((current) => current.includes(view) ? current : [...current, view])
                setMobileNavOpen(false)
              }}
            />
            </div>
          )}

          {visitedViews.includes('prospection') && (
            <div hidden={activeView !== 'prospection'}><ProspectionView onSaved={refresh} /></div>
          )}

          {visitedViews.includes('campagnes') && (
            <div hidden={activeView !== 'campagnes'}>
            <CampagnesView
              user={currentUser}
              campagnes={campagnes}
              listes={listes}
              typesCampagnes={typesCampagnes}
              campagneListes={campagneListes}
              teamUsers={teamUsers}
              campagneMembres={campagneMembres}
              onSetMembres={handleSetCampagneMembres}
              onCreate={handleCreateCampagne}
              onUpdate={handleUpdateCampagne}
              onDelete={handleDeleteCampagne}
              onOpenListes={() => {
                setActiveView('listes')
                setVisitedViews((current) => current.includes('listes') ? current : [...current, 'listes'])
              }}
            />
            </div>
          )}

          {visitedViews.includes('listes') && (
            <div hidden={activeView !== 'listes'}>
            <ListesView
              user={currentUser}
              listes={listes}
              campagnes={campagnes}
              campagneListes={campagneListes}
              campagneMembres={campagneMembres}
              contactCount={contactsCount}
              contactListCounts={contactListCounts}
              teamUsers={teamUsers}
              onRefresh={refresh}
            />
            </div>
          )}

          {visitedViews.includes('scraping') && (
            <div hidden={activeView !== 'scraping'}>
              <ScrapingView />
            </div>
          )}

          {visitedViews.includes('tasks') && (
            <div hidden={activeView !== 'tasks'}><TasksView user={currentUser} isAdmin={isAdmin} /></div>
          )}

          {visitedViews.includes('social-media') && (
            <div hidden={activeView !== 'social-media'}>
              <SocialMediaView userId={currentUser.id} isAdmin={isAdmin} />
            </div>
          )}

          {visitedViews.includes('whatsapp') && (
            <div hidden={activeView !== 'whatsapp'}><WhatsAppBotView /></div>
          )}

          {visitedViews.includes('email') && (
            <div hidden={activeView !== 'email'}><EmailSenderView listes={listes} contactListCounts={contactListCounts} isAdmin={isAdmin} userId={currentUser.id} /></div>
          )}

          {visitedViews.includes('sms') && (
            <div hidden={activeView !== 'sms'}><SmsSenderView listes={listes} contactListCounts={contactListCounts} active={activeView === 'sms'} isAdmin={isAdmin} /></div>
          )}

          {visitedViews.includes('admin-users') && (
            <div hidden={activeView !== 'admin-users'}>
            <AdminUsersView
              currentUser={currentUser}
              onChange={refresh}
            />
            </div>
          )}

          {visitedViews.includes('settings') && (
            <div hidden={activeView !== 'settings'}><SettingsView user={currentUser} isAdmin={isAdmin} active={activeView === 'settings'} onSaved={() => { void refresh() }} /></div>
          )}
        </div>
      </main>
    </div>
  )
}
