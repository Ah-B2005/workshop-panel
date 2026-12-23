import { CheckCheck, PackageCheck } from 'lucide-react'
import { useState } from 'react'
import { usePermissions } from '../../hooks/usePermissions'
import type { Lead } from '../../types'
import { getBatchSettleEligibleOrders, type LedgerOrderLine } from '../../utils/financeSelectors'
import { formatToman, toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { StatusPill } from '../StatusPill'
import { AccordionSection, buttonClass, EmptyState } from '../ui'
import { PaymentPill, PrintCategoryPill, SettlementLabel, SettlementPill, SourcePill } from './SalesPills'
import { useSettlement } from './useSettlement'

export function LedgerOrdersTable({
  lines,
  totals,
  onOpenLead,
}: {
  lines: readonly LedgerOrderLine[]
  totals?: { orderValue: number; commission: number; settled: number }
  onOpenLead: (lead: Lead) => void
}) {
  const { canSettle } = usePermissions()
  const { setOrderSettled, settleReadyOrders } = useSettlement()
  const [isOpen, setIsOpen] = useState(true)

  if (lines.length === 0) {
    return (
      <EmptyState
        icon={PackageCheck}
        title="در این ماه سفارش قطعی ثبت نشده است"
        description="سفارش‌هایی که در میز پیگیری به «۴. سفارش قطعی» برسند، با پورسانتشان اینجا می‌آیند."
      />
    )
  }

  const eligibleOrders = getBatchSettleEligibleOrders(lines)
  const valueTotal = totals ? totals.orderValue : lines.reduce((sum, line) => sum + line.amount, 0)
  const commissionTotal = totals ? totals.commission : lines.reduce((sum, line) => sum + line.commission, 0)
  const settledTotal = totals
    ? totals.settled
    : lines.filter((line) => line.isSettled).reduce((sum, line) => sum + line.commission, 0)

  return (
    <div className="px-4 pb-4 sm:px-5">
      <AccordionSection
        icon={PackageCheck}
        title="سفارش‌های قطعی ماه"
        isOpen={isOpen}
        onToggle={() => setIsOpen((current) => !current)}
        headerClassName="px-3.5"
        bodyClassName="p-0"
        summary={
          <>
            {canSettle && eligibleOrders.length > 0 && (
              <StatusPill tone="amber">{toPersianDigits(`${eligibleOrders.length} آماده تسویه`)}</StatusPill>
            )}
            <span className="hidden text-xs font-semibold text-tone-emerald-text tabular-nums sm:inline">
              {formatToman(commissionTotal)}
            </span>
            <StatusPill tone="slate">{toPersianDigits(`${lines.length} سفارش`)}</StatusPill>
          </>
        }
      >
        {canSettle && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-subtle/40 px-4 py-3 sm:px-5">
            <p className="text-xs text-ink-secondary tabular-nums">
              {eligibleOrders.length > 0
                ? toPersianDigits(`${eligibleOrders.length} سفارش با تسویه کامل مشتری آماده ثبت واریز پورسانت است.`)
                : 'سفارش آماده‌ای (با تسویه کامل مشتری و واریز نشده به تیم) باقی نمانده است.'}
            </p>
            <button
              type="button"
              disabled={eligibleOrders.length === 0}
              onClick={() => void settleReadyOrders(lines)}
              className={`${buttonClass(eligibleOrders.length > 0 ? 'tonal' : 'secondary', 'sm')} min-h-11 sm:min-h-8`}
            >
              <CheckCheck aria-hidden className="size-3.5" />
              {toPersianDigits(`تسویه همه پورسانت‌های آماده ماه (${eligibleOrders.length})`)}
            </button>
          </div>
        )}
        <div className="thin-scrollbar overflow-x-auto">
        <table className="w-full min-w-[34rem] table-fixed text-sm">
          <thead className="sticky top-0 border-y border-edge bg-subtle/90 text-[11px] font-medium text-ink-muted backdrop-blur-sm">
            <tr>
              <th scope="col" className="w-auto px-4 py-2.5 text-start font-medium sm:px-5">
                مشتری
              </th>
              <th scope="col" className="hidden w-28 px-3 py-2.5 text-start font-medium md:table-cell">
                منبع
              </th>
              <th scope="col" className="hidden w-28 px-3 py-2.5 text-start font-medium sm:table-cell">
                نوع پرینت
              </th>
              <th scope="col" className="hidden w-36 px-3 py-2.5 text-start font-medium lg:table-cell">
                مبلغ سفارش
              </th>
              <th scope="col" className="w-36 px-3 py-2.5 text-start font-medium">
                سهم پورسانت تیم
              </th>
              <th scope="col" className="hidden w-36 px-3 py-2.5 text-start font-medium xl:table-cell">
                پرداخت مشتری به کارگاه
              </th>
              <th scope="col" className="w-40 px-4 py-2.5 text-start font-medium sm:px-5">
                واریز پورسانت به تیم
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-edge-subtle">
            {lines.map((line) => (
              <tr key={line.lead.id} className="studio-row-hover">
                <td className="px-4 py-3 sm:px-5">
                  <button
                    type="button"
                    onClick={() => onOpenLead(line.lead)}
                    className="block w-full text-start font-medium break-words text-ink transition-colors duration-150 hover:text-accent-text"
                  >
                    {line.name}
                  </button>
                  {line.day && (
                    <span className="mt-0.5 block text-[11px] text-ink-muted tabular-nums">
                      {formatJalali(line.day, 'long')}
                    </span>
                  )}
                </td>
                <td className="hidden px-3 py-3 md:table-cell">
                  <SourcePill source={line.source} />
                </td>
                <td className="hidden px-3 py-3 sm:table-cell">
                  <PrintCategoryPill category={line.printCategory} isAlwaysShown />
                </td>
                <td className="hidden px-3 py-3 text-xs text-ink-secondary tabular-nums lg:table-cell">
                  {formatToman(line.amount)}
                </td>
                <td className="px-3 py-3 text-sm font-semibold text-tone-emerald-text tabular-nums">
                  {formatToman(line.commission)}
                </td>
                <td className="hidden px-3 py-3 xl:table-cell">
                  <PaymentPill status={line.lead.paymentStatus} />
                </td>
                <td className="px-4 py-3 sm:px-5">
                  {canSettle ? (
                    <button
                      type="button"
                      aria-pressed={line.isSettled}
                      onClick={() => void setOrderSettled(line.lead, !line.isSettled)}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-[background-color,border-color,transform] duration-150 active:scale-[0.97] sm:min-h-8 ${
                        line.isSettled
                          ? 'border-tone-emerald-border bg-tone-emerald-bg text-tone-emerald-text hover:opacity-85'
                          : 'border-tone-amber-border bg-tone-amber-bg text-tone-amber-text hover:opacity-85'
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`size-1.5 shrink-0 rounded-full ${
                          line.isSettled ? 'bg-tone-emerald-dot' : 'bg-tone-amber-dot'
                        }`}
                      />
                      <SettlementLabel isSettled={line.isSettled} />
                      <span className="sr-only">، برای تغییر وضعیت بزنید</span>
                    </button>
                  ) : (
                    <SettlementPill isSettled={line.isSettled} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-edge bg-subtle/70 text-xs">
            <tr>
              <th scope="row" className="px-4 py-3 text-start font-semibold text-ink-secondary tabular-nums sm:px-5">
                {toPersianDigits(`جمع ${lines.length} سفارش`)}
              </th>
              <td className="hidden md:table-cell" />
              <td className="hidden sm:table-cell" />
              <td className="hidden px-3 py-3 font-semibold text-ink tabular-nums lg:table-cell">
                {formatToman(valueTotal)}
              </td>
              <td className="px-3 py-3 font-semibold text-tone-emerald-text tabular-nums">
                {formatToman(commissionTotal)}
              </td>
              <td className="hidden xl:table-cell" />
              <td className="px-4 py-3 text-ink-secondary tabular-nums sm:px-5">
                تسویه‌شده: {formatToman(settledTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      </AccordionSection>
    </div>
  )
}
