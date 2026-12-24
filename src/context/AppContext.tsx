import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { LoadingScreen } from '../components/LoadingScreen'
import { DEFAULT_ROUTE, isAppRoute } from '../constants/navigation'
import { findUser } from '../constants/team'
import { useToast } from '../hooks/useToast'
import {
  clearRemoteSessionData,
  db,
  refreshDatabase,
  replaceDatabase,
  subscribeSyncError,
} from '../services/db'
import {
  changeSupabasePassword,
  clearSession,
  getPageMember,
  hydrateSupabaseSession,
  isPasscodeValid,
  isSupabaseAuthActive,
  onSupabaseAuthChange,
  readSessionUser,
  rememberPageMember,
  saveSessionUser,
  SESSION_KEY,
  signInWithSupabaseEmail,
  signOutSupabase,
} from '../services/session'
import { createEmptyDatabase } from '../services/supabaseMappers'
import type {
  AppRoute,
  ContentHubTab,
  Database,
  ISODate,
  SalesTab,
  UserId,
  WednesdaysTab,
} from '../types'
import { readDeepLinkFromSearch, replaceWithRouteHash } from '../utils/deepLink'
import { isActive } from '../utils/entities'
import { todayISO } from '../utils/jalali'
import { canAccessSiteSupport, hasFullSalesAccess } from '../utils/permissions'
import { archivedSiteTickets, findLiveSiteTicket } from '../utils/siteSupport'
import { AppContext, type AppContextValue, type WebsiteLink } from './useApp'

