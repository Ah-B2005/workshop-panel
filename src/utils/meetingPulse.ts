import type { Database, ISODate, JalaliMonthKey, Toman } from '../types'
import { getReelsQuota } from './contentWorkflow'
import { isActive } from './entities'
import { buildLedgerContext, monthlyLedgerOf } from './financeSelectors'
import { jalaliMonthKeyOf, jalaliMonthOf } from './jalali'
import { getDueReorders } from './leadWorkflow'
import { isOpenSalesLead } from './salesWorkflow'
import { getNextShootingDay, getReadyToShoot } from './shootingDay'
import { liveSiteTickets, summarizeSiteSupport, type SiteSupportSummary } from './siteSupport'
import { getWebsiteProject } from './websiteProject'

/**
 * The live figures read out in the Wednesday session and copied into its minutes. Pure, so the cards and
 * the minutes text can never disagree. Records in the trash or the lost archive never count.
 */

export interface SalesPulse {
  /** Open leads past the Wednesday review (stages 1 to 3), companies and customers together. */
  activeTotal: number
  activeB2B: number
  activeB2C: number
  /** Open leads whose follow-up day has passed. */
  overdueFollowUps: number
  /** Reorder reminders overdue, due today or within the coming week. */
  dueReorders: number
  /**
   * The month's confirmed orders and commission, from the same ledger as فروش و مالی. `null` for a member
   * without full sales access: their cards and minutes carry no figure.
   */
  finance: { monthOrders: number; monthCommission: Toman } | null
}

export interface ContentPulse {
  published: number
  inProgress: number
  quotaMin: number
  quotaMax: number
  /** Cards waiting in `تایید بیک‌محمدلو`. */
  inReview: number
  /** Cards sent back to `نیاز به اصلاح`. */
  needsRevision: number
  /** `null` when there is no shooting day, or the next one has no date yet. */
  nextShootDate: ISODate | null
  readyScripts: number
}

/** پشتیبانی سایت in the session: `none` before the project record exists (a clean start). */
export type WebsitePulse = { state: 'none' } | { state: 'active'; summary: SiteSupportSummary }

export interface MeetingPulse {
  sales: SalesPulse
  content: ContentPulse
  /** `null` for a member who does not see پشتیبانی سایت: no card and no line in the minutes. */
  website: WebsitePulse | null
}

function monthFinance(data: Database, month: JalaliMonthKey) {
  const ledger = monthlyLedgerOf(buildLedgerContext(data, month), month)
  return { monthOrders: ledger.orders.length, monthCommission: ledger.commissionTotal }
}

export function buildSalesPulse(data: Database, today: ISODate, includeFinance = true): SalesPulse {
  const active = data.leads.filter((lead) => isActive(lead) && isOpenSalesLead(lead))
  const activeB2B = active.filter((lead) => lead.track === 'b2b').length
  const monthKey = jalaliMonthKeyOf(today)
  return {
    activeTotal: active.length,
    activeB2B,
    activeB2C: active.length - activeB2B,
    overdueFollowUps: active.filter((lead) => lead.followUpDate !== null && lead.followUpDate < today).length,
    dueReorders: getDueReorders(data.leads, today).length,
    finance: includeFinance && monthKey ? monthFinance(data, monthKey) : null,
  }
}

export function buildContentPulse(
  data: Pick<Database, 'content' | 'shootingDays' | 'settings'>,
  today: ISODate,
): ContentPulse {
  const month = jalaliMonthOf(today)
  const quota = month ? getReelsQuota(data.content, month, today) : { published: 0, inProgress: 0 }
  const live = data.content.filter(isActive)
  return {
    ...quota,
    quotaMin: data.settings.monthlyReelsMin,
    quotaMax: data.settings.monthlyReelsMax,
    inReview: live.filter((item) => item.stage === 'team_review').length,
    needsRevision: live.filter((item) => item.stage === 'needs_revision').length,
    nextShootDate: getNextShootingDay(data.shootingDays)?.date ?? null,
    readyScripts: getReadyToShoot(data.content).length,
  }
}

export function buildWebsitePulse(data: Pick<Database, 'websiteProjects'>, today: ISODate): WebsitePulse {
  if (!getWebsiteProject(data)) return { state: 'none' }
  return { state: 'active', summary: summarizeSiteSupport(liveSiteTickets(data), today) }
}

/**
 * `includeFinance`: `false` for a member without full sales access, so no figure reaches their screen.
 * `includeSite` (Batch 4): `canAccessSiteSupport(currentUser)`; `false` (the default) leaves پشتیبانی سایت out.
 */
export function buildMeetingPulse(
  data: Database,
  today: ISODate,
  includeFinance = true,
  includeSite = false,
): MeetingPulse {
  return {
    sales: buildSalesPulse(data, today, includeFinance),
    content: buildContentPulse(data, today),
    website: includeSite ? buildWebsitePulse(data, today) : null,
  }
}
