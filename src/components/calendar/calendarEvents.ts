import {
  SALES_WORKSHOP_DEADLINE_LABEL,
  SITE_SUPPORT_TITLE,
  SITE_TICKET_STAGE_LABELS,
  WEDNESDAY_MEETING_TITLE,
} from '../../constants/labels'
import { EMPLOYER_LIAISON, isPmMember, TEAM_IDS } from '../../constants/team'
import type {
  Database,
  ISODate,
  SiteTicketStage,
  TaskArea,
  User,
  UserId,
  WebsiteTab,
  WednesdaysTab,
} from '../../types'
import { getPublishedDay, getStageLabel, getStageTone, isParkedReserve } from '../../utils/contentWorkflow'
import { isActive } from '../../utils/entities'
import { getLeadName } from '../../utils/finance'
import { toPersianDigits } from '../../utils/format'
import {
  addDaysISO,
  formatJalali,
  isoToJalali,
  jalaliMonthLength,
  jalaliToISO,
  jalaliWeekdayIndex,
  nextWeekdayISO,
  PERSIAN_MONTHS,
  startOfPersianWeekISO,
  todayISO,
  WEDNESDAY_INDEX,
  type JalaliMonth,
} from '../../utils/jalali'
import { isOpenSalesLead, salesStageLabel, salesStageOf } from '../../utils/salesWorkflow'
import { getReadyToShoot } from '../../utils/shootingDay'
import {
  isSiteTicketArchived,
  liveSiteTickets,
  siteReviewPill,
  siteTicketStageOwnerId,
} from '../../utils/siteSupport'
import { getEffectiveMeetingSchedule } from '../../utils/wednesdayMeeting'
import type { PillTone } from '../StatusPill'

/**
 * Everything with a date, from every module, as one list of calendar events (SPEC.md, تقویم ددلاین‌ها).
 * Pure functions: the calendar page, the day drawer and the self-checks all read the same rules.
 */

/** Same four keys as a task's `area`: a general task of area `website` sits with the site support tickets. */
export type CalendarCategory = TaskArea

export const CALENDAR_CATEGORIES: readonly CalendarCategory[] = ['content', 'sales', 'website', 'general']

export const CALENDAR_CATEGORY_TONES: Record<CalendarCategory, PillTone> = {
  content: 'indigo',
  sales: 'emerald',
  website: 'sky',
  general: 'amber',
}

/** Small colored dot beside a category, in a filter pill or a mobile day cell. */
export const CALENDAR_DOT_CLASSES: Record<CalendarCategory, string> = {
  content: 'bg-accent',
  sales: 'bg-tone-emerald-dot',
  website: 'bg-tone-sky-dot',
  general: 'bg-tone-amber-dot',
}

export type CalendarEventKind =
  | 'content_deadline'
  | 'content_publish'
  | 'shooting_day'
  | 'lead_follow_up'
  | 'reorder'
  | 'site_ticket'
  | 'task'
  | 'meeting'

/** Where an event opens. Each target is consumed once by the page it opens. */
export type CalendarLink =
  | { kind: 'content'; contentId: string }
  | { kind: 'shooting' }
  | { kind: 'lead'; leadId: string }
  | { kind: 'website'; tab: WebsiteTab; ticketId: string }
  | { kind: 'task'; taskId: string }
  /** `date`: the session to open, for a meeting of another week. */
  | { kind: 'wednesdays'; tab: WednesdaysTab; date?: ISODate }

export interface CalendarEvent {
  key: string
  date: ISODate
  category: CalendarCategory
  kind: CalendarEventKind
  title: string
  statusLabel: string
  statusTone: PillTone
  /** Members responsible. The weekly meeting and a shooting day list everyone who takes part. */
  assigneeIds: readonly UserId[]
  /** Done, published, received or held: shown muted and never overdue. */
  isCompleted: boolean
  /** The weekly meeting, projected onto every Wednesday. Never overdue, never stored. */
  isRecurring: boolean
  /** A ticket of `آرشیو سایت`: hidden unless the archive toggle is on. */
  isArchived: boolean
  link: CalendarLink
}

