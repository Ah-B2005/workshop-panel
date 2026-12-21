import {
  Building2,
  CalendarRange,
  ChevronLeft,
  Clapperboard,
  Film,
  Globe,
  ListTodo,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { ContentDrawer } from '../components/ContentDrawer'
import { useStageMove } from '../components/content/useStageMove'
import { DeadlinePill } from '../components/DeadlinePill'
import { KpiCard, MeterBar } from '../components/KpiCard'
import { StatusPill, type PillTone } from '../components/StatusPill'
import { LeadDrawer } from '../components/sales/LeadDrawer'
import { useLeadMove } from '../components/sales/useLeadMove'
import { SiteSupportDrawer } from '../components/siteSupport/SiteSupportDrawer'
import { useSiteTicketActions } from '../components/siteSupport/useSiteTicketActions'
import { TaskCheckbox } from '../components/TaskCheckbox'
import { TaskDescription } from '../components/TaskDescription'
import { buttonClass, CARD, EmptyState, SegmentedControl } from '../components/ui'
import { UserAvatar } from '../components/UserAvatar'
import {
  MEETING_RESCHEDULED_BADGE,
  REELS_STAGE_LABELS,
  SALES_RELAY_ACTION_LABELS,
} from '../constants/labels'
import { CALENDAR_WEEK_HASH } from '../constants/navigation'
import { findUser } from '../constants/team'
import { useApp, useCurrentUser } from '../context/useApp'
import { usePermissions } from '../hooks/usePermissions'
import { useToast } from '../hooks/useToast'
import { useToday } from '../hooks/useToday'
import type { Database, ISODate, User } from '../types'
import { getDashboardContentAction, getReelsQuota } from '../utils/contentWorkflow'
import { isActive } from '../utils/entities'
import { salesStageOf } from '../utils/salesWorkflow'
import { toPersianDigits } from '../utils/format'
import {
  diffDaysISO,
  formatJalali,
  formatRelativeDay,
  jalaliMonthOf,
  nextWeekdayISO,
  WEDNESDAY_INDEX,
} from '../utils/jalali'
import { getNextShootingDay, getReadyToShoot } from '../utils/shootingDay'
import { findLiveSiteTicket } from '../utils/siteSupport'
import { taskDoneNote, taskDonePatch } from '../utils/tasks'
import { findMeeting, getTargetWednesday } from '../utils/meetingSession'
import {
  buildUpcomingMeetingTasks,
  formatMeetingDateBadge,
  getEffectiveMeetingSchedule,
} from '../utils/wednesdayMeeting'
import {
  buildUrgentFeed,
  countDoneToday,
  summarizeUrgent,
  URGENT_CATEGORY_LABELS,
  URGENT_CATEGORY_TONES,
  urgentItemsFor,
  type UrgentCategory,
  type UrgentItem,
} from '../utils/urgentFeed'

/**
 * داشبورد امروز: the same screen for every member, filled with their own figures. The banner, the first KPI
 * and `کارهای من` all read one selector (`buildUrgentFeed`), so their counts always match.
 */
export function DashboardPage() {
  const { data } = useApp()
  const currentUser = useCurrentUser()
  const today = useToday()
  const { hasSalesAccess, canAccessSite } = usePermissions()

  // Without full sales access no lead is the member's to follow up, so none is listed (not even the team's).
  // The tickets of پشتیبانی سایت are listed only for the members who see that module.
  const feed = useMemo(
    () => buildUrgentFeed(data, today, { includeSales: hasSalesAccess, includeSite: canAccessSite }),
    [data, today, hasSalesAccess, canAccessSite],
  )
  const mine = urgentItemsFor(feed, currentUser.id)
  const doneToday = countDoneToday(data, currentUser.id, today)

  return (
    <div className="space-y-5">
      <WelcomeCard user={currentUser} mine={mine} today={today} />

      <section aria-label="شاخص‌های امروز" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <MyUrgentKpi mine={mine} doneToday={doneToday} />
        <ReelsQuotaKpi today={today} />
        <WednesdayKpi today={today} />
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start">
        <UrgentListCard feed={feed} user={currentUser} today={today} />
        <NextShootCard today={today} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Welcome
// ---------------------------------------------------------------------------

function getGreeting(hour: number): string {
  if (hour < 5) return 'شب بخیر'
  if (hour < 12) return 'صبح بخیر'
  if (hour < 17) return 'ظهر بخیر'
  if (hour < 20) return 'عصر بخیر'
  return 'شب بخیر'
}

/** `الف، ب و پ` */
function joinPersianList(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join('، ')} و ${parts[parts.length - 1]}`
}

function buildFocusSummary(mine: readonly UrgentItem[]): string {
  const { total, overdue, awaiting, dueToday } = summarizeUrgent(mine)
  if (total === 0) {
    return 'کار فوری یا امروزی به نام شما نیست؛ با خیال راحت سراغ برنامه‌های هفته بروید.'
  }
  const parts = [`${total} کار فوری و امروز`]
  if (overdue) parts.push(`${overdue} مورد گذشته از ددلاین`)
  if (awaiting) parts.push(`${awaiting} کارت در انتظار تایید یا اصلاح`)
  if (dueToday) parts.push(`${dueToday} مورد برای امروز`)
  return toPersianDigits(`تمرکز شما: ${joinPersianList(parts)}.`)
}

function WelcomeCard({ user, mine, today }: { user: User; mine: readonly UrgentItem[]; today: ISODate }) {
  const { navigate } = useApp()
  // The clock is read once, when the dashboard opens (every visit remounts it): rendering stays pure.
  const [hour] = useState(() => new Date().getHours())

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 text-white sm:p-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm text-slate-400">
            <span aria-hidden className="size-1.5 rounded-full bg-amber-400" />
            {formatJalali(today, 'full')}
          </p>
          <h2 className="mt-2 text-xl font-bold sm:text-2xl">
            {getGreeting(hour)}، {user.name}
          </h2>
          <p className="mt-2 text-sm leading-7 text-slate-300">{buildFocusSummary(mine)}</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('content')}
          className={`${buttonClass('onDark')} shrink-0 self-start md:self-auto`}
        >
          ورود به مرکز محتوا
          <ChevronLeft aria-hidden className="size-4" />
        </button>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// KPI row
// ---------------------------------------------------------------------------

/** Always equal to the `کارهای من` list below: both are `mine`. */
function MyUrgentKpi({ mine, doneToday }: { mine: readonly UrgentItem[]; doneToday: number }) {
  const { total, overdue } = summarizeUrgent(mine)

  return (
    <KpiCard
      icon={ListTodo}
      tone="sky"
      label="کارهای فوری من"
      value={toPersianDigits(total)}
      unit="مورد باز"
      badge={
        overdue > 0 && (
          <StatusPill tone="rose">{toPersianDigits(`${overdue} گذشته از ددلاین`)}</StatusPill>
        )
      }
      hint={total === 0 ? 'همه موارد فوری رسیدگی شده' : toPersianDigits(`${doneToday} مورد امروز انجام شده`)}
    />
  )
}

function ReelsQuotaKpi({ today }: { today: ISODate }) {
  const { data } = useApp()
  const month = jalaliMonthOf(today)
  if (!month) return null

  const { published, inProgress } = getReelsQuota(data.content, month, today)
  const { monthlyReelsMin: min, monthlyReelsMax: max } = data.settings
  const status =
    published >= min
      ? { tone: 'emerald' as const, label: 'حداقل سهمیه کامل شد' }
      : published + inProgress >= min
        ? { tone: 'sky' as const, label: 'در مسیر سهمیه' }
        : { tone: 'amber' as const, label: 'کمتر از حداقل' }

  return (
    <KpiCard
      icon={Film}
      tone="indigo"
      label="سهمیه ریلز این ماه"
      value={toPersianDigits(published)}
      unit={toPersianDigits(`از ${min} تا ${max} منتشر شده`)}
      badge={<StatusPill tone={status.tone}>{status.label}</StatusPill>}
    >
      <MeterBar
        max={max}
        markerAt={min}
        label={toPersianDigits(
          `${published} منتشرشده و ${inProgress} در جریان، از سهمیه ${min} تا ${max}`,
        )}
        segments={[
          { value: published, className: 'bg-indigo-600' },
          { value: inProgress, className: 'bg-indigo-300' },
        ]}
      />
      <div aria-hidden className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-indigo-600" />
          {toPersianDigits(`منتشر شده ${published}`)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-indigo-300" />
          {toPersianDigits(`در جریان ${inProgress}`)}
        </span>
      </div>
    </KpiCard>
  )
}

function WednesdayKpi({ today }: { today: ISODate }) {
  const { data, openSalesTab } = useApp()
  const canonical = nextWeekdayISO(today, WEDNESDAY_INDEX)
  const meeting = findMeeting(data.meetings, getTargetWednesday(today))
  const schedule = getEffectiveMeetingSchedule(canonical, meeting)
  const waiting = data.leads.filter(
    (lead) => isActive(lead) && lead.track === 'b2b' && lead.stage === 'wednesday_review',
  ).length

  return (
    <KpiCard
      icon={Users}
      tone="amber"
      label={schedule.dateISO === today ? 'جلسه هفتگی امروز' : 'جلسه هفتگی بعدی'}
      value={formatRelativeDay(schedule.dateISO, today)}
      badge={schedule.isRescheduled ? <StatusPill tone="amber">{MEETING_RESCHEDULED_BADGE}</StatusPill> : undefined}
      hint={`${formatJalali(schedule.dateISO, 'full')} · ساعت ${toPersianDigits(schedule.time)} — ${schedule.location}`}
    >
      {/* Opens صندوق شرکت‌ها, where these companies wait for the meeting. */}
      <button
        type="button"
        onClick={() => openSalesTab('inbox')}
        className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium ring-1 ring-inset transition-colors ${
          waiting > 0
            ? 'bg-amber-50 text-amber-800 ring-amber-200 hover:bg-amber-100'
            : 'bg-slate-50 text-slate-600 ring-slate-200 hover:bg-slate-100'
        }`}
      >
        <Building2 aria-hidden className="size-3" />
        {toPersianDigits(`شرکت‌های منتظر بررسی: ${waiting}`)}
        <ChevronLeft aria-hidden className="size-3" />
      </button>
    </KpiCard>
  )
}

