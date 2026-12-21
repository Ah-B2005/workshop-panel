import { BadgeCheck, CalendarRange, ReceiptText, Scale, Wallet } from 'lucide-react'
import { useId, useState } from 'react'
import { EXPENSE_CATEGORY_LABELS, LEAD_SOURCE_LABELS, PRINT_CATEGORY_OPTION_LABELS } from '../../constants/labels'
import { usePermissions } from '../../hooks/usePermissions'
import type { JalaliMonthKey } from '../../types'
import {
  buildRangeReportFromContext,
  isScheduleMonthKey,
  listLedgerMonths,
  RANGE_PRESET_LABELS,
  resolveRangePreset,
  type LedgerContext,
  type RangePreset,
  type ShareRow,
} from '../../utils/financeSelectors'
import { formatNumber, formatToman, TOMAN_UNIT, toPersianDigits } from '../../utils/format'
import { formatJalaliMonthKey } from '../../utils/jalali'
import { KpiCard } from '../KpiCard'
import { StatusPill } from '../StatusPill'
import { CARD, ChipToggle, SELECT_AUTO } from '../ui'
import { ExcelExportButton } from './ExcelExportButton'

const PRESETS: readonly RangePreset[] = ['last3', 'last6', 'all']

type Selection = { kind: 'preset'; preset: RangePreset } | { kind: 'custom'; from: JalaliMonthKey; to: JalaliMonthKey }

/**
 * `گزارش بازه‌ای (داخلی تیم)`: several months side by side, for the team only (never sent to the client). The
 * fixed fee counts only in the contract's active months, and the averages divide by those months (at least 1).
 */
