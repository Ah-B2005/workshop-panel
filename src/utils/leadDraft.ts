import { COMMISSION_RATES } from '../constants/contract'
import { B2B_FOLLOW_UP_OWNER, EMPLOYER_LIAISON } from '../constants/team'
import type {
  CustomerPaymentStatus,
  EntityPatch,
  ISODate,
  ISODateTime,
  Lead,
  LeadSource,
  LeadTrack,
  NewEntity,
  PrintCategory,
  SalesContactOwnerId,
  SalesStage,
  Toman,
  UserId,
} from '../types'
import { syncPaidAmount, toToman, tomanInputError } from './finance'
import { getOrderDay } from './financeSelectors'
import { formatNumber, parseNumericInput } from './format'
import { isISODate, jalaliMonthKeyOf } from './jalali'
import { resolveContactOwnerId } from './permissions'
import { defaultContactOwnerIdForCreator, orderFieldDefaults, salesStageOf, type NormalizedLeadStage } from './salesWorkflow'

/**
 * Editable shape of the lead drawer. Numbers stay text while typed and are parsed on save.
 * The stage is only chosen here for a new lead (stages 1 to 3); a saved lead changes stage through
 * `useLeadMove` (the order gate, the reason dialog), never through this form's save.
 */
export interface LeadDraft {
  track: LeadTrack
  /** Company name (B2B) or customer name (B2C). */
  name: string
  /** B2B contact person. For a customer, `name` is the contact. */
  contactName: string
  industry: string
  phone: string
  source: LeadSource | null
  suggestedBy: UserId
  assigneeId: UserId
  /** Batch 5A: strictly `'beik' | 'davari'` (never `'jahangiri'`). */
  contactOwnerId: SalesContactOwnerId
  stage: NormalizedLeadStage
  followUpDate: ISODate | null
  request: string
  note: string
  isUrgent: boolean
  amount: string
  printCategory: PrintCategory
  paymentStatus: CustomerPaymentStatus
  paidAmount: string
  /** The day the order was confirmed (stage 4). */
  confirmedAt: ISODate | null
  clientSettled: boolean
  deliveryDate: ISODate | null
  reorderReminderDate: ISODate | null
  reorderDismissed: boolean
  referredAt: ISODateTime | null
}

/** The stages a new lead can start in from the drawer: stage 4 always goes through the order gate. */
export const NEW_LEAD_STAGES: readonly Exclude<SalesStage, 'won'>[] = ['call_queue', 'awaiting_workshop', 'pricing']

/** Each type's own default source: companies come from corporate calls, customers must be tagged. */
export const DEFAULT_SOURCE: Record<LeadTrack, LeadSource | null> = {
  b2b: 'corporate_call',
  b2c: null,
}

function amountText(value: number | null): string {
  return value === null ? '' : formatNumber(value, 0)
}

/**
 * Who follows a new lead up: companies go to the B2B owner; a customer stays with the member who logged
 * it, as in `+ ثبت سریع`.
 */
export function defaultLeadAssignee(track: LeadTrack, userId: UserId): UserId {
  return track === 'b2b' ? B2B_FOLLOW_UP_OWNER : userId
}

/**
 * A blank lead in stage 1. A customer is not urgent by default: only `+ ثبت سریع`'s urgent order tab and
 * the referral desk flag one.
 */
export function createLeadDraft(track: LeadTrack, userId: UserId, today: ISODate): LeadDraft {
  const contactOwnerId = defaultContactOwnerIdForCreator(userId)
  return {
    track,
    name: '',
    contactName: '',
    industry: '',
    phone: '',
    source: DEFAULT_SOURCE[track],
    suggestedBy: userId,
    assigneeId: contactOwnerId,
    contactOwnerId,
    stage: 'call_queue',
    followUpDate: today,
    request: '',
    note: '',
    isUrgent: false,
    amount: '',
    printCategory: 'standard',
    paymentStatus: 'pending',
    paidAmount: '',
    confirmedAt: null,
    clientSettled: false,
    deliveryDate: null,
    reorderReminderDate: null,
    reorderDismissed: false,
    referredAt: null,
  }
}

