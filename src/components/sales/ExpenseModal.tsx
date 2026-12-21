import { useId, useState, type FormEvent } from 'react'
import { EXPENSE_CATEGORY_LABELS, EXPENSE_CATEGORY_OPTIONS, TEAM_FUND_LABEL } from '../../constants/labels'
import { TEAM } from '../../constants/team'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { ExpenseCategory, ExpenseEntry, ExpensePayer, ISODate } from '../../types'
import { toToman, tomanInputError } from '../../utils/finance'
import { formatNumber, formatToman, parseNumericInput } from '../../utils/format'
import { expensePayerOptions } from '../../utils/permissions'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { buttonClass, ChipToggle, Field, INPUT, TEXTAREA } from '../ui'
import { UserAvatar } from '../UserAvatar'

type Errors = Partial<Record<'title' | 'amount' | 'date', string>>

/**
 * Add or edit one side expense. Amounts accept Persian, Arabic or Latin digits. The payer is limited by
 * `expensePayerOptions`: anyone for the project manager, the member or `صندوق تیم` for the ledger keeper, and
 * only the member themselves on the referral desk (then it is shown, not chosen). The new record's
 * `createdBy` is the member signed in, so it is theirs to edit or delete. Saving checks again, with the member
 * signed in at that moment, that the stored expense is theirs and that the payer is allowed.
 */
export function ExpenseModal({ entry, onClose }: { entry: ExpenseEntry | null; onClose: () => void }) {
  const titleId = useId()
  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title={entry ? 'ویرایش هزینه' : 'ثبت هزینه جدید'}
        subtitle="هزینه‌هایی که برای کار کارگاه پرداخت شده است."
        onClose={onClose}
      />
      <ExpenseForm entry={entry} onDone={onClose} />
    </Modal>
  )
}

/** The expense form itself, also the `هزینه` tab of `+ ثبت سریع`. */
export function ExpenseForm({ entry, onDone }: { entry: ExpenseEntry | null; onDone: () => void }) {
  const { create, update, getSignedInUser } = useApp()
  const currentUser = useCurrentUser()
  const { ensureCanMutateExpense } = usePermissions()
  const toast = useToast()
  const today = useToday()
  const id = useId()

  const allowed = expensePayerOptions(currentUser)
  // Editing keeps the stored payer selectable even if this member could not pick it for a new expense.
  const payers: readonly ExpensePayer[] =
    entry && !allowed.includes(entry.paidBy) ? [...allowed, entry.paidBy] : allowed
  const defaultPayer: ExpensePayer = allowed.includes('team_fund') ? 'team_fund' : currentUser.id

  const [title, setTitle] = useState(entry?.title ?? '')
  const [category, setCategory] = useState<ExpenseCategory>(entry?.category ?? 'graphic_design')
  const [amount, setAmount] = useState(entry ? formatNumber(entry.amount, 0) : '')
  const [date, setDate] = useState<ISODate | null>(entry?.date ?? today)
  const [paidBy, setPaidBy] = useState<ExpensePayer>(entry?.paidBy ?? defaultPayer)
  const [note, setNote] = useState(entry?.note ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const [isSaving, setIsSaving] = useState(false)

  // An older record may carry a category that is no longer offered; keep it selectable.
  const categories = EXPENSE_CATEGORY_OPTIONS.includes(category)
    ? EXPENSE_CATEGORY_OPTIONS
    : [...EXPENSE_CATEGORY_OPTIONS, category]
  const parsedAmount = parseNumericInput(amount)
  const amountError = amount.trim()
    ? tomanInputError(parsedAmount, { allowZero: false })
    : 'مبلغ هزینه را وارد کنید.'

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const nextErrors: Errors = {
      title: title.trim() ? undefined : 'عنوان هزینه را وارد کنید.',
      amount: amountError ?? undefined,
      date: date ? undefined : 'تاریخ را انتخاب کنید.',
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean) || !date || parsedAmount === null) return

    // Checked again with the member signed in now, against the stored record.
    if (entry && !ensureCanMutateExpense(entry)) return
    const signedIn = getSignedInUser()
    const isPayerAllowed =
      (signedIn !== null && expensePayerOptions(signedIn).includes(paidBy)) || (entry !== null && paidBy === entry.paidBy)
    if (!isPayerAllowed) {
      toast.error('پرداخت‌کننده این هزینه را نمی‌توانید انتخاب کنید.')
      return
    }

    const fields = {
      title: title.trim(),
      category,
      amount: toToman(parsedAmount),
      date,
      paidBy,
      note: note.trim(),
    }
    setIsSaving(true)
    try {
      if (entry) {
        await update('ledger', entry.id, fields)
        toast.success('هزینه ویرایش شد.')
      } else {
        await create('ledger', { ...fields, entryType: 'expense', settlementId: null })
        toast.success(`هزینه «${fields.title}» ثبت شد.`)
      }
      onDone()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  return (
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <Field label="عنوان" htmlFor={`${id}-name`} isRequired error={errors.title}>
            <input
              id={`${id}-name`}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                setErrors((current) => ({ ...current, title: undefined }))
              }}
              aria-invalid={Boolean(errors.title)}
              autoComplete="off"
              className={INPUT}
              data-autofocus
            />
          </Field>

          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-secondary">دسته‌بندی</p>
            <div role="group" aria-label="دسته‌بندی" className="flex flex-wrap gap-1.5">
              {categories.map((option) => (
                <ChipToggle key={option} isSelected={category === option} onClick={() => setCategory(option)}>
                  {EXPENSE_CATEGORY_LABELS[option]}
                </ChipToggle>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label="مبلغ (تومان)"
              htmlFor={`${id}-amount`}
              isRequired
              error={errors.amount}
              hint={!amountError && parsedAmount !== null ? formatToman(parsedAmount) : undefined}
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
              />
            </Field>
            <JalaliDatePicker
              label="تاریخ"
              value={date}
              onChange={(value) => {
                setDate(value)
                setErrors((current) => ({ ...current, date: undefined }))
              }}
              error={errors.date}
            />
          </div>

          <div role="group" aria-label="پرداخت‌کننده">
            <p className="mb-1.5 text-sm font-medium text-ink-secondary">پرداخت‌کننده</p>
            <div className="flex flex-wrap gap-1.5">
              {payers.map((payer) => {
                const user = TEAM.find((member) => member.id === payer)
                return (
                  <ChipToggle
                    key={payer}
                    isSelected={paidBy === payer}
                    onClick={() => payers.length > 1 && setPaidBy(payer)}
                  >
                    {user && (
                      <UserAvatar
                        user={user}
                        size="sm"
                        tone={paidBy === payer ? 'inverted' : 'default'}
                        isDecorative
                      />
                    )}
                    {user?.name ?? TEAM_FUND_LABEL}
                  </ChipToggle>
                )
              })}
            </div>
          </div>

          <Field label="یادداشت" htmlFor={`${id}-note`}>
            <textarea
              id={`${id}-note`}
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={TEXTAREA}
            />
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={onDone} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            {entry ? 'ذخیره تغییرات' : 'ثبت هزینه'}
          </button>
        </div>
      </form>
  )
}
