import { AlertTriangle, Archive, ArchiveRestore, CircleCheck, ClipboardCopy, History, Lock, Receipt, Trash2 } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { REORDER_REMINDER_DAYS } from '../../constants/contract'
import {
  B2B_INDUSTRY_SUGGESTIONS,
  CLIENT_SETTLEMENT_LABELS,
  CUSTOMER_PAYMENT_STATUS_LABELS,
  GLOSSARY,
  LEAD_SOURCE_LABELS,
  LEAD_TRACK_LABELS,
  LOST_ARCHIVE_LABEL,
  PRINT_CATEGORY_OPTION_LABELS,
  REFERRAL_COPIED_NOTE,
  SALES_STAGE_STEP_LABELS,
  SALES_STAGES,
  SALES_TAB_LABELS,
} from '../../constants/labels'
import { TEAM_IDS } from '../../constants/team'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useReferralCopy } from '../../hooks/useReferralCopy'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { CustomerPaymentStatus, EntityPatch, Lead, LeadSource, LeadTrack, PrintCategory } from '../../types'
import { leadStageLabel } from '../../utils/activityFeed'
import { copyText } from '../../utils/clipboard'
import { isActive } from '../../utils/entities'
import { getLeadName, toToman, tomanInputError } from '../../utils/finance'
import { calculateCommission } from '../../utils/financeSelectors'
import { formatToman, parseNumericInput, toPersianDigits } from '../../utils/format'
import { createId } from '../../utils/id'
import { addDaysISO, formatJalali, formatJalaliDateTime, nowISO } from '../../utils/jalali'
import {
  createLeadDraft,
  DEFAULT_SOURCE,
  defaultLeadAssignee,
  draftFromLead,
  draftToLeadPatch,
  draftToNewLead,
  NEW_LEAD_STAGES,
  validateLeadDraft,
  withMovedFields,
  type LeadDraft,
  type LeadDraftErrors,
} from '../../utils/leadDraft'
import { createdForMessage, leadAssigneeOptions, SETTLED_ORDER_FIELDS, SETTLED_ORDER_TEXT } from '../../utils/permissions'
import { formatReferralCard, type ReferralCardLead } from '../../utils/salesTemplates'
import { isSalesStage, rejectedCompanyIds, resolveLostInfo, salesStageOf } from '../../utils/salesWorkflow'
import { ActivitySentence } from '../ActivitySentence'
import { DialogHeader, SlideOver } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { MemberPicker } from '../MemberPicker'
import { ReadOnlyBanner } from '../ReadOnlyBanner'
import { StatusPill } from '../StatusPill'
import { buttonClass, ChipToggle, Field, INPUT, SegmentedControl, TEXTAREA } from '../ui'
import { ContactChip } from './ContactChip'
import { LostReasonPill, SettledOrderMark, SettlementPill, StagePill, TrackPill } from './SalesPills'
import { useLeadMove } from './useLeadMove'
import { useLostRestore } from './useLostRestore'

/** The pipeline drawer: a new lead, or a saved one past صندوق شرکت‌ها (the archive included). */
export type LeadDrawerState = { mode: 'create'; track: LeadTrack } | { mode: 'edit'; leadId: string }

const SOURCES = Object.keys(LEAD_SOURCE_LABELS) as LeadSource[]
const PRINT_CATEGORIES: readonly PrintCategory[] = ['standard', 'metal']
const PAYMENT_STATUSES: readonly CustomerPaymentStatus[] = ['pending', 'deposit', 'settled']
const FOLLOW_UP_SHORTCUTS = [
  { label: 'فردا', days: 1 },
  { label: '۳ روز دیگر', days: 3 },
  { label: 'هفته آینده', days: 7 },
] as const

/**
 * Add or edit one lead. Rendered only while open, and only for full sales access: nobody else ever sees a
 * lead's figures. A company still waiting in صندوق شرکت‌ها opens in its proposal form instead.
 */
