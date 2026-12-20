import { COMMISSION_RATES } from '../constants/contract'
import { LEAD_STAGE_LABELS, LOST_REASON_LABELS, SALES_STAGES, type ReferralStatus } from '../constants/labels'
import { B2B_FOLLOW_UP_OWNER, EMPLOYER_LIAISON } from '../constants/team'
import type {
  CustomerPaymentStatus,
  EntityPatch,
  ISODate,
  Lead,
  LeadSource,
  LeadStage,
  LostReason,
  NewEntity,
  PrintCategory,
  RejectionCategory,
  SalesContactOwnerId,
  SalesStage,
  Toman,
  UserId,
  WednesdayMeeting,
} from '../types'
import { isActive } from './entities'
import { syncPaidAmount, toToman, tomanInputError } from './finance'
import { formatNumber, parseNumericInput } from './format'
import { addDaysISO, isISODate, jalaliMonthKeyOf, parseISO, toISODate } from './jalali'
import { isSalesContactOwnerId, resolveContactOwnerId } from './permissions'

/**
 * The Batch 3 sales pipeline: four stages, the order confirmation gate, `بایگانی ناموفق` and the referral
 * desk. Pure: every screen, the dashboard, the calendar, the ledger and the tests read stages through here.
 *
 * Stored stage ids are never rewritten just because they are old: `normalizeSalesStage()` reads the legacy
 * `catalog_sent` and `awaiting_3d_file` as stage 1, and a lead keeps its stored id until someone moves it.
 */

/** A stage as every view reads it. */
export type NormalizedLeadStage = 'wednesday_review' | SalesStage | 'lost'

const STAGE_MAP: Record<LeadStage, NormalizedLeadStage> = {
  wednesday_review: 'wednesday_review',
  call_queue: 'call_queue',
  catalog_sent: 'call_queue',
  awaiting_3d_file: 'call_queue',
  awaiting_workshop: 'awaiting_workshop',
  pricing: 'pricing',
  won: 'won',
  lost: 'lost',
}

export function isLeadStage(value: unknown): value is LeadStage {
  return typeof value === 'string' && Object.hasOwn(STAGE_MAP, value)
}

/** Lossless legacy mapping: every stored id lands on one of the stages the board shows. */
export function normalizeSalesStage(raw: unknown): NormalizedLeadStage {
  return isLeadStage(raw) ? STAGE_MAP[raw] : 'call_queue'
}

export function salesStageOf(lead: Pick<Lead, 'stage'>): NormalizedLeadStage {
  return normalizeSalesStage(lead.stage)
}

export function isSalesStage(value: unknown): value is SalesStage {
  return SALES_STAGES.some((stage) => stage === value)
}

/** Still being followed up: past the inbox, not confirmed and not archived. */
export function isOpenSalesLead(lead: Pick<Lead, 'stage'>): boolean {
  const stage = salesStageOf(lead)
  return stage === 'call_queue' || stage === 'awaiting_workshop' || stage === 'pricing'
}

/** Not confirmed and not archived (the inbox included). */
export function isOpenLead(lead: Pick<Lead, 'stage'>): boolean {
  const stage = salesStageOf(lead)
  return stage !== 'won' && stage !== 'lost'
}

/** On the sales board: live, in one of its four columns. */
export function isPipelineLead(lead: Lead): boolean {
  return isActive(lead) && isSalesStage(salesStageOf(lead))
}

/** In `بایگانی ناموفق`: live (not in the trash) and archived. */
export function isLostLead(lead: Lead): boolean {
  return isActive(lead) && lead.stage === 'lost'
}

/** `مرحله بعد`: 1 → 2 → 3, then 3 → 4 through the order gate. */
export function nextSalesStage(stage: NormalizedLeadStage): SalesStage | null {
  if (stage === 'call_queue') return 'awaiting_workshop'
  if (stage === 'awaiting_workshop') return 'pricing'
  if (stage === 'pricing') return 'won'
  return null
}

