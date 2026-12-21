import { Receipt } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import {
  CLIENT_SETTLEMENT_LABELS,
  CUSTOMER_PAYMENT_STATUS_LABELS,
  PRINT_CATEGORY_RATE_LABELS,
  SALES_STAGE_STEP_LABELS,
} from '../../constants/labels'
import { useToday } from '../../hooks/useToday'
import type { CustomerPaymentStatus, Lead, PrintCategory } from '../../types'
import { getLeadName, toToman, tomanInputError } from '../../utils/finance'
import { calculateCommission } from '../../utils/financeSelectors'
import { formatToman, parseNumericInput } from '../../utils/format'
import {
  createOrderGateDraft,
  validateOrderGate,
  type OrderGateDraft,
  type OrderGateErrors,
} from '../../utils/salesWorkflow'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { buttonClass, Field, INPUT, SegmentedControl } from '../ui'
import { SettlementPill } from './SalesPills'

const PRINT_CATEGORIES: readonly PrintCategory[] = ['standard', 'metal']
const PAYMENT_STATUSES: readonly CustomerPaymentStatus[] = ['pending', 'deposit', 'settled']

/**
 * The only way into `۴. سفارش قطعی`, from every path (the card buttons, drag and drop, the list and the
 * drawer): a positive whole amount, the print type (`غیرفلزی ۱۰٪` / `فلز ۶٪`), the order day (an earlier
 * valid `confirmedAt` is kept), the customer's payment and, for the project manager only, the client's
 * settlement. Nothing is written until `ثبت سفارش قطعی`: cancelling (a drag included) leaves the lead where it
 * was. Escape and the backdrop close only this dialog, also over the drawer.
 */
export function OrderGateModal({
  lead,
  canSettle,
  onCancel,
  onConfirm,
}: {
  lead: Lead
  canSettle: boolean
  onCancel: () => void
  onConfirm: (draft: OrderGateDraft, values: { amount: number; paidAmount: number }) => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const today = useToday()
  const [draft, setDraft] = useState(() => createOrderGateDraft(lead, today))
  const [errors, setErrors] = useState<OrderGateErrors>({})
  const [isSaving, setIsSaving] = useState(false)

  const set = <K extends keyof OrderGateDraft>(key: K, value: OrderGateDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const amount = parseNumericInput(draft.amount)
  const isAmountValid = amount !== null && tomanInputError(amount, { allowZero: false }) === null
  const commission = calculateCommission(isAmountValid ? amount : 0, draft.printCategory)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const check = validateOrderGate(draft)
    setErrors(check.errors)
    if (!check.values) return
    setIsSaving(true)
    // Only the project manager records the client's settlement; anyone else keeps the stored value.
    const finalDraft = canSettle ? draft : { ...draft, clientSettled: lead.clientSettled }
    const isSaved = await onConfirm(finalDraft, check.values)
    if (!isSaved) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title={`ثبت در «${SALES_STAGE_STEP_LABELS.won}»`}
        subtitle={`«${getLeadName(lead) || 'بدون نام'}»`}
        onClose={onCancel}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <Field
            label="مبلغ کل سفارش (تومان)"
            htmlFor={`${id}-amount`}
            isRequired
            error={errors.amount}
            hint={isAmountValid ? `معادل ${formatToman(toToman(amount))}` : undefined}
          >
            <input
              id={`${id}-amount`}
              inputMode="numeric"
              value={draft.amount}
              onChange={(event) => set('amount', event.target.value)}
              aria-invalid={Boolean(errors.amount)}
              autoComplete="off"
              className={`${INPUT} tabular-nums`}
              data-autofocus
            />
          </Field>

          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-secondary">نوع پرینت</p>
            <SegmentedControl
              label="نوع پرینت"
              isFullWidth
              value={draft.printCategory}
              onChange={(value) => set('printCategory', value)}
              options={PRINT_CATEGORIES.map((category) => ({ value: category, label: PRINT_CATEGORY_RATE_LABELS[category] }))}
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg bg-tone-emerald-bg px-3 py-2.5 ring-1 ring-tone-emerald-border">
            <span className="flex items-center gap-2 text-sm text-ink-secondary">
              <Receipt aria-hidden className="size-4 text-tone-emerald-dot" />
              سهم پورسانت تیم
            </span>
            <span className="text-base font-bold text-tone-emerald-text tabular-nums" aria-live="polite">
              {formatToman(commission)}
            </span>
          </div>

          <JalaliDatePicker
            label="تاریخ ثبت سفارش"
            value={draft.confirmedAt}
            onChange={(value) => value && set('confirmedAt', value)}
            error={errors.confirmedAt}
          />

          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-secondary">پرداخت مشتری</p>
            <SegmentedControl
              label="پرداخت مشتری"
              isFullWidth
              value={draft.paymentStatus}
              onChange={(value) => set('paymentStatus', value)}
              options={PAYMENT_STATUSES.map((status) => ({ value: status, label: CUSTOMER_PAYMENT_STATUS_LABELS[status] }))}
            />
          </div>
          {draft.paymentStatus === 'deposit' && (
            <Field label="مبلغ دریافتی تاکنون (تومان)" htmlFor={`${id}-paid`} isRequired error={errors.paidAmount}>
              <input
                id={`${id}-paid`}
                inputMode="numeric"
                value={draft.paidAmount}
                onChange={(event) => set('paidAmount', event.target.value)}
                aria-invalid={Boolean(errors.paidAmount)}
                autoComplete="off"
                className={`${INPUT} tabular-nums`}
              />
            </Field>
          )}

          {canSettle ? (
            <div>
              <p className="mb-1.5 text-sm font-medium text-ink-secondary">تسویه کارفرما با تیم</p>
              <SegmentedControl
                label="تسویه کارفرما با تیم"
                isFullWidth
                value={draft.clientSettled ? 'settled' : 'pending'}
                onChange={(value) => set('clientSettled', value === 'settled')}
                options={[
                  { value: 'pending', label: CLIENT_SETTLEMENT_LABELS.pending },
                  { value: 'settled', label: CLIENT_SETTLEMENT_LABELS.settled },
                ]}
              />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
              <span>تسویه کارفرما با تیم</span>
              <SettlementPill isSettled={lead.clientSettled} />
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            ثبت سفارش قطعی
          </button>
        </div>
      </form>
    </Modal>
  )
}
