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
import { AccordionSection, buttonClass, CARD } from '../ui'
import { useSettlement } from './useSettlement'

function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(max-width: 767px)').matches
    : false
}

export function ArrearsPanel({ arrears }: { arrears: Arrears }) {
  const { canSettle, hasSalesAccessNow } = usePermissions()
  const { setRetainerSettled, setOrderSettled } = useSettlement()
  const toast = useToast()
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [manualOpen, setManualOpen] = useState<ReadonlyMap<string, boolean>>(() => new Map())
  const [mobileDefault] = useState(isMobileViewport)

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
        className="flex items-center gap-2.5 rounded-xl border border-tone-emerald-border bg-tone-emerald-bg px-4 py-3 text-sm text-tone-emerald-text"
      >
        <CircleCheck aria-hidden className="size-4.5 shrink-0 text-tone-emerald-dot" />
        همه مطالبات ماه‌های قبل تسویه شده است.
      </section>
    )
  }

  const oldestMonth = arrears.months.reduce((oldest, current) =>
    current.month < oldest.month ? current : oldest,
  ).month

  const isMonthOpen = (month: string) => {
    const manual = manualOpen.get(month)
    if (manual !== undefined) return manual
    return mobileDefault ? month === oldestMonth : true
  }

  const toggleMonth = (month: string) => {
    setManualOpen((current) => {
      const next = new Map(current)
      next.set(month, !isMonthOpen(month))
      return next
    })
  }

  return (
    <section aria-labelledby="arrears-title" className={`${CARD} relative overflow-hidden`}>
      <header className="relative flex flex-wrap items-center gap-3 border-b border-edge bg-subtle/60 px-4 py-3.5 sm:px-5">
        <span aria-hidden className="absolute inset-y-2.5 start-0 w-[3px] rounded-full bg-tone-amber-dot" />
        <span className="studio-keycap flex size-8 shrink-0 items-center justify-center rounded-lg border border-tone-amber-border bg-tone-amber-bg text-tone-amber-dot">
          <AlarmClock aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="arrears-title" className="text-sm font-semibold text-ink sm:text-base">
            {ARREARS_TITLE}
          </h2>
          <p className="mt-0.5 text-xs text-tone-amber-text tabular-nums sm:text-sm">
            {`جمع کل معوقات: ${formatToman(arrears.total)}`}
            <span className="ms-2 text-xs text-ink-muted">{toPersianDigits(`(${arrears.count} مورد)`)}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className={`${buttonClass('secondary', 'sm')} min-h-11 sm:min-h-8`}
        >
          <ClipboardCopy aria-hidden className="size-3.5" />
          کپی لیست معوقات برای پیگیری
        </button>
      </header>
      <div className="space-y-2.5 p-3 sm:p-4">
        {arrears.months.map((group) => (
          <AccordionSection
            key={group.month}
            isOpen={isMonthOpen(group.month)}
            onToggle={() => toggleMonth(group.month)}
            headerClassName="px-3.5"
            bodyClassName="px-3 py-2.5 sm:px-4"
            leading={<StatusPill tone="amber">{formatJalaliMonthKey(group.month)}</StatusPill>}
            title={
              <span className="sr-only">{formatJalaliMonthKey(group.month)}</span>
            }
            summary={
              <>
                <span className="text-xs font-semibold text-ink tabular-nums">{formatToman(group.total)}</span>
                <StatusPill tone="slate">{toPersianDigits(`${group.rows.length} مورد`)}</StatusPill>
              </>
            }
          >
            <ul className="space-y-1">
              {group.rows.map((row) => (
                <li
                  key={row.key}
                  className="studio-row-hover flex flex-wrap items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm"
                >
                  <span className="min-w-0 break-words text-ink-secondary">{row.label}</span>
                  <span aria-hidden className="hidden min-w-6 flex-1 border-b border-dashed border-edge-strong/60 sm:block" />
                  <span className="font-semibold text-ink tabular-nums">{formatToman(row.amount)}</span>
                  {canSettle && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => settle(row)}
                      className={`${buttonClass('secondary', 'sm')} min-h-11 sm:min-h-8`}
                    >
                      <CircleCheck aria-hidden className="size-3.5 text-tone-emerald-dot" />
                      ثبت تسویه
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </AccordionSection>
        ))}
      </div>
    </section>
  )
}