/** `1`..`4` for the four columns, `0` otherwise. */
export function salesStepOf(stage: NormalizedLeadStage): number {
  return SALES_STAGES.indexOf(stage as SalesStage) + 1
}

/** The stage label of any stored id, the legacy ones included. */
export function salesStageLabel(stage: LeadStage): string {
  return LEAD_STAGE_LABELS[stage]
}

/** The contract and order fields a lead starts with, before anything is known about the order. */
export function orderFieldDefaults(printCategory: PrintCategory = 'standard') {
  return {
    rejectionCategory: null,
    reorderDismissed: false,
    printCategory,
    commissionPercent: COMMISSION_RATES[printCategory],
    paymentStatus: 'pending',
    paidAmount: 0,
    settlementMonth: null,
    clientSettled: false,
    deliveryDate: null,
  } as const
}

/**
 * A plain move: between the first three stages, or out of `سفارش قطعی` back into them. Only the stage
 * changes: an order's amount, date and payment stay on the record, and leave every total at once because
 * only stage 4 counts.
 */
export function stageMovePatch(to: Exclude<SalesStage, 'won'>): EntityPatch<'leads'> {
  return { stage: to }
}

/** The fields a move or an archive changes, as they were: the undo puts them back. */
export function leadStageSnapshot(lead: Lead): EntityPatch<'leads'> {
  return {
    stage: lead.stage,
    followUpDate: lead.followUpDate,
    assigneeId: lead.assigneeId,
    contactOwnerId: lead.contactOwnerId,
    workshopSummary: lead.workshopSummary,
    quoteNote: lead.quoteNote,
    missingInfoNote: lead.missingInfoNote,
    reQuoteCount: lead.reQuoteCount,
    reQuoteReason: lead.reQuoteReason,
    hasWorkshopHistory: lead.hasWorkshopHistory,
    referralCardSent: lead.referralCardSent,
    estimatedValue: lead.estimatedValue,
    printCategory: lead.printCategory,
    commissionPercent: lead.commissionPercent,
    paymentStatus: lead.paymentStatus,
    paidAmount: lead.paidAmount,
    settlementMonth: lead.settlementMonth,
    clientSettled: lead.clientSettled,
    confirmedAt: lead.confirmedAt,
    rejectionCategory: lead.rejectionCategory,
    rejectionReason: lead.rejectionReason,
    lostReason: lead.lostReason,
    lostNote: lead.lostNote,
    lostAt: lead.lostAt,
    lostFromStage: lead.lostFromStage,
  }
}

/**
 * Undo patch that preserves any keys edited after the move (compare live stored record against `afterPatch`).
 */
export function buildSafeLeadUndoPatch(
  live: Lead,
  before: EntityPatch<'leads'>,
  afterPatch: EntityPatch<'leads'>,
): EntityPatch<'leads'> {
  const result: Record<string, unknown> = {}
  const liveRec = live as unknown as Record<string, unknown>
  const beforeRec = before as Record<string, unknown>
  const afterRec = afterPatch as Record<string, unknown>
  for (const key of Object.keys(afterRec)) {
    if (!(key in beforeRec)) continue
    if (JSON.stringify(liveRec[key]) === JSON.stringify(afterRec[key])) {
      result[key] = beforeRec[key]
    }
  }
  return result as EntityPatch<'leads'>
}

// ---------------------------------------------------------------------------
// Batch 5A: Sales Relay Gate Builders & Validators
// ---------------------------------------------------------------------------

/** `۱ → ۲` (`ارسال به کارگاه`): required summary & workshop deadline, non-blocking referral-card flag. */
export interface ToWorkshopInput {
  workshopSummary: string
  followUpDate: ISODate
  referralCardSent: boolean
}

