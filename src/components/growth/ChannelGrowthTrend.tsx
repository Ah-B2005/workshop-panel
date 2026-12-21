import { CalendarClock, Eye, LineChart, Plus, Send, Trash2, Users, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import {
  CHANNEL_COUNT_LABELS,
  GROWTH_BASELINE_LABEL,
  GROWTH_EXPORT_LABEL,
  GROWTH_RANGE_LABELS,
  GROWTH_READING_KIND_LABELS,
  GROWTH_TREND_TITLE,
  OFF_CYCLE_READING_LABEL,
  PLATFORM_LABELS,
  SET_GROWTH_BASELINE_LABEL,
} from '../../constants/labels'
import { getUserName } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { ChannelGrowthSnapshot, ContentPlatform, ISODate } from '../../types'
import {
  buildGrowthTimeline,
  filterGrowthRows,
  formatChannelCount,
  getGrowthBaseline,
  getGrowthSnapshots,
  GROWTH_PLATFORMS,
  growthRangeLabel,
  isValidGrowthRange,
  resolveGrowthPreset,
  summarizeGrowthRange,
  type GrowthRange,
  type GrowthRangePreset,
} from '../../utils/channelGrowth'
import { formatChannelDelta } from '../../utils/channelGrowth'
import { formatJalali } from '../../utils/jalali'
import { channelGrowthReadOnlyText } from '../../utils/permissions'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { KpiCard, type KpiTone } from '../KpiCard'
import { ExcelExportButton } from '../sales/ExcelExportButton'
import { buttonClass, CARD, EmptyState, SegmentedControl } from '../ui'
import { GrowthDeltaPill } from './GrowthFields'
import { GrowthBaselineModal, OffCycleReadingModal } from './GrowthReadingModals'
import { useChannelGrowthActions } from './useChannelGrowthActions'

const PLATFORM_TILES: Record<ContentPlatform, { icon: LucideIcon; tone: KpiTone; stroke: string }> = {
  instagram: { icon: Users, tone: 'rose', stroke: 'var(--tone-crimson-dot)' },
  telegram: { icon: Send, tone: 'sky', stroke: 'var(--tone-sky-dot)' },
  bale: { icon: Users, tone: 'emerald', stroke: 'var(--tone-emerald-dot)' },
}

interface SparkPoint {
  date: ISODate
  value: number
  delta: number | null
}

/**
 * Full-width, taller (`h-12`) pure-SVG growth chart with:
 * - One-time `IntersectionObserver` (`threshold: 0.2`) draw-in animation via `pathLength="100"`
 * - Interactive RTL-safe hover crosshair (`getBoundingClientRect().left` because SVG X always runs LTR)
 * - Live readout callback reporting the hovered week's exact date, count, and delta
 */
function GrowthSparkline({
  points: data,
  color,
  isVisible,
  staggerMs,
  onHover,
}: {
  points: readonly SparkPoint[]
  color: string
  isVisible: boolean
  staggerMs: number
  onHover: (point: SparkPoint | null) => void
}) {
  const uid = useId().replace(/:/g, '')
  const svgRef = useRef<SVGSVGElement>(null)
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  if (data.length < 2) return null

  const values = data.map((d) => d.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const width = 240
  const height = 48
  const padX = 6
  const padY = 8
  const coords = data.map((d, idx) => {
    const x = padX + (idx / (data.length - 1)) * (width - padX * 2)
    const y = span === 0 ? height / 2 : padY + (1 - (d.value - min) / span) * (height - padY * 2)
    return { x, y }
  })
  const linePath = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)} ${height} L${coords[0].x.toFixed(1)} ${height}Z`
  const last = coords[coords.length - 1]
  const activeCoord = activeIdx !== null ? coords[activeIdx] : null

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0) return
    // SVG X coordinate always runs left-to-right regardless of document dir="rtl"
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const idx = Math.round(ratio * (data.length - 1))
    setActiveIdx(idx)
    onHover(data[idx] ?? null)
  }

  const handlePointerLeave = () => {
    setActiveIdx(null)
    onHover(null)
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-hidden="true"
      className="h-12 w-full cursor-crosshair overflow-visible"
    >
      <defs>
        <linearGradient id={`${uid}-sp`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={color} stopOpacity="0.24" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={areaPath}
        fill={`url(#${uid}-sp)`}
        className={isVisible ? 'spark-area-drawn' : 'spark-area-hidden'}
        style={isVisible ? { animationDelay: `${staggerMs + 220}ms` } : undefined}
      />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
        className={isVisible ? 'spark-line-drawn' : 'spark-line-hidden'}
        style={isVisible ? { animationDelay: `${staggerMs}ms` } : undefined}
      />
      {activeCoord ? (
        <>
          <line
            x1={activeCoord.x}
            y1={2}
            x2={activeCoord.x}
            y2={height}
            stroke={color}
            strokeOpacity="0.45"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
          <circle cx={activeCoord.x} cy={activeCoord.y} r="4.5" fill={color} fillOpacity="0.24" />
          <circle cx={activeCoord.x} cy={activeCoord.y} r="2.8" fill={color} />
        </>
      ) : (
        <circle
          cx={last.x}
          cy={last.y}
          r="2.8"
          fill={color}
          className={isVisible ? 'spark-area-drawn' : 'spark-area-hidden'}
          style={isVisible ? { animationDelay: `${staggerMs + 680}ms` } : undefined}
        />
      )}
    </svg>
  )
}