/** `#/sales`, `#sales`, `#/sales/`, `#/sales?x=1` and `#/sales/extra` all mean `sales`. */
function readRoute(): AppRoute {
  const name = window.location.hash.replace(/^#\/?/, '').split(/[/?#]/)[0]
  return isAppRoute(name) ? name : DEFAULT_ROUTE
}

function subscribeToRoute(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function navigate(route: AppRoute): void {
  window.location.hash = `/${route}`
}

/** Counts every link into پشتیبانی سایت (`WebsiteLink.nonce`); never reset, so a nonce is never reused. */
let websiteLinkCount = 0
/** Guard shared between `signInWithEmail()` and `onSupabaseAuthChange` so sign-in never refreshes twice. */
let isManualSignIn = false

export function AppProvider({ children }: { children: ReactNode }) {
  const isCloudAuth = isSupabaseAuthActive()
  const [data, setData] = useState<Database | null>(() => (isCloudAuth ? createEmptyDatabase() : null))
  const [loadError, setLoadError] = useState<Error | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [authReady, setAuthReady] = useState(!isCloudAuth)
  const [isHydratingData, setIsHydratingData] = useState(false)
  const [currentUser, setCurrentUser] = useState(() => (isCloudAuth ? null : readSessionUser()))
  const [pendingOpenContentId, setPendingOpenContentId] = useState<string | null>(null)
  const [pendingContentTab, setPendingContentTab] = useState<ContentHubTab | null>(null)
  const [pendingOpenLeadId, setPendingOpenLeadId] = useState<string | null>(null)
  const [pendingSalesTab, setPendingSalesTab] = useState<SalesTab | null>(null)
  const [pendingWebsiteLink, setPendingWebsiteLink] = useState<WebsiteLink | null>(null)
  const [pendingWednesdaysTab, setPendingWednesdaysTab] = useState<WednesdaysTab | null>(null)
  const [pendingMeetingDate, setPendingMeetingDate] = useState<ISODate | null>(null)
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false)
  const hashRoute = useSyncExternalStore(subscribeToRoute, readRoute)
  // Batch 4: پشتیبانی سایت does not exist for a member who may not see it. Derived while rendering, so not one
  // frame of it is drawn (a saved `#/website`, a switch of member, a pasted link): they land on the dashboard.
  const route: AppRoute =
    hashRoute === 'website' && currentUser && !canAccessSiteSupport(currentUser) ? DEFAULT_ROUTE : hashRoute
  // The address follows, without a new history entry, so a later switch of member never jumps back there.
  useEffect(() => {
    if (route !== hashRoute) window.history.replaceState(null, '', `#/${route}`)
  }, [route, hashRoute])
  const { clear: clearToasts } = useToast()
  // The page's copy of the signed-in member (`getPageMember()`), read by work that finishes later.
  useEffect(() => {
    rememberPageMember(currentUser)
  }, [currentUser])

  /** Every one-shot deep link, so none can open a record that no longer exists. */
  const clearPendingNavigation = useCallback(() => {
    setIsQuickAddOpen(false)
    setPendingOpenContentId(null)
    setPendingContentTab(null)
    setPendingOpenLeadId(null)
    setPendingSalesTab(null)
    setPendingWebsiteLink(null)
    setPendingWednesdaysTab(null)
    setPendingMeetingDate(null)
  }, [])

  /**
   * Consumes a Telegram/external `?view=<tab>&id=<id>` query-param deep link once, only after the member
   * is signed in and data is hydrated. Clearing `window.location.search` via `replaceWithRouteHash` makes
   * subsequent calls no-ops without extra state or effect re-runs. Preserves every role guard.
   */
  const consumeDeepLink = useCallback((user: NonNullable<typeof currentUser>, database: Database) => {
    const target = readDeepLinkFromSearch(window.location.search)
    if (!target) return

    const { view, id } = target

    if (view === 'website') {
      if (!canAccessSiteSupport(user)) {
        replaceWithRouteHash(DEFAULT_ROUTE)
        return
      }
      if (id) {
        const liveTicket = findLiveSiteTicket(database, id)
        if (liveTicket) {
          const isArchived = archivedSiteTickets([liveTicket], todayISO()).length > 0
          websiteLinkCount += 1
          setPendingWebsiteLink({ tab: isArchived ? 'archive' : 'board', ticketId: id, nonce: websiteLinkCount })
        }
      }
      replaceWithRouteHash('website')
      return
    }

    if (view === 'content') {
      if (id && database.content.some((item) => item.id === id && isActive(item))) {
        setPendingOpenContentId(id)
      }
      replaceWithRouteHash('content')
      return
    }

    if (view === 'sales') {
      if (id) {
        const lead = database.leads.find((candidate) => candidate.id === id && isActive(candidate))
        if (lead && lead.stage === 'wednesday_review') {
          setPendingOpenLeadId(lead.id)
          replaceWithRouteHash('sales')
          return
        }
        if (lead && hasFullSalesAccess(user)) {
          setPendingOpenLeadId(lead.id)
          replaceWithRouteHash('sales')
          return
        }
        if (!hasFullSalesAccess(user)) {
          replaceWithRouteHash(DEFAULT_ROUTE)
          return
        }
      }
      replaceWithRouteHash('sales')
      return
    }

    if (view === 'wednesdays') {
      setPendingWednesdaysTab('meeting')
      replaceWithRouteHash('wednesdays')
      return
    }

    replaceWithRouteHash(view)
  }, [])

  // Local mode: signing out or switching member in one tab applies to every open tab at once.
  useEffect(() => {
    if (isCloudAuth) return
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== SESSION_KEY && event.key !== null) return
      const user = readSessionUser()
      rememberPageMember(user)
      setCurrentUser(user)
      clearPendingNavigation()
      clearToasts()
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [isCloudAuth, clearPendingNavigation, clearToasts])

  // Data subscription & initial hydration (dual-mode).
  useEffect(() => {
    let isMounted = true
    const unsubscribeData = db.subscribe(setData)
    const unsubscribeError = subscribeSyncError((message) => {
      if (isMounted) setSyncError(message)
    })

    if (!isCloudAuth) {
      db.load().then(
        (database) => {
          if (!isMounted) return
          setData(database)
          const sessionUser = readSessionUser()
          if (sessionUser) consumeDeepLink(sessionUser, database)
        },
        (error: unknown) => {
          if (isMounted) setLoadError(error instanceof Error ? error : new Error(String(error)))
        },
      )
      return () => {
        isMounted = false
        unsubscribeData()
        unsubscribeError()
      }
    }

    // Cloud mode: hydrate Supabase session first, then fetch authorized Postgres tables.
    hydrateSupabaseSession()
      .then(async (user) => {
        if (!isMounted) return
        rememberPageMember(user)
        setCurrentUser(user)
        if (user) {
          setIsHydratingData(true)
          try {
            const database = await refreshDatabase()
            if (isMounted) {
              setData(database)
              setSyncError(null)
              consumeDeepLink(user, database)
            }
          } catch (error) {
            if (isMounted) {
              setSyncError(
                error instanceof Error ? error.message : 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.',
              )
            }
          } finally {
            if (isMounted) setIsHydratingData(false)
          }
        }
        if (isMounted) setAuthReady(true)
      })
      .catch(() => {
        if (isMounted) {
          rememberPageMember(null)
          setCurrentUser(null)
          setAuthReady(true)
        }
      })

    const unsubscribeAuth = onSupabaseAuthChange((user) => {
      if (!isMounted) return
      const previousId = getPageMember()?.id ?? null
      rememberPageMember(user)
      setCurrentUser(user)
      if (!user) {
        clearRemoteSessionData()
        clearPendingNavigation()
        clearToasts()
        navigate(DEFAULT_ROUTE)
        return
      }
      if (previousId !== user.id) {
        // When `signInWithEmail()` is already driving sign-in + hydration, let it own `refreshDatabase()`
        // and `consumeDeepLink()` so we never race or fetch twice.
        if (isManualSignIn) return
        clearPendingNavigation()
        clearToasts()
        setIsHydratingData(true)
        void refreshDatabase()
          .then((database) => {
            if (!isMounted) return
            setData(database)
            setSyncError(null)
            consumeDeepLink(user, database)
          })
          .catch((error: unknown) => {
            if (isMounted) {
              setSyncError(error instanceof Error ? error.message : 'ارتباط با سرور برقرار نشد.')
            }
          })
          .finally(() => {
            if (isMounted) setIsHydratingData(false)
          })
      }
    })

    return () => {
      isMounted = false
      unsubscribeData()
      unsubscribeError()
      unsubscribeAuth()
    }
  }, [isCloudAuth, clearPendingNavigation, clearToasts, consumeDeepLink])

  const retrySync = useCallback(async () => {
    setSyncError(null)
    setIsHydratingData(true)
    try {
      const database = await refreshDatabase()
      setData(database)
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.')
    } finally {
      setIsHydratingData(false)
    }
  }, [])

  const requireActor = useCallback((): UserId => {
    const actor = getPageMember()
    if (!actor) throw new Error('A signed-in member is required to change data.')
    return actor.id
  }, [])

  // Local mode only: changes perspective immediately.
  const enterAs = useCallback(
    (userId: UserId) => {
      if (isCloudAuth) return
      saveSessionUser(userId)
      const user = findUser(userId)
      rememberPageMember(user)
      setCurrentUser(user)
      clearToasts()
      if (user && data) consumeDeepLink(user, data)
    },
    [isCloudAuth, clearToasts, consumeDeepLink, data],
  )

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!isCloudAuth) return { ok: false, error: 'ورود با ایمیل در حالت محلی فعال نیست.' }
      isManualSignIn = true
      try {
        const result = await signInWithSupabaseEmail(email, password)
        if (!result.ok) return result
        rememberPageMember(result.user)
        setCurrentUser(result.user)
        clearToasts()
        setIsHydratingData(true)
        try {
          const database = await refreshDatabase()
          setData(database)
          setSyncError(null)
          consumeDeepLink(result.user, database)
        } catch (error) {
          setSyncError(error instanceof Error ? error.message : 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.')
        } finally {
          setIsHydratingData(false)
        }
        return { ok: true }
      } finally {
        isManualSignIn = false
      }
    },
    [isCloudAuth, clearToasts, consumeDeepLink],
  )

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!isCloudAuth) {
        return { ok: false, error: 'تغییر رمز عبور فقط در حالت ابری فعال است.' }
      }
      return changeSupabasePassword(currentPassword, newPassword)
    },
    [isCloudAuth],
  )

  const signOut = useCallback(() => {
    if (isCloudAuth) {
      void signOutSupabase().catch(() => undefined)
      clearRemoteSessionData()
    } else {
      clearSession()
    }
    rememberPageMember(null)
    setCurrentUser(null)
    clearPendingNavigation()
    clearToasts()
    replaceWithRouteHash(DEFAULT_ROUTE)
  }, [isCloudAuth, clearPendingNavigation, clearToasts])

  const value = useMemo<AppContextValue | null>(() => {
    if (!data || !authReady || (isCloudAuth && currentUser && isHydratingData)) return null

    return {
      isCloudAuth,
      currentUser,
      getSignedInUser: getPageMember,
      signIn: (userId, passcode) => {
        if (isCloudAuth) return false
        if (!isPasscodeValid(passcode)) return false
        enterAs(userId)
        return true
      },
      signInWithEmail,
      changePassword,
      switchUser: enterAs,
      signOut,
      syncError,
      retrySync,

      route,
      navigate,

      pendingOpenContentId,
      openContent: (contentId) => {
        setPendingOpenContentId(contentId)
        navigate('content')
      },
      clearPendingOpenContent: () => setPendingOpenContentId(null),

      pendingContentTab,
      openContentTab: (tab) => {
        setPendingContentTab(tab)
        navigate('content')
      },
      clearPendingContentTab: () => setPendingContentTab(null),

      pendingOpenLeadId,
      openLead: (leadId) => {
        setPendingOpenLeadId(leadId)
        navigate('sales')
      },
      clearPendingOpenLead: () => setPendingOpenLeadId(null),

      pendingSalesTab,
      openSalesTab: (tab) => {
        setPendingSalesTab(tab)
        navigate('sales')
      },
      clearPendingSalesTab: () => setPendingSalesTab(null),

      pendingWebsiteLink,
      openWebsiteTab: (tab, ticketId) => {
        if (!canAccessSiteSupport(getPageMember())) return
        websiteLinkCount += 1
        setPendingWebsiteLink({ tab, ticketId: ticketId ?? null, nonce: websiteLinkCount })
        navigate('website')
      },

      pendingWednesdaysTab,
      openWednesdaysTab: (tab, meetingDate) => {
        setPendingWednesdaysTab(tab)
        setPendingMeetingDate(tab === 'meeting' ? (meetingDate ?? null) : null)
        navigate('wednesdays')
      },
      clearPendingWednesdaysTab: () => setPendingWednesdaysTab(null),

      pendingMeetingDate,
      clearPendingMeetingDate: () => setPendingMeetingDate(null),

      isQuickAddOpen,
      openQuickAdd: () => setIsQuickAddOpen(true),
      closeQuickAdd: () => setIsQuickAddOpen(false),

      data,
      create: async (collection, input, options) =>
        db.create(collection, input, requireActor(), { presetId: options?.id, extraLog: options?.extraLog }),
      update: async (collection, id, patch, note) =>
        db.update(collection, id, patch, requireActor(), note),
      updateMany: async (collection, updates, note) =>
        db.updateMany(collection, updates, requireActor(), note),
      softDelete: async (collection, id) => db.softDelete(collection, id, requireActor()),
      restore: async (collection, id) => db.restore(collection, id, requireActor()),
      purge: async (collection, id) => {
        requireActor()
        await db.purge(collection, id)
      },
      updateSettings: async (update) => {
        requireActor()
        return db.updateSettings(update)
      },
      replaceData: async (database) => {
        requireActor()
        await replaceDatabase(database)
        clearPendingNavigation()
      },
    }
  }, [
    authReady,
    changePassword,
    clearPendingNavigation,
    currentUser,
    data,
    enterAs,
    isCloudAuth,
    isHydratingData,
    isQuickAddOpen,
    pendingContentTab,
    pendingMeetingDate,
    pendingOpenContentId,
    pendingOpenLeadId,
    pendingSalesTab,
    pendingWebsiteLink,
    pendingWednesdaysTab,
    requireActor,
    retrySync,
    route,
    signInWithEmail,
    signOut,
    syncError,
  ])

  // Rethrown while rendering so the ErrorBoundary can offer recovery.
  if (loadError) throw loadError
  if (!value) return <LoadingScreen />
  return <AppContext value={value}>{children}</AppContext>
}