export function validateToWorkshop(input: {
  workshopSummary: string
  followUpDate: ISODate | null
}): { errors: { workshopSummary?: string; followUpDate?: string }; ok: boolean } {
  const errors: { workshopSummary?: string; followUpDate?: string } = {}
  if (!input.workshopSummary.trim()) errors.workshopSummary = 'خلاصه نیاز و مشخصات قطعه را وارد کنید.'
  if (!input.followUpDate || !isISODate(input.followUpDate)) errors.followUpDate = 'ددلاین پاسخ کارگاه را انتخاب کنید.'
  return { errors, ok: !errors.workshopSummary && !errors.followUpDate }
}

export function toWorkshopPatch(lead: Lead, input: ToWorkshopInput): EntityPatch<'leads'> {
  const contactOwnerId = resolveContactOwnerId(lead)
  return {
    stage: 'awaiting_workshop',
    contactOwnerId,
    assigneeId: EMPLOYER_LIAISON,
    workshopSummary: input.workshopSummary.trim(),
    followUpDate: input.followUpDate,
    hasWorkshopHistory: true,
    referralCardSent: input.referralCardSent,
  }
}

/** `۲ → ۳` (`ثبت قیمت کارگاه`) and `۱ → ۳` (`اعلام قیمت مستقیم`). */
export interface QuoteGateDraft {
  printCategory: PrintCategory
  amount: string
  quoteNote: string
  followUpDate: ISODate | null
}

export function createQuoteGateDraft(lead: Lead, today: ISODate): QuoteGateDraft {
  return {
    printCategory: lead.printCategory === 'metal' ? 'metal' : 'standard',
    amount: lead.estimatedValue ? formatNumber(lead.estimatedValue, 0) : '',
    quoteNote: lead.quoteNote ?? '',
    followUpDate: addDaysISO(today, 1),
  }
}

export type QuoteGateErrors = Partial<Record<'amount' | 'followUpDate', string>>

export function validateQuoteGate(draft: QuoteGateDraft): {
  errors: QuoteGateErrors
  amount: Toman | null
} {
  const errors: QuoteGateErrors = {}
  const parsed = draft.amount.trim() ? parseNumericInput(draft.amount) : null
  const amountError = draft.amount.trim()
    ? tomanInputError(parsed, { allowZero: false })
    : 'مبلغ اعلامی کارگاه را وارد کنید.'
  if (amountError) errors.amount = amountError
  if (!draft.followUpDate || !isISODate(draft.followUpDate)) {
    errors.followUpDate = 'تاریخ پیگیری بعدی را انتخاب کنید.'
  }
  if (Object.values(errors).some(Boolean) || parsed === null) return { errors, amount: null }
  return { errors, amount: toToman(parsed) }
}

export function quoteGatePatch(
  lead: Lead,
  draft: QuoteGateDraft,
  amount: Toman,
): EntityPatch<'leads'> {
  const contactOwnerId = resolveContactOwnerId(lead)
  const note = draft.quoteNote.trim()
  return {
    stage: 'pricing',
    contactOwnerId,
    assigneeId: contactOwnerId,
    printCategory: draft.printCategory,
    commissionPercent: COMMISSION_RATES[draft.printCategory],
    estimatedValue: amount,
    quoteNote: note || undefined,
    followUpDate: draft.followUpDate,
  }
}

/** `۲ → ۱` (`نیاز به اطلاعات بیشتر`): stores note in `missingInfoNote` (never overwrites sales `note`). */
export function validateMissingInfo(input: {
  missingInfoNote: string
  followUpDate: ISODate | null
}): { errors: { missingInfoNote?: string; followUpDate?: string }; ok: boolean } {
  const errors: { missingInfoNote?: string; followUpDate?: string } = {}
  if (!input.missingInfoNote.trim()) errors.missingInfoNote = 'اطلاعات مورد نیاز را بنویسید.'
  if (!input.followUpDate || !isISODate(input.followUpDate)) errors.followUpDate = 'تاریخ پیگیری بعدی را انتخاب کنید.'
  return { errors, ok: !errors.missingInfoNote && !errors.followUpDate }
}

