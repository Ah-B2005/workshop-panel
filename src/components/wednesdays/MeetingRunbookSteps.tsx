import {
  AlertTriangle,
  BarChart3,
  Building2,
  Check,
  Clapperboard,
  ExternalLink,
  Factory,
  Hourglass,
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
import { buttonClass, CARD, EmptyState } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { useCompanyTriage } from './useCompanyTriage'
import type { ChangeSession } from './useMeetingSession'

function StepSectionCard({
  stepNumber,
  icon: Icon,
  title,
  duration,
  aside,
  children,
}: {
  stepNumber: number
  icon: typeof Users
  title: string
  duration?: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={title} className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700 ring-1 ring-indigo-100 ring-inset tabular-nums">
            {toPersianDigits(stepNumber)}
          </span>
          <Icon aria-hidden className="size-4 shrink-0 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {duration && <span className="text-xs text-slate-500">{toPersianDigits(`(${duration})`)}</span>}
        </div>
        {aside}
      </div>
      {children}
    </section>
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
  return <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
}

// ---------------------------------------------------------------------------
// Step 1: 5-minute task review (tasks ONLY, clean done vs open)
// ---------------------------------------------------------------------------

export function Step1ReviewSection({
  reviews,
  isArchivedSession,
  today,
  meetingDateISO,
}: {
  reviews: readonly MemberStep1Review[]
  isArchivedSession: boolean
  today: ISODate
  meetingDateISO: ISODate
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

  return (
    <StepSectionCard
      stepNumber={1}
      icon={Users}
      title="گزارش ۵ دقیقه‌ای کارها"
      duration="۵ دقیقه"
      aside={isArchivedSession && <StatusPill tone="slate">محدود به بازه این جلسه</StatusPill>}
    >
      <div className={`grid grid-cols-1 gap-4 p-4 ${reviews.length > 1 ? 'lg:grid-cols-3' : ''}`}>
        {reviews.map((review) => {
          const user = findUser(review.userId)
          const doneCount = review.doneTasks.length
          const openCount = review.openTasks.length
          return (
            <div
              key={review.userId}
              className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  {user && <UserAvatar user={user} size="sm" isDecorative />}
                  <span className="truncate text-sm font-semibold text-slate-900">{user?.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <StatusPill tone="emerald">{toPersianDigits(`${doneCount} انجام`)}</StatusPill>
                  <StatusPill tone={openCount > 0 ? 'amber' : 'slate'}>
                    {toPersianDigits(`${openCount} باز`)}
                  </StatusPill>
                </span>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-emerald-800">انجام‌شده این هفته</p>
                {doneCount === 0 ? (
                  <p className="text-xs text-slate-500">کاری در این بازه تکمیل نشده است.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {review.doneTasks.map((task) => {
                      const doneDay = taskCompletionDay(task)
                      const canToggle = canToggleMeetingTask(task)
                      return (
                        <li
                          key={`dt-${task.id}`}
                          className="flex items-start gap-1.5 rounded-lg bg-white px-2 py-1.5 text-xs ring-1 ring-slate-200/70"
                        >
                          <TaskCheckbox
                            shape="circle"
                            isChecked
                            label={`برگرداندن «${task.title}» به انجام نشده`}
                            isLocked={!canToggle}
                            ownerId={task.assigneeId}
                            onToggle={() => void toggleTask(task)}
                            className="-my-1 size-7"
                          />
                          <span className="min-w-0 flex-1 pt-0.5 break-words text-slate-600 line-through">
                            {task.title}
                          </span>
                          {doneDay && (
                            <span className="shrink-0">
                              <StatusPill tone="emerald">{`انجام: ${formatJalali(doneDay, 'short')}`}</StatusPill>
                            </span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-amber-800">انجام‌نشده و عقب‌افتاده</p>
                {openCount === 0 ? (
                  <p className="text-xs text-slate-500">کار باز یا معوقه‌ای نیست.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {review.openTasks.map((task) => {
                      const canToggle = canToggleMeetingTask(task)
                      return (
                        <li
                          key={`ot-${task.id}`}
                          className="flex flex-wrap items-start gap-1.5 rounded-lg bg-white px-2 py-1.5 text-xs ring-1 ring-slate-200/70"
                        >
                          <TaskCheckbox
                            shape="circle"
                            isChecked={false}
                            label={`علامت انجام برای «${task.title}»`}
                            isLocked={!canToggle}
                            ownerId={task.assigneeId}
                            onToggle={() => void toggleTask(task)}
                            className="-my-1 size-7"
                          />
                          <span className="min-w-0 flex-1 pt-0.5 break-words text-slate-800">{task.title}</span>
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
}: {
  scenarios: Step2Scenarios
  onOpenContent: (id: string) => void
}) {
  return (
    <StepSectionCard stepNumber={2} icon={Clapperboard} title="سناریوها و برنامه آفیش" duration="۲۵ دقیقه">
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200/80 ring-inset">
            <p className="text-xs text-slate-500">آفیش بعدی کارگاه</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900">
              {scenarios.nextShootDate ? formatJalali(scenarios.nextShootDate, 'long') : 'تاریخ آفیش ثبت نشده'}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200/80 ring-inset">
            <p className="text-xs text-slate-500">سناریو آماده آفیش</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
              {toPersianDigits(scenarios.readyScriptsCount)}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200/80 ring-inset">
            <p className="text-xs text-slate-500">ریلز منتشرشده این ماه</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
              {toPersianDigits(`${scenarios.reelsPublished} از ${scenarios.reelsQuotaMin} تا ${scenarios.reelsQuotaMax}`)}
            </p>
          </div>
        </div>

        <div className={`grid grid-cols-1 gap-3 ${scenarios.groups.length > 1 ? 'md:grid-cols-3' : ''}`}>
          {scenarios.groups.map((group) => {
            const creator = findUser(group.creatorId)
            return (
              <div key={group.creatorId} className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    {creator && <UserAvatar user={creator} size="sm" isDecorative />}
                    {creator?.name}
                  </span>
                  <StatusPill tone="slate">{toPersianDigits(group.items.length)}</StatusPill>
                </div>
                {group.items.length === 0 ? (
                  <p className="text-xs text-slate-500">سناریویی در این بازه ثبت نشده است.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onOpenContent(item.id)}
                          className="flex w-full flex-col items-start gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-start transition-colors hover:bg-indigo-50"
                        >
                          <span className="w-full text-xs leading-5 font-medium break-words text-slate-900">
                            {item.title}
                          </span>
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex w-fit items-center rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 ring-inset">
                              {contentKindBadgeLabel(item)}
                            </span>
                            <span className="inline-flex w-fit items-center">
                              <StatusPill tone={getStageTone(item.stage)}>
                                {getStageLabel(item.track, item.stage)}
                              </StatusPill>
                            </span>
                            <span className="text-[11px] text-slate-500">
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
}: {
  report: Step3SalesReport
  meeting: WednesdayMeeting | null
  change: ChangeSession
  isCurrent: boolean
  today: ISODate
  meetingDateISO: ISODate
  onOpenLead: (id: string) => void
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
      aside={
        isCurrent && (
          <StatusPill tone={report.inbox.length > 0 ? 'amber' : 'slate'}>
            {toPersianDigits(`${report.inbox.length} شرکت در انتظار تصمیم`)}
          </StatusPill>
        )
      }
    >
      <div className="space-y-4 p-4">
        <div>
          <h4 className="mb-2 text-xs font-semibold text-slate-700">{PENDING_COMPANIES_TITLE}</h4>
          {isCurrent ? (
            report.inbox.length > 0 ? (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {report.inbox.map((lead) => (
                  <li
                    key={lead.id}
                    className="flex flex-col gap-3 px-3.5 py-3 lg:flex-row lg:items-start lg:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold break-words text-slate-900">
                        {lead.companyName.trim() || 'بدون نام'}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {lead.industry.trim() && <StatusPill tone="slate">{lead.industry.trim()}</StatusPill>}
                        <span>{`معرفی‌شده توسط: ${getUserName(lead.suggestedBy)}`}</span>
                      </div>
                      {lead.request.trim() && (
                        <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-600">{lead.request.trim()}</p>
                      )}
                    </div>
                    {canTriage ? (
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setApproving(lead)}
                          className={buttonClass('primary', 'sm')}
                        >
                          <Check aria-hidden className="size-3.5" />
                          {APPROVE_COMPANY_LABEL}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejecting(lead)}
                          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium whitespace-nowrap text-rose-700 transition-colors hover:bg-rose-50 sm:min-h-8"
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
                ))}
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
            <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl bg-slate-50/70 p-3 ring-1 ring-slate-200/70 md:grid-cols-2">
              <div>
                <p className="text-xs font-semibold text-emerald-800">
                  {toPersianDigits(`تایید شده در این جلسه (${approved.length})`)}
                </p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {approved.length === 0 && <li className="text-xs text-slate-500">—</li>}
                  {approved.map((company) => (
                    <li key={company.leadId}>
                      <StatusPill tone="emerald">{company.companyName}</StatusPill>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold text-rose-800">
                  {toPersianDigits(`رد شده در این جلسه (${rejected.length})`)}
                </p>
                <ul className="mt-1.5 space-y-1">
                  {rejected.length === 0 && <li className="text-xs text-slate-500">—</li>}
                  {rejected.map((company) => (
                    <li key={company.leadId} className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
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
            <h4 className="mb-2 text-xs font-semibold text-slate-700">
              {toPersianDigits(`پیگیری‌های فعال و عقب‌افتاده هفته (${report.activeFollowUps.length})`)}
            </h4>
            {report.activeFollowUps.length === 0 ? (
              <p className="text-xs text-slate-500">پیگیری فعالی در مرحله ۱ یا ۳ نیست.</p>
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
            <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Factory aria-hidden className="size-3.5 text-amber-600" />
              {toPersianDigits(`در انتظار قیمت کارگاه (${report.awaitingWorkshop.length})`)}
            </h4>
            {report.awaitingWorkshop.length === 0 ? (
              <p className="text-xs text-slate-500">موردی در انتظار قیمت کارگاه نیست.</p>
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
        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-start transition-colors hover:bg-slate-50"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold break-words text-slate-900">
            {getLeadName(lead) || 'بدون نام'}
          </span>
          <span className="text-[11px] text-slate-500">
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
}: {
  social: Step4Social
  growthCard: ReactNode
  onOpenContent: (id: string) => void
}) {
  return (
    <StepSectionCard stepNumber={4} icon={BarChart3} title="آمار سوشال و تحلیل پست‌ها" duration="۲۵ دقیقه">
      <div className="space-y-4 p-4">
        <div>
          <h4 className="mb-2 text-xs font-semibold text-slate-700">
            {toPersianDigits(`پست‌های منتشرشده این هفته (${social.publishedPosts.length})`)}
          </h4>
          {social.publishedPosts.length === 0 ? (
            <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
              در بازه این جلسه پستی منتشر نشده است.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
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
                    className="flex cursor-pointer flex-col gap-2 px-3.5 py-3 transition-colors hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          onOpenContent(post.id)
                        }}
                        className="text-start text-sm font-medium break-words text-slate-900 hover:text-indigo-700"
                      >
                        {post.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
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
}: {
  siteCheck: Step5SiteCheck
  today: ISODate
  meetingDateISO: ISODate
  isArchived: boolean
  onOpenSite: (id: string) => void
}) {
  return (
    <StepSectionCard
      stepNumber={5}
      icon={LifeBuoy}
      title={`مرور سریع ${SITE_SUPPORT_TITLE}`}
      duration="۱۵ دقیقه"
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
            <h4 className="mb-2 text-xs font-semibold text-slate-700">
              {toPersianDigits(`درخواست‌های باز و معوق (${siteCheck.openTickets.length})`)}
            </h4>
            {siteCheck.openTickets.length === 0 ? (
              <p className="text-xs text-slate-500">درخواست بازی در دست تیم نیست.</p>
            ) : (
              <ul className="space-y-1.5">
                {siteCheck.openTickets.map((ticket) => (
                  <li key={ticket.id}>
                    <button
                      type="button"
                      onClick={() => onOpenSite(ticket.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-start hover:bg-sky-50"
                    >
                      <span className="min-w-0 flex-1 text-xs font-medium break-words text-slate-900">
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
            <h4 className="mb-2 text-xs font-semibold text-slate-700">
              {toPersianDigits(`در انتظار تایید کارفرما (${siteCheck.awaitingClientTickets.length})`)}
            </h4>
            {siteCheck.awaitingClientTickets.length === 0 ? (
              <p className="text-xs text-slate-500">موردی منتظر تایید کارفرما نیست.</p>
            ) : (
              <ul className="space-y-1.5">
                {siteCheck.awaitingClientTickets.map((ticket) => {
                  const pill = siteReviewPill(ticket.sentToClientAt)
                  return (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        onClick={() => onOpenSite(ticket.id)}
                        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-start hover:bg-sky-50"
                      >
                        <span className="min-w-0 flex-1 text-xs font-medium break-words text-slate-900">
                          {ticket.title}
                        </span>
                        <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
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
