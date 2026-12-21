import {
  DEFAULT_MEETING_LOCATION,
  DEFAULT_MEETING_TIME,
  SITE_SUPPORT_TITLE,
  WEDNESDAY_MEETING_TITLE,
} from '../constants/labels'
import { EMPLOYER_LIAISON, getUserName, isPmMember, TEAM_IDS } from '../constants/team'
import type {
  B2BLead,
  ContentItem,
  Database,
  EntityPatch,
  ISODate,
  Lead,
  User,
  UserId,
  WednesdayMeeting,
  WeeklyTask,
} from '../types'
import { getPublishedDay, getReelsQuota, hasStoryPlatform } from './contentWorkflow'
import { isActive } from './entities'
import { toPersianDigits } from './format'
import {
  addDaysISO,
  diffDaysISO,
  formatJalali,
  isISODate,
  jalaliMonthOf,
  parseISO,
  PERSIAN_WEEKDAYS,
  persianWeekdayIndex,
  toISODate,
} from './jalali'
import { findMeeting, getTargetWednesday, listPastMeetings, resolveMeetingTasks } from './meetingSession'
import {
  canAccessSiteSupport,
  canAccessWednesdaySocial,
  hasFullSalesAccess,
} from './permissions'
import { salesStageOf } from './salesWorkflow'
import { getNextShootingDay, getReadyToShoot } from './shootingDay'
import {
  daysSinceBackup,
  liveSiteTickets,
  renewalCountdown,
  type SiteTicket,
} from './siteSupport'
import type { UrgentItem } from './urgentFeed'

/**
 * Pure, DST-safe selectors and helpers for the Batch 5C `جلسه چهارشنبه صبح` live 2-hour runbook.
 * Zero React imports so every rule is Node-testable across Tehran, LA, and UTC.
 */

export const MEETING_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/

export interface FixedAgendaStep {
  id: string
  number: number
  title: string
  durationMinutes: number
}

/** Fixed 6-step weekly PM checklist summing to 120 minutes (2 hours). */
export const FIXED_AGENDA_STEPS: readonly FixedAgendaStep[] = [
  { id: 'step-1', number: 1, title: 'گزارش ۵ دقیقه‌ای کارها', durationMinutes: 5 },
  { id: 'step-2', number: 2, title: 'سناریوها و برنامه آفیش', durationMinutes: 25 },
  { id: 'step-3', number: 3, title: 'گزارش شرکت‌ها و فروش', durationMinutes: 25 },
  { id: 'step-4', number: 4, title: 'آمار سوشال و تحلیل پست‌ها', durationMinutes: 25 },
  { id: 'step-5', number: 5, title: 'مرور سریع پشتیبانی سایت', durationMinutes: 15 },
  { id: 'step-6', number: 6, title: 'صورت‌جلسه و مصوبات جلسه', durationMinutes: 25 },
]

// ---------------------------------------------------------------------------
// 1. Effective meeting schedule & override patches
// ---------------------------------------------------------------------------

export interface EffectiveMeetingSchedule {
  canonicalDate: ISODate
  dateISO: ISODate
  time: string
  location: string
  weekdayLabel: string
  isRescheduled: boolean
}

export function isValidMeetingTime(value: string): boolean {
  return MEETING_TIME_PATTERN.test(value.trim())
}

/**
 * Resolves the real displayed/calendar date, time, and location of a session.
 * Defaults: canonical Wednesday `canonicalDate`, `08:00`, `دانشگاه`.
 */
export function getEffectiveMeetingSchedule(
  canonicalDate: ISODate,
  meeting: Pick<WednesdayMeeting, 'scheduledDate' | 'scheduledTime' | 'location'> | null | undefined,
): EffectiveMeetingSchedule {
  const rawDate = meeting?.scheduledDate?.trim()
  const dateISO = rawDate && isISODate(rawDate) ? rawDate : canonicalDate
  const rawTime = meeting?.scheduledTime?.trim()
  const time = rawTime && isValidMeetingTime(rawTime) ? rawTime : DEFAULT_MEETING_TIME
  const rawLocation = meeting?.location?.trim()
  const location = rawLocation || DEFAULT_MEETING_LOCATION
  const isRescheduled =
    dateISO !== canonicalDate || time !== DEFAULT_MEETING_TIME || location !== DEFAULT_MEETING_LOCATION
  return {
    canonicalDate,
    dateISO,
    time,
    location,
    weekdayLabel: PERSIAN_WEEKDAYS[persianWeekdayIndex(dateISO)],
    isRescheduled,
  }
}

