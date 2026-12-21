import {
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Eye,
  Heart,
  Radar,
  UserPlus,
  type LucideIcon,
} from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { ANALYTICS_METRIC_LABELS } from '../constants/analyticsLabels'
import { PLATFORM_LABELS } from '../constants/labels'
import { useApp } from '../context/useApp'
import { useToast } from '../hooks/useToast'
import { useToday } from '../hooks/useToday'
import type { ContentItem, ContentPlatform, MonthlyAnalytics } from '../types'
import { getContentPlatforms, getPublishedContentOfMonth, PLATFORM_ORDER } from '../utils/contentWorkflow'
import { copyText } from '../utils/clipboard'
import { isActive } from '../utils/entities'
import {
  formatNumber,
  formatSignedNumber,
  getPercentChange,
  parseNumericInput,
} from '../utils/format'
import {
  addJalaliMonths,
  compareJalaliMonths,
  formatJalaliMonth,
  jalaliMonthOf,
  jalaliMonthStartISO,
  type JalaliMonth,
} from '../utils/jalali'
import { buildAnalyticsSummary } from '../utils/messages'
import { ChannelGrowthTrend } from './growth/ChannelGrowthTrend'
import { KpiCard, type KpiTone } from './KpiCard'
import { StatusPill } from './StatusPill'
import { buttonClass, CARD, Field, INPUT, TEXTAREA } from './ui'

const PLATFORMS = PLATFORM_ORDER

/**
 * Persian primary label paired with the documented English metric name (`constants/analyticsLabels.ts`)
 * isolated as a quiet left-to-right subtitle so Persian never reorders.
 */
function MetricLabel({ persian, english }: { persian: string; english: string }) {
  return (
    <span className="flex flex-col leading-tight">
      <span>{persian}</span>
      <span className="mt-0.5 text-[10px] font-normal text-ink-muted">
        <bdi dir="ltr">{english}</bdi>
      </span>
    </span>
  )
}

/** Each platform keeps a refined restrained badge and share bar color without harsh neon top stripes. */
const PLATFORM_ACCENTS: Record<ContentPlatform, { badge: string; dot: string; bar: string }> = {
  instagram: { badge: 'bg-tone-crimson-bg text-tone-crimson-text ring-tone-crimson-border', dot: 'bg-tone-crimson-dot', bar: 'bg-tone-crimson-dot' },
  telegram: { badge: 'bg-tone-sky-bg text-tone-sky-text ring-tone-sky-border', dot: 'bg-tone-sky-dot', bar: 'bg-tone-sky-dot' },
  bale: { badge: 'bg-tone-emerald-bg text-tone-emerald-text ring-tone-emerald-border', dot: 'bg-tone-emerald-dot', bar: 'bg-tone-emerald-dot' },
}

type NumericField = 'views' | 'reach' | 'interactions' | 'followers' | 'inquiries'

const NUMERIC_FIELDS: readonly {
  key: NumericField
  persian: (platform: ContentPlatform) => string
  label: (platform: ContentPlatform) => string
}[] = [
  { key: 'views', persian: () => 'بازدید', label: () => ANALYTICS_METRIC_LABELS.views },
  { key: 'reach', persian: () => 'دسترسی', label: () => ANALYTICS_METRIC_LABELS.reach },
  { key: 'interactions', persian: () => 'تعامل', label: () => ANALYTICS_METRIC_LABELS.engagement },
  {
    key: 'followers',
    // At the end of the month: Instagram counts followers, a Telegram or Bale channel members.
    persian: (platform) => (platform === 'instagram' ? 'دنبال‌کننده' : 'عضو کانال'),
    label: (platform) => (platform === 'instagram' ? ANALYTICS_METRIC_LABELS.followers : ANALYTICS_METRIC_LABELS.members),
  },
  { key: 'inquiries', persian: () => 'دایرکت و سفارش', label: () => ANALYTICS_METRIC_LABELS.dmsAndOrders },
]

