import { ChartColumn, ClipboardCopy, Landmark, Percent, ReceiptText, Scale, Wallet } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import {
  CLIENT_PACKAGE_EXPORT_LABEL,
  COMMISSION_LABEL,
  LEDGER_MODE_LABELS,
  PRINT_CATEGORY_RATE_LABELS,
  RETAINER_LABEL,
  SIDE_EXPENSES_LABEL,
} from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { JalaliMonthKey, Lead } from '../../types'
import { copyText } from '../../utils/clipboard'
import { monthKeyOf } from '../../utils/finance'
import {
  buildArrearsFromContext,
  buildLedgerContext,
  isScheduleMonthKey,
  listLedgerMonths,
  monthlyLedgerOf,
  type LedgerContext,
} from '../../utils/financeSelectors'
import { formatNumber, formatToman, TOMAN_UNIT, toPersianDigits } from '../../utils/format'
import { formatJalaliMonthKey } from '../../utils/jalali'
import { buildSettlementMessage } from '../../utils/salesTemplates'
import { KpiCard, MeterBar } from '../KpiCard'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD, INPUT, SegmentedControl } from '../ui'
import { ArrearsPanel } from './ArrearsPanel'
import { ExcelExportButton } from './ExcelExportButton'
import { ExpensesSection } from './ExpensesSection'
import { LedgerOrdersTable } from './LedgerOrdersTable'
import { RangeReportPanel } from './RangeReportPanel'
import { RetainerPanel } from './RetainerPanel'

type LedgerMode = 'monthly' | 'range'

/**
 * دفتر کل مالی و تسویه. Every figure on this tab, in the copied statement and in both Excel files comes from
 * one place (`financeSelectors.ts`): the screen can never say one thing and the file another. Two views:
 * `صورتحساب ماهانه` (one month, with the arrears of earlier months above it, whatever month is picked) and
 * `گزارش بازه‌ای (داخلی تیم)`.
 */
export function FinanceLedgerTab({ onOpenLead }: { onOpenLead: (lead: Lead) => void }) {
  const { data } = useApp()
  const today = useToday()
  const currentMonth = monthKeyOf(today)
  const [mode, setMode] = useState<LedgerMode>('monthly')
  const context = useMemo(() => buildLedgerContext(data, currentMonth), [data, currentMonth])

  return (
    <div className="space-y-5">
      <SegmentedControl
        label="نوع گزارش مالی"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'monthly', label: LEDGER_MODE_LABELS.monthly, icon: ReceiptText },
          { value: 'range', label: LEDGER_MODE_LABELS.range, icon: ChartColumn },
        ]}
      />
      {mode === 'monthly' ? (
        <MonthlyStatement context={context} onOpenLead={onOpenLead} />
      ) : (
        <RangeReportPanel context={context} />
      )}
    </div>
  )
}

