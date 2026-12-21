import {
  Building2,
  CalendarRange,
  ChevronLeft,
  Clapperboard,
  Film,
  ListTodo,
  Users,
} from 'lucide-react'
import { useId, useMemo, useState, type CSSProperties } from 'react'
import { ContentDrawer } from '../components/ContentDrawer'
import { useStageMove } from '../components/content/useStageMove'
import { DeadlinePill } from '../components/DeadlinePill'
import { KpiCard, MeterBar } from '../components/KpiCard'
import { StatusPill, type PillTone } from '../components/StatusPill'
import { LeadDrawer } from '../components/sales/LeadDrawer'
import { useLeadMove } from '../components/sales/useLeadMove'
import { SiteSupportDrawer } from '../components/siteSupport/SiteSupportDrawer'
import { useSiteTicketActions } from '../components/siteSupport/useSiteTicketActions'
import { HeroWireframeMotif } from '../components/StudioMotifs'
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
import { findUser, TEAM } from '../constants/team'
import { useApp, useCurrentUser } from '../context/useApp'
import { usePermissions } from '../hooks/usePermissions'
import { useSpotlight } from '../hooks/useSpotlight'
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
} from '../utils/jalali'
import { getNextShootingDay, getReadyToShoot } from '../utils/shootingDay'
import { findLiveSiteTicket } from '../utils/siteSupport'
import { taskDoneNote, taskDonePatch } from '../utils/tasks'
import { findMeeting, getTargetWednesday } from '../utils/meetingSession'
import {
  buildUpcomingMeetingTasks,
  formatMeetingDateBadge,
  getEffectiveMeetingSchedule,
  resolveUpcomingMeetingSchedule,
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

  const feed = useMemo(
    () => buildUrgentFeed(data, today, { includeSales: hasSalesAccess, includeSite: canAccessSite }),
    [data, today, hasSalesAccess, canAccessSite],
  )
  const mine = urgentItemsFor(feed, currentUser.id)
  const doneToday = countDoneToday(data, currentUser.id, today)

  return (
    <div className="space-y-5">
      <WelcomeCard user={currentUser} mine={mine} />

      <section aria-label="شاخص‌های امروز" className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        <MyUrgentKpi mine={mine} doneToday={doneToday} />
        <ReelsQuotaKpi today={today} />
        <WednesdayKpi today={today} />
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start">
        <UrgentListCard feed={feed} user={currentUser} today={today} />
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <NextShootCard today={today} />
          <TeamPulseCard feed={feed} />
        </div>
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

function WelcomeCard({ user, mine }: { user: User; mine: readonly UrgentItem[] }) {
  const { navigate } = useApp()
  const spotlight = useSpotlight()
  const [hour] = useState(() => new Date().getHours())

  return (
    <section
      {...spotlight}
      className={`${CARD} hero-interactive hero-studio-wash spotlight-surface relative overflow-hidden px-5 py-3.5 animate-card-in sm:px-6 sm:py-4`}
    >
      <div
        aria-hidden
        className="build-plate-grid pointer-events-none absolute inset-0 opacity-85 [mask-image:radial-gradient(ellipse_70%_95%_at_12%_50%,black,transparent_78%)]"
      />
      <div className="relative z-[1] flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-xs font-medium text-ink-muted">
            <span aria-hidden className="size-1.5 rounded-full bg-accent" />
            نمای کلی عملیات کارگاه
          </p>
          <h2 className="mt-1 text-xl font-semibold text-ink sm:text-[22px]">
            {getGreeting(hour)}، {user.name}
          </h2>
          <p className="mt-1 max-w-[62ch] text-sm leading-6 text-ink-secondary">{buildFocusSummary(mine)}</p>
          <div className="mt-3">
            <button
              type="button"
              onClick={() => navigate('content')}
              className={`group ${buttonClass('tonal', 'sm')}`}
            >
              ورود به مرکز محتوا
              <ChevronLeft aria-hidden className="studio-chevron size-3.5" />
            </button>
          </div>
        </div>
        <HeroWireframeMotif />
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
      staggerIndex={1}
      hint={
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          {overdue > 0 && (
            <StatusPill tone="rose" isPulsing>
              {toPersianDigits(`${overdue} گذشته از ددلاین`)}
            </StatusPill>
          )}
          <span className="tabular-nums">
            {total === 0 ? 'همه موارد فوری رسیدگی شده' : toPersianDigits(`${doneToday} مورد امروز انجام شده`)}
          </span>
        </span>
      }
    >
      <a
        href={CALENDAR_WEEK_HASH}
        className="group mt-auto inline-flex min-h-8 items-center gap-1.5 rounded-full border border-edge bg-subtle px-2.5 text-xs font-medium text-ink-secondary transition-[background-color,border-color,color] duration-150 hover:border-edge-strong hover:text-ink"
      >
        <CalendarRange aria-hidden className="size-3.5" />
        برنامه این هفته
        <ChevronLeft aria-hidden className="studio-chevron size-3.5" />
      </a>
    </KpiCard>
  )
}

function ReelsQuotaKpi({ today }: { today: ISODate }) {
  const { data, openContentTab } = useApp()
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
  // Show published honestly against the target scale; cap in-progress hatch softly (<=65%) so 0 published never looks 100% done.
  const scale = Math.max(max, 1)
  const displayInProgress = published === 0 ? Math.min(inProgress, Math.floor(scale * 0.6)) : inProgress

  return (
    <KpiCard
      icon={Film}
      tone="indigo"
      label="سهمیه ریلز این ماه"
      value={toPersianDigits(published)}
      unit={toPersianDigits(`از ${min} تا ${max} منتشر شده`)}
      staggerIndex={2}
      badge={<StatusPill tone={status.tone}>{status.label}</StatusPill>}
    >
      <div className="pt-3.5">
        <div className="relative">
          <span
            aria-hidden
            className="pointer-events-none absolute -top-4 text-[10px] font-medium text-ink-muted tabular-nums"
            style={{ insetInlineStart: `${(min / Math.max(max, published + displayInProgress, 1)) * 100}%`, transform: 'translateX(50%)' }}
          >
            {toPersianDigits(`هدف: ${min}`)}
          </span>
          <MeterBar
            max={max}
            markerAt={min}
            label={toPersianDigits(
              `${published} منتشرشده و ${inProgress} در جریان، از سهمیه ${min} تا ${max}`,
            )}
            segments={[
              { value: published, className: 'bg-accent', shimmer: true },
              { value: displayInProgress, className: 'meter-infill-hatch opacity-55 border border-accent-border/60' },
            ]}
          />
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary tabular-nums">
        <div aria-hidden className="flex flex-wrap gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-accent" />
            {toPersianDigits(`منتشر ${published}`)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="meter-infill-hatch size-2 rounded-full border border-accent-border opacity-75" />
            {toPersianDigits(`در جریان ${inProgress}`)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => openContentTab('board')}
          className="group inline-flex min-h-7 items-center gap-1 text-xs font-medium text-accent-text hover:opacity-85"
        >
          بورد تولید
          <ChevronLeft aria-hidden className="studio-chevron size-3" />
        </button>
      </div>
    </KpiCard>
  )
}

function WednesdayKpi({ today }: { today: ISODate }) {
  const { data, openWednesdaysTab } = useApp()
  const schedule = resolveUpcomingMeetingSchedule(data.meetings, today)
  const waiting = data.leads.filter(
    (lead) => isActive(lead) && lead.track === 'b2b' && lead.stage === 'wednesday_review',
  ).length

  return (
    <KpiCard
      icon={Users}
      tone="amber"
      label={schedule.dateISO === today ? 'جلسه هفتگی امروز' : 'جلسه هفتگی بعدی'}
      value={formatRelativeDay(schedule.dateISO, today)}
      staggerIndex={3}
      badge={schedule.isRescheduled ? <StatusPill tone="amber">{MEETING_RESCHEDULED_BADGE}</StatusPill> : undefined}
      hint={
        <span className="tabular-nums">
          {`${formatJalali(schedule.dateISO, 'full')} · ساعت ${toPersianDigits(schedule.time)} — ${schedule.location}`}
          {waiting > 0 && (
            <span className="block text-ink-muted">
              {toPersianDigits(`${waiting} شرکت منتظر بررسی`)}
            </span>
          )}
        </span>
      }
    >
      <button
        type="button"
        onClick={() => openWednesdaysTab('meeting')}
        className="group inline-flex min-h-8 items-center gap-1.5 rounded-full border border-edge bg-subtle px-2.5 text-xs font-medium text-ink-secondary transition-[background-color,border-color,color] duration-150 hover:border-accent-border hover:bg-accent-soft hover:text-accent-text"
      >
        <Building2 aria-hidden className="size-3.5" />
        ورود به دستور جلسه
        <ChevronLeft aria-hidden className="studio-chevron size-3.5" />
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

const CATEGORY_BADGE_TONES: Record<UrgentCategory, string> = {
  content: 'border-tone-cobalt-border bg-tone-cobalt-bg text-tone-cobalt-text',
  sales: 'border-tone-emerald-border bg-tone-emerald-bg text-tone-emerald-text',
  website: 'border-tone-teal-border bg-tone-teal-bg text-tone-teal-text',
  general: 'border-edge bg-subtle text-ink-secondary',
}

/** Lightweight custom pure-SVG task icons animated strictly on parent row hover (`.group:hover .task-icon-*`). */
function AnimatedCategoryIcon({ category }: { category: UrgentCategory }) {
  if (category === 'content') {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5 overflow-visible">
        <rect x="2.2" y="6.8" width="11.6" height="6.8" rx="1.4" />
        <g className="task-icon-clap">
          <path d="M2.2 6.8 3.6 3.5l9.4-1.3-.9 3.6Z" />
          <path d="M6.2 3.1l-.8 3M9.8 2.6l-.8 3" />
        </g>
      </svg>
    )
  }
  if (category === 'sales') {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5 overflow-visible">
        <g className="task-icon-card">
          <path d="M4.2 5.4V4.1a1 1 0 0 1 1-1h5.6a1 1 0 0 1 1 1v1.3" />
        </g>
        <g className="task-icon-wallet">
          <rect x="2.2" y="5.2" width="11.6" height="8.2" rx="1.6" />
          <path d="M10.4 9.3h3.4" />
          <circle cx="11.4" cy="9.3" r="0.6" fill="currentColor" stroke="none" />
        </g>
      </svg>
    )
  }
  if (category === 'website') {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="task-icon-globe size-3.5">
        <circle cx="8" cy="8" r="5.8" />
        <ellipse cx="8" cy="8" rx="2.5" ry="5.8" />
        <path d="M2.4 8h11.2" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5">
      <rect x="2.5" y="2.5" width="11" height="11" rx="2.2" />
      <path d="M5.4 8.2 7.2 10l3.6-3.8" className="task-icon-check" />
    </svg>
  )
}

type OpenRecord = { type: 'content' | 'lead' | 'site'; id: string }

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

  if (openRecord && !isOpenRecordLive(data, openRecord, { hasSalesAccess, canAccessSite })) setOpenRecord(null)
  const close = () => setOpenRecord(null)

  return (
    <section
      aria-labelledby={titleId}
      style={{ animationDelay: `${4 * 65}ms` }}
      className={`${CARD} animate-card-in overflow-hidden lg:col-span-2`}
    >
      {controllers.stageMove.gateDialog}
      {controllers.siteActions.overlay}
      {controllers.leadMove.overlay}
      {openRecord?.type === 'content' && (
        <ContentDrawer state={{ mode: 'edit', contentId: openRecord.id }} onClose={close} />
      )}
      {openRecord?.type === 'lead' && hasSalesAccess && (
        <LeadDrawer state={{ mode: 'edit', leadId: openRecord.id }} onClose={close} />
      )}
      {openRecord?.type === 'site' && canAccessSite && <SiteSupportDrawer ticketId={openRecord.id} onClose={close} />}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge px-4 py-3.5 sm:px-5">
        <div>
          <h2 id={titleId} className="text-sm font-semibold text-ink">
            کارهای فوری و امروز
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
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
        <ul key={scope} className="divide-y divide-edge-subtle">
          {items.map((item, index) => (
            <UrgentRow
              key={item.key}
              item={item}
              today={today}
              staggerIndex={index < 6 ? index : undefined}
              controllers={controllers}
              onOpen={setOpenRecord}
            />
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
        <div className="border-t border-edge bg-subtle/60">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-ink-secondary">کارهای آینده و مصوبات</h3>
              <StatusPill tone="indigo">{toPersianDigits(upcomingTasks.length)}</StatusPill>
            </div>
            <button
              type="button"
              onClick={() => openWednesdaysTab('meeting')}
              className={`group ${buttonClass('ghost', 'sm')}`}
            >
              باز کردن جلسه
              <ChevronLeft aria-hidden className="studio-chevron size-3.5" />
            </button>
          </div>
          <ul className="divide-y divide-edge-subtle border-t border-edge-subtle">
            {upcomingTasks.map((task) => {
              const badge = formatMeetingDateBadge(task.dueDate, today, meetingDateISO, false)
              const assignee = findUser(task.assigneeId)
              return (
                <li key={`up-${task.id}`} className="studio-row-hover flex items-start gap-3 px-4 py-2.5 sm:px-5">
                  <TaskCheckbox
                    isChecked={false}
                    label={task.title}
                    isLocked={!canToggleMeetingTask(task)}
                    ownerId={task.assigneeId}
                    onToggle={() => void toggleUpcomingTask(task)}
                    className="-m-2.5 size-11"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-6 font-medium break-words text-ink">{task.title}</p>
                    {task.description && <TaskDescription text={task.description} />}
                    {badge && (
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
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

      <div className="border-t border-edge px-4 py-2.5 sm:px-5">
        <a href={CALENDAR_WEEK_HASH} className={`group ${buttonClass('ghost', 'sm')}`}>
          <CalendarRange aria-hidden className="size-3.5" />
          مشاهده کل هفته در تقویم
          <ChevronLeft aria-hidden className="studio-chevron size-3.5" />
        </a>
      </div>
    </section>
  )
}

function UrgentPills({ item, today }: { item: UrgentItem; today: ISODate }) {
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
      <StatusPill tone={URGENT_CATEGORY_TONES[item.category]} variant="ghost">
        {URGENT_CATEGORY_LABELS[item.category]}
      </StatusPill>
      {item.stage && <StatusPill tone={item.stage.tone}>{item.stage.label}</StatusPill>}
      {item.badge && <StatusPill tone={item.badge.tone}>{item.badge.label}</StatusPill>}
      <DeadlinePill date={item.dueDate} today={today} />
    </span>
  )
}

interface RowAction {
  label: string
  isPrimary: boolean
  run: () => void
}

function useRowAction(
  item: UrgentItem,
  { stageMove, siteActions, leadMove }: RowControllers,
  onOpen: (record: OpenRecord) => void,
): RowAction | null {
  const { data } = useApp()
  const { canMutate, canManageSchedule, hasSalesAccess, canTransitionLead, canAccessSite } = usePermissions()
  const { target } = item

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

function UrgentRow({
  item,
  today,
  staggerIndex,
  controllers,
  onOpen,
}: {
  item: UrgentItem
  today: ISODate
  staggerIndex?: number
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
  const rowMotion = staggerIndex !== undefined ? 'animate-card-in' : ''
  const rowStyle: CSSProperties | undefined =
    staggerIndex !== undefined ? { animationDelay: `${(2 + staggerIndex) * 65}ms` } : undefined

  if (target.kind !== 'task') {
    const open = () => {
      if (target.kind === 'content') onOpen({ type: 'content', id: target.contentId })
      else if (target.kind === 'lead') onOpen({ type: 'lead', id: target.leadId })
      else onOpen({ type: 'site', id: target.ticketId })
    }
    return (
      <li style={rowStyle} className={`studio-row-hover group ${rowMotion} flex items-start gap-2 px-4 py-3 sm:px-5`}>
        <button type="button" onClick={open} className="flex min-w-0 flex-1 items-start gap-3 text-start">
          <span
            className={`studio-keycap mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border ${CATEGORY_BADGE_TONES[item.category]}`}
          >
            <AnimatedCategoryIcon category={item.category} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm leading-6 font-medium break-words text-ink">{item.title}</span>
            <UrgentPills item={item} today={today} />
          </span>
        </button>
        <span className="flex shrink-0 items-center gap-2 self-center">
          {action ? (
            <button
              type="button"
              onClick={action.run}
              aria-label={`${action.label}: ${item.title}`}
              className={`${buttonClass(action.isPrimary ? 'tonal' : 'secondary', 'sm')} min-w-[112px] justify-center`}
            >
              {action.label}
            </button>
          ) : (
            <ChevronLeft aria-hidden className="size-4 text-ink-muted" />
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
    <li style={rowStyle} className={`studio-row-hover group ${rowMotion} flex items-start gap-2 px-4 py-3 sm:px-5`}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="studio-keycap relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-edge bg-subtle text-ink-secondary">
          <AnimatedCategoryIcon category="general" />
          <TaskCheckbox
            isChecked={false}
            label={item.title}
            isLocked={isLocked}
            ownerId={item.assigneeId}
            onToggle={toggle}
            className="absolute -inset-2 size-11 opacity-0 focus-within:opacity-100"
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-6 font-medium break-words text-ink">{item.title}</p>
          {item.description && <TaskDescription text={item.description} isCompact />}
          <UrgentPills item={item} today={today} />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 self-center">{emblem}</div>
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
    <section
      aria-labelledby={titleId}
      style={{ animationDelay: `${5 * 65}ms` }}
      className="studio-kpi-card animate-card-in"
    >
      <div className="flex items-start gap-3 px-4 pt-4 pb-3.5 sm:px-5">
        <span className="studio-keycap flex size-8.5 shrink-0 items-center justify-center rounded-lg border border-tone-cobalt-border bg-tone-cobalt-bg text-tone-cobalt-text">
          <Clapperboard aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-xs font-medium text-ink-muted">
            آفیش بعدی کارگاه
          </h2>
          {day?.date ? (
            <>
              <p className="mt-1 text-base font-semibold text-ink tabular-nums">{formatJalali(day.date, 'full')}</p>
              {day.title.trim() && <p className="mt-0.5 truncate text-xs text-ink-secondary">{day.title}</p>}
            </>
          ) : (
            <p className="mt-1 text-sm text-ink-muted">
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-edge-subtle px-4 py-3.5 sm:px-5">
        <p className="text-xs text-ink-secondary tabular-nums">
          <span className="text-sm font-semibold text-ink">{toPersianDigits(ready.length)}</span>
          {` سناریو در «${REELS_STAGE_LABELS.ready_to_shoot}»`}
          {ready.length > 0 && (
            <span className="text-ink-muted">{toPersianDigits(` · ${recorded} ضبط شده`)}</span>
          )}
        </p>
        <button
          type="button"
          onClick={() => openContentTab('shooting')}
          className={`group ${buttonClass('secondary', 'sm')}`}
        >
          باز کردن چک‌لیست آفیش
          <ChevronLeft aria-hidden className="studio-chevron size-3.5" />
        </button>
      </div>
    </section>
  )
}

/** Strictly role-safe team pulse computed solely from the already-filtered `feed` prop on Dashboard. */
function TeamPulseCard({ feed }: { feed: readonly UrgentItem[] }) {
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      style={{ animationDelay: `${6 * 65}ms` }}
      className={`${CARD} animate-card-in overflow-hidden`}
    >
      <header className="flex items-center justify-between gap-2 border-b border-edge-subtle px-4 py-3 sm:px-5">
        <h2 id={titleId} className="text-xs font-semibold text-ink-secondary">
          نبض امروز تیم
        </h2>
        <span className="text-[11px] text-ink-muted tabular-nums">
          {toPersianDigits(`${feed.length} مورد باز`)}
        </span>
      </header>
      <ul className="divide-y divide-edge-subtle">
        {TEAM.map((member) => {
          const memberItems = urgentItemsFor(feed, member.id)
          const { total, overdue } = summarizeUrgent(memberItems)
          return (
            <li key={member.id} className="flex items-center gap-2.5 px-4 py-2.5 sm:px-5">
              <UserAvatar user={member} size="sm" isDecorative />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                {member.name}
              </span>
              <span className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums">
                {overdue > 0 && (
                  <StatusPill tone="rose">{toPersianDigits(`${overdue} معوقه`)}</StatusPill>
                )}
                <span className="rounded-full border border-edge bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                  {toPersianDigits(`${total} باز`)}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