/**
 * Resolves the upcoming (or today's) weekly meeting for `DashboardPage`'s `WednesdayKpi` using one canonical lookup.
 * If the just-passed canonical Wednesday was explicitly rescheduled forward to `>= todayISO` (e.g., moved to
 * Thursday or Friday and today is Thursday), returns that rescheduled session instead of skipping to next week.
 */
export function resolveUpcomingMeetingSchedule(
  meetings: readonly WednesdayMeeting[],
  today: ISODate,
): EffectiveMeetingSchedule {
  const nextCanonical = getTargetWednesday(today)
  const prevCanonical = addDaysISO(nextCanonical, -7)
  const prevMeeting = findMeeting(meetings, prevCanonical)
  if (prevMeeting) {
    const prevSchedule = getEffectiveMeetingSchedule(prevCanonical, prevMeeting)
    if (prevSchedule.dateISO >= today) return prevSchedule
  }
  return getEffectiveMeetingSchedule(nextCanonical, findMeeting(meetings, nextCanonical))
}

/** Formats effective date/time using the real Persian weekday (never hardcodes `چهارشنبه`). */
export function formatMeetingDateTime(schedule: EffectiveMeetingSchedule): string {
  return `${formatJalali(schedule.dateISO, 'full')}، ساعت ${toPersianDigits(schedule.time)} — ${schedule.location}`
}

export interface MeetingScheduleInput {
  dateISO: ISODate | null
  time: string
  location: string
}

export type MeetingScheduleErrors = Partial<Record<'dateISO' | 'time' | 'location', string>>

export function validateMeetingScheduleInput(input: MeetingScheduleInput): MeetingScheduleErrors {
  const errors: MeetingScheduleErrors = {}
  if (!input.dateISO || !isISODate(input.dateISO)) errors.dateISO = 'تاریخ معتبر انتخاب کنید.'
  if (!isValidMeetingTime(input.time)) errors.time = 'ساعت را با قالب ۲۴ ساعته (مثلاً ۰۸:۰۰) وارد کنید.'
  if (!input.location.trim()) errors.location = 'مکان جلسه را وارد کنید.'
  return errors
}

/** Patch storing only overridden values; defaults are cleared (`undefined`) so canonical stays clean. */
export function scheduleOverridePatch(
  canonicalDate: ISODate,
  input: { dateISO: ISODate; time: string; location: string },
): EntityPatch<'meetings'> {
  const trimmedTime = input.time.trim()
  const trimmedLocation = input.location.trim()
  return {
    scheduledDate: input.dateISO !== canonicalDate ? input.dateISO : undefined,
    scheduledTime: trimmedTime && trimmedTime !== DEFAULT_MEETING_TIME ? trimmedTime : undefined,
    location: trimmedLocation && trimmedLocation !== DEFAULT_MEETING_LOCATION ? trimmedLocation : undefined,
  }
}

export function resetSchedulePatch(): EntityPatch<'meetings'> {
  return {
    scheduledDate: undefined,
    scheduledTime: undefined,
    location: undefined,
  }
}

// ---------------------------------------------------------------------------
// 2. Session-to-session work window (DST-safe local days)
// ---------------------------------------------------------------------------

export interface MeetingWindow {
  /** Exclusive start day: `(startISO, endISO]`. */
  startISO: ISODate
  /** Inclusive end day. */
  endISO: ISODate
}

/** Converts an `ISODate` or full ISO timestamp to a local `YYYY-MM-DD`, or `null` if invalid. */
export function localDayOf(value: string | null | undefined): ISODate | null {
  if (!value) return null
  if (isISODate(value)) return value
  const parsed = parseISO(value)
  return parsed ? toISODate(parsed) : null
}

/**
 * Computes `(windowStartISO, windowEndISO]` without gaps or overlaps:
 * - `endISO`: current session's effective date.
 * - `startISO`: previous active meeting's effective date if one exists before `canonicalDate`,
 *   otherwise `addDaysISO(canonicalDate, -7)`.
 */
