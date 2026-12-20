import {
  BookOpen,
  CalendarDays,
  Clapperboard,
  Handshake,
  LayoutDashboard,
  LifeBuoy,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { AppRoute, User } from '../types'
import { canAccessSiteSupport, hasFullSalesAccess } from '../utils/permissions'
import { REFERRAL_DESK_NAV, SITE_SUPPORT_TITLE } from './labels'

export interface NavItem {
  route: AppRoute
  label: string
  /** One line under the page title in the header. */
  subtitle: string
  /** Short label for the mobile bottom bar. Items without one live in the `بیشتر` drawer. */
  mobileLabel?: string
  icon: LucideIcon
}

export const DEFAULT_ROUTE: AppRoute = 'dashboard'

/** Desktop sidebar order. */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    route: 'dashboard',
    label: 'داشبورد امروز',
    subtitle: 'کارهای فوری و امروز در یک نگاه',
    mobileLabel: 'امروز',
    icon: LayoutDashboard,
  },
  {
    route: 'calendar',
    label: 'تقویم ددلاین‌ها',
    subtitle: 'همه ددلاین‌ها در تقویم شمسی',
    mobileLabel: 'تقویم',
    icon: CalendarDays,
  },
  {
    route: 'content',
    label: 'مرکز محتوا',
    subtitle: 'تولید و انتشار محتوای اینستاگرام، بله و تلگرام',
    mobileLabel: 'محتوا',
    icon: Clapperboard,
  },
  {
    route: 'sales',
    label: 'فروش و مالی',
    subtitle: 'سرنخ / مشتری، پورسانت و تسویه با کارفرما',
    mobileLabel: 'فروش',
    icon: Wallet,
  },
  {
    route: 'website',
    label: SITE_SUPPORT_TITLE,
    subtitle: 'درخواست‌های کارفرما، اصلاحات و نگهداری سایت',
    icon: LifeBuoy,
  },
  {
    route: 'wednesdays',
    label: 'چهارشنبه‌ها و دانش',
    subtitle: 'جلسه هفتگی، چک‌لیست فاز صفر و پایگاه دانش تیم',
    icon: BookOpen,
  },
]

/** Bottom bar order required by the spec: امروز، محتوا، فروش، تقویم (then بیشتر). */
const MOBILE_TAB_ORDER: readonly AppRoute[] = ['dashboard', 'content', 'sales', 'calendar']

export const MOBILE_TABS: readonly NavItem[] = MOBILE_TAB_ORDER.flatMap((route) =>
  NAV_ITEMS.filter((item) => item.route === route),
)

export const DRAWER_ITEMS: readonly NavItem[] = NAV_ITEMS.filter((item) => !item.mobileLabel)

export function findNavItem(route: AppRoute): NavItem {
  return NAV_ITEMS.find((item) => item.route === route) ?? NAV_ITEMS[0]
}

/**
 * The item as the signed-in member sees it. Without full sales access the sales module is their referral
 * desk, so its label says what it holds (`معرفی مشتری و هزینه‌ها`) and never promises a ledger.
 */
export function navItemFor(item: NavItem, user: User | null | undefined): NavItem {
  if (item.route !== 'sales' || hasFullSalesAccess(user)) return item
  return { ...item, ...REFERRAL_DESK_NAV, icon: Handshake }
}

/**
 * Whether the member has this module at all. Batch 4: پشتیبانی سایت is absent (sidebar, `بیشتر` drawer, route)
 * for a member who may not see it (`canAccessSiteSupport`); every other module is there for everyone.
 */
export function isNavItemVisible(item: NavItem, user: User | null | undefined): boolean {
  return item.route !== 'website' || canAccessSiteSupport(user)
}

/** The items of a list the member has, in order. */
export function visibleNavItems(items: readonly NavItem[], user: User | null | undefined): NavItem[] {
  return items.filter((item) => isNavItemVisible(item, user))
}

export function isAppRoute(value: string): value is AppRoute {
  return NAV_ITEMS.some((item) => item.route === value)
}

/**
 * `مشاهده کل هفته در تقویم`: the calendar opened on this week's view. The query is read once, when the
 * calendar opens; choosing a view there drops it from the address, so a reload never brings back a view the
 * member already left.
 */
export const CALENDAR_WEEK_HASH = '#/calendar?view=week'
export const CALENDAR_HASH = '#/calendar'

/** `true` when the address asks the calendar for its week view, e.g. `#/calendar?view=week`. */
export function isCalendarWeekHash(hash: string): boolean {
  const [path, query] = hash.split('?')
  const route = path.replace(/^#\/?/, '').split(/[/#]/)[0]
  return route === 'calendar' && query !== undefined && new URLSearchParams(query.split('#')[0]).get('view') === 'week'
}