export function draftFromLead(lead: Lead): LeadDraft {
  const isB2B = lead.track === 'b2b'
  const stage = salesStageOf(lead)
  return {
    track: lead.track,
    name: isB2B ? lead.companyName : lead.contactName,
    contactName: isB2B ? lead.contactName : '',
    industry: isB2B ? lead.industry : '',
    phone: lead.phone,
    source: lead.source,
    suggestedBy: isB2B ? lead.suggestedBy : lead.createdBy,
    assigneeId: lead.assigneeId,
    contactOwnerId: resolveContactOwnerId(lead),
    stage,
    followUpDate: lead.followUpDate,
    request: lead.request,
    note: lead.note,
    isUrgent: isB2B ? false : lead.isUrgent,
    amount: amountText(lead.estimatedValue),
    printCategory: lead.printCategory === 'metal' ? 'metal' : 'standard',
    paymentStatus: lead.paymentStatus,
    paidAmount: lead.paymentStatus === 'deposit' ? amountText(lead.paidAmount) : '',
    // A legacy order without a day shows the day it is filed under; saving freezes it.
    confirmedAt: stage === 'won' ? getOrderDay(lead) : (lead.confirmedAt ?? null),
    clientSettled: lead.clientSettled,
    deliveryDate: lead.deliveryDate,
    reorderReminderDate: lead.reorderReminderDate,
    reorderDismissed: lead.reorderDismissed,
    referredAt: lead.referredAt,
  }
}

export type LeadDraftErrors = Partial<Record<'name' | 'source' | 'amount' | 'paidAmount' | 'confirmedAt', string>>

export interface ParsedNumbers {
  amount: Toman | null
  paidAmount: Toman
}

/**
 * Checks the draft and parses its numbers. Persian, Arabic and Latin digits are all accepted. A confirmed
 * order (`isOrder`) needs a positive whole amount and its day; a deposit needs its paid part.
 */
export function validateLeadDraft(
  draft: LeadDraft,
  isOrder = draft.stage === 'won',
): { errors: LeadDraftErrors; values: ParsedNumbers | null } {
  const errors: LeadDraftErrors = {}

  if (!draft.name.trim()) errors.name = draft.track === 'b2b' ? 'نام شرکت را وارد کنید.' : 'نام مشتری را وارد کنید.'
  if (!draft.source) errors.source = 'منبع فروش را انتخاب کنید؛ بدون منبع، پورسانت قابل اثبات نیست.'

  // Whole Toman only, up to MAX_TOMAN: `0.4` is refused, never saved as 0.
  const hasAmount = draft.amount.trim() !== ''
  const amount = hasAmount ? parseNumericInput(draft.amount) : null
  const amountError = hasAmount ? tomanInputError(amount, { allowZero: !isOrder }) : null
  if (amountError) errors.amount = amountError
  else if (isOrder && !amount) errors.amount = 'مبلغ کل سفارش را وارد کنید.'

  if (isOrder && !(draft.confirmedAt && isISODate(draft.confirmedAt))) {
    errors.confirmedAt = 'تاریخ ثبت سفارش را انتخاب کنید.'
  }

  const hasPaid = draft.paidAmount.trim() !== ''
  const paid = hasPaid ? parseNumericInput(draft.paidAmount) : null
  if (isOrder && draft.paymentStatus === 'deposit') {
    const paidError = hasPaid ? tomanInputError(paid) : 'مبلغ دریافتی را وارد کنید.'
    if (paidError) errors.paidAmount = paidError
    else if (amount !== null && paid !== null && paid > amount) {
      errors.paidAmount = 'مبلغ دریافتی نمی‌تواند از مبلغ کل سفارش بیشتر باشد.'
    }
  }

  if (Object.values(errors).some(Boolean)) return { errors, values: null }
  const orderAmount = amount === null ? null : toToman(amount)
  return { errors, values: { amount: orderAmount, paidAmount: syncPaidAmount(draft.paymentStatus, orderAmount, paid) } }
}

/** What every lead carries, whatever its stage. The commission always follows the contract rate. */
function sharedFields(draft: LeadDraft, values: ParsedNumbers, source: LeadSource) {
  return {
    source,
    phone: draft.phone.trim(),
    request: draft.request.trim(),
    assigneeId: draft.assigneeId,
    followUpDate: draft.followUpDate,
    estimatedValue: values.amount,
    referredAt: draft.referredAt,
    reorderReminderDate: draft.reorderReminderDate,
    reorderDismissed: draft.reorderDismissed,
    printCategory: draft.printCategory,
    commissionPercent: COMMISSION_RATES[draft.printCategory],
    deliveryDate: draft.deliveryDate,
    note: draft.note.trim(),
  }
}

/** A new direct lead from the drawer: always starts in Stage 1 (`call_queue`) with clean order fields. */
export function draftToNewLead(draft: LeadDraft, values: ParsedNumbers, source: LeadSource): NewEntity<'leads'> {
  const contactOwnerId: SalesContactOwnerId =
    draft.contactOwnerId === 'beik' ? 'beik' : B2B_FOLLOW_UP_OWNER
  const shared = {
    ...orderFieldDefaults(draft.printCategory),
    ...sharedFields(draft, values, source),
    assigneeId: contactOwnerId,
    contactOwnerId,
    rejectionReason: null,
  }
  if (draft.track === 'b2b') {
    return {
      ...shared,
      track: 'b2b',
      stage: 'call_queue',
      companyName: draft.name.trim(),
      contactName: draft.contactName.trim(),
      industry: draft.industry.trim(),
      suggestedBy: draft.suggestedBy,
    }
  }
  return { ...shared, track: 'b2c', stage: 'call_queue', contactName: draft.name.trim(), isUrgent: draft.isUrgent }
}

