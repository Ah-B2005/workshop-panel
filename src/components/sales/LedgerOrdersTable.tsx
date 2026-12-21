import { CheckCheck, PackageCheck } from 'lucide-react'
import { usePermissions } from '../../hooks/usePermissions'
import type { Lead } from '../../types'
import { getBatchSettleEligibleOrders, type LedgerOrderLine } from '../../utils/financeSelectors'
import { formatToman, toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { buttonClass, EmptyState } from '../ui'
import { PaymentPill, PrintCategoryPill, SettlementLabel, SettlementPill, SourcePill } from './SalesPills'
import { useSettlement } from './useSettlement'

/**
 * Confirmed orders of the month with their contract commission (`غیرفلزی ۱۰٪`, `فلز ۶٪`). Only the project
 * manager records the client's settlement, in one click; everyone else sees it as a plain pill.
 */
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
    <div>
      {canSettle && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5">
          <p className="text-xs text-slate-500">
            {eligibleOrders.length > 0
              ? toPersianDigits(`${eligibleOrders.length} سفارش با تسویه کامل مشتری آماده ثبت واریز پورسانت است.`)
              : 'سفارش آماده‌ای (با تسویه کامل مشتری و واریز نشده به تیم) باقی نمانده است.'}
          </p>
          <button
            type="button"
            disabled={eligibleOrders.length === 0}
            onClick={() => void settleReadyOrders(lines)}
            className={buttonClass('secondary', 'sm')}
          >
            <CheckCheck aria-hidden className="size-3.5" />
            {toPersianDigits(`تسویه همه پورسانت‌های آماده ماه (${eligibleOrders.length})`)}
          </button>
        </div>
      )}
      <table className="w-full table-fixed text-sm">
      <thead className="border-y border-slate-100 bg-slate-50/60 text-xs font-medium text-slate-500">
        <tr>
          <th scope="col" className="w-auto px-3 py-2 text-start font-medium">
            مشتری
          </th>
          <th scope="col" className="hidden w-28 px-3 py-2 text-start font-medium md:table-cell">
            منبع
          </th>
          <th scope="col" className="hidden w-28 px-3 py-2 text-start font-medium sm:table-cell">
            نوع پرینت
          </th>
          <th scope="col" className="hidden w-36 px-3 py-2 text-start font-medium lg:table-cell">
            مبلغ سفارش
          </th>
          <th scope="col" className="w-36 px-3 py-2 text-start font-medium">
            سهم پورسانت تیم
          </th>
          <th scope="col" className="hidden w-36 px-3 py-2 text-start font-medium xl:table-cell">
            پرداخت مشتری به کارگاه
          </th>
          <th scope="col" className="w-40 px-3 py-2 text-start font-medium">
            واریز پورسانت به تیم
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {lines.map((line) => (
          <tr key={line.lead.id} className="hover:bg-slate-50">
            <td className="px-3 py-2.5">
              <button
                type="button"
                onClick={() => onOpenLead(line.lead)}
                className="block w-full text-start font-medium break-words text-slate-900 hover:text-indigo-700"
              >
                {line.name}
              </button>
              {line.day && <span className="mt-0.5 block text-[11px] text-slate-500">{formatJalali(line.day, 'long')}</span>}
            </td>
            <td className="hidden px-3 py-2.5 md:table-cell">
              <SourcePill source={line.source} />
            </td>
            <td className="hidden px-3 py-2.5 sm:table-cell">
              <PrintCategoryPill category={line.printCategory} isAlwaysShown />
            </td>
            <td className="hidden px-3 py-2.5 text-xs text-slate-700 tabular-nums lg:table-cell">
              {formatToman(line.amount)}
            </td>
            <td className="px-3 py-2.5 text-sm font-semibold text-emerald-700 tabular-nums">
              {formatToman(line.commission)}
            </td>
            <td className="hidden px-3 py-2.5 xl:table-cell">
              <PaymentPill status={line.lead.paymentStatus} />
            </td>
            <td className="px-3 py-2.5">
              {canSettle ? (
                <button
                  type="button"
                  aria-pressed={line.isSettled}
                  onClick={() => void setOrderSettled(line.lead, !line.isSettled)}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors sm:min-h-8 ${
                    line.isSettled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  }`}
                >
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
      <tfoot className="border-t border-slate-200 bg-slate-50/60 text-xs">
        <tr>
          <th scope="row" className="px-3 py-2.5 text-start font-semibold text-slate-700">
            {toPersianDigits(`جمع ${lines.length} سفارش`)}
          </th>
          <td className="hidden md:table-cell" />
          <td className="hidden sm:table-cell" />
          <td className="hidden px-3 py-2.5 font-semibold text-slate-700 tabular-nums lg:table-cell">
            {formatToman(valueTotal)}
          </td>
          <td className="px-3 py-2.5 font-semibold text-emerald-700 tabular-nums">{formatToman(commissionTotal)}</td>
          <td className="hidden xl:table-cell" />
          <td className="px-3 py-2.5 text-slate-600 tabular-nums">تسویه‌شده: {formatToman(settledTotal)}</td>
        </tr>
      </tfoot>
    </table>
    </div>
  )
}
