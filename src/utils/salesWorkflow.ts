import { COMMISSION_RATES } from '../constants/contract'
import { LEAD_STAGE_LABELS, LOST_REASON_LABELS, SALES_STAGES, type ReferralStatus } from '../constants/labels'
import { B2B_FOLLOW_UP_OWNER } from '../constants/team'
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
  SalesStage,
  Toman,
  UserId,
  WednesdayMeeting,
} from '../types'
import { isActive } from './entities'
import { syncPaidAmount, toToman, tomanInputError } from './finance'
import { formatNumber, parseNumericInput } from './format'
import { isISODate, jalaliMonthKeyOf, parseISO, toISODate } from './jalali'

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