function GrowthPlatformCard({
  platform,
  latest,
  latestDate,
  net,
  series,
  isVisible,
  staggerIndex,
}: {
  platform: ContentPlatform
  latest: number | null
  latestDate: ISODate | null
  net: number | null
  series: readonly SparkPoint[]
  isVisible: boolean
  staggerIndex: number
}) {
  const [hovered, setHovered] = useState<SparkPoint | null>(null)
  const displayValue = hovered ? formatChannelCount(hovered.value) : formatChannelCount(latest)
  const displayDelta = hovered ? hovered.delta : net
  const hintText = hovered
    ? `${formatJalali(hovered.date, 'long')}${hovered.delta !== null ? ` · تغییر: ${formatChannelDelta(hovered.delta)}` : ''}`
    : latestDate
      ? `آخرین ثبت: ${formatJalali(latestDate, 'long')} · رشد خالص در بازه`
      : 'در این بازه ثبت نشده'

  return (
    <KpiCard
      icon={PLATFORM_TILES[platform].icon}
      tone={PLATFORM_TILES[platform].tone}
      staggerIndex={staggerIndex}
      label={CHANNEL_COUNT_LABELS[platform]}
      value={displayValue}
      badge={<GrowthDeltaPill delta={displayDelta} />}
      hint={<span className="tabular-nums">{hintText}</span>}
    >
      <GrowthSparkline
        points={series}
        color={PLATFORM_TILES[platform].stroke}
        isVisible={isVisible}
        staggerMs={staggerIndex * 120}
        onHover={setHovered}
      />
    </KpiCard>
  )
}

const PRESET_OPTIONS: readonly { value: GrowthRangePreset; label: string }[] = [
  { value: 'last3', label: GROWTH_RANGE_LABELS.last3 },
  { value: 'last6', label: GROWTH_RANGE_LABELS.last6 },
  { value: 'all', label: GROWTH_RANGE_LABELS.all },
  { value: 'custom', label: GROWTH_RANGE_LABELS.custom },
]

/**
 * `روند رشد هفتگی کانال‌ها` in `آنالیز ماهانه`: the shaded baseline row, then every reading of the chosen range
 * with its green/red deltas (always measured against the point just before it on the whole timeline), an
 * off-cycle reading, `تنظیم مبنا` and the `.xlsx` export. Logging, the baseline and deleting follow
 * `permissions.ts`; the export and the view are the same for all three members.
 */
