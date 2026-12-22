import { createContext, useContext } from 'react'
import type {
  AppRoute,
  AppSettings,
  CollectionMap,
  CollectionName,
  ContentHubTab,
  Database,
  EntityPatch,
  ExtraActivityLog,
  ISODate,
  NewEntity,
  SalesTab,
  User,
  UserId,
  WebsiteTab,
  WednesdaysTab,
} from '../types'

/** A one-shot link into پشتیبانی سایت (Batch 4). */
export interface WebsiteLink {
  tab: WebsiteTab
  ticketId: string | null
  /** Unique per call, so the same link asked for twice still applies twice. */
  nonce: number
}

export interface AppContextValue {
  /** `true` when connected to Supabase Auth + Postgres (demo switcher hidden). */
  isCloudAuth: boolean
  /** `null` while the login screen is showing. */
  currentUser: User | null
  /**
   * The member signed in at this moment. For code that runs later than the render it came from (an undo in a
   * toast, the end of a save): `currentUser` in its closure may belong to a member who has since switched.
   */
  getSignedInUser: () => User | null
  /** Returns `false` when the passcode is wrong (local demo mode only). */
  signIn: (userId: UserId, passcode: string) => boolean
  /** Email + password sign-in via Supabase Auth (cloud mode). */
  signInWithEmail: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>
  /** Changes the current Supabase cloud user's password after verifying the current one. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: true } | { ok: false; error: string }>
  /** Local testing only: changes perspective without a passcode. No-op in cloud mode. */
  switchUser: (userId: UserId) => void
  signOut: () => void
  /** Latest background sync error (Persian), if any. */
  syncError: string | null
  /** Retries fetching shared data from the server. */
  retrySync: () => Promise<void>

  route: AppRoute
  navigate: (route: AppRoute) => void

  /** Content card that مرکز محتوا should open in its drawer as soon as it mounts. */
  pendingOpenContentId: string | null
  /** Goes to مرکز محتوا and opens this card there. */
  openContent: (contentId: string) => void
  clearPendingOpenContent: () => void

  /** Sub-tab that مرکز محتوا should show once. Cleared when consumed, so later visits start on the board. */
  pendingContentTab: ContentHubTab | null
  /** Goes to مرکز محتوا and opens this sub-tab there. */
  openContentTab: (tab: ContentHubTab) => void
  clearPendingContentTab: () => void

  /** Lead that فروش و مالی should open in its drawer, on the tab where the lead lives. Consumed once. */
  pendingOpenLeadId: string | null
  /** Goes to فروش و مالی and opens this lead there. */
  openLead: (leadId: string) => void
  clearPendingOpenLead: () => void

  /** Sub-tab that فروش و مالی should show once. */
  pendingSalesTab: SalesTab | null
  /** Goes to فروش و مالی and opens this sub-tab there. */
  openSalesTab: (tab: SalesTab) => void
  clearPendingSalesTab: () => void

  /**
   * The latest link into پشتیبانی سایت. Each call gets a new `nonce`; the page applies a link once, while
   * rendering, and never twice (see `WebsiteProjectPage`).
   */
  pendingWebsiteLink: WebsiteLink | null
  /**
   * Goes to پشتیبانی سایت on this sub-tab, with `ticketId` opened in its drawer. Does nothing for a member
   * who does not see پشتیبانی سایت (`canAccessSiteSupport`).
   */
  openWebsiteTab: (tab: WebsiteTab, ticketId?: string) => void

  /** Sub-tab that چهارشنبه‌ها و دانش should show once. */
  pendingWednesdaysTab: WednesdaysTab | null
  /**
   * Goes to چهارشنبه‌ها و دانش and opens this sub-tab there. With `meetingDate` (the meeting tab only), that
   * Wednesday's session is selected instead of this week's.
   */
  openWednesdaysTab: (tab: WednesdaysTab, meetingDate?: ISODate) => void
  clearPendingWednesdaysTab: () => void

  /** Wednesday session the meeting tab should select once (e.g. a past meeting clicked in the calendar). */
  pendingMeetingDate: ISODate | null
  clearPendingMeetingDate: () => void

  isQuickAddOpen: boolean
  openQuickAdd: () => void
  closeQuickAdd: () => void

  /** Live data. Every mutation below re-renders all views that read it. */
  data: Database
  /**
   * `options.id`: an id handed out before saving (see `db.create`).
   * `options.extraLog`: a second activity entry written in the same save, e.g. a referral card copied
   * before the lead was saved.
   */
  create: <K extends CollectionName>(
    collection: K,
    input: NewEntity<K>,
    options?: { id?: string; extraLog?: ExtraActivityLog },
  ) => Promise<CollectionMap[K]>
  /** `note`: optional short Persian description for the activity log. */
  update: <K extends CollectionName>(
    collection: K,
    id: string,
    patch: EntityPatch<K>,
    note?: string,
  ) => Promise<CollectionMap[K]>
  /** Updates multiple records in one atomic write and notification. */
  updateMany: <K extends CollectionName>(
    collection: K,
    updates: readonly { id: string; patch: EntityPatch<K> }[],
    note?: string,
  ) => Promise<CollectionMap[K][]>
  softDelete: <K extends CollectionName>(collection: K, id: string) => Promise<CollectionMap[K]>
  restore: <K extends CollectionName>(collection: K, id: string) => Promise<CollectionMap[K]>
  /** `حذف دائمی`: only for a record already in the trash. Callers check the permission first. */
  purge: <K extends CollectionName>(collection: K, id: string) => Promise<void>
  /**
   * Shared settings, e.g. the retainer schedule of `تغییر نرخ قرارداد`. Callers check the permission first.
   * Pass a function of the stored settings (Batch 4) when the change is built from them, so a change saved in
   * between (another tab) is never overwritten; it returns `null` to write nothing.
   */
  updateSettings: (
    update: Partial<AppSettings> | ((current: AppSettings) => Partial<AppSettings> | null),
  ) => Promise<AppSettings>
  /**
   * Swaps in a whole database (a restored backup or a clean workspace) and drops every pending deep link,
   * since the records they point at may be gone. The signed-in member stays signed in. Throws when the data
   * cannot be written, e.g. a full storage (`QuotaExceededError`); the stored data is then unchanged.
   */
  replaceData: (database: Database) => Promise<void>
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside <AppProvider>.')
  return value
}

/** For screens behind the login, where a signed-in member is guaranteed. */
export function useCurrentUser(): User {
  const { currentUser } = useApp()
  if (!currentUser) throw new Error('useCurrentUser must be used behind the login screen.')
  return currentUser
}