const TOTAL_METRICS: readonly { key: NumericField; persian: string; label: string; icon: LucideIcon; tone: KpiTone }[] = [
  { key: 'views', persian: 'مجموع بازدید', label: ANALYTICS_METRIC_LABELS.totalViews, icon: Eye, tone: 'indigo' },
  { key: 'reach', persian: 'مجموع دسترسی', label: ANALYTICS_METRIC_LABELS.totalReach, icon: Radar, tone: 'sky' },
  { key: 'interactions', persian: 'مجموع تعامل', label: ANALYTICS_METRIC_LABELS.totalEngagement, icon: Heart, tone: 'amber' },
]

type PlatformForm = Record<NumericField, string> & { topContentId: string; note: string }
type FormState = Record<ContentPlatform, PlatformForm>
type FormErrors = Partial<Record<`${ContentPlatform}.${NumericField}`, string>>

function recordsOf(analytics: readonly MonthlyAnalytics[], month: JalaliMonth): MonthlyAnalytics[] {
  const monthStart = jalaliMonthStartISO(month)
  return analytics.filter((record) => isActive(record) && record.monthStart === monthStart)
}

function sum(records: readonly MonthlyAnalytics[], key: NumericField): number {
  return records.reduce((total, record) => total + record[key], 0)
}

function toForm(records: readonly MonthlyAnalytics[]): FormState {
  const entry = (platform: ContentPlatform): PlatformForm => {
    const record = records.find((candidate) => candidate.platform === platform)
    const numeric = (key: NumericField) => (record ? formatNumber(record[key], 0) : '')
    return {
      views: numeric('views'),
      reach: numeric('reach'),
      interactions: numeric('interactions'),
      followers: numeric('followers'),
      inquiries: numeric('inquiries'),
      topContentId: record?.topContentId ?? '',
      note: record?.note ?? '',
    }
  }
  return { instagram: entry('instagram'), telegram: entry('telegram'), bale: entry('bale') }
}

/** آنالیز ماهانه: one Jalali month at a time, compared with the month before. */
export function MonthlyAnalyticsTab() {
  const { data } = useApp()
  const today = useToday()
  const currentMonth = jalaliMonthOf(today)
  const [month, setMonth] = useState<JalaliMonth | null>(() => {
    // Open on the latest month that has figures, so the screen is never empty on first look.
    const months = data.analytics
      .filter(isActive)
      .map((record) => jalaliMonthOf(record.monthStart))
      .filter((candidate): candidate is JalaliMonth => candidate !== null)
      .sort((a, b) => compareJalaliMonths(b, a))
    return months[0] ?? currentMonth
  })
  if (!month || !currentMonth) return null

  const records = recordsOf(data.analytics, month)
  const previousMonth = addJalaliMonths(month, -1)
  const previousRecords = recordsOf(data.analytics, previousMonth)
  const isLatest = compareJalaliMonths(month, currentMonth) >= 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-edge bg-surface p-1 shadow-xs">
          <button
            type="button"
            aria-label="ماه قبل"
            onClick={() => setMonth(previousMonth)}
            className="flex size-10 items-center justify-center rounded-lg text-ink-muted hover:bg-hover hover:text-ink"
          >
            <ChevronRight aria-hidden className="size-4" />
          </button>
          <p aria-live="polite" className="min-w-32 text-center text-sm font-semibold text-ink">
            {formatJalaliMonth(month)}
          </p>
          <button
            type="button"
            aria-label="ماه بعد"
            disabled={isLatest}
            onClick={() => setMonth(addJalaliMonths(month, 1))}
            className="flex size-10 items-center justify-center rounded-lg text-ink-muted hover:bg-hover hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronLeft aria-hidden className="size-4" />
          </button>
        </div>
        <SummaryCopyButton month={month} records={records} previousRecords={previousRecords} />
      </div>

      <section aria-label="خلاصه ماه" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TOTAL_METRICS.map((metric, index) => (
          <MetricKpi
            key={metric.key}
            icon={metric.icon}
            tone={metric.tone}
            staggerIndex={index}
            label={<MetricLabel persian={metric.persian} english={metric.label} />}
            current={sum(records, metric.key)}
            previous={sum(previousRecords, metric.key)}
            hasPrevious={previousRecords.length > 0}
          />
        ))}
        <FollowerGrowthKpi records={records} previousRecords={previousRecords} staggerIndex={3} />
      </section>

      <PlatformShareBar records={records} />

      <AnalyticsForm key={jalaliMonthStartISO(month)} month={month} records={records} />

      <ChannelGrowthTrend />
    </div>
  )
}