/**
 * The save of a saved lead. Never its stage (moves go through `useLeadMove`) and never its type. A confirmed
 * order also saves its payment and its day (frozen into `confirmedAt`, with the month it is filed under);
 * `clientSettled` only when the member may record the client's settlement. A lead that left stage 4 keeps its
 * order fields untouched, so moving it back restores them.
 *
 * `saved`: the draft as the drawer opened it (or as the last move left it). Given, the patch keeps only the fields
 * the member changed since: a payment, a follow-up or a note changed meanwhile in another tab and left alone here
 * keeps its newer stored value. An opening draft that no longer validates leaves the patch whole.
 *
 * Reassignment sync rule (Batch 5A): when `contactOwnerId` is actually changed by `بیک‌محمدلو`:
 * - in live Stage 1 or Stage 3: sync `assigneeId` to the new `contactOwnerId`;
 * - in live Stage 2: keep `assigneeId = 'beik'` (takes effect on return via `۲ → ۳` or `۲ → ۱`).
 */
export function draftToLeadPatch(
  lead: Lead,
  draft: LeadDraft,
  values: ParsedNumbers,
  source: LeadSource,
  options: { canSettle: boolean; canReassignOwner?: boolean; saved?: LeadDraft },
): EntityPatch<'leads'> {
  const patch: Record<string, unknown> = { ...buildLeadPatch(lead, draft, values, source, options.canSettle) }
  const saved = options.saved
  const base = saved ? validateLeadDraft(saved, lead.stage === 'won').values : null
  const contactOwnerChanged = saved ? draft.contactOwnerId !== saved.contactOwnerId : draft.contactOwnerId !== resolveContactOwnerId(lead)

  if (saved && base && saved.source) {
    const before: Record<string, unknown> = { ...buildLeadPatch(lead, saved, base, saved.source, options.canSettle) }
    for (const key of Object.keys(patch)) {
      if (JSON.stringify(patch[key]) === JSON.stringify(before[key])) delete patch[key]
    }
  }

  if (contactOwnerChanged && (options.canReassignOwner ?? options.canSettle)) {
    const nextOwner: SalesContactOwnerId = draft.contactOwnerId === 'beik' ? 'beik' : B2B_FOLLOW_UP_OWNER
    patch.contactOwnerId = nextOwner
    const liveStage = salesStageOf(lead)
    if (liveStage === 'call_queue' || liveStage === 'pricing') {
      patch.assigneeId = nextOwner
    } else if (liveStage === 'awaiting_workshop') {
      patch.assigneeId = EMPLOYER_LIAISON
    }
  }

  return patch as EntityPatch<'leads'>
}

function buildLeadPatch(
  lead: Lead,
  draft: LeadDraft,
  values: ParsedNumbers,
  source: LeadSource,
  canSettle: boolean,
): EntityPatch<'leads'> {
  const options = { canSettle }
  const shared: EntityPatch<'leads'> = { ...sharedFields(draft, values, source) }
  if (lead.stage === 'won') {
    const confirmedAt = draft.confirmedAt && isISODate(draft.confirmedAt) ? draft.confirmedAt : getOrderDay(lead)
    Object.assign(shared, {
      paymentStatus: draft.paymentStatus,
      paidAmount: values.paidAmount,
      ...(confirmedAt ? { confirmedAt, settlementMonth: jalaliMonthKeyOf(confirmedAt) } : {}),
      ...(options.canSettle ? { clientSettled: draft.clientSettled } : {}),
    })
  }
  if (lead.track === 'b2b') {
    return {
      ...shared,
      companyName: draft.name.trim(),
      contactName: draft.contactName.trim(),
      industry: draft.industry.trim(),
      suggestedBy: draft.suggestedBy,
    }
  }
  return { ...shared, contactName: draft.name.trim(), isUrgent: draft.isUrgent }
}

/** After a move, the drawer takes the moved fields from the record and keeps every other edit in progress. */
export function withMovedFields(draft: LeadDraft, moved: LeadDraft): LeadDraft {
  return {
    ...draft,
    stage: moved.stage,
    assigneeId: moved.assigneeId,
    contactOwnerId: moved.contactOwnerId,
    amount: moved.amount,
    printCategory: moved.printCategory,
    paymentStatus: moved.paymentStatus,
    paidAmount: moved.paidAmount,
    confirmedAt: moved.confirmedAt,
    clientSettled: moved.clientSettled,
    followUpDate: moved.followUpDate,
  }
}