export function missingInfoPatch(
  lead: Lead,
  input: { missingInfoNote: string; followUpDate: ISODate },
): EntityPatch<'leads'> {
  const contactOwnerId = resolveContactOwnerId(lead)
  return {
    stage: 'call_queue',
    contactOwnerId,
    assigneeId: contactOwnerId,
    missingInfoNote: input.missingInfoNote.trim(),
    followUpDate: input.followUpDate,
  }
}

/** `۳ → ۲` (`استعلام مجدد از کارگاه`): keeps prior `printCategory` and quoted amount as reference. */
export function validateReQuote(input: {
  reQuoteReason: string
  followUpDate: ISODate | null
}): { errors: { reQuoteReason?: string; followUpDate?: string }; ok: boolean } {
  const errors: { reQuoteReason?: string; followUpDate?: string } = {}
  if (!input.reQuoteReason.trim()) errors.reQuoteReason = 'تغییرات یا دلیل استعلام مجدد را بنویسید.'
  if (!input.followUpDate || !isISODate(input.followUpDate)) errors.followUpDate = 'ددلاین پاسخ کارگاه را انتخاب کنید.'
  return { errors, ok: !errors.reQuoteReason && !errors.followUpDate }
}

export function reQuotePatch(
  lead: Lead,
  input: { reQuoteReason: string; followUpDate: ISODate },
): EntityPatch<'leads'> {
  const contactOwnerId = resolveContactOwnerId(lead)
  const prevCount =
    typeof lead.reQuoteCount === 'number' && Number.isInteger(lead.reQuoteCount) && lead.reQuoteCount >= 0
      ? lead.reQuoteCount
      : 0
  return {
    stage: 'awaiting_workshop',
    contactOwnerId,
    assigneeId: EMPLOYER_LIAISON,
    reQuoteReason: input.reQuoteReason.trim(),
    reQuoteCount: prevCount + 1,
    hasWorkshopHistory: true,
    followUpDate: input.followUpDate,
  }
}

/** `LostArchive → Stage 1` (`بازگشایی به مرحله ۱`) with chosen contact owner & first follow-up date. */
export function reopenFromLostPatch(
  lead: Lead,
  input: { contactOwnerId: SalesContactOwnerId; followUpDate: ISODate },
): EntityPatch<'leads'> {
  const safeOwner: SalesContactOwnerId = isSalesContactOwnerId(input.contactOwnerId)
    ? input.contactOwnerId
    : B2B_FOLLOW_UP_OWNER
  const patch: EntityPatch<'leads'> = {
    stage: 'call_queue',
    contactOwnerId: safeOwner,
    assigneeId: safeOwner,
    followUpDate: input.followUpDate,
    ...(lead.hasWorkshopHistory ? { hasWorkshopHistory: true } : {}),
    lostReason: undefined,
    lostNote: undefined,
    lostAt: undefined,
    lostFromStage: undefined,
    rejectionCategory: null,
    rejectionReason: null,
  }
  return patch
}

/** Direct lead creation contact owner: `'beik'` if created by `beik`, otherwise `'davari'` (never `'jahangiri'`). */
export function defaultContactOwnerIdForCreator(userId: UserId): SalesContactOwnerId {
  return userId === 'beik' ? 'beik' : B2B_FOLLOW_UP_OWNER
}

/**
 * Merges only the changed (dirty) drawer fields into an atomic relay move patch without clobbering move keys.
 * If the project manager changed `contactOwnerId` in the drawer before triggering the move, the new owner is
 * preserved (and synced to `assigneeId` when landing in Stage 1 or Stage 3, while Stage 2 keeps `beik`).
 */