export function getMeetingWindow(
  meetings: readonly WednesdayMeeting[],
  canonicalDate: ISODate,
  effectiveDateISO: ISODate,
): MeetingWindow {
  const previous = listPastMeetings(meetings, canonicalDate)[0] ?? null
  const startISO = previous
    ? getEffectiveMeetingSchedule(previous.date, previous).dateISO
    : addDaysISO(canonicalDate, -7)
  // Guard against inverted empty windows when the prior session was rescheduled past this session.
  const safeStartISO = startISO >= effectiveDateISO ? addDaysISO(effectiveDateISO, -7) : startISO
  return { startISO: safeStartISO, endISO: effectiveDateISO }
}

/** Membership test for `(startISO, endISO]` using local calendar days. */
export function isInMeetingWindow(value: string | null | undefined, window: MeetingWindow): boolean {
  const day = localDayOf(value)
  return day !== null && day > window.startISO && day <= window.endISO
}

/** Local completion day for a done task: `completedAt`, falling back to `updatedAt` or `dueDate`. */
export function taskCompletionDay(task: Pick<WeeklyTask, 'isDone' | 'completedAt' | 'updatedAt' | 'dueDate'>): ISODate | null {
  if (!task.isDone) return null
  return localDayOf(task.completedAt) ?? localDayOf(task.updatedAt) ?? localDayOf(task.dueDate)
}

// ---------------------------------------------------------------------------
// 2b. Unified explicit Jalali date badge formatter (Steps 1, 3, 5)
// ---------------------------------------------------------------------------

export interface MeetingDateBadge {
  label: string
  tone: 'slate' | 'amber' | 'rose' | 'indigo'
}

/**
 * Unified explicit Jalali date badge used across Steps 1, 3, and 5 so the calendar date is ALWAYS visible.
 * Exact precedence:
 * - `!dateISO` → `null`
 * - `isArchived` → explicit short Jalali date only (neutral slate)
 * - `< todayISO` → `${date} · عقب‌افتاده` (rose)
 * - `=== todayISO && === effectiveMeetingDateISO` → `${date} · امروز (روز جلسه)` (indigo)
 * - `=== todayISO` → `${date} · امروز` (amber)
 * - `=== tomorrowISO && === effectiveMeetingDateISO` → `${date} · فردا (روز جلسه)` (indigo)
 * - `=== tomorrowISO` → `${date} · فردا` (amber)
 * - `=== effectiveMeetingDateISO` → `${date} · روز جلسه` (indigo)
 * - Otherwise → `${date}` (slate)
 */
export function formatMeetingDateBadge(
  dateISO: ISODate | null | undefined,
  todayISO: ISODate,
  effectiveMeetingDateISO: ISODate,
  isArchived: boolean,
): MeetingDateBadge | null {
  if (!dateISO || !isISODate(dateISO)) return null
  const shortJalali = formatJalali(dateISO, 'short')
  if (isArchived) return { label: shortJalali, tone: 'slate' }
  if (dateISO < todayISO) return { label: `${shortJalali} · عقب‌افتاده`, tone: 'rose' }
  if (dateISO === todayISO) {
    return dateISO === effectiveMeetingDateISO
      ? { label: `${shortJalali} · امروز (روز جلسه)`, tone: 'indigo' }
      : { label: `${shortJalali} · امروز`, tone: 'amber' }
  }
  const tomorrowISO = addDaysISO(todayISO, 1)
  if (dateISO === tomorrowISO) {
    return dateISO === effectiveMeetingDateISO
      ? { label: `${shortJalali} · فردا (روز جلسه)`, tone: 'indigo' }
      : { label: `${shortJalali} · فردا`, tone: 'amber' }
  }
  if (dateISO === effectiveMeetingDateISO) {
    return { label: `${shortJalali} · روز جلسه`, tone: 'indigo' }
  }
  return { label: shortJalali, tone: 'slate' }
}

// ---------------------------------------------------------------------------
// 3. Step 1 — 5-minute task review (tasks ONLY, strict 3-role isolation)
// ---------------------------------------------------------------------------

export interface MemberStep1Review {
  userId: UserId
  doneTasks: WeeklyTask[]
  openTasks: WeeklyTask[]
}

