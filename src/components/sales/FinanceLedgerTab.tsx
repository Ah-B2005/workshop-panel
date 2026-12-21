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
import { buttonClass, CARD, SegmentedControl, SELECT_AUTO } from '../ui'
import { ArrearsPanel } from './ArrearsPanel'
import { ExcelExportButton } from './ExcelExportButton'
import { ExpensesSection } from './ExpensesSection'
import { LedgerOrdersTable } from './LedgerOrdersTable'
import { RangeReportPanel } from './RangeReportPanel'
import { RetainerPanel } from './RetainerPanel'

type LedgerMode = 'monthly' | 'range'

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
      <div key={mode} className="motion-safe:animate-view-in">
        {mode === 'monthly' ? (
          <MonthlyStatement context={context} onOpenLead={onOpenLead} />
        ) : (
          <RangeReportPanel context={context} />
        )}
      </div>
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
    if (!hasSalesAccessNow()) return false
    downloadMonthlyWorkbook(ledger)
    return true
  }

  const handlePackageExport = async (): Promise<boolean> => {
    const { downloadClientPackage } = await import('../../utils/reportWorkbooks')
    if (!hasSalesAccessNow()) return false
    downloadClientPackage({ ledger, contents: data.content, settings: data.settings, analytics: data.analytics })
    return true
  }

  return (
    <div className="space-y-5">
      <ArrearsPanel arrears={arrears} />

      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-3.5`}>
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor={periodId} className="shrink-0 text-xs font-medium text-ink-secondary">
            ماه صورتحساب
          </label>
          <select
            id={periodId}
            value={month}
            onChange={(event) => {
              const value = event.target.value
              if (isScheduleMonthKey(value)) setPicked(value)
            }}
            className={`${SELECT_AUTO} w-[165px] shrink-0 sm:min-h-10 sm:text-sm`}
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

      <section aria-label={`خلاصه مالی ${monthLabel}`} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={Wallet}
          tone="indigo"
          label="درآمد کل ماه"
          value={formatNumber(ledger.revenueTotal, 0)}
          unit={TOMAN_UNIT}
          staggerIndex={0}
          hint={
            <span className="tabular-nums">
              {`${RETAINER_LABEL} ${formatToman(ledger.retainerAmount)} و ${COMMISSION_LABEL} ${formatToman(
                ledger.commissionTotal,
              )}`}
            </span>
          }
        >
          <MeterBar
            label={`${formatToman(ledger.settledTotal)} از ${formatToman(ledger.revenueTotal)} تسویه شده است`}
            max={ledger.revenueTotal}
            segments={[{ value: ledger.settledTotal, className: 'bg-tone-emerald-dot', shimmer: true }]}
          />
          <p className="mt-2 text-xs text-ink-muted tabular-nums">
            تسویه‌شده {formatToman(ledger.settledTotal)}، مانده {formatToman(ledger.remaining)}
          </p>
        </KpiCard>

        <KpiCard
          icon={Percent}
          tone="emerald"
          label="سهم پورسانت فروش"
          value={formatNumber(ledger.commissionTotal, 0)}
          unit={TOMAN_UNIT}
          staggerIndex={1}
          badge={<StatusPill tone="slate">{toPersianDigits(`${ledger.orders.length} سفارش`)}</StatusPill>}
          hint={<span className="tabular-nums">{`از ${formatToman(ledger.orderValueTotal)} فروش قطعی`}</span>}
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
          staggerIndex={2}
          badge={<StatusPill tone="slate">{toPersianDigits(`${ledger.expenses.length} مورد`)}</StatusPill>}
          hint={ledger.expenses.length > 0 ? 'طراح، تبلیغات، ایاب‌وذهاب و...' : 'هزینه‌ای در این ماه ثبت نشده است.'}
        />

        <KpiCard
          icon={Scale}
          tone={ledger.net < 0 ? 'rose' : 'sky'}
          label="خالص دریافتی تیم"
          value={formatNumber(ledger.net, 0)}
          unit={TOMAN_UNIT}
          staggerIndex={3}
          isHighlighted
          hint={
            ledger.net < 0
              ? 'هزینه‌های این ماه از درآمد آن بیشتر است.'
              : ledger.revenueTotal === 0
                ? 'هنوز درآمدی در این ماه ثبت نشده است.'
                : 'درآمد کل منهای هزینه‌های جانبی'
          }
        />
      </section>

      <section aria-labelledby="income-title" className={`${CARD} overflow-hidden`}>
        <header className="px-4 py-4 sm:px-5">
          <h2 id="income-title" className="flex items-center gap-2 text-base font-semibold text-ink">
            <Landmark aria-hidden className="size-4.5 text-accent-text" />
            حق‌الزحمه ثابت و سفارش‌های درصدی
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {`${RETAINER_LABEL} طبق نرخ قرارداد، به‌علاوه پورسانت هر سفارش قطعی (${PRINT_CATEGORY_RATE_LABELS.standard}، ${PRINT_CATEGORY_RATE_LABELS.metal}).`}
          </p>
        </header>
        <div className="px-4 pb-4 sm:px-5">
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
