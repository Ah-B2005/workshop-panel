import { Building2, ChevronDown, Hourglass, Scale, X } from 'lucide-react'
import { useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { findUser, getUserName } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { useOverlay } from '../../hooks/useOverlay'
import { useToday } from '../../hooks/useToday'
import { toPersianDigits } from '../../utils/format'
import { formatJalaliMonth, jalaliMonthOf } from '../../utils/jalali'
import { StatusPill, type PillTone } from '../StatusPill'
import { SegmentedControl } from '../ui'
import { UserAvatar } from '../UserAvatar'
import {
  buildB2BSourcing,
  buildDelayRadar,
  buildWorkload,
  FREE_LOAD_RATIO,
  HIGH_LOAD_RATIO,
  STUCK_AFTER_HOURS,
  TASK_WEIGHT_RANGE,
  WORKLOAD_WEIGHTS,
  type RadarItem,
  type RadarModule,
  type WorkloadArea,
  type WorkloadScope,
  type WorkloadStatus,
} from './pmMetrics'

/*
 * Private view for the project manager. Loaded on demand and mounted only for the PM, so its code and its
 * wording never reach the other members. Every string of it lives in this folder.
 */

const SCOPE_OPTIONS = [
  { value: 'all', label: 'کل کارهای فعال' },
  { value: 'week_and_overdue', label: 'این هفته و معوقه‌ها' },
] as const

const AREA_LABELS: Record<WorkloadArea, string> = {
  content: 'محتوا',
  sales: 'فروش',
  website: 'سایت',
  general: 'عمومی',
}

const AREA_COLORS: Record<WorkloadArea, string> = {
  content: 'bg-accent',
  sales: 'bg-tone-emerald-dot',
  website: 'bg-tone-teal-dot',
  general: 'bg-tone-neutral-dot',
}

const MODULE_TONES: Record<RadarModule, PillTone> = {
  content: 'indigo',
  sales: 'emerald',
  website: 'teal',
  task: 'slate',
}

const AREAS: readonly WorkloadArea[] = ['content', 'sales', 'website', 'general']

const STATUS_PILLS: Record<WorkloadStatus, { tone: PillTone; label: string; variant?: 'tonal' | 'ghost' }> = {
  idle: { tone: 'slate', label: 'بدون کار باز', variant: 'ghost' },
  balanced: { tone: 'emerald', label: 'متعادل' },
  high: { tone: 'rose', label: 'فشار کاری بالا' },
  free: { tone: 'slate', label: 'ظرفیت آزاد', variant: 'ghost' },
}

const MODULE_LABELS: Record<RadarModule, string> = {
  content: 'محتوا',
  sales: 'فروش',
  website: 'سایت',
  task: 'کار عمومی',
}

const PM_BADGE = 'خصوصی — فقط بیک‌محمدلو'

export default function StealthPmMonitor({ onClose }: { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useOverlay(panelRef, { onClose, lockScroll: true })

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center sm:items-center sm:p-4">
      <div
        aria-hidden
        onClick={onClose}
        className="absolute inset-0 bg-backdrop backdrop-blur-[2px] motion-safe:animate-fade-in"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-dvh w-full flex-col overflow-hidden border border-edge-strong bg-canvas text-ink shadow-elevated motion-safe:animate-modal-in sm:max-h-[92dvh] sm:max-w-4xl sm:rounded-xl"
      >
        <header className="flex items-center gap-3 border-b border-edge bg-elevated px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="text-base font-semibold text-ink">
                پایش پروژه
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-tone-amber-border bg-tone-amber-bg px-2.5 py-0.5 text-[11px] font-semibold text-tone-amber-text">
                <span aria-hidden className="size-1.5 rounded-full bg-tone-amber-dot" />
                {PM_BADGE}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">بار کاری، تاخیرها و معرفی شرکت‌ها، به‌روز از داده‌های تیم</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-edge bg-surface text-ink-muted transition-[background-color,border-color,color] duration-150 hover:border-edge-strong hover:bg-hover hover:text-ink"
            data-autofocus
          >
            <X aria-hidden className="size-4.5" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5">
          <WorkloadSection />
          <RadarSection onClose={onClose} />
          <SourcingSection />
        </div>
      </div>
    </div>,
    document.body,
  )
}

function Section({
  icon: Icon,
  title,
  badge,
  aside,
  children,
}: {
  icon: typeof Scale
  title: string
  badge?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={title} className="studio-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="flex items-center gap-2.5 text-sm font-semibold text-ink">
          <span className="studio-keycap flex size-8 shrink-0 items-center justify-center rounded-lg border border-edge bg-subtle text-accent-text">
            <Icon aria-hidden className="size-4" />
          </span>
          <span>{title}</span>
          {badge}
        </h3>
        {aside}
      </div>
      <div className="mt-3.5">{children}</div>
    </section>
  )
}

function WorkloadSection() {
  const { data } = useApp()
  const today = useToday()
  const legendId = useId()
  const [scope, setScope] = useState<WorkloadScope>('all')
  const [isLegendOpen, setIsLegendOpen] = useState(false)
  const { members, total } = buildWorkload(data, scope, today)
  const maxScore = Math.max(1, ...members.map((member) => member.score))

  return (
    <Section
      icon={Scale}
      title="ترازوی وزن‌دار بار کاری فعال"
      aside={
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl label="بازه بار کاری" options={SCOPE_OPTIONS} value={scope} onChange={setScope} />
          <button
            type="button"
            aria-expanded={isLegendOpen}
            aria-controls={legendId}
            onClick={() => setIsLegendOpen((open) => !open)}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-edge bg-surface px-2.5 text-xs font-medium text-ink-secondary transition-[background-color,border-color,color] duration-150 hover:border-edge-strong hover:bg-hover hover:text-ink"
          >
            وزن‌دهی
            <ChevronDown aria-hidden className={`size-3.5 transition-transform duration-150 ${isLegendOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>
      }
    >

      {isLegendOpen && (
        <div id={legendId} className="mt-3 rounded-lg border border-edge-subtle bg-subtle p-3 text-xs text-ink-secondary">
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <li className="flex items-center justify-between gap-2">
              <span>ریلز منتشرنشده</span>
              <span className="rounded-md border border-edge bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-ink tabular-nums">
                {toPersianDigits(`${WORKLOAD_WEIGHTS.reels} امتیاز`)}
              </span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>پست و استوری منتشرنشده</span>
              <span className="rounded-md border border-edge bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-ink tabular-nums">
                {toPersianDigits(`${WORKLOAD_WEIGHTS.lightweight} امتیاز`)}
              </span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>سرنخ باز در میز پیگیری</span>
              <span className="rounded-md border border-edge bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-ink tabular-nums">
                {toPersianDigits(`${WORKLOAD_WEIGHTS.lead} امتیاز`)}
              </span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>درخواست‌های باز پشتیبانی سایت</span>
              <span className="rounded-md border border-edge bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-ink tabular-nums">
                {toPersianDigits(`${WORKLOAD_WEIGHTS.website} امتیاز`)}
              </span>
            </li>
            <li className="flex items-center justify-between gap-2 sm:col-span-2">
              <span>کار عمومی (بر اساس حجم کار)</span>
              <span className="rounded-md border border-edge bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-ink tabular-nums">
                {toPersianDigits(`${TASK_WEIGHT_RANGE.min} تا ${TASK_WEIGHT_RANGE.max} امتیاز`)}
              </span>
            </li>
          </ul>
          <p className="mt-2.5 border-t border-edge pt-2 text-[11px] text-ink-muted tabular-nums">
            {toPersianDigits(
              `بیش از ${Math.round(HIGH_LOAD_RATIO * 100)}٪ میانگین تیم: فشار بالا · کمتر از ${Math.round(FREE_LOAD_RATIO * 100)}٪: ظرفیت آزاد`,
            )}
          </p>
        </div>
      )}

      {total === 0 && (
        <p className="mt-3 rounded-lg border border-edge-subtle bg-subtle px-3 py-2 text-sm text-ink-muted">
          {scope === 'all' ? 'کار بازی برای تیم ثبت نشده است.' : 'کاری برای این هفته یا معوقه‌ای ثبت نشده است.'}
        </p>
      )}

      <ul className="mt-4 space-y-4">
        {members.map((member) => {
          const user = findUser(member.userId)
          const pill = STATUS_PILLS[member.status]
          return (
            <li key={member.userId}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                  {user && <UserAvatar user={user} size="sm" isDecorative />}
                  {getUserName(member.userId)}
                  <span className="rounded-md border border-edge bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-secondary tabular-nums">
                    {toPersianDigits(`${member.score} امتیاز`)}
                  </span>
                </span>
                <StatusPill tone={pill.tone} variant={pill.variant}>{pill.label}</StatusPill>
              </div>
              <div
                role="img"
                aria-label={toPersianDigits(
                  `${getUserName(member.userId)}: ${member.score} امتیاز؛ ${AREAS.map((area) => `${AREA_LABELS[area]} ${member.byArea[area]}`).join('، ')}`,
                )}
                className="mt-2 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-recessed ring-1 ring-edge ring-inset"
              >
                {AREAS.map(
                  (area) =>
                    member.byArea[area] > 0 && (
                      <span
                        key={area}
                        className={`h-full rounded-full transition-[width] duration-200 ${AREA_COLORS[area]}`}
                        style={{ width: `${(member.byArea[area] / maxScore) * 100}%` }}
                      />
                    ),
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted tabular-nums">
                {AREAS.map((area) => {
                  const isZero = member.byArea[area] === 0
                  return (
                    <span
                      key={area}
                      className={`inline-flex items-center gap-1.5 ${isZero ? 'opacity-35' : ''}`}
                    >
                      <span
                        aria-hidden
                        className={`size-1.5 rounded-full ${isZero ? 'bg-ink-muted' : AREA_COLORS[area]}`}
                      />
                      {toPersianDigits(`${AREA_LABELS[area]} ${member.byArea[area]}`)}
                    </span>
                  )
                })}
                <span className="ms-auto inline-flex items-center gap-1.5">
                  <span className="rounded-full border border-edge bg-subtle px-2 py-0.5 text-[11px] text-ink-secondary">
                    {toPersianDigits(`${member.dueThisWeek} مورد این هفته`)}
                  </span>
                  {member.overdue > 0 && (
                    <StatusPill tone="rose">{toPersianDigits(`${member.overdue} معوقه`)}</StatusPill>
                  )}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function RadarSection({ onClose }: { onClose: () => void }) {
  const { data, openContent, openLead, openWebsiteTab, openWednesdaysTab } = useApp()
  const today = useToday()
  const [openedAt] = useState(() => new Date())
  const items = buildDelayRadar(data, today, openedAt)

  const open = (item: RadarItem) => {
    onClose()
    switch (item.link.kind) {
      case 'content':
        openContent(item.link.contentId)
        break
      case 'lead':
        openLead(item.link.leadId)
        break
      case 'website':
        openWebsiteTab(item.link.tab, item.link.ticketId)
        break
      case 'task':
        openWednesdaysTab('meeting')
        break
    }
  }

  return (
    <Section
      icon={Hourglass}
      title={toPersianDigits(`رادار تاخیر و معطلی (+${STUCK_AFTER_HOURS} ساعت)`)}
      badge={
        items.length > 0 && (
          <span className="rounded-full border border-edge bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary tabular-nums">
            {toPersianDigits(`${items.length} مورد`)}
          </span>
        )
      }
    >
      {items.length === 0 ? (
        <p className="rounded-lg border border-tone-emerald-border bg-tone-emerald-bg px-3 py-2 text-sm text-tone-emerald-text">
          کاری معوق یا معطل نیست؛ همه‌چیز در جریان است.
        </p>
      ) : (
        <ul className="divide-y divide-edge-subtle">
          {items.map((item) => {
            const assignee = item.assigneeId ? findUser(item.assigneeId) : null
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => open(item)}
                  className="studio-row-hover flex w-full flex-wrap items-center gap-2 rounded-lg py-2.5 ps-3 pe-2 text-start md:grid md:grid-cols-[minmax(0,1fr)_88px_132px_208px] md:items-center md:gap-3"
                >
                  <span className="min-w-0 flex-1 text-sm font-medium break-words text-ink md:truncate">{item.title}</span>
                  <span className="flex shrink-0 md:justify-start">
                    <StatusPill tone={MODULE_TONES[item.module]}>{MODULE_LABELS[item.module]}</StatusPill>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-ink-secondary">
                    {assignee && (
                      <>
                        <UserAvatar user={assignee} size="sm" isDecorative />
                        <span className="truncate">{assignee.name}</span>
                      </>
                    )}
                  </span>
                  <span className="flex items-center gap-1.5 md:grid md:grid-cols-[100px_100px] md:justify-items-end">
                    <span className="flex justify-end">
                      {item.overdueDays > 0 && (
                        <StatusPill tone="rose">{toPersianDigits(`معوق ${item.overdueDays} روز`)}</StatusPill>
                      )}
                    </span>
                    <span className="flex min-w-[96px] justify-end">
                      {item.stuckHours > 0 && (
                        <StatusPill tone="amber">{toPersianDigits(`توقف ${item.stuckHours} ساعت`)}</StatusPill>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Section>
  )
}

function SourcingSection() {
  const { data } = useApp()
  const today = useToday()
  const { rows, monthTotal, allTimeTotal } = buildB2BSourcing(data.leads, today)
  const month = jalaliMonthOf(today)
  const maxCount = Math.max(1, ...rows.map((row) => row.allTime))

  return (
    <Section icon={Building2} title="نبض مشارکت معرفی شرکت‌ها (B2B)">
      <p className="text-xs text-ink-muted tabular-nums">
        {toPersianDigits(
          `${month ? formatJalaliMonth(month) : 'این ماه'}: ${monthTotal} شرکت · از ابتدا: ${allTimeTotal} شرکت (همه مراحل، بدون سطل زباله)`,
        )}
      </p>
      <ul className="mt-3.5 space-y-3.5">
        {rows.map((row) => {
          const user = findUser(row.userId)
          const isQuiet = row.thisMonth === 0
          return (
            <li key={row.userId}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-ink">
                  {user && <UserAvatar user={user} size="sm" isDecorative />}
                  {getUserName(row.userId)}
                </span>
                <span className="inline-flex items-center gap-2 text-xs text-ink-secondary tabular-nums">
                  {toPersianDigits(`این ماه ${row.thisMonth} · از ابتدا ${row.allTime}`)}
                  {isQuiet && <StatusPill tone="amber">این ماه هنوز معرفی نداشته</StatusPill>}
                </span>
              </div>
              <div
                role="img"
                aria-label={toPersianDigits(`${getUserName(row.userId)}: این ماه ${row.thisMonth}، از ابتدا ${row.allTime}`)}
                className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-subtle ring-1 ring-edge ring-inset"
              >
                <span
                  className="absolute inset-y-0 start-0 rounded-full bg-accent-track transition-[width] duration-200"
                  style={{ width: `${(row.allTime / maxCount) * 100}%` }}
                />
                <span
                  className="absolute inset-y-0 start-0 rounded-full bg-accent transition-[width] duration-200"
                  style={{ width: `${(row.thisMonth / maxCount) * 100}%` }}
                />
              </div>
            </li>
          )
        })}
      </ul>
      <div aria-hidden className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-accent" />
          این ماه
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-accent-track" />
          از ابتدا
        </span>
      </div>
    </Section>
  )
}
