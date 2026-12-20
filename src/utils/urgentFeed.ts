import type { PillTone } from '../components/StatusPill'
import {
  PHASE_ZERO_GROUP_LABELS,
  SALES_REQUOTE_BADGE_LABEL,
  SITE_SUPPORT_TITLE,
  SITE_TICKET_PRIORITY_LABELS,
  SITE_TICKET_STAGE_LABELS,
  TASK_AREA_LABELS,
  WEDNESDAYS_TAB_LABELS,
  WORKSHOP_FOLLOW_UP_LABEL,
} from '../constants/labels'
import { EMPLOYER_LIAISON } from '../constants/team'
import type { ContentItem, ContentStage, Database, ISODate, TaskArea, UserId, WebsiteTab } from '../types'
import { getStageLabel, getStageTone, isParkedReserve } from './contentWorkflow'
import { isActive } from './entities'
import { getLeadName } from './finance'
import { toPersianDigits } from './format'
import { parseISO, toISODate } from './jalali'
import { isOpenSalesLead, salesStageLabel, salesStageOf } from './salesWorkflow'
import { liveSiteTickets, siteReviewPill, siteRevisionBadge, siteTicketStageOwnerId } from './siteSupport'

/**
 * `کارهای فوری و امروز`: the one selector behind the dashboard's banner, its first KPI and its list, so the
 * three can never disagree. Gathers every open item of every module (SPEC.md, dashboard) that is
 * - overdue (its date is before today),
 * - due today, or
 * - a content card waiting on an approval or a revision (`تایید سرتیم`, `نهایی‌سازی سناریو`,
 *   `نیاز به اصلاح`), whatever its date.
 * Each record appears once, in its highest tier: overdue, then waiting, then today. The member it belongs to
 * is the stored assignee, which the workflow already hands on (a card in `تایید سرتیم` is the team lead's).
 *
 * Content, sales, site support and Phase 0 rows open their record; their state changes belong to their own
 * module's controller. Only general tasks are simple enough to tick off from here.
 */

export type UrgentCategory = TaskArea

export type UrgentTier = 'overdue' | 'awaiting' | 'today'

export type UrgentTarget =
  | { kind: 'content'; contentId: string }
  | { kind: 'lead'; leadId: string }
  /** A ticket of پشتیبانی سایت: open it in place with `<SiteSupportDrawer ticketId={...} />`. */
  | { kind: 'website'; tab: WebsiteTab; ticketId: string }
  | { kind: 'phase0' }
  | { kind: 'task'; taskId: string }

export interface UrgentItem {
  key: string
  category: UrgentCategory
  title: string
  /** A general task's optional description. */
  description?: string
  /** The record's stage or status. `null` on a general task: its checkbox already says whether it is done. */
  stage: { label: string; tone: PillTone } | null
  /** One extra pill, e.g. `بازنگری ۲` on a site ticket sent back by the employer. */
  badge?: { label: string; tone: PillTone }
  assigneeId: UserId
  /** The date that makes the item urgent, or `null` for a waiting card without one. */
  dueDate: ISODate | null
  tier: UrgentTier
  target: UrgentTarget
}

export const URGENT_CATEGORY_LABELS: Record<UrgentCategory, string> = TASK_AREA_LABELS

export const URGENT_CATEGORY_TONES: Record<UrgentCategory, PillTone> = {
  content: 'indigo',
  sales: 'emerald',
  website: 'sky',
  general: 'slate',
}

/** Content stages that wait on someone's approval or on a fix, so they are urgent whatever their date. */
const AWAITING_STAGES: ReadonlySet<ContentStage> = new Set<ContentStage>([
  'script_approval',
  'team_review',
  'needs_revision',
])

export function isAwaitingStage(stage: ContentStage): boolean {
  return AWAITING_STAGES.has(stage)
}

/** The highest tier an open item reaches, or `null` when it is not urgent (a later date, or none). */
export function urgentTierOf(dueDate: ISODate | null, isAwaiting: boolean, today: ISODate): UrgentTier | null {
  if (dueDate !== null && dueDate < today) return 'overdue'
  if (isAwaiting) return 'awaiting'
  if (dueDate === today) return 'today'
  return null
}

