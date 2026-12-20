import { CalendarClock, Eye, LineChart, Plus, Send, Trash2, Users, type LucideIcon } from 'lucide-react'
import { useId, useRef, useState } from 'react'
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
import { formatJalali } from '../../utils/jalali'
import { channelGrowthReadOnlyText } from '../../utils/permissions'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { KpiCard, type KpiTone } from '../KpiCard'
import { ExcelExportButton } from '../sales/ExcelExportButton'
import { buttonClass, CARD, EmptyState, SegmentedControl } from '../ui'
import { GrowthDeltaPill } from './GrowthFields'
import { GrowthBaselineModal, OffCycleReadingModal } from './GrowthReadingModals'
import { useChannelGrowthActions } from './useChannelGrowthActions'

const PLATFORM_TILES: Record<ContentPlatform, { icon: LucideIcon; tone: KpiTone }> = {
  instagram: { icon: Users, tone: 'rose' },
  telegram: { icon: Send, tone: 'sky' },
  bale: { icon: Users, tone: 'emerald' },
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
  const isDeleting = useRef(false)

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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <h3 id={titleId} className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <LineChart aria-hidden className="size-4 text-indigo-600" />
            {GROWTH_TREND_TITLE}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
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
            className="flex items-start gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm leading-6 text-sky-900 ring-1 ring-sky-200 ring-inset"
          >
            <Eye aria-hidden className="mt-1 size-4 shrink-0 text-sky-600" />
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
          <p className="text-xs text-slate-500">{`بازه: ${growthRangeLabel(range)}`}</p>
        ) : (
          <p role="alert" className="text-xs text-rose-700">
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
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {GROWTH_PLATFORMS.map((platform) => {
                const entry = summary[platform]
                return (
                  <KpiCard
                    key={platform}
                    icon={PLATFORM_TILES[platform].icon}
                    tone={PLATFORM_TILES[platform].tone}
                    label={CHANNEL_COUNT_LABELS[platform]}
                    value={formatChannelCount(entry.latest)}
                    badge={<GrowthDeltaPill delta={entry.net} />}
                    hint={
                      entry.latestDate
                        ? `آخرین ثبت: ${formatJalali(entry.latestDate, 'long')} · رشد خالص در بازه`
                        : 'در این بازه ثبت نشده'
                    }
                  />
                )
              })}
            </div>

            <div className="overflow-x-auto rounded-lg ring-1 ring-slate-200 ring-inset">
              <table className="w-full min-w-[46rem] text-sm">
                <caption className="sr-only">{GROWTH_TREND_TITLE}</caption>
                <thead className="bg-slate-50 text-xs text-slate-600">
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
                <tbody className="divide-y divide-slate-100">
                  {baseline && (
                    <tr className="bg-indigo-50/60 text-indigo-950">
                      <td className="px-3 py-2.5 whitespace-nowrap">{formatJalali(baseline.date, 'long')}</td>
                      <td className="px-3 py-2.5 font-medium">{GROWTH_BASELINE_LABEL}</td>
                      {GROWTH_PLATFORMS.map((platform) => (
                        <td key={platform} className="px-3 py-2.5 font-semibold tabular-nums">
                          {formatChannelCount(baseline.counts[platform])}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-xs leading-6 text-indigo-900/80">
                        {baseline.note ? `${baseline.note} — ` : ''}
                        {`تنظیم: ${getUserName(baseline.setBy)}`}
                      </td>
                      {canDeleteGrowthSnapshot && <td />}
                    </tr>
                  )}
                  {rows.map((row) => (
                    <tr key={row.snapshot.id} className="align-top">
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-900">
                        {formatJalali(row.snapshot.date, 'long')}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {row.snapshot.sessionKey ? GROWTH_READING_KIND_LABELS.session : GROWTH_READING_KIND_LABELS.offCycle}
                      </td>
                      {GROWTH_PLATFORMS.map((platform) => (
                        <td key={platform} className="px-3 py-2.5">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {formatChannelCount(row.snapshot.counts[platform])}
                            </span>
                            <GrowthDeltaPill delta={row.deltas[platform]} />
                          </span>
                        </td>
                      ))}
                      <td className="max-w-64 px-3 py-2.5 text-xs leading-6 whitespace-pre-line text-slate-600">
                        {row.snapshot.note || '—'}
                        <span className="block text-slate-400">{`ثبت: ${getUserName(row.snapshot.recordedBy)}`}</span>
                      </td>
                      {canDeleteGrowthSnapshot && (
                        <td className="px-3 py-1.5 text-end">
                          <button
                            type="button"
                            onClick={() => handleDelete(row.snapshot)}
                            aria-label={`حذف آمار ${formatJalali(row.snapshot.date, 'long')}`}
                            title="حذف آمار"
                            className="inline-flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 aria-hidden className="size-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={canDeleteGrowthSnapshot ? 7 : 6} className="px-3 py-6 text-center text-sm text-slate-500">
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
