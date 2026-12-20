import { History, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { RETAINER_LABEL } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { JalaliMonthKey, RetainerScheduleEntry } from '../../types'
import {
  addJalaliMonths,
  enumerateJalaliMonths,
  findRetainer,
  getRetainerSchedule,
  isFutureStep,
  isRetainerAmount,
  isScheduleMonthKey,
  MAX_RETAINER_AMOUNT,
  removeRetainerStep,
  upsertRetainerStep,
} from '../../utils/financeSelectors'
import { formatToman, parseNumericInput } from '../../utils/format'
import { formatJalaliMonthKey } from '../../utils/jalali'
import { DialogHeader, Modal } from '../Dialog'
import { StatusPill } from '../StatusPill'
import { buttonClass, Field, INPUT } from '../ui'

/** How far ahead a new rate can start. */
const MONTHS_AHEAD = 12

type Errors = Partial<Record<'amount' | 'from', string>>

/**
 * `تغییر نرخ قرارداد`, for the project manager only: a new monthly fee `از ماه ... به بعد`. Never retroactive:
 * the first month offered is the current one (and only while its fee is not settled yet), by default the next.
 * A second step for the same month replaces it. The history is read-only; only a step that has not started
 * yet can be removed, and the schedule is never left empty. Every write, removal and undo checks the right
 * again with the member signed in at that moment.
 */
export function ContractRateModal({ currentMonth, onClose }: { currentMonth: JalaliMonthKey; onClose: () => void }) {
  const { data, updateSettings } = useApp()
  const { ensureCanChangeRate } = usePermissions()
  const toast = useToast()
  const id = useId()
  const titleId = `${id}-title`
  const schedule = getRetainerSchedule(data.settings)
  const isCurrentSettled = findRetainer(data.fixedRetainers, currentMonth)?.isSettled === true
  const firstMonth = isCurrentSettled ? addJalaliMonths(currentMonth, 1) : currentMonth
  const months = enumerateJalaliMonths(firstMonth, addJalaliMonths(currentMonth, MONTHS_AHEAD))

  const [amount, setAmount] = useState('')
  const [from, setFrom] = useState<JalaliMonthKey>(() => addJalaliMonths(currentMonth, 1))
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [isSaving, setIsSaving] = useState(false)

  const parsed = parseNumericInput(amount)

  const writeSchedule = async (next: RetainerScheduleEntry[], previous: RetainerScheduleEntry[], message: string) => {
    await updateSettings({ retainerSchedule: next })
    toast.success(message, {
      label: 'بازگردانی',
      onClick: async () => {
        if (!ensureCanChangeRate()) return
        try {
          await updateSettings({ retainerSchedule: previous })
          toast.success('نرخ قرارداد به حالت قبل برگشت.')
        } catch {
          toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
        }
      },
    })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const nextErrors: Errors = {
      amount: !amount.trim()
        ? 'مبلغ ماهانه جدید را وارد کنید.'
        : isRetainerAmount(parsed)
          ? undefined
          : `مبلغ باید عددی صحیح، بیشتر از صفر و حداکثر ${formatToman(MAX_RETAINER_AMOUNT)} باشد.`,
      from:
        isScheduleMonthKey(from) && months.includes(from)
          ? undefined
          : 'ماه شروع باید ماه جاری (اگر هنوز تسویه نشده) یا بعد از آن باشد.',
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean) || !isRetainerAmount(parsed)) return
    if (!ensureCanChangeRate()) return

    setIsSaving(true)
    const trimmed = note.trim()
    const step: RetainerScheduleEntry = { effectiveFrom: from, amount: parsed, ...(trimmed ? { note: trimmed } : {}) }
    try {
      await writeSchedule(
        upsertRetainerStep(schedule, step),
        schedule,
        `${RETAINER_LABEL} از ${formatJalaliMonthKey(from)} به بعد ${formatToman(parsed)} شد.`,
      )
      onClose()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  const handleRemove = async (entry: RetainerScheduleEntry) => {
    if (isSaving || !ensureCanChangeRate()) return
    const next = removeRetainerStep(schedule, entry.effectiveFrom, currentMonth)
    if (!next) {
      toast.error('فقط نرخی که هنوز شروع نشده حذف می‌شود.')
      return
    }
    setIsSaving(true)
    try {
      await writeSchedule(next, schedule, `نرخ ${formatJalaliMonthKey(entry.effectiveFrom)} حذف شد.`)
    } catch {
      toast.error('حذف انجام نشد. دوباره تلاش کنید.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title="تغییر نرخ قرارداد"
        subtitle="نرخ جدید فقط از ماه انتخابی به بعد حساب می‌شود؛ ماه‌های گذشته دست نمی‌خورند."
        onClose={onClose}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label="مبلغ ماهانه جدید (تومان)"
              htmlFor={`${id}-amount`}
              isRequired
              error={errors.amount}
              hint={isRetainerAmount(parsed) ? formatToman(parsed) : undefined}
            >
              <input
                id={`${id}-amount`}
                inputMode="numeric"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value)
                  setErrors((current) => ({ ...current, amount: undefined }))
                }}
                aria-invalid={Boolean(errors.amount)}
                autoComplete="off"
                className={`${INPUT} tabular-nums`}
                data-autofocus
              />
            </Field>
            <Field
              label="از ماه ... به بعد"
              htmlFor={`${id}-from`}
              isRequired
              error={errors.from}
              hint={isCurrentSettled ? 'حق‌الزحمه ماه جاری تسویه شده است؛ نرخ جدید از ماه بعد شروع می‌شود.' : undefined}
            >
              <select
                id={`${id}-from`}
                value={from}
                onChange={(event) => {
                  const value = event.target.value
                  if (isScheduleMonthKey(value)) setFrom(value)
                  setErrors((current) => ({ ...current, from: undefined }))
                }}
                className={INPUT}
              >
                {months.map((month) => (
                  <option key={month} value={month}>
                    {formatJalaliMonthKey(month)}
                    {month === currentMonth ? ' (ماه جاری)' : ''}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="یادداشت" htmlFor={`${id}-note`} hint="اختیاری؛ مثلاً شماره الحاقیه قرارداد">
            <input
              id={`${id}-note`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              autoComplete="off"
              className={INPUT}
            />
          </Field>

          <section aria-labelledby={`${id}-history`} className="rounded-xl border border-slate-200">
            <h3
              id={`${id}-history`}
              className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5 text-sm font-semibold text-slate-800"
            >
              <History aria-hidden className="size-4 text-slate-400" />
              تاریخچه نرخ قرارداد
            </h3>
            <ol className="divide-y divide-slate-100">
              {[...schedule].reverse().map((entry) => {
                const isFuture = isFutureStep(entry, currentMonth)
                return (
                  <li key={entry.effectiveFrom} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-800">
                        {`از ${formatJalaliMonthKey(entry.effectiveFrom)} به بعد: `}
                        <span className="font-semibold tabular-nums">{formatToman(entry.amount)}</span>
                      </p>
                      {entry.note && <p className="text-xs text-slate-500">{entry.note}</p>}
                    </div>
                    {isFuture ? (
                      <>
                        <StatusPill tone="sky">هنوز شروع نشده</StatusPill>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleRemove(entry)}
                          aria-label={`حذف نرخ ${formatJalaliMonthKey(entry.effectiveFrom)}`}
                          className="flex size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                        >
                          <Trash2 aria-hidden className="size-4" />
                        </button>
                      </>
                    ) : (
                      <StatusPill tone="slate">اعمال‌شده</StatusPill>
                    )}
                  </li>
                )
              })}
            </ol>
          </section>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onClose} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            ثبت نرخ جدید
          </button>
        </div>
      </form>
    </Modal>
  )
}
