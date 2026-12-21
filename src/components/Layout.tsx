import { CalendarDays, Ellipsis, LogOut, Plus, X } from 'lucide-react'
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
import { DataToolsMenu, type DataToolActions } from './DataTools'
import { useDataTools } from './useDataTools'
import { useMonitorTrigger } from './monitor/useMonitorTrigger'
import { ProfileMenu } from './ProfileMenu'
import { QuickAddModal } from './QuickAddModal'
import { buttonClass, PAGE_CONTAINER } from './ui'
import { UserAvatar } from './UserAvatar'
import { UserSwitcher } from './UserSwitcher'
import { VersionLabel } from './VersionLabel'

const Monitor = lazy(() => import('./monitor/StealthPmMonitor'))

/** App shell: dark fixed sidebar on desktop, 5-slot bottom bar with a `بیشتر` drawer on phones. */
export function Layout({ children }: { children: ReactNode }) {
  const { route, isQuickAddOpen, closeQuickAdd } = useApp()
  const currentUser = useCurrentUser()
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const monitor = useMonitorTrigger(currentUser)
  const dataTools = useDataTools()
  const navItem = navItemFor(findNavItem(route), currentUser)

  useEffect(() => {
    document.title = `${navItem.label} | ${APP_NAME}`
    window.scrollTo({ top: 0 })
  }, [navItem.label])

  return (
    <div className="min-h-dvh bg-slate-100/90">
      <Sidebar dataTools={dataTools.actions} onFooterPress={monitor.registerTap} />

      <div className="flex min-h-dvh flex-col lg:ps-64">
        <TopBar item={navItem} onOpenDrawer={() => setIsDrawerOpen(true)} />
        <main className={`${PAGE_CONTAINER} flex-1 py-5 lg:py-7`}>{children}</main>
        <footer className="flex justify-center px-4 pt-2 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:hidden">
          <VersionLabel className="text-slate-400" onPress={monitor.registerTap} />
        </footer>
      </div>

      <MobileTabBar isDrawerOpen={isDrawerOpen} onOpenDrawer={() => setIsDrawerOpen(true)} />
      {isDrawerOpen && (
        <MoreDrawer
          dataTools={dataTools.actions}
          onClose={() => setIsDrawerOpen(false)}
          onFooterPress={() => {
            if (monitor.registerTap()) setIsDrawerOpen(false)
          }}
        />
      )}
      {isQuickAddOpen && <QuickAddModal onClose={closeQuickAdd} />}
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

function Sidebar({ dataTools, onFooterPress }: { dataTools: DataToolActions; onFooterPress: () => void }) {
  const { route } = useApp()
  const currentUser = useCurrentUser()

  return (
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-slate-800 bg-slate-900 text-slate-100 lg:flex">
      <div className="flex h-16 items-center border-b border-slate-800 px-5">
        <BrandMark variant="dark" />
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
      <div className="border-t border-slate-800 p-3">
        <ProfileMenu dataTools={dataTools} />
        <VersionLabel className="mt-3 px-2 text-slate-600" onPress={onFooterPress} />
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
      className={`relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors ${
        isActive
          ? 'bg-indigo-500/15 font-semibold text-white ring-1 ring-indigo-400/25'
          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
      }`}
    >
      {isActive && (
        <span aria-hidden className="absolute inset-y-2 start-0 w-1 rounded-full bg-indigo-400" />
      )}
      <Icon
        aria-hidden
        className={`size-4.5 ${isActive ? 'text-indigo-300' : 'text-slate-500'}`}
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
    <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/90 backdrop-blur">
      {/* Exactly two groups: the title at the start edge of the cards, the actions at their end edge. */}
      <div className={`${PAGE_CONTAINER} flex h-16 items-center justify-between gap-3`}>
        <div className="min-w-0">
          <h1 className="truncate text-base font-bold text-slate-900 lg:text-lg">{item.label}</h1>
          <p className="truncate text-xs text-slate-500">{item.subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 md:inline-flex">
            <CalendarDays aria-hidden className="size-3.5 text-slate-400" />
            {formatJalali(today, 'full')}
          </span>
          <button
            type="button"
            onClick={openQuickAdd}
            className={`${buttonClass('primary')} px-3 sm:px-4`}
          >
            <Plus aria-hidden className="size-4" />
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
  'flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium'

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
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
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
                className={`${TAB_BASE} ${isActive ? 'text-slate-900' : 'text-slate-500'}`}
              >
                <Icon
                  aria-hidden
                  className={`size-5 ${isActive ? 'text-indigo-600' : ''}`}
                  strokeWidth={isActive ? 2.25 : 1.75}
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
            className={`${TAB_BASE} ${isMoreActive ? 'text-slate-900' : 'text-slate-500'}`}
          >
            <Ellipsis
              aria-hidden
              className={`size-5 ${isMoreActive ? 'text-indigo-600' : ''}`}
              strokeWidth={isMoreActive ? 2.25 : 1.75}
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
  onClose,
  onFooterPress,
}: {
  dataTools: DataToolActions
  onClose: () => void
  onFooterPress: () => void
}) {
  const { route, signOut, currentUser } = useApp()
  const sheetRef = useRef<HTMLDivElement>(null)
  useOverlay(sheetRef, { onClose, lockScroll: true })

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div
        aria-hidden
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/50 motion-safe:animate-fade-in"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="more-drawer-title"
        className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-slate-800 bg-slate-900 px-3 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] text-slate-100 shadow-xl motion-safe:animate-sheet-in"
      >
        <div aria-hidden className="mx-auto mb-1 h-1 w-10 rounded-full bg-slate-700" />
        <div className="flex items-center justify-between px-2">
          <h2 id="more-drawer-title" className="text-sm font-bold text-white">
            بیشتر
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="-me-2 flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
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
                    className={`flex min-h-12 items-center gap-3 rounded-lg px-2 text-sm ${
                      isActive
                        ? 'bg-indigo-500/15 font-semibold text-white ring-1 ring-indigo-400/25'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <Icon
                      aria-hidden
                      className={`size-5 ${isActive ? 'text-indigo-300' : 'text-slate-500'}`}
                    />
                    {item.label}
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="my-3 border-t border-slate-800" />
        <UserSwitcher onSwitch={onClose} />
        {(dataTools.canUseFullBackup || dataTools.canResetDemoData) && (
          <>
            <div className="my-3 border-t border-slate-800" />
            <DataToolsMenu actions={dataTools} onPicked={onClose} size="drawer" />
          </>
        )}
        <div className="my-3 border-t border-slate-800" />

        <button
          type="button"
          onClick={signOut}
          className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-sm text-slate-300 hover:bg-rose-500/15 hover:text-rose-200"
        >
          <LogOut aria-hidden className="size-5 -scale-x-100 text-slate-500" />
          خروج
        </button>

        <VersionLabel className="mt-3 px-2 text-slate-600" onPress={onFooterPress} />
      </div>
    </div>
  )
}