// ---------------------------------------------------------------------------
// کارهای فوری و امروز
// ---------------------------------------------------------------------------

type FeedScope = 'mine' | 'team'

type StageMoveController = ReturnType<typeof useStageMove>
type SiteActionsController = ReturnType<typeof useSiteTicketActions>
type LeadMoveController = ReturnType<typeof useLeadMove>

const CATEGORY_ICONS: Record<UrgentCategory, LucideIcon> = {
  content: Clapperboard,
  sales: Wallet,
  website: Globe,
  general: ListTodo,
}

/** A record opened over the dashboard, looked up live on every render. */
type OpenRecord = { type: 'content' | 'lead' | 'site'; id: string }

/** The controllers of the rows: content (`useStageMove`), sales (`useLeadMove`), and site (`useSiteTicketActions`). */
interface RowControllers {
  stageMove: StageMoveController
  siteActions: SiteActionsController
  leadMove: LeadMoveController
}

function isOpenRecordLive(
  data: Database,
  record: OpenRecord,
  access: { hasSalesAccess: boolean; canAccessSite: boolean },
): boolean {
  if (record.type === 'content') return data.content.some((item) => item.id === record.id && isActive(item))
  if (record.type === 'site') return access.canAccessSite && findLiveSiteTicket(data, record.id) !== null
  return access.hasSalesAccess && data.leads.some((lead) => lead.id === record.id && isActive(lead))
}