export interface DateRange {
  start: ISODate
  end: ISODate
}

// ---------------------------------------------------------------------------
// Building events
// ---------------------------------------------------------------------------

const SITE_STAGE_TONES: Record<SiteTicketStage, PillTone> = {
  requested: 'slate',
  in_progress: 'sky',
  client_review: 'amber',
  done: 'emerald',
}

function isInRange(date: ISODate | null | undefined, range: DateRange): date is ISODate {
  return typeof date === 'string' && date >= range.start && date <= range.end
}

/**
 * Every event between `range.start` and `range.end`. Soft-deleted records and nested items are left out.
 * Tickets of `آرشیو سایت` are included but flagged (`isArchived`), so the filter decides whether to show them.
 */
export interface CalendarEventOptions {
  /** Lead follow-ups and reorder reminders. `false` for a member without full sales access. */
  includeSales?: boolean
  /**
   * Batch 4: the tickets of پشتیبانی سایت. Pass `canAccessSiteSupport(currentUser)`; `false` (the default) for a
   * member who does not see the module.
   */
  includeSite?: boolean
  /** The local day (`useToday()`), which decides `آرشیو سایت`. */
  today?: ISODate
}

export function buildCalendarEvents(
  data: Database,
  range: DateRange,
  { includeSales = true, includeSite = false, today = todayISO() }: CalendarEventOptions = {},
): CalendarEvent[] {
  const events: CalendarEvent[] = []
  const liveContentIds = new Set(data.content.filter(isActive).map((item) => item.id))

  // --- Content -------------------------------------------------------------
  for (const item of data.content) {
    // A parked `محتوای ذخیره` has no date to show until it is released to the publish queue.
    if (!isActive(item) || isParkedReserve(item)) continue
    const isPublished = item.stage === 'published'
    const stageLabel = getStageLabel(item.track, item.stage)
    // Published: the day it really went out (`تاریخ نهایی بارگذاری`); otherwise the target day.
    const publishDay = isPublished ? getPublishedDay(item) : item.publishDate
    // In `آماده انتشار` the deadline IS the target day: one event, not two on the same day.
    const isDeadlineThePublishDay = item.stage === 'ready_to_upload' && item.stageDeadline === item.publishDate

    // A published item has no stage left to finish, so its last stage deadline is dropped.
    if (!isPublished && !isDeadlineThePublishDay && isInRange(item.stageDeadline, range)) {
      events.push({
        key: `content-deadline-${item.id}`,
        date: item.stageDeadline,
        category: 'content',
        kind: 'content_deadline',
        title: `ددلاین ${stageLabel}: ${item.title}`,
        statusLabel: stageLabel,
        statusTone: getStageTone(item.stage),
        assigneeIds: [item.assigneeId],
        isCompleted: false,
        isRecurring: false,
        isArchived: false,
        link: { kind: 'content', contentId: item.id },
      })
    }
    if (isInRange(publishDay, range)) {
      events.push({
        key: `content-publish-${item.id}`,
        date: publishDay,
        category: 'content',
        kind: 'content_publish',
        title: `انتشار: ${item.title}`,
        statusLabel: stageLabel,
        statusTone: isPublished ? 'emerald' : getStageTone(item.stage),
        assigneeIds: [item.assigneeId],
        isCompleted: isPublished,
        isRecurring: false,
        isArchived: false,
        link: { kind: 'content', contentId: item.id },
      })
    }
  }

  // A day still ahead counts what is ready to film now; a finished day counts what was filmed on it.
  const readyToShoot = getReadyToShoot(data.content).length
  for (const day of data.shootingDays) {
    if (!isActive(day) || !isInRange(day.date, range)) continue
    const scripts = day.isCompleted
      ? day.contentIds.filter((id) => liveContentIds.has(id)).length
      : readyToShoot
    events.push({
      key: `shooting-${day.id}`,
      date: day.date,
      category: 'content',
      kind: 'shooting_day',
      title: toPersianDigits(`آفیش کارگاه (${scripts} سناریو)`),
      statusLabel: day.isCompleted ? 'انجام شد' : 'روز آفیش',
      statusTone: day.isCompleted ? 'emerald' : 'amber',
      assigneeIds: day.attendeeIds.length > 0 ? day.attendeeIds : TEAM_IDS,
      isCompleted: day.isCompleted,
      isRecurring: false,
      isArchived: false,
      link: { kind: 'shooting' },
    })
  }

  // --- Sales ---------------------------------------------------------------
  for (const lead of includeSales ? data.leads : []) {
    if (!isActive(lead)) continue
    const name = getLeadName(lead) || 'بدون نام'
    // The four-stage desk only: not a company waiting for the meeting, not the archive.
    const isOpen = isOpenSalesLead(lead)

    if (isOpen && isInRange(lead.followUpDate, range)) {
      const isWorkshopStage = salesStageOf(lead) === 'awaiting_workshop'
      events.push({
        key: `lead-${lead.id}`,
        date: lead.followUpDate,
        category: 'sales',
        kind: 'lead_follow_up',
        title: isWorkshopStage ? `${SALES_WORKSHOP_DEADLINE_LABEL}: ${name}` : `پیگیری: ${name}`,
        statusLabel: salesStageLabel(lead.stage),
        statusTone: isWorkshopStage ? 'amber' : 'emerald',
        assigneeIds: [isWorkshopStage ? EMPLOYER_LIAISON : lead.assigneeId],
        isCompleted: false,
        isRecurring: false,
        isArchived: false,
        link: { kind: 'lead', leadId: lead.id },
      })
    }
    if (salesStageOf(lead) === 'won' && !lead.reorderDismissed && isInRange(lead.reorderReminderDate, range)) {
      events.push({
        key: `reorder-${lead.id}`,
        date: lead.reorderReminderDate,
        category: 'sales',
        kind: 'reorder',
        title: `یادآور سفارش مجدد: ${name}`,
        statusLabel: 'سفارش مجدد',
        statusTone: 'sky',
        assigneeIds: [lead.assigneeId],
        isCompleted: false,
        isRecurring: false,
        isArchived: false,
        link: { kind: 'lead', leadId: lead.id },
      })
    }
  }

  // --- پشتیبانی سایت (Batch 4) ---------------------------------------------
  // Only for a member who sees the module (`includeSite`). A ticket shows on its due day. Waiting on the
  // employer (stage 3) or done (stage 4) it is muted and never overdue; a ticket of `آرشیو سایت` is flagged.
  for (const ticket of includeSite ? liveSiteTickets(data) : []) {
    if (!isInRange(ticket.dueDate, range)) continue
    const isWaitingOrDone = ticket.stage === 'client_review' || ticket.stage === 'done'
    const isArchived = isSiteTicketArchived(ticket, today)
    const pill =
      ticket.stage === 'client_review'
        ? siteReviewPill(ticket.sentToClientAt)
        : { label: SITE_TICKET_STAGE_LABELS[ticket.stage], tone: SITE_STAGE_TONES[ticket.stage] }
    events.push({
      key: `site-ticket-${ticket.id}`,
      date: ticket.dueDate,
      category: 'website',
      kind: 'site_ticket',
      title: `${SITE_SUPPORT_TITLE}: ${ticket.title}`,
      statusLabel: pill.label,
      statusTone: pill.tone,
      assigneeIds: [siteTicketStageOwnerId(ticket)],
      isCompleted: isWaitingOrDone,
      isRecurring: false,
      isArchived,
      // An archived ticket opens over `آرشیو سایت`, where it lives; any other over the board.
      link: { kind: 'website', tab: isArchived ? 'archive' : 'board', ticketId: ticket.id },
    })
  }

  // --- General tasks and the weekly meeting --------------------------------
  for (const task of data.tasks) {
    if (!isActive(task) || !isInRange(task.dueDate, range)) continue
    // A task tagged `سایت` is site work: like the tickets, only for a member who sees پشتیبانی سایت.
    if (task.area === 'website' && !includeSite) continue
    events.push({
      key: `task-${task.id}`,
      date: task.dueDate,
      category: task.area,
      kind: 'task',
      title: task.title,
      statusLabel: task.isDone ? 'انجام شد' : 'در جریان',
      statusTone: task.isDone ? 'emerald' : 'slate',
      assigneeIds: [task.assigneeId],
      isCompleted: task.isDone,
      isRecurring: false,
      isArchived: false,
      link: { kind: 'task', taskId: task.id },
    })
  }

  const activeMeetings = data.meetings.filter(isActive)
  const storedByCanonical = new Map(activeMeetings.map((meeting) => [meeting.date, meeting]))
  const rescheduledCanonical = new Set<ISODate>()

  // Stored meetings render on their effective scheduled day with time & location (no ghost on old Wednesday).
  for (const meeting of activeMeetings) {
    const schedule = getEffectiveMeetingSchedule(meeting.date, meeting)
    if (schedule.dateISO !== meeting.date) rescheduledCanonical.add(meeting.date)
    if (!isInRange(schedule.dateISO, range)) continue
    const title = schedule.isRescheduled
      ? `${WEDNESDAY_MEETING_TITLE} (${toPersianDigits(schedule.time)} · ${schedule.location})`
      : WEDNESDAY_MEETING_TITLE
    events.push({
      key: `meeting-${meeting.date}`,
      date: schedule.dateISO,
      category: 'general',
      kind: 'meeting',
      title,
      statusLabel: meeting.isHeld
        ? 'برگزار شد'
        : schedule.isRescheduled
          ? 'تغییر زمان/مکان'
          : 'جلسه هفتگی',
      statusTone: meeting.isHeld ? 'emerald' : 'amber',
      assigneeIds: TEAM_IDS,
      isCompleted: meeting.isHeld,
      isRecurring: true,
      isArchived: false,
      link: { kind: 'wednesdays', tab: 'meeting', date: meeting.date },
    })
  }

  for (let day = nextWeekdayISO(range.start, WEDNESDAY_INDEX); day <= range.end; day = addDaysISO(day, 7)) {
    // Already emitted from stored meetings (either on this Wednesday or on its rescheduled day).
    if (storedByCanonical.has(day) || rescheduledCanonical.has(day)) continue
    events.push({
      key: `meeting-${day}`,
      date: day,
      category: 'general',
      kind: 'meeting',
      title: WEDNESDAY_MEETING_TITLE,
      statusLabel: 'جلسه هفتگی',
      statusTone: 'amber',
      assigneeIds: TEAM_IDS,
      isCompleted: false,
      isRecurring: true,
      isArchived: false,
      link: { kind: 'wednesdays', tab: 'meeting', date: day },
    })
  }

  return events.sort(compareEvents)
}