function MonthlyStatement({ context, onOpenLead }: { context: LedgerContext; onOpenLead: (lead: Lead) => void }) {
  const { data } = useApp()
  const toast = useToast()
  const { hasSalesAccess, hasSalesAccessNow } = usePermissions()
  const periodId = useId()
  const { currentMonth } = context
  const [picked, setPicked] = useState<JalaliMonthKey>(currentMonth)
  const months = listLedgerMonths(context)
  // A month that left the list (its only record deleted) falls back to the current one.
  const month = months.includes(picked) ? picked : currentMonth
  const ledger = monthlyLedgerOf(context, month)
  const arrears = buildArrearsFromContext(context)
  const monthLabel = formatJalaliMonthKey(month)
  const unsettledCommission = ledger.commissionTotal - ledger.commissionSettled

  const handleCopyStatement = async () => {
    if (!hasSalesAccessNow()) return
    const isCopied = await copyText(buildSettlementMessage(ledger))
    if (isCopied) toast.success(`صورت‌حساب ${monthLabel} کپی شد؛ آماده ارسال برای کارفرما.`)
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  const handleExport = async (): Promise<boolean> => {
    const { downloadMonthlyWorkbook } = await import('../../utils/ledgerWorkbooks')
    // The engine loads on demand: a switch of member meanwhile downloads nothing.
    if (!hasSalesAccessNow()) return false
    downloadMonthlyWorkbook(ledger)
    return true
  }

  /**
   * `خروجی پکیج جامع ماهانه کارفرما` (Batch 4), for the month picked above: the statement (this ledger, the very
   * figures on screen), the month's publication schedule and its channel growth. Checked again after the engine
   * loads, with the member signed in at that moment.
   */
  const handlePackageExport = async (): Promise<boolean> => {
    const { downloadClientPackage } = await import('../../utils/reportWorkbooks')
    if (!hasSalesAccessNow()) return false
    downloadClientPackage({ ledger, contents: data.content, settings: data.settings, analytics: data.analytics })
    return true
  }

  return (
    <div className="space-y-5">
      <ArrearsPanel arrears={arrears} />

      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={periodId} className="text-sm font-medium text-slate-700">
            ماه صورتحساب
          </label>
          <select
            id={periodId}
            value={month}
            onChange={(event) => {
              const value = event.target.value
              if (isScheduleMonthKey(value)) setPicked(value)
            }}
            className={`${INPUT} w-auto min-w-40`}
          >
            {months.map((option) => (
              <option key={option} value={option}>
                {formatJalaliMonthKey(option)}
                {option === currentMonth ? ' (ماه جاری)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleCopyStatement} className={buttonClass('primary')}>
            <ClipboardCopy aria-hidden className="size-4" />
            کپی صورت‌حساب ماهانه برای کارفرما
          </button>
          <ExcelExportButton label="خروجی اکسل" onExport={handleExport} />
          {hasSalesAccess && <ExcelExportButton label={CLIENT_PACKAGE_EXPORT_LABEL} onExport={handlePackageExport} />}
        </div>
      </div>

      <section aria-label={`خلاصه مالی ${monthLabel}`} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={Wallet}
          tone="indigo"
          label="درآمد کل ماه"
          value={formatNumber(ledger.revenueTotal, 0)}
          unit={TOMAN_UNIT}
          hint={`${RETAINER_LABEL} ${formatToman(ledger.retainerAmount)} و ${COMMISSION_LABEL} ${formatToman(
            ledger.commissionTotal,
          )}`}
        >
          <MeterBar
            label={`${formatToman(ledger.settledTotal)} از ${formatToman(ledger.revenueTotal)} تسویه شده است`}
            max={ledger.revenueTotal}
            segments={[{ value: ledger.settledTotal, className: 'bg-emerald-500' }]}
          />
          <p className="mt-1.5 text-xs text-slate-500">
            تسویه‌شده {formatToman(ledger.settledTotal)}، مانده {formatToman(ledger.remaining)}
          </p>
        </KpiCard>

        <KpiCard
          icon={Percent}
          tone="emerald"
          label="سهم پورسانت فروش"
          value={formatNumber(ledger.commissionTotal, 0)}
          unit={TOMAN_UNIT}
          badge={<StatusPill tone="slate">{toPersianDigits(`${ledger.orders.length} سفارش`)}</StatusPill>}
          hint={`از ${formatToman(ledger.orderValueTotal)} فروش قطعی`}
        >
          {unsettledCommission > 0 ? (
            <StatusPill tone="amber">تسویه‌نشده: {formatToman(unsettledCommission)}</StatusPill>
          ) : (
            ledger.orders.length > 0 && <StatusPill tone="emerald">همه تسویه‌شده</StatusPill>
          )}
        </KpiCard>

        <KpiCard
          icon={ReceiptText}
          tone="amber"
          label={SIDE_EXPENSES_LABEL}
          value={formatNumber(ledger.expenseTotal, 0)}
          unit={TOMAN_UNIT}
          badge={<StatusPill tone="slate">{toPersianDigits(`${ledger.expenses.length} مورد`)}</StatusPill>}
          hint={ledger.expenses.length > 0 ? 'طراح، تبلیغات، ایاب‌وذهاب و...' : 'هزینه‌ای در این ماه ثبت نشده است.'}
        />

        <KpiCard
          icon={Scale}
          tone={ledger.net < 0 ? 'rose' : 'sky'}
          label="خالص دریافتی تیم"
          value={formatNumber(ledger.net, 0)}
          unit={TOMAN_UNIT}
          hint={
            ledger.net < 0
              ? 'هزینه‌های این ماه از درآمد آن بیشتر است.'
              : ledger.revenueTotal === 0
                ? 'هنوز درآمدی در این ماه ثبت نشده است.'
                : 'درآمد کل منهای هزینه‌های جانبی'
          }
        />
      </section>

      <section aria-labelledby="income-title" className={CARD}>
        <header className="px-4 py-3">
          <h2 id="income-title" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Landmark aria-hidden className="size-4.5 text-indigo-600" />
            حق‌الزحمه ثابت و سفارش‌های درصدی
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {`${RETAINER_LABEL} طبق نرخ قرارداد، به‌علاوه پورسانت هر سفارش قطعی (${PRINT_CATEGORY_RATE_LABELS.standard}، ${PRINT_CATEGORY_RATE_LABELS.metal}).`}
          </p>
        </header>
        <div className="px-4 pb-4">
          <RetainerPanel line={ledger.retainer} currentMonth={currentMonth} />
        </div>
        <LedgerOrdersTable
          lines={ledger.orders}
          totals={{
            orderValue: ledger.orderValueTotal,
            commission: ledger.commissionTotal,
            settled: ledger.commissionSettled,
          }}
          onOpenLead={onOpenLead}
        />
      </section>

      <ExpensesSection expenses={ledger.expenses.map((line) => line.entry)} />
    </div>
  )
}
