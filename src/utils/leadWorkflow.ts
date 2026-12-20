import { REORDER_LOOKAHEAD_DAYS } from '../constants/contract'
import { REORDER_LEAD_NOTE } from '../constants/labels'
import { B2B_FOLLOW_UP_OWNER } from '../constants/team'
import type { B2BLead, BaseEntity, ISODate, Lead, LostReason, NewEntity, RejectionCategory, UserId } from '../types'
import { isActive } from './entities'
import { normalizeSearchText } from './format'
import { addDaysISO } from './jalali'
import { lostPatch, orderFieldDefaults } from './salesWorkflow'

/**
 * Wednesday triage, reorder reminders and search. The stages themselves live in `salesWorkflow.ts`.
 */

export { isLeadStage, isOpenLead, orderFieldDefaults } from './salesWorkflow'

const REJECTION_CATEGORIES: readonly RejectionCategory[] = ['price', 'lead_time', 'no_material', 'no_response', 'other']

export function isRejectionCategory(value: unknown): value is RejectionCategory {
  return REJECTION_CATEGORIES.some((category) => category === value)
}

// ---------------------------------------------------------------------------
// Wednesday triage (صندوق شرکت‌ها and the meeting tab share these)
// ---------------------------------------------------------------------------

type B2BPatch = Partial<Omit<B2BLead, keyof BaseEntity | 'stageEnteredAt'>>

/**
 * An approved company joins stage 1 (`۱. تماس و پیگیری`) with the B2B follow-up owner, as a company, due
 * tomorrow unless a day is already set.
 */
export function approveCompanyPatch(lead: B2BLead, today: ISODate): B2BPatch {
  return {
    stage: 'call_queue',
    assigneeId: B2B_FOLLOW_UP_OWNER,
    followUpDate: lead.followUpDate ?? addDaysISO(today, 1),
  }
}

/** A rejected company goes to `بایگانی ناموفق` with its reason, never to the trash. */
export function rejectCompanyPatch(lead: B2BLead, reason: LostReason, note: string, today: ISODate): B2BPatch {
  return lostPatch(lead, reason, note, today) as B2BPatch
}

/** Every field triage can change, as they were before it: the undo of an approval or a rejection. */
export function triageUndoPatch(lead: B2BLead): B2BPatch {
  return {
    stage: lead.stage,
    assigneeId: lead.assigneeId,
    followUpDate: lead.followUpDate,
    rejectionCategory: lead.rejectionCategory,
    rejectionReason: lead.rejectionReason,
    lostReason: lead.lostReason,
    lostNote: lead.lostNote,
    lostAt: lead.lostAt,
    lostFromStage: lead.lostFromStage,
  }
}

export const TRIAGE_UNDO_NOTES = { approve: 'تایید برگردانده شد', reject: 'رد برگردانده شد' } as const

export function searchableLeadText(lead: Lead): string {
  const company = lead.track === 'b2b' ? `${lead.companyName} ${lead.industry}` : ''
  return normalizeSearchText(`${company} ${lead.contactName} ${lead.phone} ${lead.request} ${lead.note}`)
}

// ---------------------------------------------------------------------------
// Reorder reminders
// ---------------------------------------------------------------------------

/**
 * Live confirmed orders (stage 4, never the trash or the archive) whose reminder is overdue, today, or within
 * the next week, and not yet dismissed.
 */
export function getDueReorders(leads: readonly Lead[], today: ISODate): Lead[] {
  const horizon = addDaysISO(today, REORDER_LOOKAHEAD_DAYS)
  return leads
    .filter(
      (lead) =>
        isActive(lead) &&
        lead.stage === 'won' &&
        !lead.reorderDismissed &&
        lead.reorderReminderDate !== null &&
        lead.reorderReminderDate <= horizon,
    )
    .sort((a, b) => (a.reorderReminderDate ?? '').localeCompare(b.reorderReminderDate ?? ''))
}

/**
 * `ثبت پیگیری مجدد`: a fresh lead for a returning customer in stage 1 with the B2B follow-up owner. Clean:
 * no amount, no order, payment or settlement, no referral stamp and no archive fields.
 */
export function buildReorderLead(original: Lead, suggestedBy: UserId, today: ISODate): NewEntity<'leads'> {
  const shared = {
    source: original.source,
    contactName: original.contactName,
    phone: original.phone,
    request: '',
    assigneeId: B2B_FOLLOW_UP_OWNER,
    followUpDate: today,
    estimatedValue: null,
    rejectionReason: null,
    referredAt: null,
    reorderReminderDate: null,
    note: REORDER_LEAD_NOTE,
    ...orderFieldDefaults(original.printCategory),
  }
  if (original.track === 'b2b') {
    return {
      ...shared,
      track: 'b2b',
      stage: 'call_queue',
      companyName: original.companyName,
      industry: original.industry,
      suggestedBy,
    }
  }
  return { ...shared, track: 'b2c', stage: 'call_queue', isUrgent: false }
}