export function mergeDirtyIntoMovePatch(
  dirtyPatch: EntityPatch<'leads'>,
  movePatch: EntityPatch<'leads'>,
): EntityPatch<'leads'> {
  const merged = { ...dirtyPatch, ...movePatch } as Record<string, unknown>
  if (
    dirtyPatch.contactOwnerId &&
    isSalesContactOwnerId(dirtyPatch.contactOwnerId) &&
    movePatch.stage !== 'won'
  ) {
    merged.contactOwnerId = dirtyPatch.contactOwnerId
    if (movePatch.stage === 'call_queue' || movePatch.stage === 'pricing') {
      merged.assigneeId = dirtyPatch.contactOwnerId
    }
  }
  return merged as EntityPatch<'leads'>
}

// ---------------------------------------------------------------------------
// بایگانی ناموفق
// ---------------------------------------------------------------------------

export function isLostReason(value: unknown): value is LostReason {
  return typeof value === 'string' && Object.hasOwn(LOST_REASON_LABELS, value)
}

/** The Sprint 3 rejection categories, read as Batch 3 reasons. */
const LEGACY_LOST_REASONS: Record<RejectionCategory, LostReason> = {
  price: 'high_price',
  no_response: 'no_response',
  no_material: 'beyond_capacity',
  lead_time: 'beyond_capacity',
  other: 'other',
}

/** Kept in step for older readers (the minutes, an older backup viewer). */
const LEGACY_CATEGORIES: Record<LostReason, RejectionCategory> = {
  high_price: 'price',
  no_current_need: 'other',
  no_response: 'no_response',
  beyond_capacity: 'no_material',
  duplicate_or_irrelevant: 'other',
  other: 'other',
}

function localDayOf(timestamp: string | null | undefined): ISODate | null {
  const date = timestamp ? parseISO(timestamp) : null
  return date ? toISODate(date) : null
}

export interface LostInfo {
  reason: LostReason
  note: string
  /** Local day it was archived; for a legacy record, the day it entered `lost`. */
  lostAt: ISODate | null
  fromStage: NormalizedLeadStage | null
  /** A company rejected in صندوق شرکت‌ها or the meeting: restoring sends it back to the inbox. */
  isRejectedCompany: boolean
}

/** Every company any session rejected, for legacy records saved before `lostFromStage` existed. */
export function rejectedCompanyIds(meetings: readonly WednesdayMeeting[]): ReadonlySet<string> {
  return new Set(meetings.filter(isActive).flatMap((meeting) => meeting.rejectedCompanies.map((company) => company.leadId)))
}

/** An archived lead's reason, note, day and origin, legacy records included (`سایر` when nothing is known). */
export function resolveLostInfo(lead: Lead, rejectedIds: ReadonlySet<string> = new Set()): LostInfo {
  const reason = isLostReason(lead.lostReason)
    ? lead.lostReason
    : lead.rejectionCategory
      ? (LEGACY_LOST_REASONS[lead.rejectionCategory] ?? 'other')
      : 'other'
  const note = (lead.lostNote ?? lead.rejectionReason ?? '').trim()
  const lostAt = lead.lostAt && isISODate(lead.lostAt) ? lead.lostAt : (localDayOf(lead.stageEnteredAt) ?? localDayOf(lead.updatedAt))
  const fromStage = lead.lostFromStage ? normalizeSalesStage(lead.lostFromStage) : null
  const isRejectedCompany =
    lead.track === 'b2b' && (fromStage === 'wednesday_review' || (!lead.lostFromStage && rejectedIds.has(lead.id)))
  return { reason, note, lostAt, fromStage, isRejectedCompany }
}

/** `سایر` needs a short note; every other reason is one click. */
export function lostInputError(reason: LostReason | null, note: string): string | null {
  if (!reason) return 'دلیل را انتخاب کنید.'
  if (reason === 'other' && !note.trim()) return 'برای «سایر» توضیح کوتاهی بنویسید.'
  return null
}

