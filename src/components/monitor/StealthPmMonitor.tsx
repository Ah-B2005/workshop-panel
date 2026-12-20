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
  content: 'bg-indigo-500',
  sales: 'bg-emerald-500',
  website: 'bg-sky-500',
  general: 'bg-slate-400',
}

const AREAS: readonly WorkloadArea[] = ['content', 'sales', 'website', 'general']

const STATUS_PILLS: Record<WorkloadStatus, { tone: PillTone; label: string }> = {
  idle: { tone: 'slate', label: 'بدون کار باز' },
  balanced: { tone: 'emerald', label: 'متعادل' },
  high: { tone: 'rose', label: 'فشار کاری بالا' },
  free: { tone: 'sky', label: 'ظرفیت آزاد' },
}

const MODULE_LABELS: Record<RadarModule, string> = {
  content: 'محتوا',
  sales: 'فروش',
  website: 'سایت',
  phase0: 'فاز صفر',
  task: 'کار عمومی',
}

const PM_BADGE = 'خصوصی — فقط بیک‌محمدلو'

export default function StealthPmMonitor({ onClose }: { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useOverlay(panelRef, { onClose, lockScroll: true })

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center sm:items-center sm:p-4">
      <div aria-hidden onClick={onClose} className="absolute inset-0 bg-slate-950/60 motion-safe:animate-fade-in" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-dvh w-full flex-col overflow-hidden bg-slate-50 shadow-2xl motion-safe:animate-modal-in sm:max-h-[92dvh] sm:max-w-4xl sm:rounded-2xl"
      >
        <header className="flex items-center gap-3 bg-slate-900 px-5 py-4 text-white">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-bold">
              پایش پروژه
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">بار کاری، تاخیرها و معرفی شرکت‌ها، به‌روز از داده‌های تیم</p>
          </div>
          <span className="rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-200 ring-1 ring-amber-300/30 ring-inset">
            {PM_BADGE}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="-me-2 flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            data-autofocus
          >
            <X aria-hidden className="size-5" />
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

function Section({ icon: Icon, title, children }: { icon: typeof Scale; title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Icon aria-hidden className="size-4 text-indigo-600" />
        {title}
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// 1. Weighted workload
// ---------------------------------------------------------------------------

function WorkloadSection() {
  const { data } = useApp()
  const today = useToday()
  const legendId = useId()
  const [scope, setScope] = useState<WorkloadScope>('all')
  const [isLegendOpen, setIsLegendOpen] = useState(false)
  const { members, total } = buildWorkload(data, scope, today)
  const maxScore = Math.max(1, ...members.map((member) => member.score))

  return (
    <Section icon={Scale} title="ترازوی وزن‌دار بار کاری فعال">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl label="بازه بار کاری" options={SCOPE_OPTIONS} value={scope} onChange={setScope} />
        <button
          type="button"
          aria-expanded={isLegendOpen}
          aria-controls={legendId}
          onClick={() => setIsLegendOpen((open) => !open)}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          وزن‌دهی
          <ChevronDown aria-hidden className={`size-3.5 transition-transform ${isLegendOpen ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {isLegendOpen && (
        <ul id={legendId} className="mt-3 grid grid-cols-1 gap-1 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-2">
          <li>{toPersianDigits(`ریلز منتشرنشده: ${WORKLOAD_WEIGHTS.reels} امتیاز`)}</li>
          <li>{toPersianDigits(`پست و استوری منتشرنشده: ${WORKLOAD_WEIGHTS.lightweight} امتیاز`)}</li>
          <li>
            {toPersianDigits(
              `سرنخ باز در میز پیگیری (نه صندوق چهارشنبه، نه قطعی، نه رد شده): ${WORKLOAD_WEIGHTS.lead} امتیاز`,
            )}
          </li>
          <li>{toPersianDigits(`صفحه، مرحله یا اصلاح باز سایت: ${WORKLOAD_WEIGHTS.website} امتیاز (جز پروژه بایگانی‌شده)`)}</li>
          <li>
            {toPersianDigits(
              `کار عمومی: ${TASK_WEIGHT_RANGE.min} تا ${TASK_WEIGHT_RANGE.max} امتیاز (بر اساس حجم کار)؛ مورد فاز صفر: ${WORKLOAD_WEIGHTS.general} امتیاز`,
            )}
          </li>
          <li>
            {toPersianDigits(
              `بیش از ${Math.round(HIGH_LOAD_RATIO * 100)}٪ میانگین تیم: فشار بالا؛ کمتر از ${Math.round(FREE_LOAD_RATIO * 100)}٪: ظرفیت آزاد`,
            )}
          </li>
        </ul>
      )}

      {total === 0 && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
          {scope === 'all' ? 'کار بازی برای تیم ثبت نشده است.' : 'کاری برای این هفته یا معوقه‌ای ثبت نشده است.'}
        </p>
      )}

      <ul className="mt-3 space-y-4">
        {members.map((member) => {
          const user = findUser(member.userId)
          const pill = STATUS_PILLS[member.status]
          return (
            <li key={member.userId}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                  {user && <UserAvatar user={user} size="sm" isDecorative />}
                  {getUserName(member.userId)}
                  <span className="text-xs font-normal text-slate-500 tabular-nums">
                    {toPersianDigits(`${member.score} امتیاز`)}
                  </span>
                </span>
                <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
              </div>
              <div
                role="img"
                aria-label={toPersianDigits(
                  `${getUserName(member.userId)}: ${member.score} امتیاز؛ ${AREAS.map((area) => `${AREA_LABELS[area]} ${member.byArea[area]}`).join('، ')}`,
                )}
                className="mt-1.5 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100"
              >
                {AREAS.map(
                  (area) =>
                    member.byArea[area] > 0 && (
                      <span
                        key={area}
                        className={`h-full ${AREA_COLORS[area]}`}
                        style={{ width: `${(member.byArea[area] / maxScore) * 100}%` }}
                      />
                    ),
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                {AREAS.map((area) => (
                  <span key={area} className="inline-flex items-center gap-1">
                    <span aria-hidden className={`size-2 rounded-full ${AREA_COLORS[area]}`} />
                    {toPersianDigits(`${AREA_LABELS[area]} ${member.byArea[area]}`)}
                  </span>
                ))}
                <span className="ms-auto">
                  {toPersianDigits(`${member.dueThisWeek} مورد این هفته`)}
                  {member.overdue > 0 && (
                    <span className="font-medium text-rose-700">{toPersianDigits(` · ${member.overdue} معوقه`)}</span>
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

// ---------------------------------------------------------------------------
// 2. Delay radar
// ---------------------------------------------------------------------------

function RadarSection({ onClose }: { onClose: () => void }) {
  const { data, openContent, openLead, openWebsiteTab, openWednesdaysTab } = useApp()
  const today = useToday()
  // The moment the view opened: stuck hours stay steady while it is read, and rendering stays pure.
  const [openedAt] = useState(() => new Date())
  const items = buildDelayRadar(data, today, openedAt)

  // The monitor closes first, then the record opens where it lives.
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
      case 'phase0':
        openWednesdaysTab('phase0')
        break
      case 'task':
        openWednesdaysTab('meeting')
        break
    }
  }

  return (
    <Section icon={Hourglass} title={toPersianDigits(`رادار تاخیر و معطلی (+${STUCK_AFTER_HOURS} ساعت)`)}>
      {items.length === 0 ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          کاری معوق یا معطل نیست؛ همه‌چیز در جریان است.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => {
            const assignee = item.assigneeId ? findUser(item.assigneeId) : null
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => open(item)}
                  className="flex w-full flex-wrap items-center gap-2 rounded-lg px-2 py-2.5 text-start hover:bg-slate-50"
                >
                  <span className="min-w-0 flex-1 text-sm font-medium break-words text-slate-800">{item.title}</span>
                  <StatusPill tone="indigo">{MODULE_LABELS[item.module]}</StatusPill>
                  {assignee && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                      <UserAvatar user={assignee} size="sm" isDecorative />
                      {assignee.name}
                    </span>
                  )}
                  {item.overdueDays > 0 && (
                    <StatusPill tone="rose">{toPersianDigits(`معوق ${item.overdueDays} روز`)}</StatusPill>
                  )}
                  {item.stuckHours > 0 && (
                    <StatusPill tone="amber">{toPersianDigits(`توقف ${item.stuckHours} ساعت`)}</StatusPill>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Section>
  )
}

// ---------------------------------------------------------------------------
// 3. B2B sourcing
// ---------------------------------------------------------------------------

function SourcingSection() {
  const { data } = useApp()
  const today = useToday()
  const { rows, monthTotal, allTimeTotal } = buildB2BSourcing(data.leads, today)
  const month = jalaliMonthOf(today)
  const maxCount = Math.max(1, ...rows.map((row) => row.allTime))

  return (
    <Section icon={Building2} title="نبض مشارکت معرفی شرکت‌ها (B2B)">
      <p className="text-xs text-slate-500">
        {toPersianDigits(
          `${month ? formatJalaliMonth(month) : 'این ماه'}: ${monthTotal} شرکت · از ابتدا: ${allTimeTotal} شرکت (همه مراحل، بدون سطل زباله)`,
        )}
      </p>
      <ul className="mt-3 space-y-3">
        {rows.map((row) => {
          const user = findUser(row.userId)
          const isQuiet = row.thisMonth === 0
          return (
            <li key={row.userId}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                  {user && <UserAvatar user={user} size="sm" isDecorative />}
                  {getUserName(row.userId)}
                </span>
                <span className="inline-flex items-center gap-2 text-xs text-slate-600 tabular-nums">
                  {toPersianDigits(`این ماه ${row.thisMonth} · از ابتدا ${row.allTime}`)}
                  {isQuiet && <StatusPill tone="amber">این ماه هنوز معرفی نداشته</StatusPill>}
                </span>
              </div>
              <div
                role="img"
                aria-label={toPersianDigits(`${getUserName(row.userId)}: این ماه ${row.thisMonth}، از ابتدا ${row.allTime}`)}
                className="relative mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
              >
                <span
                  className="absolute inset-y-0 start-0 rounded-full bg-indigo-200"
                  style={{ width: `${(row.allTime / maxCount) * 100}%` }}
                />
                {/* No sliver for a quiet month: the amber pill above already says so. */}
                <span
                  className="absolute inset-y-0 start-0 rounded-full bg-indigo-600"
                  style={{ width: `${(row.thisMonth / maxCount) * 100}%` }}
                />
              </div>
            </li>
          )
        })}
      </ul>
      <div aria-hidden className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-indigo-600" />
          این ماه
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-indigo-200" />
          از ابتدا
        </span>
      </div>
    </Section>
  )
}