export function ChannelGrowthTrend() {
  const { data } = useApp()
  const today = useToday()
  const toast = useToast()
  const titleId = useId()
  const { canLogGrowth, canSetGrowthBaseline, canDeleteGrowthSnapshot } = usePermissions()
  const { deleteReading } = useChannelGrowthActions()
  const [preset, setPreset] = useState<GrowthRangePreset>('last3')
  const [customFrom, setCustomFrom] = useState<ISODate | null>(null)
  const [customTo, setCustomTo] = useState<ISODate | null>(null)
  const [dialog, setDialog] = useState<'offCycle' | 'baseline' | null>(null)
  const [chartsVisible, setChartsVisible] = useState(
    () => typeof IntersectionObserver !== 'function',
  )
  const chartsRef = useRef<HTMLDivElement>(null)
  const isDeleting = useRef(false)

  useEffect(() => {
    if (chartsVisible) return
    const node = chartsRef.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setChartsVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.2 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [chartsVisible])

  const baseline = getGrowthBaseline(data.settings)
  const timeline = buildGrowthTimeline(baseline, getGrowthSnapshots(data.settings))
  const range: GrowthRange =
    preset === 'custom' ? { from: customFrom, to: customTo } : resolveGrowthPreset(preset, today)
  const isRangeValid = isValidGrowthRange(range)
  const rows = isRangeValid ? filterGrowthRows(timeline, range) : []
  const summary = summarizeGrowthRange(rows)
  const hasAnything = baseline !== null || timeline.length > 0

  const handleDelete = async (snapshot: ChannelGrowthSnapshot) => {
    if (isDeleting.current) return
    isDeleting.current = true
    try {
      await deleteReading(snapshot)
    } finally {
      isDeleting.current = false
    }
  }

  const handleExport = async (): Promise<boolean> => {
    if (!isRangeValid) {
      toast.error('ابتدای بازه باید پیش از پایان آن باشد.')
      return false
    }
    if (!baseline && rows.length === 0) {
      toast.error('برای این بازه آماری ثبت نشده است.')
      return false
    }
    const { downloadGrowthTrendWorkbook } = await import('../../utils/reportWorkbooks')
    downloadGrowthTrendWorkbook(data.settings, range, today)
    return true
  }

  return (
    <section aria-labelledby={titleId} className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge-subtle px-4 py-3">
        <div className="min-w-0">
          <h3 id={titleId} className="flex items-center gap-2 text-sm font-semibold text-ink">
            <LineChart aria-hidden className="size-4 text-accent-text" />
            {GROWTH_TREND_TITLE}
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            هر تغییر نسبت به آمار پیش از خودش سنجیده می‌شود، حتی وقتی آن آمار بیرون از بازه انتخابی است.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canLogGrowth && (
            <button type="button" onClick={() => setDialog('offCycle')} className={buttonClass('secondary', 'sm')}>
              <Plus aria-hidden className="size-4" />
              {OFF_CYCLE_READING_LABEL}
            </button>
          )}
          {canSetGrowthBaseline && (
            <button type="button" onClick={() => setDialog('baseline')} className={buttonClass('secondary', 'sm')}>
              <CalendarClock aria-hidden className="size-4" />
              {SET_GROWTH_BASELINE_LABEL}
            </button>
          )}
          <ExcelExportButton label={GROWTH_EXPORT_LABEL} onExport={handleExport} size="sm" />
        </div>
      </div>

      <div className="space-y-4 p-4">
        {!canLogGrowth && (
          <p
            role="note"
            className="flex items-start gap-2 rounded-lg bg-tone-sky-bg px-3 py-2 text-sm leading-6 text-tone-sky-text ring-1 ring-tone-sky-border ring-inset"
          >
            <Eye aria-hidden className="mt-1 size-4 shrink-0 text-tone-sky-dot" />
            {channelGrowthReadOnlyText()}
          </p>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <SegmentedControl label="بازه روند رشد" options={PRESET_OPTIONS} value={preset} onChange={setPreset} />
          {preset === 'custom' && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-44">
                <JalaliDatePicker
                  label="از تاریخ"
                  value={customFrom}
                  onChange={setCustomFrom}
                  max={customTo ?? undefined}
                  isClearable
                />
              </div>
              <div className="w-44">
                <JalaliDatePicker
                  label="تا تاریخ"
                  value={customTo}
                  onChange={setCustomTo}
                  min={customFrom ?? undefined}
                  isClearable
                />
              </div>
            </div>
          )}
        </div>
        {isRangeValid ? (
          <p className="text-xs text-ink-muted">{`بازه: ${growthRangeLabel(range)}`}</p>
        ) : (
          <p role="alert" className="text-xs text-tone-crimson-text">
            ابتدای بازه باید پیش از پایان آن باشد.
          </p>
        )}

        {!hasAnything ? (
          <EmptyState
            icon={LineChart}
            title="هنوز آماری برای کانال‌ها ثبت نشده است"
            description="آمار هر هفته در کارت جلسه چهارشنبه ثبت می‌شود؛ مبنای رشد را بیک‌محمدلو تنظیم می‌کند."
          />
        ) : (
          <>
            <div ref={chartsRef} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {GROWTH_PLATFORMS.map((platform, idx) => {
                const entry = summary[platform]
                const series: SparkPoint[] = [
                  ...(baseline && typeof baseline.counts[platform] === 'number'
                    ? [{ date: baseline.date, value: baseline.counts[platform]!, delta: null }]
                    : []),
                  ...rows.flatMap((row) =>
                    typeof row.snapshot.counts[platform] === 'number'
                      ? [
                          {
                            date: row.snapshot.date,
                            value: row.snapshot.counts[platform]!,
                            delta: row.deltas[platform],
                          },
                        ]
                      : [],
                  ),
                ]
                return (
                  <GrowthPlatformCard
                    key={platform}
                    platform={platform}
                    latest={entry.latest}
                    latestDate={entry.latestDate}
                    net={entry.net}
                    series={series}
                    isVisible={chartsVisible}
                    staggerIndex={idx}
                  />
                )
              })}
            </div>

            <div className="overflow-x-auto rounded-lg ring-1 ring-edge ring-inset">
              <table className="w-full min-w-[46rem] text-sm">
                <caption className="sr-only">{GROWTH_TREND_TITLE}</caption>
                <thead className="bg-subtle text-xs text-ink-secondary">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 text-start font-medium">
                      تاریخ
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-start font-medium">
                      نوع ثبت
                    </th>
                    {GROWTH_PLATFORMS.map((platform) => (
                      <th key={platform} scope="col" className="px-3 py-2.5 text-start font-medium">
                        {PLATFORM_LABELS[platform]}
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-2.5 text-start font-medium">
                      یادداشت
                    </th>
                    {canDeleteGrowthSnapshot && (
                      <th scope="col" className="px-3 py-2.5 text-end font-medium">
                        <span className="sr-only">کارها</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-edge-subtle">
                  {baseline && (
                    <tr className="relative bg-subtle/80 text-ink">
                      <td className="relative px-3 py-2.5 ps-4 whitespace-nowrap font-medium">
                        <span aria-hidden className="absolute inset-y-1.5 start-0 w-[2px] rounded-full bg-accent" />
                        {formatJalali(baseline.date, 'long')}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center rounded-full border border-accent-border bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-text">
                          {GROWTH_BASELINE_LABEL}
                        </span>
                      </td>
                      {GROWTH_PLATFORMS.map((platform) => (
                        <td key={platform} className="px-3 py-2.5 font-semibold text-ink tabular-nums">
                          {formatChannelCount(baseline.counts[platform])}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-xs leading-6 text-ink-secondary">
                        {baseline.note ? `${baseline.note} — ` : ''}
                        {`تنظیم: ${getUserName(baseline.setBy)}`}
                      </td>
                      {canDeleteGrowthSnapshot && <td />}
                    </tr>
                  )}
                  {rows.map((row) => (
                    <tr key={row.snapshot.id} className="studio-row-hover group align-top">
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink">
                        {formatJalali(row.snapshot.date, 'long')}
                      </td>
                      <td className="px-3 py-2.5 text-ink-secondary">
                        {row.snapshot.sessionKey ? GROWTH_READING_KIND_LABELS.session : GROWTH_READING_KIND_LABELS.offCycle}
                      </td>
                      {GROWTH_PLATFORMS.map((platform) => (
                        <td key={platform} className="px-3 py-2.5">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-ink tabular-nums">
                              {formatChannelCount(row.snapshot.counts[platform])}
                            </span>
                            {row.snapshot.counts[platform] !== null && row.deltas[platform] !== null && (
                              <GrowthDeltaPill delta={row.deltas[platform]} />
                            )}
                          </span>
                        </td>
                      ))}
                      <td className="max-w-64 px-3 py-2.5 text-xs leading-6 whitespace-pre-line text-ink-secondary">
                        {row.snapshot.note || '—'}
                        <span className="block text-ink-muted">{`ثبت: ${getUserName(row.snapshot.recordedBy)}`}</span>
                      </td>
                      {canDeleteGrowthSnapshot && (
                        <td className="px-3 py-1.5 text-end">
                          <button
                            type="button"
                            onClick={() => handleDelete(row.snapshot)}
                            aria-label={`حذف آمار ${formatJalali(row.snapshot.date, 'long')}`}
                            title="حذف آمار"
                            className="quiet-action inline-flex size-10 items-center justify-center rounded-lg text-ink-muted hover:bg-tone-crimson-bg hover:text-tone-crimson-text"
                          >
                            <Trash2 aria-hidden className="size-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={canDeleteGrowthSnapshot ? 7 : 6} className="px-3 py-6 text-center text-sm text-ink-muted">
                        در این بازه آماری ثبت نشده است.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* A switch of member closes a dialog the new member may not use, on the very next render. */}
      {dialog === 'offCycle' && canLogGrowth && <OffCycleReadingModal onClose={() => setDialog(null)} />}
      {dialog === 'baseline' && canSetGrowthBaseline && <GrowthBaselineModal onClose={() => setDialog(null)} />}
    </section>
  )
}