/** `قیمت بالا؛ توضیح` for the minutes and the legacy reason text. */
export function lostReasonText(reason: LostReason, note: string): string {
  const trimmed = note.trim()
  return trimmed ? `${LOST_REASON_LABELS[reason]}؛ ${trimmed}` : LOST_REASON_LABELS[reason]
}

/** Archives a lead or a proposed company, keeping where it came from. */
export function lostPatch(lead: Lead, reason: LostReason, note: string, today: ISODate): EntityPatch<'leads'> {
  const trimmed = note.trim()
  return {
    stage: 'lost',
    lostReason: reason,
    lostNote: trimmed || undefined,
    lostAt: today,
    lostFromStage: lead.stage === 'lost' ? lead.lostFromStage : (salesStageOf(lead) as LeadStage),
    rejectionCategory: LEGACY_CATEGORIES[reason],
    rejectionReason: trimmed || null,
  }
}

/** `بازگردانی به جریان`: a rejected company returns to the inbox, any other lead to stage 1 for today. */
export function restoreFromLostPatch(lead: Lead, info: LostInfo, today: ISODate): EntityPatch<'leads'> {
  const toInbox = info.isRejectedCompany
  return {
    stage: toInbox ? 'wednesday_review' : 'call_queue',
    followUpDate: toInbox ? lead.followUpDate : today,
    ...(lead.hasWorkshopHistory ? { hasWorkshopHistory: true } : {}),
    lostReason: undefined,
    lostNote: undefined,
    lostAt: undefined,
    lostFromStage: undefined,
    rejectionCategory: null,
    rejectionReason: null,
  }
}

// ---------------------------------------------------------------------------
// Order confirmation gate (into `۴. سفارش قطعی`)
// ---------------------------------------------------------------------------

export interface OrderGateDraft {
  amount: string
  printCategory: PrintCategory
  confirmedAt: ISODate
  paymentStatus: CustomerPaymentStatus
  paidAmount: string
  clientSettled: boolean
}

export type OrderGateErrors = Partial<Record<'amount' | 'paidAmount' | 'confirmedAt', string>>

function amountText(value: number | null | undefined): string {
  return value ? formatNumber(value, 0) : ''
}

/** The gate starts from what the lead already holds; an earlier valid `confirmedAt` is kept. */
export function createOrderGateDraft(lead: Lead, today: ISODate): OrderGateDraft {
  return {
    amount: amountText(lead.estimatedValue),
    printCategory: lead.printCategory,
    confirmedAt: lead.confirmedAt && isISODate(lead.confirmedAt) ? lead.confirmedAt : today,
    paymentStatus: lead.paymentStatus,
    paidAmount: lead.paymentStatus === 'deposit' ? amountText(lead.paidAmount) : '',
    clientSettled: lead.clientSettled,
  }
}

/** A positive whole amount is required; a deposit needs its paid part, never above the order. */
export function validateOrderGate(draft: OrderGateDraft): {
  errors: OrderGateErrors
  values: { amount: Toman; paidAmount: Toman } | null
} {
  const errors: OrderGateErrors = {}
  const amount = draft.amount.trim() ? parseNumericInput(draft.amount) : null
  const amountError = draft.amount.trim() ? tomanInputError(amount, { allowZero: false }) : 'مبلغ کل سفارش را وارد کنید.'
  if (amountError) errors.amount = amountError
  if (!isISODate(draft.confirmedAt)) errors.confirmedAt = 'تاریخ ثبت سفارش را انتخاب کنید.'

  const paid = draft.paidAmount.trim() ? parseNumericInput(draft.paidAmount) : null
  if (draft.paymentStatus === 'deposit') {
    const paidError = draft.paidAmount.trim() ? tomanInputError(paid) : 'مبلغ دریافتی را وارد کنید.'
    if (paidError) errors.paidAmount = paidError
    else if (amount !== null && paid !== null && paid > amount) {
      errors.paidAmount = 'مبلغ دریافتی نمی‌تواند از مبلغ کل سفارش بیشتر باشد.'
    }
  }
  if (Object.values(errors).some(Boolean) || amount === null) return { errors, values: null }
  const orderAmount = toToman(amount)
  return { errors, values: { amount: orderAmount, paidAmount: syncPaidAmount(draft.paymentStatus, orderAmount, paid) } }
}