/** The earlier of a card's stage deadline and its publish day: either one running late makes it urgent. */
function contentDueDate(item: ContentItem): ISODate | null {
  const dates = [item.stageDeadline, item.publishDate].filter((date): date is ISODate => date !== null)
  return dates.length > 0 ? dates.reduce((earliest, date) => (date < earliest ? date : earliest)) : null
}

export interface UrgentFeedOptions {
  /**
   * Sales follow-ups and the workshop queue. `false` for a member without full sales access: a lead is never
   * theirs to follow up, and its name and stage stay with the sales desk.
   */
  includeSales?: boolean
  /**
   * Batch 4: the tickets of پشتیبانی سایت. Pass `canAccessSiteSupport(currentUser)`: `false` (the default) for a
   * member who does not see the module, so not one of its tickets reaches `کارهای من`, `همه تیم` or a KPI.
   */
  includeSite?: boolean
}

export function buildUrgentFeed(
  data: Database,
  today: ISODate,
  { includeSales = true, includeSite = false }: UrgentFeedOptions = {},
): UrgentItem[] {
  const items: UrgentItem[] = []
  const push = (dueDate: ISODate | null, isAwaiting: boolean, item: Omit<UrgentItem, 'tier' | 'dueDate'>) => {
    const tier = urgentTierOf(dueDate, isAwaiting, today)
    if (tier) items.push({ ...item, dueDate, tier })
  }

  // A parked `محتوای ذخیره` waits in `ذخیره‌ها` with no date and no uploader: never urgent, never overdue.
  for (const item of data.content) {
    if (!isActive(item) || item.stage === 'published' || isParkedReserve(item)) continue
    push(contentDueDate(item), isAwaitingStage(item.stage), {
      key: `content-${item.id}`,
      category: 'content',
      title: item.title,
      stage: { label: getStageLabel(item.track, item.stage), tone: getStageTone(item.stage) },
      assigneeId: item.assigneeId,
      target: { kind: 'content', contentId: item.id },
    })
  }

  // Open leads of the four-stage desk only: a company waiting in صندوق شرکت‌ها is decided at the Wednesday
  // meeting, and the archive (بایگانی ناموفق) is closed. A lead in `۲. در انتظار کارگاه` waits on the workshop,
  // which only the employer liaison can chase: it is theirs, urgent whatever its date, with its own pill.
  for (const lead of includeSales ? data.leads : []) {
    if (!isActive(lead) || !isOpenSalesLead(lead)) continue
    const isB2B = lead.track === 'b2b'
    const name = getLeadName(lead) || 'بدون نام'
    if (salesStageOf(lead) === 'awaiting_workshop') {
      const reQuoteCount =
        typeof lead.reQuoteCount === 'number' && Number.isInteger(lead.reQuoteCount) && lead.reQuoteCount >= 1
          ? lead.reQuoteCount
          : 0
      push(lead.followUpDate, true, {
        key: `lead-${lead.id}`,
        category: 'sales',
        title: `پیگیری کارگاه: ${name}`,
        stage: { label: WORKSHOP_FOLLOW_UP_LABEL, tone: 'amber' },
        ...(reQuoteCount > 0
          ? { badge: { label: toPersianDigits(`${SALES_REQUOTE_BADGE_LABEL} ${reQuoteCount}`), tone: 'amber' as const } }
          : {}),
        assigneeId: EMPLOYER_LIAISON,
        target: { kind: 'lead', leadId: lead.id },
      })
      continue
    }
    push(lead.followUpDate, false, {
      key: `lead-${lead.id}`,
      category: 'sales',
      title: `پیگیری ${name}`,
      stage: { label: salesStageLabel(lead.stage), tone: isB2B ? 'sky' : 'amber' },
      assigneeId: lead.assigneeId,
      target: { kind: 'lead', leadId: lead.id },
    })
  }

  // پشتیبانی سایت (Batch 4), only for a member who sees it (`includeSite`). Stages 1–2 are the executor's: late
  // or due today, or `فوری`, whatever the date. Stage 3 waits on the employer: it is the liaison's, in the
  // waiting tier with its own pill, and never overdue. Stage 4 is done. Legacy pages and deliverables are gone.
  for (const ticket of includeSite ? liveSiteTickets(data) : []) {
    if (ticket.stage === 'done') continue
    const base = {
      key: `site-${ticket.id}`,
      category: 'website' as const,
      title: `${SITE_SUPPORT_TITLE}: ${ticket.title}`,
      target: { kind: 'website' as const, tab: 'board' as const, ticketId: ticket.id },
    }
    if (ticket.stage === 'client_review') {
      push(null, true, {
        ...base,
        stage: siteReviewPill(ticket.sentToClientAt),
        assigneeId: siteTicketStageOwnerId(ticket),
      })
      continue
    }
    const revisionBadge = siteRevisionBadge(ticket)
    push(ticket.dueDate, ticket.priority === 'urgent', {
      ...base,
      stage: {
        label:
          ticket.priority === 'urgent'
            ? `${SITE_TICKET_PRIORITY_LABELS.urgent} · ${SITE_TICKET_STAGE_LABELS[ticket.stage]}`
            : SITE_TICKET_STAGE_LABELS[ticket.stage],
        tone: ticket.priority === 'urgent' ? 'amber' : ticket.stage === 'in_progress' ? 'sky' : 'slate',
      },
      ...(revisionBadge ? { badge: { label: revisionBadge, tone: 'rose' as const } } : {}),
      assigneeId: siteTicketStageOwnerId(ticket),
    })
  }

  // General tasks, the Wednesday action items among them. A task tagged `سایت` is site work: like the tickets,
  // only for a member who sees پشتیبانی سایت (`includeSite`).
  for (const task of data.tasks) {
    if (!isActive(task) || task.isDone) continue
    if (task.area === 'website' && !includeSite) continue
    push(task.dueDate, false, {
      key: `task-${task.id}`,
      category: task.area,
      title: task.title,
      description: task.description?.trim() || undefined,
      stage: null,
      assigneeId: task.assigneeId,
      target: { kind: 'task', taskId: task.id },
    })
  }

  // Open launch-checklist items. Ticked in their own tab, so the row only navigates there.
  for (const item of data.phaseZero) {
    if (!isActive(item) || item.isDone) continue
    push(item.dueDate, false, {
      key: `phase0-${item.id}`,
      category: 'general',
      title: `${WEDNESDAYS_TAB_LABELS.phase0}: ${item.title}`,
      stage: { label: PHASE_ZERO_GROUP_LABELS[item.group] ?? WEDNESDAYS_TAB_LABELS.phase0, tone: 'slate' },
      assigneeId: item.assigneeId,
      target: { kind: 'phase0' },
    })
  }

  return items.sort(compareUrgentItems)
}

