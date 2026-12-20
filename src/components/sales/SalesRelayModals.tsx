import { Check, Factory, Info, Receipt, RotateCcw } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import {
  PRINT_CATEGORY_RATE_LABELS,
  SALES_CONTACT_OWNER_LABEL,
  SALES_DEADLINE_SHORTCUTS,
  SALES_FIRST_FOLLOW_UP_LABEL,
  SALES_FOLLOW_UP_DATE_LABEL,
  SALES_MISSING_INFO_LABEL,
  SALES_QUOTE_AMOUNT_LABEL,
  SALES_QUOTE_NOTE_LABEL,
  SALES_REFERRAL_SENT_LABEL,
  SALES_RELAY_ACTION_LABELS,
  SALES_REQUOTE_BADGE_LABEL,
  SALES_REQUOTE_REASON_LABEL,
  SALES_WORKSHOP_DEADLINE_LABEL,
  SALES_WORKSHOP_SUMMARY_LABEL,
} from '../../constants/labels'
import { B2B_FOLLOW_UP_OWNER, findUser } from '../../constants/team'
import { useToday } from '../../hooks/useToday'
import type { B2BLead, ISODate, Lead, PrintCategory, SalesContactOwnerId } from '../../types'
import { getLeadName, toToman, tomanInputError } from '../../utils/finance'
import { formatToman, parseNumericInput, toPersianDigits } from '../../utils/format'
import { addDaysISO, isISODate } from '../../utils/jalali'
import { resolveContactOwnerId, SALES_CONTACT_OWNER_IDS } from '../../utils/permissions'
import {
  createQuoteGateDraft,
  validateMissingInfo,
  validateQuoteGate,
  validateReQuote,
  validateToWorkshop,
  type QuoteGateDraft,
  type QuoteGateErrors,
  type ToWorkshopInput,
} from '../../utils/salesWorkflow'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { buttonClass, ChipToggle, Field, INPUT, SegmentedControl, TEXTAREA } from '../ui'
import { UserAvatar } from '../UserAvatar'

const PRINT_CATEGORIES: readonly PrintCategory[] = ['standard', 'metal']

/** Shared local-Jalali deadline selector with quick pills (`فردا`, `۲ روز دیگر`, `۳ روز دیگر`) + custom picker. */
function RelayDeadlineField({
  label,
  value,
  onChange,
  error,
}: {
  label: string
  value: ISODate | null
  onChange: (value: ISODate | null) => void
  error?: string
}) {
  const today = useToday()
  return (
    <div className="space-y-2">
      <JalaliDatePicker label={label} value={value} onChange={onChange} error={error} />
      <div role="group" aria-label={`${label} — انتخاب سریع`} className="flex flex-wrap gap-1.5">
        {SALES_DEADLINE_SHORTCUTS.map(({ label: pillLabel, days }) => {
          const target = addDaysISO(today, days)
          return (
            <ChipToggle key={days} isSelected={value === target} onClick={() => onChange(target)}>
              {pillLabel}
            </ChipToggle>
          )
        })}
      </div>
    </div>
  )
}