/** The one write that confirms an order: stage, figures, date and payment together. */
export function orderGatePatch(draft: OrderGateDraft, values: { amount: Toman; paidAmount: Toman }): EntityPatch<'leads'> {
  return {
    stage: 'won',
    estimatedValue: values.amount,
    printCategory: draft.printCategory,
    commissionPercent: COMMISSION_RATES[draft.printCategory],
    confirmedAt: draft.confirmedAt,
    settlementMonth: jalaliMonthKeyOf(draft.confirmedAt),
    paymentStatus: draft.paymentStatus,
    paidAmount: values.paidAmount,
    clientSettled: draft.clientSettled,
  }
}

// ---------------------------------------------------------------------------
// صندوق شرکت‌ها (`+ معرفی شرکت جدید`)
// ---------------------------------------------------------------------------

export interface CompanyProposalInput {
  companyName: string
  industry: string
  contactName: string
  phone: string
  request: string
  note: string
}

/** A company proposed by `suggestedBy`, waiting for the Wednesday decision, with the follow-up owner set. */
export function buildCompanyProposal(input: CompanyProposalInput, suggestedBy: UserId): NewEntity<'leads'> {
  return {
    track: 'b2b',
    stage: 'wednesday_review',
    companyName: input.companyName.trim(),
    industry: input.industry.trim(),
    contactName: input.contactName.trim(),
    phone: input.phone.trim(),
    request: input.request.trim(),
    note: input.note.trim(),
    source: 'corporate_call',
    suggestedBy,
    assigneeId: B2B_FOLLOW_UP_OWNER,
    followUpDate: null,
    estimatedValue: null,
    rejectionReason: null,
    referredAt: null,
    reorderReminderDate: null,
    ...orderFieldDefaults(),
  }
}

// ---------------------------------------------------------------------------
// Referral desk (`معرفی مشتری`)
// ---------------------------------------------------------------------------

/** Where a customer can be introduced from. */
export const REFERRAL_SOURCES: readonly LeadSource[] = ['instagram', 'telegram', 'bale', 'website']

export interface ReferralInput {
  name: string
  source: LeadSource
  contact: string
  request: string
  note: string
}

/**
 * A customer introduced from a page or a messenger: an urgent lead in stage 1, handed at once to the B2B
 * follow-up owner, with the introducer kept apart in `submittedBy`.
 */
export function buildReferralLead(input: ReferralInput, submittedBy: UserId, today: ISODate): NewEntity<'leads'> {
  return {
    track: 'b2c',
    stage: 'call_queue',
    isUrgent: true,
    source: input.source,
    contactName: input.name.trim(),
    phone: input.contact.trim(),
    request: input.request.trim(),
    note: input.note.trim(),
    assigneeId: B2B_FOLLOW_UP_OWNER,
    contactOwnerId: B2B_FOLLOW_UP_OWNER,
    submittedBy,
    followUpDate: today,
    estimatedValue: null,
    rejectionReason: null,
    referredAt: null,
    reorderReminderDate: null,
    ...orderFieldDefaults(),
  }
}

/** Where an introduced customer stands, without a figure. */
export function referralStatusOf(lead: Pick<Lead, 'stage'>): ReferralStatus {
  switch (salesStageOf(lead)) {
    case 'awaiting_workshop':
      return 'workshop'
    case 'pricing':
      return 'quoted'
    case 'won':
      return 'ordered'
    case 'lost':
      return 'archived'
    default:
      return 'following'
  }
}