const TIER_RANK: Record<UrgentTier, number> = { overdue: 0, awaiting: 1, today: 2 }

/** Overdue (oldest first), then waiting on approval or a fix (soonest first, undated last), then today. */
function compareUrgentItems(a: UrgentItem, b: UrgentItem): number {
  return (
    TIER_RANK[a.tier] - TIER_RANK[b.tier] ||
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
    a.title.localeCompare(b.title, 'fa') ||
    a.key.localeCompare(b.key)
  )
}

/** One member's share of the feed: `کارهای من`, the banner and KPI #1 all read this. */
export function urgentItemsFor(feed: readonly UrgentItem[], userId: UserId): UrgentItem[] {
  return feed.filter((item) => item.assigneeId === userId)
}

export interface UrgentSummary {
  total: number
  overdue: number
  awaiting: number
  dueToday: number
}

export function summarizeUrgent(items: readonly UrgentItem[]): UrgentSummary {
  const count = (tier: UrgentTier) => items.filter((item) => item.tier === tier).length
  return { total: items.length, overdue: count('overdue'), awaiting: count('awaiting'), dueToday: count('today') }
}

/** On the local calendar day `today`. A timestamp from just after midnight in Tehran is today, not yesterday. */
function isOnDay(timestamp: string | null, today: ISODate): boolean {
  const date = timestamp ? parseISO(timestamp) : null
  return date !== null && toISODate(date) === today
}

/** General tasks and Phase 0 items of `userId` ticked off today: what KPI #1 reports as done. */
export function countDoneToday(data: Database, userId: UserId, today: ISODate): number {
  const tasks = data.tasks.filter(
    (task) => isActive(task) && task.isDone && task.assigneeId === userId && isOnDay(task.completedAt, today),
  ).length
  const phaseZero = data.phaseZero.filter(
    (item) => isActive(item) && item.isDone && item.assigneeId === userId && isOnDay(item.completedAt, today),
  ).length
  return tasks + phaseZero
}