export function LeadDrawer({ state, onClose }: { state: LeadDrawerState; onClose: () => void }) {
  const { data } = useApp()
  const { hasSalesAccess } = usePermissions()
  if (!hasSalesAccess) return null

  if (state.mode === 'create') {
    return <LeadForm key="create" lead={null} track={state.track} onClose={onClose} />
  }
  const lead = data.leads.find((candidate) => candidate.id === state.leadId)
  // Moved to the trash in another tab, never existed, or back in the inbox: nothing to edit here.
  if (!lead || !isActive(lead) || lead.stage === 'wednesday_review') return null
  return <LeadForm key={lead.id} lead={lead} track={lead.track} onClose={onClose} />
}

function LeadForm({ lead, track, onClose }: { lead: Lead | null; track: LeadTrack; onClose: () => void }) {
  const { data, create, update, softDelete, restore } = useApp()
  const currentUser = useCurrentUser()
  const permissions = usePermissions()
  const toast = useToast()
  const today = useToday()
  const copyReferral = useReferralCopy()
  const move = useLeadMove()
  const lostRestore = useLostRestore()
  const id = useId()
  const titleId = `${id}-title`
  // A second click on delete while the first is saving does nothing.
  const isDeleting = useRef(false)

  // `lead` is the live record: this follows a switch of member or a hand-off made in another tab.
  const isReadOnly = lead !== null && !permissions.canMutateLead(lead)
  // A settled order: its amount, print type, day and stage stay as they are (except for the project manager).
  const isLocked = lead !== null && permissions.isSettledLocked(lead)
  const storedStage = lead ? salesStageOf(lead) : null
  const isLost = storedStage === 'lost'

  // A new lead gets its id now, so a referral card copied before saving quotes the code it will keep.
  const [leadId] = useState(() => lead?.id ?? createId())
  const [initialDraft] = useState(() => (lead ? draftFromLead(lead) : createLeadDraft(track, currentUser.id, today)))
  const [savedDraft, setSavedDraft] = useState(initialDraft)
  const [draft, setDraft] = useState(initialDraft)
  const [errors, setErrors] = useState<LeadDraftErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  const [isConfirmingClose, setIsConfirmingClose] = useState(false)

  const isEdit = lead !== null
  const isB2B = draft.track === 'b2b'
  const isOrder = isEdit ? storedStage === 'won' : false
  const isDirty = JSON.stringify(draft) !== JSON.stringify(savedDraft)

  const set = <K extends keyof LeadDraft>(key: K, value: LeadDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }))
    setIsConfirmingClose(false)
  }

  const requestClose = () => {
    if (isDirty && !isSaving) setIsConfirmingClose(true)
    else onClose()
  }

  // Switching type exists only while creating, so it may reset the default source and, unless a member was
  // already picked by hand, the default follow-up owner.
  const changeTrack = (next: LeadTrack) => {
    setDraft((current) => ({
      ...current,
      track: next,
      source: DEFAULT_SOURCE[next],
      assigneeId:
        current.assigneeId === defaultLeadAssignee(current.track, currentUser.id)
          ? defaultLeadAssignee(next, currentUser.id)
          : current.assigneeId,
      isUrgent: false,
    }))
    setErrors((current) => ({ ...current, source: undefined }))
  }

  /** A move was written: the form takes the moved fields and keeps every other edit in progress. */
  const afterMove = (patch: EntityPatch<'leads'>) => {
    if (!lead) return
    const moved = draftFromLead({ ...lead, ...patch } as Lead)
    setDraft((current) => withMovedFields(current, moved))
    setSavedDraft((current) => withMovedFields(current, moved))
  }

  const setReminderInThirtyDays = () => {
    setDraft((current) => ({
      ...current,
      reorderReminderDate: addDaysISO(current.deliveryDate ?? today, REORDER_REMINDER_DAYS),
      reorderDismissed: false,
    }))
  }

  // --- Live figures ------------------------------------------------------
  const amount = parseNumericInput(draft.amount)
  const paid = parseNumericInput(draft.paidAmount)
  const isAmountValid = amount !== null && tomanInputError(amount) === null
  const isPaidValid = paid !== null && tomanInputError(paid) === null
  const commission = calculateCommission(isAmountValid ? amount : 0, draft.printCategory)
  const lostInfo = lead && isLost ? resolveLostInfo(lead, rejectedCompanyIds(data.meetings)) : null

  // --- Referral card -----------------------------------------------------
  const handleCopyReferral = async () => {
    // Copying stamps the saved lead (`referredAt` and a log note): not for someone else's lead.
    if (isReadOnly) return
    const source = draft.source
    if (!draft.name.trim() || !source) {
      setErrors((current) => ({
        ...current,
        name: draft.name.trim() ? undefined : isB2B ? 'نام شرکت را وارد کنید.' : 'نام مشتری را وارد کنید.',
        source: source ? undefined : 'منبع فروش را انتخاب کنید؛ بدون منبع، پورسانت قابل اثبات نیست.',
      }))
      toast.error('برای کارت ارجاع، نام و منبع فروش لازم است.')
      return
    }
    const card: ReferralCardLead = {
      id: leadId,
      track: draft.track,
      companyName: draft.name,
      contactName: isB2B ? draft.contactName : draft.name,
      phone: draft.phone,
      source,
      request: draft.request,
      createdAt: lead?.createdAt ?? nowISO(),
      createdBy: lead?.createdBy ?? currentUser.id,
    }

    if (lead) {
      const referredAt = await copyReferral(lead, card)
      if (referredAt) {
        setDraft((current) => ({ ...current, referredAt }))
        setSavedDraft((current) => ({ ...current, referredAt }))
      }
      return
    }

    // Not saved yet: the stamp waits in the form and is written, with its log note, on save.
    const isCopied = await copyText(formatReferralCard(card))
    if (!isCopied) {
      toast.error('کپی انجام نشد. دوباره تلاش کنید.')
      return
    }
    set('referredAt', nowISO())
    toast.success('کارت ارجاع کپی شد؛ زمان ارجاع با ثبت سرنخ ذخیره می‌شود.')
  }

  // --- Save and delete ---------------------------------------------------
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving || isReadOnly) return
    const { errors: nextErrors, values } = validateLeadDraft(draft, isOrder)
    setErrors(nextErrors)
    const source = draft.source
    if (!values || !source) return
    const name = draft.name.trim()

    let patch: EntityPatch<'leads'> | null = null
    if (lead) {
      // Only what was changed here since opening: another tab's edits to untouched fields are kept.
      patch = draftToLeadPatch(lead, draft, values, source, { canSettle: permissions.canSettle, saved: savedDraft })
      if (isLocked) {
        const unlocked: Record<string, unknown> = { ...patch }
        for (const key of SETTLED_ORDER_FIELDS) delete unlocked[key]
        patch = unlocked as EntityPatch<'leads'>
      }
      // Nothing changed here: no write, no empty entry in the lead's log.
      if (Object.keys(patch).length === 0) {
        onClose()
        return
      }
      // The stored lead decides (owner, settlement right, settled lock), never the values in this form.
      if (!permissions.ensureLeadPatch(lead, patch)) return
    }

    setIsSaving(true)
    try {
      if (lead && patch) {
        await update('leads', lead.id, patch)
        toast.success('تغییرات ذخیره شد.')
      } else {
        // One write: the lead and, when its card was already copied, the referral note in its log.
        await create('leads', draftToNewLead(draft, values, source), {
          id: leadId,
          extraLog: draft.referredAt ? { action: 'updated', detail: REFERRAL_COPIED_NOTE } : undefined,
        })
        const stage = isSalesStage(draft.stage) ? SALES_STAGE_STEP_LABELS[draft.stage] : SALES_STAGE_STEP_LABELS.call_queue
        toast.success(createdForMessage(`«${name}»`, draft.assigneeId, currentUser.id) ?? `«${name}» در «${stage}» ثبت شد.`)
      }
      onClose()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!lead || isDeleting.current || !permissions.ensureCanDeleteLead(lead)) return
    isDeleting.current = true
    const name = getLeadName(lead) || 'بدون نام'
    try {
      await softDelete('leads', lead.id)
      toast.success(`«${name}» به سطل زباله رفت.`, {
        label: 'بازگردانی',
        onClick: async () => {
          // The same rule as deleting it: a settled order comes back only with the project manager.
          if (!permissions.ensureCanDeleteLead(lead)) return
          try {
            await restore('leads', lead.id)
            toast.success(`«${name}» بازیابی شد.`)
          } catch {
            toast.error('بازگردانی انجام نشد. از سطل زباله بازیابی کنید.')
          }
        },
      })
      onClose()
    } catch {
      toast.error('انتقال به سطل زباله انجام نشد.')
    } finally {
      isDeleting.current = false
    }
  }

  const title = isEdit ? getLeadName(lead) || 'جزئیات سرنخ' : `${GLOSSARY.lead} جدید`
  const canMove = lead !== null && !isReadOnly && !isLost
  const showStages = !isLost

  return (
    <SlideOver labelledBy={titleId} onRequestClose={requestClose}>
      {move.overlay}
      <DialogHeader
        titleId={titleId}
        title={title}
        subtitle={
          lead ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <TrackPill track={lead.track} />
              <StagePill stage={lead.stage} />
              {isOrder && lead.clientSettled && <SettledOrderMark />}
            </span>
          ) : (
            'با ثبت منبع فروش و کارت ارجاع، پورسانت تیم قابل اثبات می‌ماند.'
          )
        }
        onClose={requestClose}
      />

      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {isReadOnly && lead && (
            <>
              <ReadOnlyBanner assigneeId={lead.assigneeId} />
              {/* Calling, mailing or copying a contact changes nothing, so it stays available. */}
              {draft.phone.trim() && (
                <div className="flex min-w-0">
                  <ContactChip value={draft.phone} />
                </div>
              )}
            </>
          )}

          {lead && lostInfo && (
            <section
              aria-labelledby={`${id}-lost`}
              className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/50 p-4"
            >
              <h3 id={`${id}-lost`} className="flex items-center gap-2 text-sm font-semibold text-rose-900">
                <Archive aria-hidden className="size-4 text-rose-500" />
                {LOST_ARCHIVE_LABEL}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <LostReasonPill reason={lostInfo.reason} />
                {lostInfo.lostAt && <span className="text-xs text-slate-600">{formatJalali(lostInfo.lostAt, 'long')}</span>}
                {lostInfo.isRejectedCompany ? (
                  <span className="text-xs text-slate-600">{`رد شده در ${SALES_TAB_LABELS.inbox}`}</span>
                ) : (
                  lostInfo.fromStage &&
                  isSalesStage(lostInfo.fromStage) && (
                    <span className="text-xs text-slate-600">{`از «${SALES_STAGE_STEP_LABELS[lostInfo.fromStage]}»`}</span>
                  )
                )}
              </div>
              {lostInfo.note && <p className="text-sm leading-6 break-words text-rose-950">{lostInfo.note}</p>}
              {lostRestore.canRestore(lead, lostInfo) && (
                <button
                  type="button"
                  onClick={async () => {
                    if (await lostRestore.restore(lead, lostInfo)) onClose()
                  }}
                  className={buttonClass('secondary', 'sm')}
                >
                  <ArchiveRestore aria-hidden className="size-3.5" />
                  بازگردانی به جریان
                </button>
              )}
            </section>
          )}

          {/* Read-only: every control below is disabled at once. */}
          <fieldset disabled={isReadOnly} className="m-0 min-w-0 space-y-5 border-0 p-0">
            {!isEdit && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-slate-700">نوع</p>
                <SegmentedControl
                  label="نوع"
                  isFullWidth
                  value={draft.track}
                  onChange={changeTrack}
                  options={[
                    { value: 'b2b', label: LEAD_TRACK_LABELS.b2b },
                    { value: 'b2c', label: LEAD_TRACK_LABELS.b2c },
                  ]}
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label={isB2B ? 'نام شرکت' : 'نام مشتری'}
                htmlFor={`${id}-name`}
                isRequired
                error={errors.name}
                className={isB2B ? '' : 'sm:col-span-2'}
              >
                <input
                  id={`${id}-name`}
                  value={draft.name}
                  onChange={(event) => set('name', event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  autoComplete="off"
                  className={INPUT}
                  data-autofocus={!isEdit || undefined}
                />
              </Field>
              {isB2B && (
                <Field label="نام رابط" htmlFor={`${id}-contact-name`}>
                  <input
                    id={`${id}-contact-name`}
                    value={draft.contactName}
                    onChange={(event) => set('contactName', event.target.value)}
                    autoComplete="off"
                    className={INPUT}
                  />
                </Field>
              )}
            </div>

            {isB2B && (
              <Field label="صنعت" htmlFor={`${id}-industry`}>
                <div role="group" aria-label="صنعت‌های پرتکرار" className="mb-2 flex flex-wrap gap-1.5">
                  {B2B_INDUSTRY_SUGGESTIONS.map((industry) => (
                    <ChipToggle
                      key={industry}
                      isSelected={draft.industry.trim() === industry}
                      onClick={() => set('industry', draft.industry.trim() === industry ? '' : industry)}
                    >
                      {industry}
                    </ChipToggle>
                  ))}
                </div>
                <input
                  id={`${id}-industry`}
                  value={draft.industry}
                  onChange={(event) => set('industry', event.target.value)}
                  placeholder="یا صنعت دیگری بنویسید"
                  autoComplete="off"
                  className={INPUT}
                />
              </Field>
            )}

            <Field
              label="راه ارتباط"
              htmlFor={`${id}-phone`}
              hint="شماره تماس، آیدی با @ یا آدرس سایت؛ نوع آن خودکار تشخیص داده می‌شود."
            >
              <input
                id={`${id}-phone`}
                value={draft.phone}
                onChange={(event) => set('phone', event.target.value)}
                placeholder="شماره، آیدی یا سایت"
                autoComplete="off"
                className={INPUT}
              />
              {draft.phone.trim() && !isReadOnly && (
                <div className="mt-2">
                  <ContactChip value={draft.phone} />
                </div>
              )}
            </Field>

            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">
                منبع فروش<span className="ms-1 text-rose-600">*</span>
              </p>
              <div role="group" aria-label="منبع فروش" className="flex flex-wrap gap-1.5">
                {SOURCES.map((source) => (
                  <ChipToggle key={source} isSelected={draft.source === source} onClick={() => set('source', source)}>
                    {LEAD_SOURCE_LABELS[source]}
                  </ChipToggle>
                ))}
              </div>
              {errors.source && (
                <p role="alert" className="mt-1.5 text-xs text-rose-700">
                  {errors.source}
                </p>
              )}
            </div>

            <section
              aria-label="اثبات پورسانت"
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3"
            >
              <button type="button" onClick={handleCopyReferral} className={buttonClass('primary')}>
                <ClipboardCopy aria-hidden className="size-4" />
                کپی کارت ارجاع برای کارفرما
              </button>
              {draft.referredAt ? (
                <StatusPill tone="emerald">
                  <CircleCheck aria-hidden className="size-3" />
                  ارجاع‌شده در {formatJalali(draft.referredAt, 'long')}
                </StatusPill>
              ) : (
                <p className="min-w-0 flex-1 text-xs leading-5 text-slate-600">
                  کارت را پیش از پیگیری برای کارفرما بفرستید تا پورسانت این مشتری ثبت شود.
                </p>
              )}
            </section>

            {isB2B && (
              <MemberPicker
                label="معرفی‌شده توسط"
                options={TEAM_IDS}
                value={draft.suggestedBy}
                onChange={(value) => value && set('suggestedBy', value)}
              />
            )}

            <MemberPicker
              label="مسئول پیگیری"
              options={leadAssigneeOptions(lead?.assigneeId)}
              value={draft.assigneeId}
              onChange={(value) => value && set('assigneeId', value)}
            />

            {showStages && (
              <div>
                <p id={`${id}-stage`} className="mb-1.5 text-sm font-medium text-slate-700">
                  مرحله
                </p>
                <fieldset
                  disabled={isEdit && (!canMove || isLocked)}
                  aria-labelledby={`${id}-stage`}
                  className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0"
                >
                  {(isEdit ? SALES_STAGES : NEW_LEAD_STAGES).map((stage) => (
                    <ChipToggle
                      key={stage}
                      isSelected={draft.stage === stage}
                      onClick={() => {
                        if (!lead) {
                          set('stage', stage)
                          return
                        }
                        // A saved lead moves at once, through the gate for stage 4.
                        move.requestMove(lead, stage, afterMove)
                      }}
                    >
                      {SALES_STAGE_STEP_LABELS[stage]}
                    </ChipToggle>
                  ))}
                </fieldset>
                {isEdit && isLocked && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-5 text-slate-500">
                    <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                    {SETTLED_ORDER_TEXT}
                  </p>
                )}
              </div>
            )}

            {!isOrder && !isLost && (
              <div className="space-y-2">
                <JalaliDatePicker
                  label="پیگیری بعدی"
                  value={draft.followUpDate}
                  onChange={(value) => set('followUpDate', value)}
                  isClearable
                />
                {/* One tap for the usual gaps, counted from today (local); saved with the form. */}
                <div role="group" aria-label="پیگیری بعدی" className="flex flex-wrap gap-1.5">
                  {FOLLOW_UP_SHORTCUTS.map(({ label, days }) => {
                    const date = addDaysISO(today, days)
                    return (
                      <ChipToggle
                        key={days}
                        isSelected={draft.followUpDate === date}
                        onClick={() => set('followUpDate', date)}
                      >
                        {label}
                      </ChipToggle>
                    )
                  })}
                </div>
              </div>
            )}

            <section
              aria-labelledby={`${id}-order`}
              className={`space-y-4 rounded-xl border p-4 ${
                isOrder ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <h3 id={`${id}-order`} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Receipt aria-hidden className={`size-4 ${isOrder ? 'text-emerald-600' : 'text-slate-400'}`} />
                {isOrder ? 'سفارش قطعی و پورسانت' : 'سفارش و نوع پرینت'}
              </h3>

              <fieldset disabled={isLocked} className="m-0 min-w-0 border-0 p-0">
                <legend className="mb-1.5 text-sm font-medium text-slate-700">نوع پرینت</legend>
                <SegmentedControl
                  label="نوع پرینت"
                  isFullWidth
                  value={draft.printCategory}
                  onChange={(value) => set('printCategory', value)}
                  options={PRINT_CATEGORIES.map((category) => ({
                    value: category,
                    label: PRINT_CATEGORY_OPTION_LABELS[category],
                  }))}
                />
              </fieldset>

              <Field
                label={isOrder ? 'مبلغ کل سفارش (تومان)' : 'مبلغ تخمینی سفارش (تومان)'}
                htmlFor={`${id}-amount`}
                isRequired={isOrder}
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
                  disabled={isLocked}
                  className={`${INPUT} tabular-nums`}
                />
              </Field>

              {isOrder && (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <JalaliDatePicker
                      label="تاریخ ثبت سفارش"
                      value={draft.confirmedAt}
                      onChange={(value) => value && set('confirmedAt', value)}
                      disabled={isLocked || isReadOnly}
                      error={errors.confirmedAt}
                    />
                    <div className="self-start rounded-lg bg-white px-3 py-2.5 ring-1 ring-emerald-200">
                      <p className="text-xs text-slate-500">سهم پورسانت تیم (نرخ قرارداد)</p>
                      <p className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums" aria-live="polite">
                        {formatToman(commission)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <p className="mb-1.5 text-sm font-medium text-slate-700">پرداخت مشتری</p>
                      <SegmentedControl
                        label="پرداخت مشتری"
                        isFullWidth
                        value={draft.paymentStatus}
                        onChange={(value) => set('paymentStatus', value)}
                        options={PAYMENT_STATUSES.map((status) => ({
                          value: status,
                          label: CUSTOMER_PAYMENT_STATUS_LABELS[status],
                        }))}
                      />
                    </div>
                    {draft.paymentStatus === 'deposit' && (
                      <Field
                        label="مبلغ دریافتی تاکنون (تومان)"
                        htmlFor={`${id}-paid`}
                        isRequired
                        error={errors.paidAmount}
                        hint={
                          isAmountValid && isPaidValid && paid <= amount
                            ? `مانده: ${formatToman(toToman(amount) - toToman(paid))}`
                            : undefined
                        }
                      >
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
                  </div>

                  <div>
                    <p className="mb-1.5 text-sm font-medium text-slate-700">تسویه کارفرما با تیم</p>
                    {permissions.canSettle ? (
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
                    ) : (
                      <SettlementPill isSettled={lead?.clientSettled ?? false} />
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <JalaliDatePicker
                        label="تاریخ تحویل سفارش"
                        value={draft.deliveryDate}
                        onChange={(value) => set('deliveryDate', value)}
                        disabled={isReadOnly}
                        isClearable
                      />
                      <JalaliDatePicker
                        label="یادآور سفارش مجدد"
                        value={draft.reorderReminderDate}
                        onChange={(value) =>
                          setDraft((current) => ({
                            ...current,
                            reorderReminderDate: value,
                            reorderDismissed: value ? false : current.reorderDismissed,
                          }))
                        }
                        disabled={isReadOnly}
                        isClearable
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={setReminderInThirtyDays} className={buttonClass('secondary', 'sm')}>
                        {toPersianDigits(`تنظیم برای ${REORDER_REMINDER_DAYS} روز بعد`)}
                      </button>
                      <p className="text-xs text-slate-500">
                        {draft.reorderDismissed && draft.reorderReminderDate
                          ? 'این یادآور بسته شده است؛ با تنظیم دوباره فعال می‌شود.'
                          : draft.deliveryDate
                            ? 'از تاریخ تحویل حساب می‌شود.'
                            : 'بدون تاریخ تحویل، از امروز حساب می‌شود.'}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </section>

            <Field label="شرح درخواست" htmlFor={`${id}-request`}>
              <textarea
                id={`${id}-request`}
                rows={3}
                value={draft.request}
                onChange={(event) => set('request', event.target.value)}
                className={TEXTAREA}
              />
            </Field>

            <Field label="یادداشت" htmlFor={`${id}-note`}>
              <textarea
                id={`${id}-note`}
                rows={2}
                value={draft.note}
                onChange={(event) => set('note', event.target.value)}
                className={TEXTAREA}
              />
            </Field>
          </fieldset>

          {lead && <LeadHistory lead={lead} />}

          {lead && !isReadOnly && (
            <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
              {canMove && !isLocked && (
                <button
                  type="button"
                  onClick={() => move.requestArchive(lead, onClose)}
                  className={buttonClass('danger', 'sm')}
                >
                  <Archive aria-hidden className="size-3.5" />
                  ناموفق / بایگانی
                </button>
              )}
              {permissions.canDeleteLead(lead) && (
                <button type="button" onClick={handleDelete} className={buttonClass('ghost', 'sm')}>
                  <Trash2 aria-hidden className="size-3.5" />
                  انتقال به سطل زباله
                </button>
              )}
            </div>
          )}
        </div>

        {isConfirmingClose ? (
          <div
            role="alertdialog"
            aria-label="تغییرات ذخیره نشده"
            className="flex flex-wrap items-center gap-2 border-t border-amber-200 bg-amber-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
          >
            <AlertTriangle aria-hidden className="size-4 text-amber-600" />
            <p className="flex-1 text-sm text-amber-900">تغییرات ذخیره نشده‌اند.</p>
            <button
              type="button"
              onClick={() => setIsConfirmingClose(false)}
              className={buttonClass('secondary', 'sm')}
            >
              ادامه ویرایش
            </button>
            <button type="button" onClick={onClose} className={buttonClass('danger', 'sm')}>
              بستن بدون ذخیره
            </button>
          </div>
        ) : (
          <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {isReadOnly ? (
              <button type="button" onClick={onClose} className={buttonClass('secondary')}>
                بستن
              </button>
            ) : (
              <>
                <button type="button" onClick={requestClose} className={buttonClass('ghost')}>
                  انصراف
                </button>
                <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
                  {isEdit ? 'ذخیره تغییرات' : 'ثبت سرنخ'}
                </button>
              </>
            )}
          </div>
        )}
      </form>
    </SlideOver>
  )
}

function LeadHistory({ lead }: { lead: Lead }) {
  const entries = [...lead.activityLog].reverse()
  return (
    <section aria-labelledby={`history-${lead.id}`} className="rounded-xl border border-slate-200">
      <h3
        id={`history-${lead.id}`}
        className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5 text-sm font-semibold text-slate-800"
      >
        <History aria-hidden className="size-4 text-slate-400" />
        تاریخچه تغییرات
      </h3>
      <ol className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
        {entries.map((log) => {
          const detail =
            log.action === 'stage_changed'
              ? log.detail
                ? leadStageLabel(log.detail)
                : null
              : (log.detail ?? null)
          return (
            <li key={log.id} className="px-3 py-2">
              <p className="text-sm leading-6 text-slate-600">
                <ActivitySentence log={log} detail={detail} />
              </p>
              <time dateTime={log.timestamp} className="text-xs text-slate-400">
                {formatJalaliDateTime(log.timestamp)}
              </time>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