export interface Step1ReviewOptions {
  window: MeetingWindow
  isArchivedSession: boolean
  meeting: Pick<WednesdayMeeting, 'createdTaskIds'> | null
  today?: ISODate
}

/** Visible members per viewer role: PM sees all 3, everyone else sees only themselves. */
export function visibleMeetingMembers(viewer: User | null | undefined): readonly UserId[] {
  if (!viewer) return []
  return isPmMember(viewer) ? TEAM_IDS : [viewer.id]
}

export function buildStep1Review(
  data: Pick<Database, 'tasks'>,
  viewer: User | null | undefined,
  { window, isArchivedSession, meeting, today }: Step1ReviewOptions,
): MemberStep1Review[] {
  if (!viewer) return []
  const members = visibleMeetingMembers(viewer)
  const includeSite = canAccessSiteSupport(viewer)
  const sessionTaskIds = new Set(meeting?.createdTaskIds ?? [])
  const liveTasks = data.tasks.filter((task) => isActive(task) && (includeSite || task.area !== 'website'))
  const activeEndISO =
    !isArchivedSession && today && today > window.endISO ? today : window.endISO
  const doneWindow: MeetingWindow = { startISO: window.startISO, endISO: activeEndISO }

  return members.map((userId) => {
    const memberTasks = liveTasks.filter((task) => task.assigneeId === userId)
    const doneTasks = memberTasks
      .filter((task) => task.isDone && isInMeetingWindow(taskCompletionDay(task), doneWindow))
      .sort((a, b) => (taskCompletionDay(b) ?? '').localeCompare(taskCompletionDay(a) ?? ''))
    const openTasks = memberTasks
      .filter((task) => {
        if (task.isDone) return false
        if (!isArchivedSession) return true
        return sessionTaskIds.has(task.id) || isInMeetingWindow(task.dueDate, window)
      })
      .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))

    return { userId, doneTasks, openTasks }
  })
}

// ---------------------------------------------------------------------------
// 4. Step 2 — Pre-production scenarios & next-week shoot plan
// ---------------------------------------------------------------------------

export interface CreatorScenariosGroup {
  creatorId: UserId
  items: ContentItem[]
}

export interface Step2Scenarios {
  groups: CreatorScenariosGroup[]
  nextShootDate: ISODate | null
  readyScriptsCount: number
  reelsPublished: number
  reelsQuotaMin: number
  reelsQuotaMax: number
}

const REVIEW_OR_REVISION_STAGES = new Set<string>(['script_approval', 'team_review', 'needs_revision'])
const EXCLUDED_STEP2_STAGES = new Set<string>(['ready_to_upload', 'published'])

/** Compact Persian content type label for Step 2 scenario pills (`ریلز`, `استوری`, `پست`). */
export function contentKindBadgeLabel(item: ContentItem): string {
  if (item.track === 'reels') return 'ریلز'
  return hasStoryPlatform(item) ? 'استوری' : 'پست'
}