/** Within a day: the meeting first, then open work by category, then what is already finished. */
function compareEvents(a: CalendarEvent, b: CalendarEvent): number {
  return (
    a.date.localeCompare(b.date) ||
    Number(b.isRecurring) - Number(a.isRecurring) ||
    Number(a.isCompleted) - Number(b.isCompleted) ||
    CALENDAR_CATEGORIES.indexOf(a.category) - CALENDAR_CATEGORIES.indexOf(b.category) ||
    a.title.localeCompare(b.title, 'fa')
  )
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------

export function isCalendarEventOverdue(event: CalendarEvent, today: ISODate): boolean {
  return event.date < today && !event.isCompleted && !event.isRecurring
}

export interface CalendarFilters {
  category: CalendarCategory | 'all'
  assigneeId: UserId | 'all'
  isOverdueOnly: boolean
  showArchivedWebsite: boolean
}

export const DEFAULT_CALENDAR_FILTERS: CalendarFilters = {
  category: 'all',
  assigneeId: 'all',
  isOverdueOnly: false,
  showArchivedWebsite: false,
}

/**
 * Where the calendar opens: a member on their own work, the project manager on the whole team. Applied again
 * whenever a different member signs in; filters picked by hand stay while the same member keeps browsing.
 */
export function defaultCalendarFiltersFor(user: User): CalendarFilters {
  return { ...DEFAULT_CALENDAR_FILTERS, assigneeId: isPmMember(user) ? 'all' : user.id }
}

/**
 * The weekly meeting lists the whole team, so it stays under any single-member filter; the category
 * filter or `فقط معوقه‌ها` (it is never overdue) can still hide it.
 */
export function filterCalendarEvents(
  events: readonly CalendarEvent[],
  filters: CalendarFilters,
  today: ISODate,
): CalendarEvent[] {
  return events.filter(
    (event) =>
      (filters.showArchivedWebsite || !event.isArchived) &&
      (filters.category === 'all' || event.category === filters.category) &&
      (filters.assigneeId === 'all' || event.assigneeIds.includes(filters.assigneeId)) &&
      (!filters.isOverdueOnly || isCalendarEventOverdue(event, today)),
  )
}

export function groupEventsByDate(events: readonly CalendarEvent[]): Map<ISODate, CalendarEvent[]> {
  const groups = new Map<ISODate, CalendarEvent[]>()
  for (const event of events) {
    const group = groups.get(event.date)
    if (group) group.push(event)
    else groups.set(event.date, [event])
  }
  return groups
}

// ---------------------------------------------------------------------------
// Calendar math
// ---------------------------------------------------------------------------

export interface MonthCell {
  iso: ISODate
  /** Day of the Jalali month. */
  jd: number
  /** 0 Saturday to 6 Friday. */
  weekday: number
}

/**
 * Cells of a Jalali month, Saturday first, in rows of 7. `null` pads the days of the neighbouring months.
 * The first weekday comes from a UTC date (`jalaliWeekdayIndex`), so the grid never shifts by a day.
 */
export function buildMonthCells({ jy, jm }: JalaliMonth): (MonthCell | null)[] {
  const lead = jalaliWeekdayIndex(jy, jm, 1)
  const cells: (MonthCell | null)[] = Array.from({ length: lead }, () => null)
  for (let jd = 1; jd <= jalaliMonthLength(jy, jm); jd += 1) {
    const iso = jalaliToISO(jy, jm, jd)
    if (iso) cells.push({ iso, jd, weekday: (lead + jd - 1) % 7 })
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function monthRange({ jy, jm }: JalaliMonth): DateRange {
  const start = jalaliToISO(jy, jm, 1)
  const end = jalaliToISO(jy, jm, jalaliMonthLength(jy, jm))
  if (!start || !end) throw new RangeError(`Invalid Jalali month: ${jy}/${jm}`)
  return { start, end }
}

/** Saturday to Friday of the week that contains `day`. */
export function weekRange(day: ISODate): DateRange {
  const start = startOfPersianWeekISO(day)
  return { start, end: addDaysISO(start, 6) }
}

/** `۲۱ تا ۲۷ آذر ۱۴۰۵`, `۲۸ آذر تا ۴ دی ۱۴۰۵` or `۲۸ اسفند ۱۴۰۴ تا ۴ فروردین ۱۴۰۵`. */
export function formatWeekTitle({ start, end }: DateRange): string {
  const from = isoToJalali(start)
  const to = isoToJalali(end)
  if (!from || !to) return '—'
  if (from.jy !== to.jy) return `${formatJalali(start, 'long')} تا ${formatJalali(end, 'long')}`
  if (from.jm !== to.jm) return `${formatJalali(start, 'short')} تا ${formatJalali(end, 'long')}`
  return toPersianDigits(`${from.jd} تا ${to.jd} ${PERSIAN_MONTHS[to.jm - 1]} ${to.jy}`)
}
