import { CalendarDays, Ellipsis, KeyRound, LogOut, Plus, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { APP_NAME } from '../constants/labels'
import { isPmMember } from '../constants/team'
import {
  DRAWER_ITEMS,
  findNavItem,
  MOBILE_TABS,
  NAV_ITEMS,
  navItemFor,
  visibleNavItems,
  type NavItem,
} from '../constants/navigation'
import { useApp, useCurrentUser } from '../context/useApp'
import { useOverlay } from '../hooks/useOverlay'
import { useToday } from '../hooks/useToday'
import { formatJalali } from '../utils/jalali'
import { BrandMark } from './BrandMark'
import { ChangePasswordModal } from './ChangePasswordModal'
import { DataToolsMenu, type DataToolActions } from './DataTools'
import { useDataTools } from './useDataTools'
import { useMonitorTrigger } from './monitor/useMonitorTrigger'
import { ProfileMenu } from './ProfileMenu'
import { QuickAddModal } from './QuickAddModal'
import { ThemeToggle } from './ThemeToggle'
import { PAGE_CONTAINER } from './ui'
import { UserAvatar } from './UserAvatar'
import { UserSwitcher } from './UserSwitcher'
import { VersionLabel } from './VersionLabel'

const Monitor = lazy(() => import('./monitor/StealthPmMonitor'))

/** App shell: quiet studio rail on desktop, 5-slot bottom bar with a `بیشتر` drawer on phones. */
export function Layout({ children }: { children: ReactNode }) {
  const { route, isQuickAddOpen, closeQuickAdd, syncError, retrySync, isCloudAuth } = useApp()
  const currentUser = useCurrentUser()
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false)
  const monitor = useMonitorTrigger(currentUser)
  const dataTools = useDataTools()
  const navItem = navItemFor(findNavItem(route), currentUser)

  useEffect(() => {
    document.title = `${navItem.label} | ${APP_NAME}`
    window.scrollTo({ top: 0 })
  }, [navItem.label])

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <Sidebar
        dataTools={dataTools.actions}
        onOpenChangePassword={() => setIsChangePasswordOpen(true)}
        onFooterPress={monitor.registerTap}
      />

      <div className="flex min-h-dvh flex-col lg:ps-64">
        <TopBar item={navItem} onOpenDrawer={() => setIsDrawerOpen(true)} />
        <main className={`${PAGE_CONTAINER} flex-1 py-5 lg:py-7`}>
          {syncError && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-tone-crimson-border bg-tone-crimson-bg px-3 py-2 text-xs text-tone-crimson-text"
            >
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => void retrySync()}
                className="min-h-8 rounded-md border border-tone-crimson-border bg-surface px-2.5 font-medium text-ink transition-colors hover:bg-hover"
              >
                تلاش دوباره
              </button>
            </div>
          )}
          {/* Fade-and-settle strictly on active route change, never on local state updates. */}
          <div key={route} className="motion-safe:animate-view-in">
            {children}
          </div>
        </main>
        <footer className="flex justify-center px-4 pt-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:hidden">
          <VersionLabel className="text-ink-muted" onPress={monitor.registerTap} />
        </footer>
      </div>

      <MobileTabBar isDrawerOpen={isDrawerOpen} onOpenDrawer={() => setIsDrawerOpen(true)} />
      {isDrawerOpen && (
        <MoreDrawer
          dataTools={dataTools.actions}
          onOpenChangePassword={() => {
            setIsDrawerOpen(false)
            setIsChangePasswordOpen(true)
          }}
          onClose={() => setIsDrawerOpen(false)}
          onFooterPress={() => {
            if (monitor.registerTap()) setIsDrawerOpen(false)
          }}
        />
      )}
      {isQuickAddOpen && <QuickAddModal onClose={closeQuickAdd} />}
      {isCloudAuth && isChangePasswordOpen && (
        <ChangePasswordModal onClose={() => setIsChangePasswordOpen(false)} />
      )}
      {dataTools.dialogs}
      {isPmMember(currentUser) && monitor.isOpen && (
        <Suspense fallback={null}>
          <Monitor onClose={monitor.close} />
        </Suspense>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Desktop
// ---------------------------------------------------------------------------

function Sidebar({
  dataTools,
  onOpenChangePassword,
  onFooterPress,
}: {
  dataTools: DataToolActions
  onOpenChangePassword: () => void
  onFooterPress: () => void
}) {
  const { route } = useApp()
  const currentUser = useCurrentUser()

  return (
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-edge bg-rail text-ink transition-[background-color,border-color] duration-200 lg:flex">
      <div className="flex h-16 items-center border-b border-edge px-5">
        <BrandMark />
      </div>
      <nav aria-label="بخش‌های اصلی" className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {visibleNavItems(NAV_ITEMS, currentUser).map((item) => (
            <li key={item.route}>
              <SidebarLink item={navItemFor(item, currentUser)} isActive={item.route === route} />
            </li>
          ))}
        </ul>
      </nav>
      <div className="space-y-1.5 border-t border-edge p-3">
        <ThemeToggle variant="rail" />
        <div className="border-t border-edge-subtle pt-1.5">
          <ProfileMenu dataTools={dataTools} onOpenChangePassword={onOpenChangePassword} />
        </div>
        <VersionLabel className="mt-2 px-2.5 text-ink-muted" onPress={onFooterPress} />
      </div>
    </aside>
  )
}

function SidebarLink({ item, isActive }: { item: NavItem; isActive: boolean }) {
  const Icon = item.icon
  return (
    <a
      href={`#/${item.route}`}
      aria-current={isActive ? 'page' : undefined}
      className={`relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-[background-color,color,border-color,box-shadow] duration-150 ${
        isActive
          ? 'border border-edge bg-surface font-semibold text-ink shadow-card'
          : 'border border-transparent text-ink-secondary hover:bg-hover hover:text-ink'
      }`}
    >
      {isActive && (
        <span
          aria-hidden
          className="absolute inset-y-2 start-1 w-[3px] rounded-full bg-accent motion-safe:animate-nav-bar"
        />
      )}
      <Icon
        aria-hidden
        className={`size-4.5 shrink-0 ${isActive ? 'text-accent-text' : 'text-ink-muted'}`}
        strokeWidth={isActive ? 2.1 : 1.75}
      />
      {item.label}
    </a>
  )
}

function TopBar({ item, onOpenDrawer }: { item: NavItem; onOpenDrawer: () => void }) {
  const { openQuickAdd } = useApp()
  const currentUser = useCurrentUser()
  const today = useToday()

  return (
    <header className="sticky top-0 z-20 border-b border-edge bg-glass-header backdrop-blur-md transition-[background-color,border-color] duration-200">
      {/* Exactly two groups: the title at the start edge of the cards, the actions at their end edge. */}
      <div className={`${PAGE_CONTAINER} flex h-16 items-center justify-between gap-2 sm:gap-3`}>
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold text-ink lg:text-lg">{item.label}</h1>
          <p className="truncate text-xs text-ink-muted">{item.subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-edge bg-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary tabular-nums md:inline-flex">
            <CalendarDays aria-hidden className="size-3.5 text-ink-muted" />
            {formatJalali(today, 'full')}
          </span>
          <div className="lg:hidden">
            <ThemeToggle variant="icon" />
          </div>
          <button
            type="button"
            onClick={openQuickAdd}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-accent-border/80 bg-elevated px-3 text-sm font-semibold whitespace-nowrap text-ink shadow-card transition-[background-color,border-color,color,box-shadow,transform] duration-200 hover:border-accent-border hover:bg-accent-soft active:scale-[0.97] sm:min-h-10 sm:px-3.5"
          >
            <span
              aria-hidden
              className="flex size-5 items-center justify-center rounded-md bg-accent-soft text-accent-text"
            >
              <Plus className="size-3.5" strokeWidth={2.4} />
            </span>
            ثبت سریع
          </button>
          {/* Phones only: display:none from lg up, so it reserves no space on desktop. */}
          <button
            type="button"
            onClick={onOpenDrawer}
            aria-label={`حساب کاربری: ${currentUser.name}`}
            className="-me-1.5 flex size-11 shrink-0 items-center justify-center rounded-full lg:hidden"
          >
            <UserAvatar user={currentUser} isDecorative />
          </button>
        </div>
      </div>
    </header>
  )
}

// ---------------------------------------------------------------------------
// Mobile
// ---------------------------------------------------------------------------

const TAB_BASE =
  'flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-150'

function MobileTabBar({
  isDrawerOpen,
  onOpenDrawer,
}: {
  isDrawerOpen: boolean
  onOpenDrawer: () => void
}) {
  const { route } = useApp()
  const currentUser = useCurrentUser()
  const isMoreActive = isDrawerOpen || visibleNavItems(DRAWER_ITEMS, currentUser).some((item) => item.route === route)

  return (
    <nav
      aria-label="بخش‌های اصلی"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-glass-bar pb-[env(safe-area-inset-bottom)] backdrop-blur-md transition-[background-color,border-color] duration-200 lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {visibleNavItems(MOBILE_TABS, currentUser).map((tab) => {
          const item = navItemFor(tab, currentUser)
          const Icon = item.icon
          const isActive = item.route === route && !isDrawerOpen
          return (
            <li key={item.route} className="flex flex-1">
              <a
                href={`#/${item.route}`}
                aria-current={isActive ? 'page' : undefined}
                className={`relative ${TAB_BASE} ${isActive ? 'text-ink' : 'text-ink-muted'}`}
              >
                {isActive && (
                  <span aria-hidden className="absolute inset-x-5 top-0 h-0.5 rounded-b-full bg-accent" />
                )}
                <Icon
                  aria-hidden
                  className={`size-5 ${isActive ? 'text-accent-text' : ''}`}
                  strokeWidth={isActive ? 2.2 : 1.75}
                />
                {item.mobileLabel}
              </a>
            </li>
          )
        })}
        <li className="flex flex-1">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={isDrawerOpen}
            onClick={onOpenDrawer}
            className={`relative ${TAB_BASE} ${isMoreActive ? 'text-ink' : 'text-ink-muted'}`}
          >
            {isMoreActive && (
              <span aria-hidden className="absolute inset-x-5 top-0 h-0.5 rounded-b-full bg-accent" />
            )}
            <Ellipsis
              aria-hidden
              className={`size-5 ${isMoreActive ? 'text-accent-text' : ''}`}
              strokeWidth={isMoreActive ? 2.2 : 1.75}
            />
            بیشتر
          </button>
        </li>
      </ul>
    </nav>
  )
}

function MoreDrawer({
  dataTools,
  onOpenChangePassword,
  onClose,
  onFooterPress,
}: {
  dataTools: DataToolActions
  onOpenChangePassword: () => void
  onClose: () => void
  onFooterPress: () => void
}) {
  const { route, signOut, currentUser, isCloudAuth } = useApp()
  const sheetRef = useRef<HTMLDivElement>(null)
  useOverlay(sheetRef, { onClose, lockScroll: true })

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div
        aria-hidden
        onClick={onClose}
        className="absolute inset-0 bg-backdrop backdrop-blur-[2px] motion-safe:animate-fade-in"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="more-drawer-title"
        className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-xl border-t border-edge-strong bg-elevated px-3 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] text-ink shadow-elevated motion-safe:animate-sheet-in"
      >
        <div aria-hidden className="mx-auto mb-1 h-1 w-10 rounded-full bg-edge-strong" />
        <div className="flex items-center justify-between px-2">
          <h2 id="more-drawer-title" className="text-sm font-semibold text-ink">
            بیشتر
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="-me-2 flex size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-hover hover:text-ink"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>

        <nav aria-label="بخش‌های دیگر">
          <ul className="space-y-1">
            {visibleNavItems(DRAWER_ITEMS, currentUser).map((item) => {
              const Icon = item.icon
              const isActive = item.route === route
              return (
                <li key={item.route}>
                  <a
                    href={`#/${item.route}`}
                    onClick={onClose}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-lg border px-2.5 text-sm transition-[background-color,color,border-color] duration-150 ${
                      isActive
                        ? 'border-accent-border bg-accent-soft font-semibold text-ink'
                        : 'border-transparent text-ink-secondary hover:bg-hover hover:text-ink'
                    }`}
                  >
                    <Icon
                      aria-hidden
                      className={`size-5 ${isActive ? 'text-accent-text' : 'text-ink-muted'}`}
                    />
                    {item.label}
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="my-3 border-t border-edge" />
        <ThemeToggle variant="drawer" />
        {!isCloudAuth && (
          <>
            <div className="my-3 border-t border-edge" />
            <UserSwitcher onSwitch={onClose} />
          </>
        )}
        {(dataTools.canUseFullBackup || dataTools.canResetDemoData) && (
          <>
            <div className="my-3 border-t border-edge" />
            <DataToolsMenu actions={dataTools} onPicked={onClose} size="drawer" />
          </>
        )}
        <div className="my-3 border-t border-edge" />

        {isCloudAuth && (
          <button
            type="button"
            onClick={onOpenChangePassword}
            className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-ink-secondary transition-[background-color,color] duration-150 hover:bg-hover hover:text-ink"
          >
            <KeyRound aria-hidden className="size-5 text-ink-muted" />
            تغییر رمز عبور
          </button>
        )}
        <button
          type="button"
          onClick={signOut}
          className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-ink-secondary transition-[background-color,color] duration-150 hover:bg-tone-crimson-bg hover:text-tone-crimson-text"
        >
          <LogOut aria-hidden className="size-5 -scale-x-100 text-ink-muted" />
          خروج
        </button>

        <VersionLabel className="mt-3 px-2.5 text-ink-muted" onPress={onFooterPress} />
      </div>
    </div>
  )
}