export function buildStep2Scenarios(
  data: Pick<Database, 'content' | 'shootingDays' | 'settings'>,
  viewer: User | null | undefined,
  today: ISODate,
  { window, isArchivedSession }: { window: MeetingWindow; isArchivedSession: boolean },
): Step2Scenarios {
  const members = visibleMeetingMembers(viewer)
  const month = jalaliMonthOf(today)
  const quota = month ? getReelsQuota(data.content, month, today) : { published: 0, inProgress: 0 }
  const live = data.content.filter((item) => isActive(item) && !EXCLUDED_STEP2_STAGES.has(item.stage))

  const matching = live.filter((item) => {
    const inWindow = isInMeetingWindow(item.createdAt, window)
    const awaitsReview = !isArchivedSession && REVIEW_OR_REVISION_STAGES.has(item.stage)
    return inWindow || awaitsReview
  })

  const groups: CreatorScenariosGroup[] = members.map((creatorId) => ({
    creatorId,
    items: matching
      .filter((item) => (item.createdBy ?? EMPLOYER_LIAISON) === creatorId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  }))

  return {
    groups,
    nextShootDate: getNextShootingDay(data.shootingDays)?.date ?? null,
    readyScriptsCount: getReadyToShoot(data.content).length,
    reelsPublished: quota.published,
    reelsQuotaMin: data.settings.monthlyReelsMin,
    reelsQuotaMax: data.settings.monthlyReelsMax,
  }
}

// ---------------------------------------------------------------------------
// 5. Step 3 — Companies & Sales Report (hidden & null for جهانگیری)
// ---------------------------------------------------------------------------

export interface Step3SalesReport {
  inbox: B2BLead[]
  activeFollowUps: Lead[]
  awaitingWorkshop: Lead[]
}

export function buildStep3SalesReport(
  data: Pick<Database, 'leads'>,
  viewer: User | null | undefined,
  _today: ISODate,
): Step3SalesReport | null {
  if (!hasFullSalesAccess(viewer)) return null
  const live = data.leads.filter(isActive)
  const byFollowUp = (a: Lead, b: Lead) => (a.followUpDate ?? '9999').localeCompare(b.followUpDate ?? '9999')
  return {
    inbox: live
      .filter((lead): lead is B2BLead => lead.track === 'b2b' && lead.stage === 'wednesday_review')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    activeFollowUps: live
      .filter((lead) => {
        const stage = salesStageOf(lead)
        return stage === 'call_queue' || stage === 'pricing'
      })
      .sort(byFollowUp),
    awaitingWorkshop: live
      .filter((lead) => salesStageOf(lead) === 'awaiting_workshop')
      .sort(byFollowUp),
  }
}

// ---------------------------------------------------------------------------
// 6. Step 4 — Published posts & social stats (hidden & null for داوری)
// ---------------------------------------------------------------------------

export interface Step4Social {
  publishedPosts: ContentItem[]
}

export function buildStep4Social(
  data: Pick<Database, 'content'>,
  viewer: User | null | undefined,
  window: MeetingWindow,
): Step4Social | null {
  if (!canAccessWednesdaySocial(viewer)) return null
  const publishedPosts = data.content
    .filter((item) => isActive(item) && item.stage === 'published' && isInMeetingWindow(getPublishedDay(item), window))
    .sort((a, b) => (getPublishedDay(b) ?? '').localeCompare(getPublishedDay(a) ?? ''))
  return { publishedPosts }
}

// ---------------------------------------------------------------------------
// 7. Step 5 — Site support quick check (hidden & null for داوری, zero Toman)
// ---------------------------------------------------------------------------

export interface SiteHealthAlert {
  id: string
  label: string
  tone: 'amber' | 'rose'
}

export interface Step5SiteCheck {
  openTickets: SiteTicket[]
  overdueTickets: SiteTicket[]
  awaitingClientTickets: SiteTicket[]
  healthAlerts: SiteHealthAlert[]
}

const BACKUP_WARNING_DAYS = 7

export function buildStep5SiteCheck(
  data: Pick<Database, 'websiteProjects' | 'settings'>,
  viewer: User | null | undefined,
  today: ISODate,
): Step5SiteCheck | null {
  if (!canAccessSiteSupport(viewer)) return null
  const live = liveSiteTickets(data)
  const openTickets = live.filter((ticket) => ticket.stage === 'requested' || ticket.stage === 'in_progress')
  const overdueTickets = openTickets.filter((ticket) => ticket.dueDate !== null && ticket.dueDate < today)
  const awaitingClientTickets = live.filter((ticket) => ticket.stage === 'client_review')
  const healthAlerts: SiteHealthAlert[] = []
  const health = data.settings.siteHealth
  const domain = renewalCountdown(health?.domainRenewalDate, today)
  if (domain.tone === 'overdue' || domain.tone === 'warning') {
    healthAlerts.push({
      id: 'domain',
      label: `تمدید دامنه: ${domain.label}`,
      tone: domain.tone === 'overdue' ? 'rose' : 'amber',
    })
  }
  const host = renewalCountdown(health?.hostRenewalDate, today)
  if (host.tone === 'overdue' || host.tone === 'warning') {
    healthAlerts.push({
      id: 'host',
      label: `تمدید هاست: ${host.label}`,
      tone: host.tone === 'overdue' ? 'rose' : 'amber',
    })
  }
  const backupAge = daysSinceBackup(health, today)
  if (backupAge === null) {
    healthAlerts.push({ id: 'backup-missing', label: 'تاریخ آخرین بکاپ سایت ثبت نشده است', tone: 'amber' })
  } else if (backupAge > BACKUP_WARNING_DAYS) {
    healthAlerts.push({
      id: 'backup-old',
      label: toPersianDigits(`از آخرین بکاپ سایت ${backupAge} روز گذشته است`),
      tone: 'amber',
    })
  }
  return { openTickets, overdueTickets, awaitingClientTickets, healthAlerts }
}

// ---------------------------------------------------------------------------
// 8. Step 6 — Safe 3-person group minutes builder
// ---------------------------------------------------------------------------

export interface SafeMinutesInput {
  schedule: EffectiveMeetingSchedule
  notes: string
  /** Live tasks associated with the session; `سایت`-tagged tasks are strictly filtered out inside. */
  tasks: readonly WeeklyTask[]
}

/**
 * Generates clean, copy-ready Persian minutes for the 3-person team group.
 * HARD PRIVACY FILTER:
 * - Zero Toman/financial figures or sales commission pulse lines.
 * - Zero `سایت`-tagged tasks or website-support pulse lines.
 * - Always displays the effective rescheduled weekday, time, and location.
 */
export function buildSafeWednesdayMinutes({ schedule, notes, tasks }: SafeMinutesInput): string {
  const safeTasks = tasks.filter((task) => isActive(task) && task.area !== 'website')
  const lines: string[] = [
    `صورت‌جلسه ${WEDNESDAY_MEETING_TITLE}`,
    `تاریخ: ${formatJalali(schedule.dateISO, 'full')}`,
    `ساعت: ${toPersianDigits(schedule.time)} | مکان: ${schedule.location}`,
    '',
    '۱. یادداشت و تصمیمات جلسه',
    notes.trim() || '—',
    '',
    '۲. مصوبات و کارهای جلسه',
  ]

  if (safeTasks.length === 0) {
    lines.push('   کاری ثبت نشده است.')
  } else {
    for (const memberId of TEAM_IDS) {
      const assigned = safeTasks
        .filter((task) => task.assigneeId === memberId)
        .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
      if (assigned.length === 0) continue
      lines.push(`   ${getUserName(memberId)}:`)
      for (const task of assigned) {
        const status = task.isDone ? ' (انجام شد)' : ''
        lines.push(`   - ${task.title.trim() || 'بدون عنوان'}${status} | مهلت: ${formatJalali(task.dueDate, 'long')}`)
      }
    }
  }

  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// 9. Instant Dashboard sync (`مصوبات باز جلسه`)
// ---------------------------------------------------------------------------

/**
 * Open meeting tasks NOT already shown in the Dashboard urgent-today feed.
 * - `scope === 'mine'`: tasks assigned to `user.id`.
 * - `scope === 'team'`: tasks across all visible members (excluding `سایت` tasks when `!canAccessSiteSupport(user)`).
 * Guarantees zero duplicate noise and zero `سایت` leakage to `داوری`.
 */
export function buildUpcomingMeetingTasks(
  data: Pick<Database, 'meetings' | 'tasks'>,
  user: User | null | undefined,
  _today: ISODate,
  urgentFeed: readonly UrgentItem[],
  scope: 'mine' | 'team' = 'mine',
): WeeklyTask[] {
  if (!user) return []
  const includeSite = canAccessSiteSupport(user)
  const urgentTaskIds = new Set<string>()
  for (const item of urgentFeed) {
    if (item.target.kind === 'task') urgentTaskIds.add(item.target.taskId)
  }
  const meetingTaskIds = new Set<string>()
  for (const meeting of data.meetings) {
    if (!isActive(meeting)) continue
    for (const task of resolveMeetingTasks(meeting, data.tasks)) {
      meetingTaskIds.add(task.id)
    }
  }
  return data.tasks
    .filter(
      (task) =>
        isActive(task) &&
        !task.isDone &&
        (scope === 'team' || task.assigneeId === user.id) &&
        meetingTaskIds.has(task.id) &&
        !urgentTaskIds.has(task.id) &&
        (includeSite || task.area !== 'website'),
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title, 'fa'))
}

/** Relative Jalali label helper for meeting task pills. */
export function daysUntilMeetingTask(dueDate: ISODate, today: ISODate): number {
  return diffDaysISO(today, dueDate)
}

export { SITE_SUPPORT_TITLE }