export function RangeReportPanel({ context }: { context: LedgerContext }) {
  const fromId = useId()
  const toId = useId()
  const { hasSalesAccessNow } = usePermissions()
  const [selection, setSelection] = useState<Selection>({ kind: 'preset', preset: 'last3' })
  const months = listLedgerMonths(context)
  const range = selection.kind === 'preset' ? resolveRangePreset(selection.preset, context) : selection
  const report = buildRangeReportFromContext(context, range.from, range.to)
  const { totals, averages } = report
  const monthOptions = months.includes(report.from) && months.includes(report.to) ? months : [...new Set([report.to, ...months, report.from])]

  const setCustom = (patch: Partial<{ from: JalaliMonthKey; to: JalaliMonthKey }>) =>
    setSelection({ kind: 'custom', from: patch.from ?? report.from, to: patch.to ?? report.to })

  const handleExport = async () => {
    const { downloadRangeWorkbook } = await import('../../utils/ledgerWorkbooks')
    // The engine loads on demand: a switch of member meanwhile downloads nothing.
    if (hasSalesAccessNow()) downloadRangeWorkbook(report)
  }

  return (
    <div className="space-y-5">
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-2.5 p-3 xl:flex-nowrap`}>
        <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
          <div role="group" aria-label="بازه آماده" className="flex shrink-0 flex-wrap gap-1.5 xl:flex-nowrap">
            {PRESETS.map((preset) => (
              <ChipToggle
                key={preset}
                isSelected={selection.kind === 'preset' && selection.preset === preset}
                onClick={() => setSelection({ kind: 'preset', preset })}
              >
                {RANGE_PRESET_LABELS[preset]}
              </ChipToggle>
            ))}
          </div>
          <span aria-hidden className="hidden h-5 w-px bg-edge xl:inline-block" />
          <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
            <label htmlFor={fromId} className="shrink-0 text-xs font-medium text-ink-secondary">
              از ماه
            </label>
            <select
              id={fromId}
              value={report.from}
              onChange={(event) => {
                if (isScheduleMonthKey(event.target.value)) setCustom({ from: event.target.value })
              }}
              className={`${SELECT_AUTO} w-[130px] shrink-0 sm:min-h-9 sm:text-xs`}
            >
              {monthOptions.map((option) => (
                <option key={option} value={option}>
                  {formatJalaliMonthKey(option)}
                </option>
              ))}
            </select>
            <label htmlFor={toId} className="shrink-0 text-xs font-medium text-ink-secondary">
              تا ماه
            </label>
            <select
              id={toId}
              value={report.to}
              onChange={(event) => {
                if (isScheduleMonthKey(event.target.value)) setCustom({ to: event.target.value })
              }}
              className={`${SELECT_AUTO} w-[130px] shrink-0 sm:min-h-9 sm:text-xs`}
            >
              {monthOptions.map((option) => (
                <option key={option} value={option}>
                  {formatJalaliMonthKey(option)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <ExcelExportButton label="خروجی اکسل گزارش بازه‌ای" onExport={handleExport} size="sm" />
      </div>

      <p className="flex items-center gap-2 text-xs text-ink-muted">
        <CalendarRange aria-hidden className="size-3.5" />
        {toPersianDigits(
          `${report.months.length} ماه، ${report.activeMonthCount} ماه فعال قرارداد؛ میانگین‌ها بر اساس ماه‌های فعال حساب می‌شوند.`,
        )}
      </p>

      <section aria-label="خلاصه بازه" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={Wallet}
          tone="indigo"
          label="درآمد کل بازه"
          value={formatNumber(totals.income, 0)}
          unit={TOMAN_UNIT}
          hint={`حق‌الزحمه ${formatToman(totals.retainer)} و پورسانت ${formatToman(totals.commission)}`}
        >
          <StatusPill tone="slate">میانگین ماهانه {formatToman(averages.income)}</StatusPill>
        </KpiCard>
        <KpiCard
          icon={ReceiptText}
          tone="amber"
          label="هزینه‌های جانبی بازه"
          value={formatNumber(totals.expenses, 0)}
          unit={TOMAN_UNIT}
          hint={`میانگین ماهانه ${formatToman(averages.expenses)}`}
        />
        <KpiCard
          icon={Scale}
          tone={totals.net < 0 ? 'rose' : 'sky'}
          label="خالص تیم در بازه"
          value={formatNumber(totals.net, 0)}
          unit={TOMAN_UNIT}
          isHighlighted
          hint={`میانگین ماهانه ${formatToman(averages.net)}`}
        />
        <KpiCard
          icon={BadgeCheck}
          tone="emerald"
          label="فروش قطعی بازه"
          value={formatNumber(totals.orderValue, 0)}
          unit={TOMAN_UNIT}
          badge={<StatusPill tone="slate">{toPersianDigits(`${totals.orderCount} سفارش`)}</StatusPill>}
          hint={
            totals.unsettled > 0
              ? `تسویه‌نشده: ${formatToman(totals.unsettled)}`
              : totals.orderCount > 0
                ? 'همه سفارش‌ها تسویه شده'
                : 'سفارشی در این بازه ثبت نشده'
          }
        />
      </section>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <ShareCard
          title="هزینه‌ها بر اساس دسته"
          rows={report.expenseCategories}
          labelOf={(key) => EXPENSE_CATEGORY_LABELS[key]}
          barClass="bg-tone-amber-dot"
        />
        <ShareCard
          title="فروش بر اساس منبع"
          rows={report.sources}
          labelOf={(key) => LEAD_SOURCE_LABELS[key]}
          barClass="bg-accent"
        />
        <ShareCard
          title="فروش بر اساس نوع پرینت"
          rows={report.printTypes}
          labelOf={(key) => PRINT_CATEGORY_OPTION_LABELS[key]}
          barClass="bg-tone-emerald-dot"
        />
      </div>

      <section aria-labelledby="range-months" className={`${CARD} overflow-hidden`}>
        <h2 id="range-months" className="px-4 py-3 text-base font-semibold text-ink">
          مقایسه ماهانه
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="border-y border-edge-subtle bg-subtle/70 text-xs font-medium text-ink-muted">
              <tr>
                {['ماه', 'سفارش', 'فروش قطعی', 'حق‌الزحمه', 'پورسانت', 'درآمد کل', 'هزینه‌ها', 'خالص', 'تسویه‌نشده'].map(
                  (label) => (
                    <th key={label} scope="col" className="px-3 py-2 text-start font-medium">
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-edge-subtle tabular-nums">
              {report.months.map((row) => (
                <tr key={row.month} className={row.isActiveMonth ? '' : 'text-ink-muted'}>
                  <th scope="row" className="px-3 py-2 text-start font-medium text-ink">
                    {formatJalaliMonthKey(row.month)}
                  </th>
                  <td className="px-3 py-2">{toPersianDigits(String(row.orderCount))}</td>
                  <td className="px-3 py-2">{formatNumber(row.orderValue, 0)}</td>
                  <td className="px-3 py-2">{formatNumber(row.retainer, 0)}</td>
                  <td className="px-3 py-2">{formatNumber(row.commission, 0)}</td>
                  <td className="px-3 py-2 font-semibold text-ink">{formatNumber(row.income, 0)}</td>
                  <td className="px-3 py-2">{formatNumber(row.expenses, 0)}</td>
                  <td className={`px-3 py-2 font-semibold ${row.net < 0 ? 'text-tone-crimson-text' : 'text-ink'}`}>
                    {formatNumber(row.net, 0)}
                  </td>
                  <td className={`px-3 py-2 ${row.unsettled > 0 ? 'text-tone-amber-text' : ''}`}>
                    {formatNumber(row.unsettled, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-edge bg-subtle/70 text-xs font-semibold text-ink tabular-nums">
              <tr>
                <th scope="row" className="px-3 py-2.5 text-start">
                  جمع کل بازه
                </th>
                <td className="px-3 py-2.5">{toPersianDigits(String(totals.orderCount))}</td>
                <td className="px-3 py-2.5">{formatNumber(totals.orderValue, 0)}</td>
                <td className="px-3 py-2.5">{formatNumber(totals.retainer, 0)}</td>
                <td className="px-3 py-2.5">{formatNumber(totals.commission, 0)}</td>
                <td className="px-3 py-2.5">{formatNumber(totals.income, 0)}</td>
                <td className="px-3 py-2.5">{formatNumber(totals.expenses, 0)}</td>
                <td className="px-3 py-2.5">{formatNumber(totals.net, 0)}</td>
                <td className="px-3 py-2.5">{formatNumber(totals.unsettled, 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="px-4 py-2 text-xs text-ink-muted">ارقام به {TOMAN_UNIT} است.</p>
      </section>
    </div>
  )
}

function ShareCard<K extends string>({
  title,
  rows,
  labelOf,
  barClass,
}: {
  title: string
  rows: readonly ShareRow<K>[]
  labelOf: (key: K) => string
  barClass: string
}) {
  return (
    <section aria-label={title} className={`${CARD} p-4`}>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {rows.length > 0 ? (
        <ul className="mt-3 space-y-3">
          {rows.map((row) => (
            <li key={row.key}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-ink-secondary">{labelOf(row.key)}</span>
                <span className="inline-flex items-baseline gap-1.5 text-ink-secondary tabular-nums">
                  <span>{formatToman(row.value)}</span>
                  <span dir="ltr" className="text-ink-muted tabular-nums">
                    {toPersianDigits(`${formatNumber(row.share, 1)}٪`)}
                  </span>
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-recessed ring-1 ring-edge/80 ring-inset" aria-hidden>
                <div className={`h-full rounded-full ${barClass}`} style={{ width: `${Math.min(100, Math.max(0, row.share))}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-ink-muted">در این بازه موردی ثبت نشده است.</p>
      )}
    </section>
  )
}