function UrgentListCard({ feed, user, today }: { feed: readonly UrgentItem[]; user: User; today: ISODate }) {
  const { data, update, openWednesdaysTab } = useApp()
  const { hasSalesAccess, canAccessSite, canToggleMeetingTask, ensureCanToggleMeetingTask } = usePermissions()
  const toast = useToast()
  const titleId = useId()
  const [scope, setScope] = useState<FeedScope>('mine')
  const [openRecord, setOpenRecord] = useState<OpenRecord | null>(null)
  // One controller per kind of row: its gate, one write and its undo.
  const controllers: RowControllers = {
    stageMove: useStageMove(),
    siteActions: useSiteTicketActions(),
    leadMove: useLeadMove(),
  }
  const items = scope === 'mine' ? urgentItemsFor(feed, user.id) : feed
  const { total, overdue } = summarizeUrgent(items)
  const meetingDateISO = getEffectiveMeetingSchedule(
    getTargetWednesday(today),
    findMeeting(data.meetings, getTargetWednesday(today)),
  ).dateISO
  const upcomingTasks = buildUpcomingMeetingTasks(data, user, today, feed, scope)

  const toggleUpcomingTask = async (task: import('../types').WeeklyTask) => {
    const live = data.tasks.find((candidate) => candidate.id === task.id) ?? task
    if (!ensureCanToggleMeetingTask(live)) return
    try {
      await update('tasks', live.id, taskDonePatch(live), taskDoneNote(live))
      toast.success(`«${live.title}» انجام شد.`, {
        label: 'بازگردانی',
        onClick: async () => {
          const latest = data.tasks.find((candidate) => candidate.id === live.id) ?? live
          if (!ensureCanToggleMeetingTask(latest)) return
          try {
            await update(
              'tasks',
              live.id,
              { isDone: false, completedAt: null },
              taskDoneNote({ ...live, isDone: true }),
            )
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
    }
  }

  // Deleted meanwhile (another tab, an undo) or no longer the member's to see: the drawer closes for good, so
  // a later restore never pops it open again. Reset while rendering, never in an effect.
  if (openRecord && !isOpenRecordLive(data, openRecord, { hasSalesAccess, canAccessSite })) setOpenRecord(null)
  const close = () => setOpenRecord(null)

  return (
    <section aria-labelledby={titleId} className={`${CARD} lg:col-span-2`}>
      {controllers.stageMove.gateDialog}
      {controllers.siteActions.overlay}
      {controllers.leadMove.overlay}
      {openRecord?.type === 'content' && (
        <ContentDrawer state={{ mode: 'edit', contentId: openRecord.id }} onClose={close} />
      )}
      {/* Checked here and again inside: the lead drawer never renders without full sales access. */}
      {openRecord?.type === 'lead' && hasSalesAccess && (
        <LeadDrawer state={{ mode: 'edit', leadId: openRecord.id }} onClose={close} />
      )}
      {/* The same for پشتیبانی سایت: never drawn for a member who does not see the module. */}
      {openRecord?.type === 'site' && canAccessSite && <SiteSupportDrawer ticketId={openRecord.id} onClose={close} />}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 id={titleId} className="text-sm font-semibold text-slate-900">
            کارهای فوری و امروز
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {toPersianDigits(`${total} مورد باز${overdue ? `، ${overdue} مورد گذشته از ددلاین` : ''}`)}
          </p>
        </div>
        <SegmentedControl
          label="نمایش کارها"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'mine', label: 'کارهای من' },
            { value: 'team', label: 'همه تیم' },
          ]}
        />
      </div>

      {items.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => (
            <UrgentRow key={item.key} item={item} today={today} controllers={controllers} onOpen={setOpenRecord} />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={ListTodo}
          title={scope === 'mine' ? 'کار فوری یا امروزی به نام شما نیست' : 'کار فوری یا امروزی برای تیم نیست'}
          description="کارهای گذشته از ددلاین، کارهای امروز و کارت‌های منتظر تایید یا اصلاح از همه بخش‌ها اینجا جمع می‌شوند."
        />
      )}

      {upcomingTasks.length > 0 && (
        <div className="border-t border-slate-200 bg-slate-50/40">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-slate-800">کارهای آینده و مصوبات</h3>
              <StatusPill tone="indigo">{toPersianDigits(upcomingTasks.length)}</StatusPill>
            </div>
            <button
              type="button"
              onClick={() => openWednesdaysTab('meeting')}
              className={buttonClass('ghost', 'sm')}
            >
              باز کردن جلسه
              <ChevronLeft aria-hidden className="size-3.5" />
            </button>
          </div>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {upcomingTasks.map((task) => {
              const badge = formatMeetingDateBadge(task.dueDate, today, meetingDateISO, false)
              const assignee = findUser(task.assigneeId)
              return (
                <li key={`up-${task.id}`} className="flex items-start gap-3 px-4 py-2.5">
                  <TaskCheckbox
                    isChecked={false}
                    label={task.title}
                    isLocked={!canToggleMeetingTask(task)}
                    ownerId={task.assigneeId}
                    onToggle={() => void toggleUpcomingTask(task)}
                    className="-m-2.5 size-11"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-6 font-medium break-words text-slate-900">{task.title}</p>
                    {task.description && <TaskDescription text={task.description} />}
                    {badge && (
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
                      </span>
                    )}
                  </div>
                  {scope === 'team' && assignee && (
                    <div className="flex shrink-0 items-center gap-1.5 pt-1">
                      <UserAvatar user={assignee} size="sm" />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="border-t border-slate-100 px-4 py-2.5">
        <a href={CALENDAR_WEEK_HASH} className={buttonClass('ghost', 'sm')}>
          <CalendarRange aria-hidden className="size-3.5" />
          مشاهده کل هفته در تقویم
          <ChevronLeft aria-hidden className="size-3.5" />
        </a>
      </div>
    </section>
  )
}

function UrgentPills({ item, today }: { item: UrgentItem; today: ISODate }) {
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
      <StatusPill tone={URGENT_CATEGORY_TONES[item.category]}>{URGENT_CATEGORY_LABELS[item.category]}</StatusPill>
      {item.stage && <StatusPill tone={item.stage.tone}>{item.stage.label}</StatusPill>}
      {item.badge && <StatusPill tone={item.badge.tone}>{item.badge.label}</StatusPill>}
      <DeadlinePill date={item.dueDate} today={today} />
    </span>
  )
}

/** What a row's button does: open the record over the dashboard, or start its next step through its gate. */
interface RowAction {
  label: string
  isPrimary: boolean
  run: () => void
}

/**
 * The stage-aware button of a content or sales row. Someone else's record (on `همه تیم`) only opens, read-only,
 * as `مشاهده`; a step the member may not take never shows.
 */
function useRowAction(
  item: UrgentItem,
  { stageMove, siteActions, leadMove }: RowControllers,
  onOpen: (record: OpenRecord) => void,
): RowAction | null {
  const { data } = useApp()
  const { canMutate, canManageSchedule, hasSalesAccess, canTransitionLead, canAccessSite } = usePermissions()
  const { target } = item

  // پشتیبانی سایت: `شروع انجام` (stage 1), `تحویل کار` through the delivery gate (stage 2), `بررسی و تایید` in
  // the drawer (stage 3, the project manager); `مشاهده` for anything the member may not take.
  if (target.kind === 'website') {
    const ticket = canAccessSite ? findLiveSiteTicket(data, target.ticketId) : null
    if (!ticket) return null
    const open = () => onOpen({ type: 'site', id: ticket.id })
    const primary = siteActions.primaryAction(ticket)
    if (!primary) return { label: VIEW_LABEL, isPrimary: false, run: open }
    return { label: primary.label, isPrimary: true, run: primary.kind === 'run' ? primary.run : open }
  }

  if (target.kind === 'content') {
    const content = data.content.find((candidate) => candidate.id === target.contentId)
    if (!content) return null
    const open = () => onOpen({ type: 'content', id: content.id })
    const action = getDashboardContentAction(content)
    const mayAct = action?.kind === 'release' ? canManageSchedule : canMutate(content.assigneeId)
    if (!action || !mayAct) return { label: VIEW_LABEL, isPrimary: false, run: open }
    if (action.kind === 'review') return { label: action.label, isPrimary: true, run: open }
    if (action.kind === 'release') return { label: action.label, isPrimary: true, run: () => stageMove.release(content) }
    return { label: action.label, isPrimary: true, run: () => stageMove.move(content, action.target) }
  }

  if (target.kind === 'lead') {
    const lead = data.leads.find((candidate) => candidate.id === target.leadId)
    if (!lead || !hasSalesAccess) return null
    const open = () => onOpen({ type: 'lead', id: lead.id })
    const stage = salesStageOf(lead)
    if (stage === 'call_queue' && canTransitionLead(lead, 'awaiting_workshop')) {
      return {
        label: SALES_RELAY_ACTION_LABELS.toWorkshop,
        isPrimary: true,
        run: () => leadMove.requestMove(lead, 'awaiting_workshop'),
      }
    }
    if (stage === 'awaiting_workshop' && canTransitionLead(lead, 'pricing')) {
      return {
        label: SALES_RELAY_ACTION_LABELS.submitQuote,
        isPrimary: true,
        run: () => leadMove.requestMove(lead, 'pricing'),
      }
    }
    if (stage === 'pricing' && canTransitionLead(lead, 'won')) {
      return {
        label: SALES_RELAY_ACTION_LABELS.confirmOrder,
        isPrimary: true,
        run: () => leadMove.requestMove(lead, 'won'),
      }
    }
    return { label: VIEW_LABEL, isPrimary: false, run: open }
  }
  return null
}

const VIEW_LABEL = 'مشاهده'

/**
 * One urgent item. Content and sales rows open the record right here (its drawer over the dashboard) and carry
 * their stage's next step as a button, site tickets too; Phase 0 rows open their tab; a general task is ticked
 * off right here (unless it is someone else's) and leaves the list, with an undo in its toast.
 * The member's emblem sits at the end of every row; the name shows on hover.
 */
function UrgentRow({
  item,
  today,
  controllers,
  onOpen,
}: {
  item: UrgentItem
  today: ISODate
  controllers: RowControllers
  onOpen: (record: OpenRecord) => void
}) {
  const { data, update } = useApp()
  const { canMutate, ensureCanMutate } = usePermissions()
  const toast = useToast()
  const action = useRowAction(item, controllers, onOpen)
  const assignee = findUser(item.assigneeId)
  const { target } = item
  const emblem = assignee && <UserAvatar user={assignee} size="sm" />

  if (target.kind !== 'task') {
    const Icon = CATEGORY_ICONS[item.category]
    const open = () => {
      if (target.kind === 'content') onOpen({ type: 'content', id: target.contentId })
      else if (target.kind === 'lead') onOpen({ type: 'lead', id: target.leadId })
      else onOpen({ type: 'site', id: target.ticketId })
    }
    return (
      <li className="flex items-start gap-2 px-4 py-3 transition-colors hover:bg-slate-50">
        <button type="button" onClick={open} className="flex min-w-0 flex-1 items-start gap-3 text-start">
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500">
            <Icon aria-hidden className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm leading-6 font-medium break-words text-slate-900">{item.title}</span>
            <UrgentPills item={item} today={today} />
          </span>
        </button>
        <span className="flex shrink-0 items-center gap-2 self-center">
          {action ? (
            <button
              type="button"
              onClick={action.run}
              aria-label={`${action.label}: ${item.title}`}
              className={buttonClass(action.isPrimary ? 'primary' : 'secondary', 'sm')}
            >
              {action.label}
            </button>
          ) : (
            <ChevronLeft aria-hidden className="size-4 text-slate-300" />
          )}
          {emblem}
        </span>
      </li>
    )
  }

  const isLocked = !canMutate(item.assigneeId)

  const toggle = async () => {
    const task = data.tasks.find((candidate) => candidate.id === target.taskId && isActive(candidate))
    if (!task || task.isDone || !ensureCanMutate(task.assigneeId)) return
    try {
      await update('tasks', task.id, taskDonePatch(task), taskDoneNote(task))
      toast.success(`«${task.title}» انجام شد.`, {
        label: 'بازگردانی',
        onClick: async () => {
          // Checked again when pressed: only a member who could tick it off may take it back.
          if (!ensureCanMutate(task.assigneeId)) return
          try {
            await update('tasks', task.id, { isDone: false, completedAt: null }, taskDoneNote({ ...task, isDone: true }))
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
    }
  }

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <TaskCheckbox
        isChecked={false}
        label={item.title}
        isLocked={isLocked}
        ownerId={item.assigneeId}
        onToggle={toggle}
        className="-m-2.5 size-11"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-6 font-medium break-words text-slate-900">{item.title}</p>
        {item.description && <TaskDescription text={item.description} />}
        <UrgentPills item={item} today={today} />
      </div>
      <div className="flex shrink-0 items-center gap-2">{emblem}</div>
    </li>
  )
}

// ---------------------------------------------------------------------------
// Next shooting day
// ---------------------------------------------------------------------------

function countdownTone(days: number): PillTone {
  if (days < 0) return 'rose'
  if (days <= 1) return 'amber'
  return 'sky'
}

function NextShootCard({ today }: { today: ISODate }) {
  const { data, openContentTab } = useApp()
  const titleId = useId()
  const day = getNextShootingDay(data.shootingDays)
  const ready = getReadyToShoot(data.content)
  const recorded = ready.filter((item) => item.shotRecorded).length

  return (
    <section aria-labelledby={titleId} className={CARD}>
      <div className="flex items-start gap-3 px-4 pt-4 pb-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 ring-inset">
          <Clapperboard aria-hidden className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-sm font-semibold text-slate-900">
            آفیش بعدی کارگاه
          </h2>
          {day?.date ? (
            <>
              <p className="mt-1 text-base font-bold text-slate-900">{formatJalali(day.date, 'full')}</p>
              {day.title.trim() && <p className="mt-0.5 truncate text-xs text-slate-500">{day.title}</p>}
            </>
          ) : (
            <p className="mt-1 text-sm text-slate-500">
              {day ? 'تاریخ آفیش ثبت نشده است.' : 'روز آفیش بعدی هنوز ثبت نشده است.'}
            </p>
          )}
        </div>
        {day?.date && (
          <StatusPill tone={countdownTone(diffDaysISO(today, day.date))}>
            {formatRelativeDay(day.date, today)}
          </StatusPill>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
        <p className="text-sm text-slate-600">
          <span className="font-semibold text-slate-900 tabular-nums">{toPersianDigits(ready.length)}</span>
          {` سناریو در «${REELS_STAGE_LABELS.ready_to_shoot}»`}
          {ready.length > 0 && (
            <span className="text-xs text-slate-500">{toPersianDigits(` · ${recorded} ضبط شده`)}</span>
          )}
        </p>
        <button
          type="button"
          onClick={() => openContentTab('shooting')}
          className={buttonClass('secondary', 'sm')}
        >
          باز کردن چک‌لیست آفیش
          <ChevronLeft aria-hidden className="size-3.5" />
        </button>
      </div>
    </section>
  )
}
