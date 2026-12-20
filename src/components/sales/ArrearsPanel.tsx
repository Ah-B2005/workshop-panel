import { AlarmClock, CircleCheck, ClipboardCopy } from 'lucide-react'
import { useState } from 'react'
import { ARREARS_TITLE } from '../../constants/labels'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { copyText } from '../../utils/clipboard'
import type { Arrears, ArrearsRow } from '../../utils/financeSelectors'
import { formatToman, toPersianDigits } from '../../utils/format'
import { formatJalaliMonthKey } from '../../utils/jalali'
import { buildArrearsMessage } from '../../utils/salesTemplates'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD } from '../ui'
import { useSettlement } from './useSettlement'

/**
 * `معوقات و طلب‌های تسویه‌نشده کارفرما`: everything the client still owes from earlier months, whatever month the
 * statement shows: each unsettled fee of an active month (a month nobody opened included) and each unsettled
 * order commission, grouped by month. `ثبت تسویه` is the project manager's; the copied list is for everyone
 * who sees the ledger.
 */
export function ArrearsPanel({ arrears }: { arrears: Arrears }) {
  const { canSettle, hasSalesAccessNow } = usePermissions()
  const { setRetainerSettled, setOrderSettled } = useSettlement()
  const toast = useToast()
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const settle = async (row: ArrearsRow) => {
    if (busyKey) return
    setBusyKey(row.key)
    if (row.kind === 'retainer') await setRetainerSettled(row.month, true)
    else if (row.lead) await setOrderSettled(row.lead, true)
    setBusyKey(null)
  }

  const handleCopy = async () => {
    if (!hasSalesAccessNow()) return
    const isCopied = await copyText(buildArrearsMessage(arrears))
    if (isCopied) toast.success('لیست معوقات کپی شد؛ آماده ارسال برای پیگیری.')
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  if (arrears.count === 0) {
    return (
      <section
        aria-label={ARREARS_TITLE}
        className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900"
      >
        <CircleCheck aria-hidden className="size-4.5 shrink-0 text-emerald-600" />
        همه مطالبات ماه‌های قبل تسویه شده است.
      </section>
    )
  }

  return (
    <section aria-labelledby="arrears-title" className={`${CARD} border-amber-200`}>
      <header className="flex flex-wrap items-center gap-3 border-b border-amber-100 bg-amber-50/60 px-4 py-3">
        <AlarmClock aria-hidden className="size-4.5 shrink-0 text-amber-600" />
        <div className="min-w-0 flex-1">
          <h2 id="arrears-title" className="text-base font-semibold text-slate-900">
            {ARREARS_TITLE}
          </h2>
          <p className="mt-0.5 text-sm text-amber-900 tabular-nums">
            {`جمع کل معوقات: ${formatToman(arrears.total)}`}
            <span className="ms-2 text-xs text-amber-800">{toPersianDigits(`(${arrears.count} مورد)`)}</span>
          </p>
        </div>
        <button type="button" onClick={handleCopy} className={buttonClass('secondary', 'sm')}>
          <ClipboardCopy aria-hidden className="size-3.5" />
          کپی لیست معوقات برای پیگیری
        </button>
      </header>
      <ul className="divide-y divide-slate-100">
        {arrears.months.map((group) => (
          <li key={group.month} className="px-4 py-3">
            <div className="mb-2 flex items-center gap-2">
              <StatusPill tone="amber">{formatJalaliMonthKey(group.month)}</StatusPill>
              <span className="text-xs text-slate-500 tabular-nums">{formatToman(group.total)}</span>
            </div>
            <ul className="space-y-1.5">
              {group.rows.map((row) => (
                <li key={row.key} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 break-words text-slate-800">{row.label}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{formatToman(row.amount)}</span>
                  {canSettle && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => settle(row)}
                      className={buttonClass('secondary', 'sm')}
                    >
                      <CircleCheck aria-hidden className="size-3.5 text-emerald-600" />
                      ثبت تسویه
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  )
}
