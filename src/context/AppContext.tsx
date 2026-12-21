import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { LoadingScreen } from '../components/LoadingScreen'
import { DEFAULT_ROUTE, isAppRoute } from '../constants/navigation'
import { findUser } from '../constants/team'
import { useToast } from '../hooks/useToast'
import { db, replaceDatabase } from '../services/db'
import {
  clearSession,
  getPageMember,
  isPasscodeValid,
  readSessionUser,
  rememberPageMember,
  saveSessionUser,
  SESSION_KEY,
} from '../services/session'
import type {
  AppRoute,
  ContentHubTab,
  Database,
  ISODate,
  SalesTab,
  UserId,
  WednesdaysTab,
} from '../types'
import { canAccessSiteSupport } from '../utils/permissions'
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

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Database | null>(null)
  const [loadError, setLoadError] = useState<Error | null>(null)
  const [currentUser, setCurrentUser] = useState(readSessionUser)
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

  // Signing out or switching member in one tab applies to every open tab at once (the PM-only view closes
  // with it, and the undo toasts of the member who left are dropped). `key === null` means the whole storage
  // was cleared.
  useEffect(() => {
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
  }, [clearPendingNavigation, clearToasts])

  useEffect(() => {
    let isMounted = true
    const unsubscribe = db.subscribe(setData)
    db.load().then(
      (database) => {
        if (isMounted) setData(database)
      },
      (error: unknown) => {
        if (isMounted) setLoadError(error instanceof Error ? error : new Error(String(error)))
      },
    )
    return () => {
      isMounted = false
      unsubscribe()
    }
  }, [])

  const requireActor = useCallback((): UserId => {
    const actor = getPageMember()
    if (!actor) throw new Error('A signed-in member is required to change data.')
    return actor.id
  }, [])
  // A new member drops the previous member's undo toasts: permissions, banners and checkboxes re-render for
  // the new member at once, and no undo can run on their behalf.
  const enterAs = useCallback(
    (userId: UserId) => {
      saveSessionUser(userId)
      const user = findUser(userId)
      rememberPageMember(user)
      setCurrentUser(user)
      clearToasts()
    },
    [clearToasts],
  )
  const signOut = useCallback(() => {
    clearSession()
    rememberPageMember(null)
    setCurrentUser(null)
    clearPendingNavigation()
    clearToasts()
    navigate(DEFAULT_ROUTE)
  }, [clearPendingNavigation, clearToasts])

  const value = useMemo<AppContextValue | null>(() => {
    if (!data) return null

    return {
      currentUser,
      getSignedInUser: getPageMember,
      signIn: (userId, passcode) => {
        if (!isPasscodeValid(passcode)) return false
        enterAs(userId)
        return true
      },
      switchUser: enterAs,
      signOut,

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
    clearPendingNavigation,
    currentUser,
    data,
    enterAs,
    isQuickAddOpen,
    pendingContentTab,
    pendingMeetingDate,
    pendingOpenContentId,
    pendingOpenLeadId,
    pendingSalesTab,
    pendingWebsiteLink,
    pendingWednesdaysTab,
    requireActor,
    route,
    signOut,
  ])

  // Rethrown while rendering so the ErrorBoundary can offer recovery.
  if (loadError) throw loadError
  if (!value) return <LoadingScreen />
  return <AppContext value={value}>{children}</AppContext>
}