/** Strict `'beik' | 'davari'` contact-owner selector (never `'jahangiri'`). */
function ContactOwnerSelector({
  value,
  onChange,
}: {
  value: SalesContactOwnerId
  onChange: (next: SalesContactOwnerId) => void
}) {
  const id = useId()
  return (
    <div>
      <p id={`${id}-label`} className="mb-1.5 text-sm font-medium text-slate-700">
        {SALES_CONTACT_OWNER_LABEL}
        <span className="ms-1 text-rose-600">*</span>
      </p>
      <div role="group" aria-labelledby={`${id}-label`} className="flex flex-wrap gap-2">
        {SALES_CONTACT_OWNER_IDS.map((memberId) => {
          const user = findUser(memberId)
          if (!user) return null
          const isSelected = value === memberId
          return (
            <ChipToggle key={memberId} isSelected={isSelected} onClick={() => onChange(memberId)}>
              <UserAvatar user={user} size="sm" tone={isSelected ? 'inverted' : 'default'} isDecorative />
              {user.name}
            </ChipToggle>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 1. صندوق شرکت‌ها -> Stage 1 (Approve gate)
// ---------------------------------------------------------------------------

export function ApproveCompanyModal({
  lead,
  onCancel,
  onConfirm,
}: {
  lead: B2BLead
  onCancel: () => void
  onConfirm: (input: { contactOwnerId: SalesContactOwnerId; followUpDate: ISODate }) => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const today = useToday()
  const [contactOwnerId, setContactOwnerId] = useState<SalesContactOwnerId>(B2B_FOLLOW_UP_OWNER)
  const [followUpDate, setFollowUpDate] = useState<ISODate | null>(() => addDaysISO(today, 1))
  const [error, setError] = useState<string | undefined>()
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    if (!followUpDate || !isISODate(followUpDate)) {
      setError('تاریخ پیگیری اول را انتخاب کنید.')
      return
    }
    setIsSaving(true)
    const ok = await onConfirm({ contactOwnerId, followUpDate })
    if (!ok) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title="تایید شرکت و ارسال به میز فروش"
        subtitle={`«${lead.companyName.trim() || 'بدون نام'}»`}
        onClose={onCancel}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <ContactOwnerSelector value={contactOwnerId} onChange={setContactOwnerId} />
          <RelayDeadlineField
            label={SALES_FIRST_FOLLOW_UP_LABEL}
            value={followUpDate}
            onChange={(value) => {
              setFollowUpDate(value)
              setError(undefined)
            }}
            error={error}
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            <Check aria-hidden className="size-4" />
            تایید و انتقال
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// 2. Stage 1 -> Stage 2 (`ارسال به کارگاه`)
// ---------------------------------------------------------------------------

export function ToWorkshopModal({
  lead,
  onCancel,
  onConfirm,
}: {
  lead: Lead
  onCancel: () => void
  onConfirm: (input: ToWorkshopInput) => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const today = useToday()
  const [workshopSummary, setWorkshopSummary] = useState(() => lead.workshopSummary ?? lead.request ?? '')
  const [followUpDate, setFollowUpDate] = useState<ISODate | null>(() => addDaysISO(today, 1))
  const [referralCardSent, setReferralCardSent] = useState(() => Boolean(lead.referralCardSent || lead.referredAt))
  const [errors, setErrors] = useState<{ workshopSummary?: string; followUpDate?: string }>({})
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const check = validateToWorkshop({ workshopSummary, followUpDate })
    setErrors(check.errors)
    if (!check.ok || !followUpDate) return
    setIsSaving(true)
    const ok = await onConfirm({ workshopSummary, followUpDate, referralCardSent })
    if (!ok) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title={SALES_RELAY_ACTION_LABELS.toWorkshop}
        subtitle={`«${getLeadName(lead) || 'بدون نام'}»`}
        onClose={onCancel}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <Field
            label={SALES_WORKSHOP_SUMMARY_LABEL}
            htmlFor={`${id}-summary`}
            isRequired
            error={errors.workshopSummary}
            hint="متریال احتمالی، تعداد، ابعاد یا لینک فایل را بنویسید."
          >
            <textarea
              id={`${id}-summary`}
              rows={3}
              value={workshopSummary}
              onChange={(event) => {
                setWorkshopSummary(event.target.value)
                setErrors((current) => ({ ...current, workshopSummary: undefined }))
              }}
              aria-invalid={Boolean(errors.workshopSummary)}
              className={TEXTAREA}
              data-autofocus
            />
          </Field>

          <RelayDeadlineField
            label={SALES_WORKSHOP_DEADLINE_LABEL}
            value={followUpDate}
            onChange={(value) => {
              setFollowUpDate(value)
              setErrors((current) => ({ ...current, followUpDate: undefined }))
            }}
            error={errors.followUpDate}
          />

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={referralCardSent}
              onChange={(event) => setReferralCardSent(event.target.checked)}
              className="mt-1 size-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              {SALES_REFERRAL_SENT_LABEL}
              <span className="mt-0.5 block text-xs text-slate-500">یادآور اختیاری برای ثبت اثبات پورسانت</span>
            </span>
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            <Factory aria-hidden className="size-4" />
            {SALES_RELAY_ACTION_LABELS.toWorkshop}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// 3. Stage 2 -> Stage 3 (`ثبت قیمت کارگاه`) & Stage 1 -> Stage 3 (`اعلام قیمت مستقیم`)
// ---------------------------------------------------------------------------

export function QuoteGateModal({
  lead,
  mode,
  onCancel,
  onConfirm,
}: {
  lead: Lead
  mode: 'workshop' | 'direct'
  onCancel: () => void
  onConfirm: (draft: QuoteGateDraft, amount: number) => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const today = useToday()
  const [draft, setDraft] = useState(() => createQuoteGateDraft(lead, today))
  const [errors, setErrors] = useState<QuoteGateErrors>({})
  const [isSaving, setIsSaving] = useState(false)

  const parsedAmount = parseNumericInput(draft.amount)
  const isAmountValid = parsedAmount !== null && tomanInputError(parsedAmount, { allowZero: false }) === null
  const contactOwner = findUser(resolveContactOwnerId(lead))
  const title =
    mode === 'direct' ? SALES_RELAY_ACTION_LABELS.directQuote : SALES_RELAY_ACTION_LABELS.submitQuote

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const check = validateQuoteGate(draft)
    setErrors(check.errors)
    if (check.amount === null) return
    setIsSaving(true)
    const ok = await onConfirm(draft, check.amount)
    if (!ok) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title={title}
        subtitle={`«${getLeadName(lead) || 'بدون نام'}»${contactOwner ? ` — بازگشت به ${contactOwner.name}` : ''}`}
        onClose={onCancel}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">
              نوع پرینت<span className="ms-1 text-rose-600">*</span>
            </p>
            <SegmentedControl
              label="نوع پرینت"
              isFullWidth
              value={draft.printCategory}
              onChange={(value) => setDraft((current) => ({ ...current, printCategory: value }))}
              options={PRINT_CATEGORIES.map((category) => ({
                value: category,
                label: PRINT_CATEGORY_RATE_LABELS[category],
              }))}
            />
          </div>

          <Field
            label={SALES_QUOTE_AMOUNT_LABEL}
            htmlFor={`${id}-quote-amount`}
            isRequired
            error={errors.amount}
            hint={isAmountValid ? `معادل ${formatToman(toToman(parsedAmount))}` : undefined}
          >
            <input
              id={`${id}-quote-amount`}
              inputMode="numeric"
              value={draft.amount}
              onChange={(event) => {
                setDraft((current) => ({ ...current, amount: event.target.value }))
                setErrors((current) => ({ ...current, amount: undefined }))
              }}
              aria-invalid={Boolean(errors.amount)}
              autoComplete="off"
              className={`${INPUT} tabular-nums`}
              data-autofocus
            />
          </Field>

          <Field label={SALES_QUOTE_NOTE_LABEL} htmlFor={`${id}-quote-note`} hint="اختیاری">
            <textarea
              id={`${id}-quote-note`}
              rows={2}
              value={draft.quoteNote}
              onChange={(event) => setDraft((current) => ({ ...current, quoteNote: event.target.value }))}
              className={TEXTAREA}
            />
          </Field>

          <RelayDeadlineField
            label={SALES_FOLLOW_UP_DATE_LABEL}
            value={draft.followUpDate}
            onChange={(value) => {
              setDraft((current) => ({ ...current, followUpDate: value }))
              setErrors((current) => ({ ...current, followUpDate: undefined }))
            }}
            error={errors.followUpDate}
          />

          <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
            مبلغ اعلامی تا زمان ثبت «۴. سفارش قطعی» وارد جمع‌های مالی و پورسانت نمی‌شود.
          </p>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            <Receipt aria-hidden className="size-4" />
            {title}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// 4. Stage 2 -> Stage 1 (`نیاز به اطلاعات بیشتر`)
// ---------------------------------------------------------------------------

export function MissingInfoModal({
  lead,
  onCancel,
  onConfirm,
}: {
  lead: Lead
  onCancel: () => void
  onConfirm: (input: { missingInfoNote: string; followUpDate: ISODate }) => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const today = useToday()
  const [missingInfoNote, setMissingInfoNote] = useState('')
  const [followUpDate, setFollowUpDate] = useState<ISODate | null>(() => addDaysISO(today, 1))
  const [errors, setErrors] = useState<{ missingInfoNote?: string; followUpDate?: string }>({})
  const [isSaving, setIsSaving] = useState(false)
  const contactOwner = findUser(resolveContactOwnerId(lead))

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const check = validateMissingInfo({ missingInfoNote, followUpDate })
    setErrors(check.errors)
    if (!check.ok || !followUpDate) return
    setIsSaving(true)
    const ok = await onConfirm({ missingInfoNote, followUpDate })
    if (!ok) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title={SALES_RELAY_ACTION_LABELS.needMoreInfo}
        subtitle={`«${getLeadName(lead) || 'بدون نام'}»${contactOwner ? ` — بازگشت به ${contactOwner.name}` : ''}`}
        onClose={onCancel}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <Field
            label={SALES_MISSING_INFO_LABEL}
            htmlFor={`${id}-missing`}
            isRequired
            error={errors.missingInfoNote}
            hint="این توضیح جدا از یادداشت فروش ذخیره می‌شود."
          >
            <textarea
              id={`${id}-missing`}
              rows={3}
              value={missingInfoNote}
              onChange={(event) => {
                setMissingInfoNote(event.target.value)
                setErrors((current) => ({ ...current, missingInfoNote: undefined }))
              }}
              aria-invalid={Boolean(errors.missingInfoNote)}
              className={TEXTAREA}
              data-autofocus
            />
          </Field>

          <RelayDeadlineField
            label={SALES_FOLLOW_UP_DATE_LABEL}
            value={followUpDate}
            onChange={(value) => {
              setFollowUpDate(value)
              setErrors((current) => ({ ...current, followUpDate: undefined }))
            }}
            error={errors.followUpDate}
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            <RotateCcw aria-hidden className="size-4" />
            بازگشت به مرحله ۱
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// 5. Stage 3 -> Stage 2 (`استعلام مجدد از کارگاه`)
// ---------------------------------------------------------------------------

export function ReQuoteModal({
  lead,
  onCancel,
  onConfirm,
}: {
  lead: Lead
  onCancel: () => void
  onConfirm: (input: { reQuoteReason: string; followUpDate: ISODate }) => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const today = useToday()
  const [reQuoteReason, setReQuoteReason] = useState('')
  const [followUpDate, setFollowUpDate] = useState<ISODate | null>(() => addDaysISO(today, 1))
  const [errors, setErrors] = useState<{ reQuoteReason?: string; followUpDate?: string }>({})
  const [isSaving, setIsSaving] = useState(false)
  const nextRound = (typeof lead.reQuoteCount === 'number' && lead.reQuoteCount >= 0 ? lead.reQuoteCount : 0) + 1

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const check = validateReQuote({ reQuoteReason, followUpDate })
    setErrors(check.errors)
    if (!check.ok || !followUpDate) return
    setIsSaving(true)
    const ok = await onConfirm({ reQuoteReason, followUpDate })
    if (!ok) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title={toPersianDigits(`${SALES_RELAY_ACTION_LABELS.reQuote} (${SALES_REQUOTE_BADGE_LABEL} ${nextRound})`)}
        subtitle={`«${getLeadName(lead) || 'بدون نام'}»`}
        onClose={onCancel}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {lead.estimatedValue !== null && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
              قیمت و نوع پرینت قبلی به‌عنوان مرجع حفظ می‌شوند:{' '}
              <span className="font-semibold text-slate-800 tabular-nums">{formatToman(lead.estimatedValue)}</span>
              {' · '}
              <span>{PRINT_CATEGORY_RATE_LABELS[lead.printCategory === 'metal' ? 'metal' : 'standard']}</span>
            </div>
          )}

          <Field
            label={SALES_REQUOTE_REASON_LABEL}
            htmlFor={`${id}-requote-reason`}
            isRequired
            error={errors.reQuoteReason}
          >
            <textarea
              id={`${id}-requote-reason`}
              rows={3}
              value={reQuoteReason}
              onChange={(event) => {
                setReQuoteReason(event.target.value)
                setErrors((current) => ({ ...current, reQuoteReason: undefined }))
              }}
              aria-invalid={Boolean(errors.reQuoteReason)}
              className={TEXTAREA}
              data-autofocus
            />
          </Field>

          <RelayDeadlineField
            label={SALES_WORKSHOP_DEADLINE_LABEL}
            value={followUpDate}
            onChange={(value) => {
              setFollowUpDate(value)
              setErrors((current) => ({ ...current, followUpDate: undefined }))
            }}
            error={errors.followUpDate}
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            <RotateCcw aria-hidden className="size-4" />
            {SALES_RELAY_ACTION_LABELS.reQuote}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// 6. LostArchive -> Stage 1 (`بازگشایی به مرحله ۱`)
// ---------------------------------------------------------------------------

export function ReopenLeadModal({
  lead,
  onCancel,
  onConfirm,
}: {
  lead: Lead
  onCancel: () => void
  onConfirm: (input: { contactOwnerId: SalesContactOwnerId; followUpDate: ISODate }) => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const today = useToday()
  const [contactOwnerId, setContactOwnerId] = useState<SalesContactOwnerId>(() => resolveContactOwnerId(lead))
  const [followUpDate, setFollowUpDate] = useState<ISODate | null>(() => addDaysISO(today, 1))
  const [error, setError] = useState<string | undefined>()
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    if (!followUpDate || !isISODate(followUpDate)) {
      setError('تاریخ پیگیری اول را انتخاب کنید.')
      return
    }
    setIsSaving(true)
    const ok = await onConfirm({ contactOwnerId, followUpDate })
    if (!ok) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title={SALES_RELAY_ACTION_LABELS.reopen}
        subtitle={`«${getLeadName(lead) || 'بدون نام'}»`}
        onClose={onCancel}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <ContactOwnerSelector value={contactOwnerId} onChange={setContactOwnerId} />
          <RelayDeadlineField
            label={SALES_FIRST_FOLLOW_UP_LABEL}
            value={followUpDate}
            onChange={(value) => {
              setFollowUpDate(value)
              setError(undefined)
            }}
            error={error}
          />
          {lead.hasWorkshopHistory && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              سابقه کارگاه این سرنخ حفظ می‌شود.
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            <RotateCcw aria-hidden className="size-4" />
            {SALES_RELAY_ACTION_LABELS.reopen}
          </button>
        </div>
      </form>
    </Modal>
  )
}
