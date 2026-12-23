import {
  AlertTriangle,
  BarChart3,
  Building2,
  Check,
  Clapperboard,
  ExternalLink,
  Factory,
  Hourglass,
  Inbox,
  LifeBuoy,
  Users,
  X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import {
  APPROVE_COMPANY_LABEL,
  AWAITING_DECISION_LABEL,
  LOST_ARCHIVE_LABEL,
  PENDING_COMPANIES_TITLE,
  PLATFORM_LABELS,
  SITE_SUPPORT_TITLE,
  SITE_TICKET_PRIORITY_LABELS,
} from '../../constants/labels'
import { findUser, getUserName } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { B2BLead, ISODate, Lead, WednesdayMeeting, WeeklyTask } from '../../types'
import { getPublishLinks, getPublishedDay, getStageLabel, getStageTone } from '../../utils/contentWorkflow'
import { getLeadName } from '../../utils/finance'
import { toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { salesStageLabel } from '../../utils/salesWorkflow'
import { siteReviewPill } from '../../utils/siteSupport'
import { taskDoneNote, taskDonePatch } from '../../utils/tasks'
import { EXTERNAL_LINK_PROPS, isSafeHttpUrl, normalizeExternalUrl } from '../../utils/url'
import {
  contentKindBadgeLabel,
  formatMeetingDateBadge,
  taskCompletionDay,
  type MemberStep1Review,
  type Step2Scenarios,
  type Step3SalesReport,
  type Step4Social,
  type Step5SiteCheck,
} from '../../utils/wednesdayMeeting'
import { DialogHeader, Modal } from '../Dialog'
import { LostReasonModal } from '../sales/LostReasonModal'
import { ApproveCompanyModal } from '../sales/SalesRelayModals'
import { StatusPill } from '../StatusPill'
import { TaskCheckbox } from '../TaskCheckbox'
import { AccordionSection, buttonClass, EmptyState } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { useCompanyTriage } from './useCompanyTriage'
import type { ChangeSession } from './useMeetingSession'

function StepSectionCard({
  stepNumber,
  icon: Icon,
  title,
  duration,
  aside,
  defaultOpen = true,
  children,
}: {
  stepNumber: number
  icon: typeof Users
  title: string
  duration?: string
  aside?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  return (
    <AccordionSection
      ariaLabel={title}
      isOpen={isOpen}
      onToggle={() => setIsOpen((current) => !current)}
      className="shadow-card"
      headerClassName="px-4"
      bodyClassName="p-0"
      leading={
        <>
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-tone-cobalt-text ring-1 ring-accent-border ring-inset tabular-nums">
            {toPersianDigits(stepNumber)}
          </span>
          <Icon aria-hidden className="size-4 shrink-0 text-accent-text" />
        </>
      }
      title={title}
      summary={
        <>
          {aside}
          {duration && (
            <span className="hidden rounded-md border border-edge bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary tabular-nums sm:inline-block">
              {toPersianDigits(duration)}
            </span>
          )}
        </>
      }
    >
      {children}
    </AccordionSection>
  )
}

function MeetingDatePill({
  dateISO,
  today,
  meetingDateISO,
  isArchived,
}: {
  dateISO: ISODate | null | undefined
  today: ISODate
  meetingDateISO: ISODate
  isArchived: boolean
}) {
  const badge = formatMeetingDateBadge(dateISO, today, meetingDateISO, isArchived)
  if (!badge) return null
  const label = badge.label.replace(' (روز جلسه)', '')
  return <StatusPill tone={badge.tone}>{label}</StatusPill>
}

// ---------------------------------------------------------------------------
// Step 1: 5-minute task review (tasks ONLY, clean done vs open)
// ---------------------------------------------------------------------------

export function Step1ReviewSection({
  reviews,
  isArchivedSession,
  today,
  meetingDateISO,
  defaultOpen = true,
}: {
  reviews: readonly MemberStep1Review[]
  isArchivedSession: boolean
  today: ISODate
  meetingDateISO: ISODate
  defaultOpen?: boolean
}) {
  const { data, update } = useApp()
  const { canToggleMeetingTask, ensureCanToggleMeetingTask } = usePermissions()
  const toast = useToast()

  const toggleTask = async (task: WeeklyTask) => {
    const live = data.tasks.find((candidate) => candidate.id === task.id) ?? task
    if (!ensureCanToggleMeetingTask(live)) return
    try {
      await update('tasks', live.id, taskDonePatch(live), taskDoneNote(live))
      toast.success(!live.isDone ? `«${live.title}» انجام شد.` : `«${live.title}» به حالت باز برگشت.`, {
        label: 'بازگردانی',
        onClick: async () => {
          const latest = data.tasks.find((candidate) => candidate.id === live.id) ?? live
          if (!ensureCanToggleMeetingTask(latest)) return
          try {
            await update(
              'tasks',
              live.id,
              { isDone: live.isDone, completedAt: live.completedAt },
              taskDoneNote({ ...live, isDone: !live.isDone }),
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

  const totalOpenTasks = reviews.reduce((sum, review) => sum + review.openTasks.length, 0)

  return (
    <StepSectionCard
      stepNumber={1}
      icon={Users}
      title="گزارش ۵ دقیقه‌ای کارها"
      duration="۵ دقیقه"
      defaultOpen={defaultOpen}
      aside={
        <>
          <StatusPill tone={totalOpenTasks > 0 ? 'amber' : 'emerald'}>
            {toPersianDigits(`${totalOpenTasks} باز`)}
          </StatusPill>
          {isArchivedSession && (
            <span className="hidden sm:inline-flex">
              <StatusPill tone="slate">محدود به بازه این جلسه</StatusPill>
            </span>
          )}
        </>
      }
    >
      <div className={`grid grid-cols-1 gap-4 p-4 ${reviews.length > 1 ? 'lg:grid-cols-3' : ''}`}>
        {reviews.map((review, index) => {
          const user = findUser(review.userId)
          const doneCount = review.doneTasks.length
          const openCount = review.openTasks.length
          return (
            <div
              key={review.userId}
              style={index < 6 ? { animationDelay: `${index * 50}ms` } : undefined}
              className="studio-card-hover flex min-w-0 flex-col gap-3 rounded-xl border border-edge bg-subtle/60 p-3.5 motion-safe:animate-card-in"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  {user && <UserAvatar user={user} size="sm" isDecorative />}
                  <span className="truncate text-sm font-semibold text-ink">{user?.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <StatusPill tone="emerald">{toPersianDigits(`${doneCount} انجام`)}</StatusPill>
                  <StatusPill tone={openCount > 0 ? 'amber' : 'slate'}>
                    {toPersianDigits(`${openCount} باز`)}
                  </StatusPill>
                </span>
              </div>

              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                  <span aria-hidden className="size-1.5 rounded-full bg-tone-emerald-dot" />
                  انجام‌شده این هفته
                </p>
                {doneCount === 0 ? (
                  <p className="text-xs text-ink-muted">کاری در این بازه تکمیل نشده است.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {review.doneTasks.map((task) => {
                      const doneDay = taskCompletionDay(task)
                      const canToggle = canToggleMeetingTask(task)
                      return (
                        <li
                          key={`dt-${task.id}`}
                          className="studio-row-hover flex items-start gap-1.5 rounded-lg border border-edge bg-surface px-2 py-1.5 text-xs"
                        >
                          <TaskCheckbox
                            shape="circle"
                            isChecked
                            label={`برگرداندن «${task.title}» به انجام نشده`}
                            isLocked={!canToggle}
                            ownerId={task.assigneeId}
                            onToggle={() => void toggleTask(task)}
                            className="-my-1 size-11 sm:size-7"
                          />
                          <span className="min-w-0 flex-1 pt-0.5 break-words text-ink-secondary line-through">
                            {task.title}
                          </span>
                          {doneDay && (
                            <span className="shrink-0">
                              <StatusPill tone="slate" variant="ghost">{`انجام: ${formatJalali(doneDay, 'short')}`}</StatusPill>
                            </span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                  <span aria-hidden className="size-1.5 rounded-full bg-tone-amber-dot" />
                  انجام‌نشده و عقب‌افتاده
                </p>
                {openCount === 0 ? (
                  <p className="text-xs text-ink-muted">کار باز یا معوقه‌ای نیست.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {review.openTasks.map((task) => {
                      const canToggle = canToggleMeetingTask(task)
                      return (
                        <li
                          key={`ot-${task.id}`}
                          className="studio-row-hover flex flex-wrap items-start gap-1.5 rounded-lg border border-edge bg-surface px-2 py-1.5 text-xs"
                        >
                          <TaskCheckbox
                            shape="circle"
                            isChecked={false}
                            label={`علامت انجام برای «${task.title}»`}
                            isLocked={!canToggle}
                            ownerId={task.assigneeId}
                            onToggle={() => void toggleTask(task)}
                            className="-my-1 size-11 sm:size-7"
                          />
                          <span className="min-w-0 flex-1 pt-0.5 break-words text-ink">{task.title}</span>
                          <MeetingDatePill
                            dateISO={task.dueDate}
                            today={today}
                            meetingDateISO={meetingDateISO}
                            isArchived={isArchivedSession}
                          />
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </StepSectionCard>
  )
}

// ---------------------------------------------------------------------------
// Step 2: Pre-production scenarios & next-week shoot plan
// ---------------------------------------------------------------------------

export function Step2ScenariosSection({
  scenarios,
  onOpenContent,
  defaultOpen = true,
}: {
  scenarios: Step2Scenarios
  onOpenContent: (id: string) => void
  defaultOpen?: boolean
}) {
  return (
    <StepSectionCard
      stepNumber={2}
      icon={Clapperboard}
      title="سناریوها و برنامه آفیش"
      duration="۲۵ دقیقه"
      defaultOpen={defaultOpen}
      aside={
        <StatusPill tone="slate">{toPersianDigits(`${scenarios.readyScriptsCount} آماده`)}</StatusPill>
      }
    >
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="studio-keycap rounded-lg border border-edge bg-subtle/70 px-3 py-2.5">
            <p className="text-xs text-ink-muted">آفیش بعدی کارگاه</p>
            <p className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
              {scenarios.nextShootDate ? formatJalali(scenarios.nextShootDate, 'long') : 'تاریخ آفیش ثبت نشده'}
            </p>
          </div>
          <div className="studio-keycap rounded-lg border border-edge bg-subtle/70 px-3 py-2.5">
            <p className="text-xs text-ink-muted">سناریو آماده آفیش</p>
            <p className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
              {toPersianDigits(scenarios.readyScriptsCount)}
            </p>
          </div>
          <div className="studio-keycap rounded-lg border border-edge bg-subtle/70 px-3 py-2.5">
            <p className="text-xs text-ink-muted">ریلز منتشرشده این ماه</p>
            <p className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
              {toPersianDigits(`${scenarios.reelsPublished} از ${scenarios.reelsQuotaMin} تا ${scenarios.reelsQuotaMax}`)}
            </p>
          </div>
        </div>

        <div className={`grid grid-cols-1 gap-3 ${scenarios.groups.length > 1 ? 'md:grid-cols-3' : ''}`}>
          {scenarios.groups.map((group) => {
            const creator = findUser(group.creatorId)
            return (
              <div key={group.creatorId} className="studio-card-hover flex flex-col rounded-xl border border-edge bg-surface p-3 shadow-card">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-semibold text-ink">
                    {creator && <UserAvatar user={creator} size="sm" isDecorative />}
                    {creator?.name}
                  </span>
                  <span className="rounded-full border border-edge bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary tabular-nums">
                    {toPersianDigits(group.items.length)}
                  </span>
                </div>
                {group.items.length === 0 ? (
                  <EmptyState icon={Inbox} title="سناریویی ثبت نشده" />
                ) : (
                  <ul className="space-y-1.5">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onOpenContent(item.id)}
                          className="flex w-full flex-col items-start gap-1.5 rounded-lg bg-subtle px-2.5 py-2 text-start transition-colors hover:bg-accent-soft"
                        >
                          <span className="w-full text-xs leading-5 font-medium break-words text-ink">
                            {item.title}
                          </span>
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex w-fit items-center rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary ring-1 ring-edge ring-inset">
                              {contentKindBadgeLabel(item)}
                            </span>
                            <span className="inline-flex w-fit items-center">
                              <StatusPill tone={getStageTone(item.stage)}>
                                {getStageLabel(item.track, item.stage)}
                              </StatusPill>
                            </span>
                            <span className="text-[11px] text-ink-muted">
                              {formatJalali(item.createdAt, 'short')}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </StepSectionCard>
  )
}

// ---------------------------------------------------------------------------
// Step 3: Companies & Sales Report (full sales access only)
// ---------------------------------------------------------------------------

export function Step3SalesSection({
  report,
  meeting,
  change,
  isCurrent,
  today,
  meetingDateISO,
  onOpenLead,
  defaultOpen = true,
}: {
  report: Step3SalesReport
  meeting: WednesdayMeeting | null
  change: ChangeSession
  isCurrent: boolean
  today: ISODate
  meetingDateISO: ISODate
  onOpenLead: (id: string) => void
  defaultOpen?: boolean
}) {
  const { canTriage } = usePermissions()
  const decide = useCompanyTriage(change)
  const [approving, setApproving] = useState<B2BLead | null>(null)
  const [rejecting, setRejecting] = useState<B2BLead | null>(null)
  const approved = meeting?.approvedCompanies ?? []
  const rejected = meeting?.rejectedCompanies ?? []

  return (
    <StepSectionCard
      stepNumber={3}
      icon={Building2}
      title="گزارش شرکت‌ها و فروش"
      duration="۲۵ دقیقه"
      defaultOpen={defaultOpen}
      aside={
        isCurrent && (
          <StatusPill tone={report.inbox.length > 0 ? 'amber' : 'slate'}>
            {toPersianDigits(`${report.inbox.length} در انتظار`)}
          </StatusPill>
        )
      }
    >
      <div className="space-y-4 p-4">
        <div>
          <h4 className="mb-2 text-xs font-semibold text-ink-secondary">{PENDING_COMPANIES_TITLE}</h4>
          {isCurrent ? (
            report.inbox.length > 0 ? (
              <ul className="divide-y divide-edge-subtle rounded-xl border border-edge">
                {report.inbox.map((lead) => {
                  const suggester = findUser(lead.suggestedBy)
                  return (
                  <li
                    key={lead.id}
                    className="studio-row-hover flex flex-col gap-3 px-3.5 py-3 lg:flex-row lg:items-start lg:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold break-words text-ink">
                        {lead.companyName.trim() || 'بدون نام'}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        {lead.industry.trim() && <StatusPill tone="slate" variant="ghost">{lead.industry.trim()}</StatusPill>}
                        <span className="inline-flex items-center gap-1.5">
                          {suggester && <UserAvatar user={suggester} size="xs" isDecorative />}
                          {`معرفی‌شده توسط: ${getUserName(lead.suggestedBy)}`}
                        </span>
                      </div>
                      {lead.request.trim() && (
                        <p className="mt-1 line-clamp-2 text-xs leading-5 text-ink-secondary">{lead.request.trim()}</p>
                      )}
                    </div>
                    {canTriage ? (
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setApproving(lead)}
                          className={buttonClass('tonal', 'sm')}
                        >
                          <Check aria-hidden className="size-3.5" />
                          {APPROVE_COMPANY_LABEL}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejecting(lead)}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-edge px-3 text-xs font-medium whitespace-nowrap text-tone-crimson-text transition-[background-color,border-color,color] duration-150 hover:border-tone-crimson-border hover:bg-tone-crimson-bg/60 sm:min-h-8"
                        >
                          <X aria-hidden className="size-3.5" />
                          رد کردن
                        </button>
                      </div>
                    ) : (
                      <StatusPill tone="slate">
                        <Hourglass aria-hidden className="size-3" />
                        {AWAITING_DECISION_LABEL}
                      </StatusPill>
                    )}
                  </li>
                  )
                })}
              </ul>
            ) : (
              <EmptyState
                icon={Building2}
                title="شرکتی در انتظار تصمیم نیست"
                description="شرکت‌های معرفی‌شده در صندوق شرکت‌ها تا زمان تصمیم جلسه اینجا نمایش داده می‌شوند."
              />
            )
          ) : null}

          {(approved.length > 0 || rejected.length > 0 || !isCurrent) && (
            <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl bg-subtle/70 p-3 ring-1 ring-edge md:grid-cols-2">
              <div>
                <p className="text-xs font-semibold text-tone-emerald-text">
                  {toPersianDigits(`تایید شده در این جلسه (${approved.length})`)}
                </p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {approved.length === 0 && <li className="text-xs text-ink-muted">—</li>}
                  {approved.map((company) => (
                    <li key={company.leadId}>
                      <StatusPill tone="emerald">{company.companyName}</StatusPill>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold text-tone-crimson-text">
                  {toPersianDigits(`رد شده در این جلسه (${rejected.length})`)}
                </p>
                <ul className="mt-1.5 space-y-1">
                  {rejected.length === 0 && <li className="text-xs text-ink-muted">—</li>}
                  {rejected.map((company) => (
                    <li key={company.leadId} className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
                      <StatusPill tone="rose">{company.companyName}</StatusPill>
                      {company.reason && <span>{company.reason}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <h4 className="mb-2 text-xs font-semibold text-ink-secondary">
              {toPersianDigits(`پیگیری‌های فعال و عقب‌افتاده هفته (${report.activeFollowUps.length})`)}
            </h4>
            {report.activeFollowUps.length === 0 ? (
              <p className="text-xs text-ink-muted">پیگیری فعالی در مرحله ۱ یا ۳ نیست.</p>
            ) : (
              <ul className="space-y-1.5">
                {report.activeFollowUps.map((lead) => (
                  <SalesLeadRow
                    key={lead.id}
                    lead={lead}
                    today={today}
                    meetingDateISO={meetingDateISO}
                    isArchived={!isCurrent}
                    onOpen={() => onOpenLead(lead.id)}
                  />
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
              <Factory aria-hidden className="size-3.5 text-tone-amber-dot" />
              {toPersianDigits(`در انتظار قیمت کارگاه (${report.awaitingWorkshop.length})`)}
            </h4>
            {report.awaitingWorkshop.length === 0 ? (
              <p className="text-xs text-ink-muted">موردی در انتظار قیمت کارگاه نیست.</p>
            ) : (
              <ul className="space-y-1.5">
                {report.awaitingWorkshop.map((lead) => (
                  <SalesLeadRow
                    key={lead.id}
                    lead={lead}
                    today={today}
                    meetingDateISO={meetingDateISO}
                    isArchived={!isCurrent}
                    onOpen={() => onOpenLead(lead.id)}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {approving && canTriage && isCurrent && (
        <ApproveCompanyModal
          lead={approving}
          onCancel={() => setApproving(null)}
          onConfirm={async (input) => {
            const ok = await decide(approving, 'approve', undefined, input)
            if (ok) setApproving(null)
            return ok
          }}
        />
      )}
      {rejecting && canTriage && isCurrent && (
        <LostReasonModal
          title="رد کردن شرکت"
          subject={rejecting.companyName.trim() || 'بدون نام'}
          confirmLabel={`رد و انتقال به «${LOST_ARCHIVE_LABEL}»`}
          onCancel={() => setRejecting(null)}
          onConfirm={async (reason, note) => {
            const ok = await decide(rejecting, 'reject', { reason, note })
            if (ok) setRejecting(null)
            return ok
          }}
        />
      )}
    </StepSectionCard>
  )
}

function SalesLeadRow({
  lead,
  today,
  meetingDateISO,
  isArchived,
  onOpen,
}: {
  lead: Lead
  today: ISODate
  meetingDateISO: ISODate
  isArchived: boolean
  onOpen: () => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-edge bg-surface px-3 py-2 text-start transition-colors hover:bg-subtle"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold break-words text-ink">
            {getLeadName(lead) || 'بدون نام'}
          </span>
          <span className="text-[11px] text-ink-muted">
            {`${salesStageLabel(lead.stage)} · ${getUserName(lead.assigneeId)}`}
          </span>
        </span>
        <MeetingDatePill
          dateISO={lead.followUpDate}
          today={today}
          meetingDateISO={meetingDateISO}
          isArchived={isArchived}
        />
      </button>
    </li>
  )
}

// ---------------------------------------------------------------------------
// Step 4: Published posts reference list + weekly channel growth (بیک‌محمدلو & جهانگیری only)
// ---------------------------------------------------------------------------

export function Step4SocialSection({
  social,
  growthCard,
  onOpenContent,
  defaultOpen = true,
}: {
  social: Step4Social
  growthCard: ReactNode
  onOpenContent: (id: string) => void
  defaultOpen?: boolean
}) {
  return (
    <StepSectionCard
      stepNumber={4}
      icon={BarChart3}
      title="آمار سوشال و تحلیل پست‌ها"
      duration="۲۵ دقیقه"
      defaultOpen={defaultOpen}
      aside={
        <StatusPill tone="slate">{toPersianDigits(`${social.publishedPosts.length} پست`)}</StatusPill>
      }
    >
      <div className="space-y-4 p-4">
        <div>
          <h4 className="mb-2 text-xs font-semibold text-ink-secondary">
            {toPersianDigits(`پست‌های منتشرشده این هفته (${social.publishedPosts.length})`)}
          </h4>
          {social.publishedPosts.length === 0 ? (
            <p className="rounded-lg bg-subtle px-3 py-2.5 text-xs text-ink-muted">
              در بازه این جلسه پستی منتشر نشده است.
            </p>
          ) : (
            <ul className="divide-y divide-edge-subtle rounded-xl border border-edge">
              {social.publishedPosts.map((post) => {
                const publishedDay = getPublishedDay(post)
                const safeLinks = getPublishLinks(post).flatMap((link) => {
                  if (!isSafeHttpUrl(link.url)) return []
                  const href = normalizeExternalUrl(link.url)
                  return href ? [{ platform: link.platform, href }] : []
                })
                return (
                  <li
                    key={post.id}
                    onClick={() => onOpenContent(post.id)}
                    className="studio-row-hover flex cursor-pointer flex-col gap-2 px-3.5 py-3 transition-colors sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          onOpenContent(post.id)
                        }}
                        className="text-start text-sm font-medium break-words text-ink hover:text-tone-cobalt-text"
                      >
                        {post.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                        <span className="inline-flex w-fit items-center">
                          <StatusPill tone="indigo">{contentKindBadgeLabel(post)}</StatusPill>
                        </span>
                        {publishedDay && (
                          <span>{`انتشار: ${formatJalali(publishedDay, 'short')}`}</span>
                        )}
                      </div>
                    </div>
                    {safeLinks.length > 0 && (
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {safeLinks.map(({ platform, href }) => (
                          <a
                            key={platform}
                            href={href}
                            {...EXTERNAL_LINK_PROPS}
                            onClick={(event) => event.stopPropagation()}
                            className={buttonClass('secondary', 'sm')}
                          >
                            <ExternalLink aria-hidden className="size-3.5" />
                            {PLATFORM_LABELS[platform]}
                          </a>
                        ))}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {growthCard}
      </div>
    </StepSectionCard>
  )
}

// ---------------------------------------------------------------------------
// Step 5: Site support quick check (بیک‌محمدلو & جهانگیری only, zero Toman)
// ---------------------------------------------------------------------------

export function Step5SiteSection({
  siteCheck,
  today,
  meetingDateISO,
  isArchived,
  onOpenSite,
  defaultOpen = true,
}: {
  siteCheck: Step5SiteCheck
  today: ISODate
  meetingDateISO: ISODate
  isArchived: boolean
  onOpenSite: (id: string) => void
  defaultOpen?: boolean
}) {
  return (
    <StepSectionCard
      stepNumber={5}
      icon={LifeBuoy}
      title={`مرور سریع ${SITE_SUPPORT_TITLE}`}
      duration="۱۵ دقیقه"
      defaultOpen={defaultOpen}
      aside={
        <StatusPill tone={siteCheck.overdueTickets.length > 0 ? 'rose' : 'slate'}>
          {toPersianDigits(`${siteCheck.openTickets.length} باز · ${siteCheck.overdueTickets.length} معوق`)}
        </StatusPill>
      }
    >
      <div className="space-y-3 p-4">
        {siteCheck.healthAlerts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {siteCheck.healthAlerts.map((alert) => (
              <StatusPill key={alert.id} tone={alert.tone}>
                <AlertTriangle aria-hidden className="size-3" />
                {alert.label}
              </StatusPill>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <h4 className="mb-2 text-xs font-semibold text-ink-secondary">
              {toPersianDigits(`درخواست‌های باز و معوق (${siteCheck.openTickets.length})`)}
            </h4>
            {siteCheck.openTickets.length === 0 ? (
              <p className="text-xs text-ink-muted">درخواست بازی در دست تیم نیست.</p>
            ) : (
              <ul className="space-y-1.5">
                {siteCheck.openTickets.map((ticket) => (
                  <li key={ticket.id}>
                    <button
                      type="button"
                      onClick={() => onOpenSite(ticket.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-edge bg-surface px-3 py-2 text-start hover:bg-tone-sky-bg"
                    >
                      <span className="min-w-0 flex-1 text-xs font-medium break-words text-ink">
                        {ticket.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {ticket.priority === 'urgent' && (
                          <StatusPill tone="amber">{SITE_TICKET_PRIORITY_LABELS.urgent}</StatusPill>
                        )}
                        <MeetingDatePill
                          dateISO={ticket.dueDate}
                          today={today}
                          meetingDateISO={meetingDateISO}
                          isArchived={isArchived}
                        />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="mb-2 text-xs font-semibold text-ink-secondary">
              {toPersianDigits(`در انتظار تایید کارفرما (${siteCheck.awaitingClientTickets.length})`)}
            </h4>
            {siteCheck.awaitingClientTickets.length === 0 ? (
              <p className="text-xs text-ink-muted">موردی منتظر تایید کارفرما نیست.</p>
            ) : (
              <ul className="space-y-1.5">
                {siteCheck.awaitingClientTickets.map((ticket) => {
                  const pill = siteReviewPill(ticket.sentToClientAt)
                  return (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        onClick={() => onOpenSite(ticket.id)}
                        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-edge bg-surface px-3 py-2 text-start hover:bg-tone-sky-bg"
                      >
                        <span className="min-w-0 flex-1 text-xs font-medium break-words text-ink">
                          {ticket.title}
                        </span>
                        <StatusPill tone={pill.tone === 'sky' ? 'slate' : pill.tone} variant={pill.tone === 'sky' ? 'ghost' : 'tonal'}>
                          {pill.label}
                        </StatusPill>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </StepSectionCard>
  )
}

export { DialogHeader, Modal }