function PlatformShareBar({ records }: { records: readonly MonthlyAnalytics[] }) {
  const totalViews = sum(records, 'views')
  if (totalViews <= 0) return null
  const shares = PLATFORMS.map((platform) => {
    const views = records.find((record) => record.platform === platform)?.views ?? 0
    return { platform, views, pct: Math.round((views / totalViews) * 100) }
  })
  return (
    <section aria-label="سهم پلتفرم‌ها از بازدید ماه" className={`${CARD} px-4 py-3.5 sm:px-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-ink-secondary">سهم پلتفرم‌ها از بازدید ماه</h3>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary tabular-nums">
          {shares.map(({ platform, pct }) => (
            <span key={platform} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={`size-2 rounded-full ${PLATFORM_ACCENTS[platform].dot}`} />
              <span>{PLATFORM_LABELS[platform]}</span>
              <span dir="ltr" className="font-semibold text-ink">{`${formatNumber(pct, 0)}%`}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="meter-track-layered mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full">
        {shares.map(({ platform, views }) => {
          const width = (views / totalViews) * 100
          if (width <= 0) return null
          return (
            <span
              key={platform}
              style={{ width: `${width}%` }}
              className={`h-full transition-[width] duration-500 motion-safe:animate-meter-fill ${PLATFORM_ACCENTS[platform].bar}`}
            />
          )
        })}
      </div>
    </section>
  )
}

function DeltaPill({ current, previous }: { current: number; previous: number }) {
  const change = getPercentChange(current, previous)
  if (!change) return null
  const tone = change.direction === 'up' ? 'emerald' : change.direction === 'down' ? 'rose' : 'slate'
  return (
    <StatusPill tone={tone}>
      <span dir="ltr">{change.text}</span>
    </StatusPill>
  )
}

function MetricKpi({
  icon,
  tone,
  label,
  current,
  previous,
  hasPrevious,
  staggerIndex,
}: {
  icon: LucideIcon
  tone: KpiTone
  label: ReactNode
  current: number
  previous: number
  hasPrevious: boolean
  staggerIndex?: number
}) {
  return (
    <KpiCard
      icon={icon}
      tone={tone}
      label={label}
      staggerIndex={staggerIndex}
      value={formatNumber(current, 0)}
      badge={hasPrevious && <DeltaPill current={current} previous={previous} />}
      hint={hasPrevious ? `ماه قبل: ${formatNumber(previous, 0)}` : 'آماری برای ماه قبل ثبت نشده'}
    />
  )
}

function FollowerGrowthKpi({
  records,
  previousRecords,
  staggerIndex,
}: {
  records: readonly MonthlyAnalytics[]
  previousRecords: readonly MonthlyAnalytics[]
  staggerIndex?: number
}) {
  // Growth only counts platforms reported in both months, so a newly added platform is not "growth".
  const paired = records.filter((record) =>
    previousRecords.some((previous) => previous.platform === record.platform),
  )
  const growth = paired.reduce((total, record) => {
    const previous = previousRecords.find((candidate) => candidate.platform === record.platform)
    return total + record.followers - (previous?.followers ?? record.followers)
  }, 0)

  return (
    <KpiCard
      icon={UserPlus}
      tone="emerald"
      staggerIndex={staggerIndex}
      label={<MetricLabel persian="رشد خالص" english={ANALYTICS_METRIC_LABELS.netGrowth} />}
      value={paired.length ? formatSignedNumber(growth) : '—'}
      hint={`مجموع فعلی: ${formatNumber(sum(records, 'followers'), 0)}`}
    />
  )
}

function SummaryCopyButton({
  month,
  records,
  previousRecords,
}: {
  month: JalaliMonth
  records: readonly MonthlyAnalytics[]
  previousRecords: readonly MonthlyAnalytics[]
}) {
  const { data } = useApp()
  const toast = useToast()
  // Board and archive alike: the report lists everything that went out in the month, with its links.
  const published = getPublishedContentOfMonth(data.content, month)

  const handleCopy = async () => {
    const getTitle = (contentId: string) =>
      data.content.find((item) => item.id === contentId && isActive(item))?.title ?? null
    const isCopied = await copyText(buildAnalyticsSummary(month, records, previousRecords, getTitle, published))
    if (isCopied) toast.success('خلاصه آمار کپی شد؛ آماده ارسال در گزارش کارفرما.')
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  return (
    <button
      type="button"
      disabled={records.length === 0 && published.length === 0}
      onClick={handleCopy}
      className={buttonClass('secondary')}
    >
      <ClipboardCopy aria-hidden className="size-4" />
      کپی خلاصه آمار برای گزارش کارفرما
    </button>
  )
}

type AnalyticsFields = Pick<MonthlyAnalytics, NumericField | 'topContentId' | 'note'>

function hasAnalyticsChanged(existing: MonthlyAnalytics, fields: AnalyticsFields): boolean {
  return (
    NUMERIC_FIELDS.some(({ key }) => existing[key] !== fields[key]) ||
    (existing.topContentId ?? null) !== fields.topContentId ||
    existing.note.trim() !== fields.note
  )
}

/** The saved choice stays listed even when it no longer qualifies (moved month, trash), so it never vanishes. */
function topContentOptions(
  candidates: readonly ContentItem[],
  content: readonly ContentItem[],
  platform: ContentPlatform,
  selectedId: string,
): { id: string; title: string }[] {
  const options = candidates
    .filter((item) => getContentPlatforms(item).includes(platform))
    .map((item) => ({ id: item.id, title: item.title }))
  if (!selectedId || options.some((option) => option.id === selectedId)) return options
  const saved = content.find((item) => item.id === selectedId)
  const title = !saved ? 'محتوای حذف‌شده' : isActive(saved) ? saved.title : `${saved.title} (در سطل زباله)`
  return [...options, { id: selectedId, title }]
}

/** On leaving a box, a valid whole number is shown with Persian digits and separators; anything else stays. */
function formatOnBlur(value: string): string | null {
  const number = parseNumericInput(value)
  return number !== null && number >= 0 && Number.isInteger(number) ? formatNumber(number, 0) : null
}

function AnalyticsForm({ month, records }: { month: JalaliMonth; records: readonly MonthlyAnalytics[] }) {
  const { data, create, update, softDelete } = useApp()
  const toast = useToast()
  const id = useId()
  const [form, setForm] = useState<FormState>(() => toForm(records))
  const [errors, setErrors] = useState<FormErrors>({})
  const [isSaving, setIsSaving] = useState(false)

  // Published content of this month (archived cards included), for the top content choice.
  const publishedThisMonth = getPublishedContentOfMonth(data.content, month)

  const setField = (platform: ContentPlatform, key: keyof PlatformForm, value: string) => {
    setForm((current) => ({ ...current, [platform]: { ...current[platform], [key]: value } }))
    setErrors((current) => ({ ...current, [`${platform}.${key}`]: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    const nextErrors: FormErrors = {}
    const parsed = {} as Record<ContentPlatform, Record<NumericField, number> & { isFilled: boolean }>

    for (const platform of PLATFORMS) {
      const values = {} as Record<NumericField, number>
      let isFilled = false
      for (const { key } of NUMERIC_FIELDS) {
        const raw = form[platform][key].trim()
        if (!raw) {
          values[key] = 0
          continue
        }
        const number = parseNumericInput(raw)
        if (number === null || number < 0 || !Number.isInteger(number)) {
          nextErrors[`${platform}.${key}`] = 'یک عدد صحیح و مثبت وارد کنید.'
          continue
        }
        values[key] = number
        isFilled = true
      }
      parsed[platform] = { ...values, isFilled }
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setIsSaving(true)
    try {
      const monthStart = jalaliMonthStartISO(month)
      let changedCount = 0
      for (const platform of PLATFORMS) {
        const values = parsed[platform]
        const existing = records.find((record) => record.platform === platform)
        const fields = {
          views: values.views,
          reach: values.reach,
          interactions: values.interactions,
          followers: values.followers,
          inquiries: values.inquiries,
          topContentId: form[platform].topContentId || null,
          note: form[platform].note.trim(),
        }
        const isEmpty = !values.isFilled && !fields.note && !fields.topContentId
        if (existing) {
          // Untouched platforms are not written again, so their history is not filled with empty edits.
          if (!hasAnalyticsChanged(existing, fields)) continue
          // Every box of a saved platform emptied: the record goes to the trash instead of reading as zeros.
          if (isEmpty) await softDelete('analytics', existing.id)
          else await update('analytics', existing.id, fields)
          changedCount += 1
        } else if (!isEmpty) {
          await create('analytics', { monthStart, platform, ...fields })
          changedCount += 1
        }
      }
      if (changedCount) toast.success(`آمار ${formatJalaliMonth(month)} ذخیره شد.`)
      else toast.success('تغییری برای ذخیره وجود ندارد.')
    } catch {
      toast.error('ذخیره آمار انجام نشد. دوباره تلاش کنید.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {PLATFORMS.map((platform, index) => (
          <fieldset
            key={platform}
            style={{ animationDelay: `${index * 55}ms` }}
            className="studio-card-hover min-w-0 rounded-xl border border-edge bg-surface p-4 shadow-card motion-safe:animate-card-in"
          >
            <legend className="sr-only">{PLATFORM_LABELS[platform]}</legend>
            <h3
              aria-hidden
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${PLATFORM_ACCENTS[platform].badge}`}
            >
              <span className={`size-1.5 rounded-full ${PLATFORM_ACCENTS[platform].dot}`} />
              {PLATFORM_LABELS[platform]}
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {NUMERIC_FIELDS.map(({ key, persian, label }) => {
                const fieldId = `${id}-${platform}-${key}`
                const error = errors[`${platform}.${key}`]
                return (
                  <Field
                    key={key}
                    label={<MetricLabel persian={persian(platform)} english={label(platform)} />}
                    htmlFor={fieldId}
                    error={error}
                    className={key === 'inquiries' ? 'col-span-2' : ''}
                  >
                    <input
                      id={fieldId}
                      inputMode="numeric"
                      dir="ltr"
                      value={form[platform][key]}
                      onChange={(event) => setField(platform, key, event.target.value)}
                      onBlur={(event) => {
                        const formatted = formatOnBlur(event.target.value)
                        if (formatted !== null && formatted !== event.target.value) {
                          setField(platform, key, formatted)
                        }
                      }}
                      aria-invalid={Boolean(error)}
                      autoComplete="off"
                      className={`${INPUT} border-edge bg-subtle/40 text-end text-base font-semibold tabular-nums hover:border-input-border-hover hover:bg-input focus:bg-input sm:text-base`}
                    />
                  </Field>
                )
              })}
              <Field
                label={<MetricLabel persian="محتوای برتر" english={ANALYTICS_METRIC_LABELS.topContent} />}
                htmlFor={`${id}-${platform}-top`}
                className="col-span-2"
              >
                <select
                  id={`${id}-${platform}-top`}
                  value={form[platform].topContentId}
                  onChange={(event) => setField(platform, 'topContentId', event.target.value)}
                  className={INPUT}
                >
                  <option value="">انتخاب نشده</option>
                  {topContentOptions(publishedThisMonth, data.content, platform, form[platform].topContentId).map(
                    (option) => (
                      <option key={option.id} value={option.id}>
                        {option.title}
                      </option>
                    ),
                  )}
                </select>
              </Field>
              <Field
                label={<MetricLabel persian="نکته کلیدی" english={ANALYTICS_METRIC_LABELS.keyInsight} />}
                htmlFor={`${id}-${platform}-note`}
                className="col-span-2"
              >
                <textarea
                  id={`${id}-${platform}-note`}
                  rows={2}
                  value={form[platform].note}
                  onChange={(event) => setField(platform, 'note', event.target.value)}
                  className={TEXTAREA}
                />
              </Field>
            </div>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <p className="text-xs text-ink-muted">
          عددها را با کیبورد فارسی یا انگلیسی وارد کنید؛ هر دو پذیرفته می‌شود.
        </p>
        <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
          {`ذخیره آمار ${formatJalaliMonth(month)}`}
        </button>
      </div>
    </form>
  )
}
