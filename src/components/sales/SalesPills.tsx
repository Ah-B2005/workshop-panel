import { Building2, CircleCheck, Hourglass, RotateCcw, Zap } from 'lucide-react'
import {
  CLIENT_SETTLEMENT_LABELS,
  CUSTOMER_PAYMENT_STATUS_LABELS,
  EMPLOYER_SETTLED_LABEL,
  LEAD_SOURCE_LABELS,
  LEAD_STAGE_LABELS,
  LEAD_TRACK_SHORT_LABELS,
  LOST_REASON_LABELS,
  PRINT_CATEGORY_RATE_LABELS,
  SALES_REQUOTE_BADGE_LABEL,
  SALES_STAGE_STEP_LABELS,
} from '../../constants/labels'
import type {
  CustomerPaymentStatus,
  ISODateTime,
  LeadSource,
  LeadStage,
  LeadTrack,
  LostReason,
  PrintCategory,
} from '../../types'
import { toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { isSalesStage, normalizeSalesStage } from '../../utils/salesWorkflow'
import { StatusPill, type PillTone } from '../StatusPill'

/** Shared sales pills. Every pill names its state in words, so color is never the only signal. */

export const SOURCE_TONES: Record<LeadSource, PillTone> = {
  instagram: 'rose',
  telegram: 'sky',
  bale: 'emerald',
  website: 'indigo',
  corporate_call: 'amber',
}

export const STAGE_TONES: Record<LeadStage, PillTone> = {
  wednesday_review: 'amber',
  call_queue: 'sky',
  catalog_sent: 'sky',
  awaiting_3d_file: 'sky',
  awaiting_workshop: 'amber',
  pricing: 'indigo',
  won: 'emerald',
  lost: 'rose',
}

const PAYMENT_TONES: Record<CustomerPaymentStatus, PillTone> = {
  pending: 'slate',
  deposit: 'amber',
  settled: 'emerald',
}

export function SourcePill({ source }: { source: LeadSource }) {
  return <StatusPill tone={SOURCE_TONES[source]}>{LEAD_SOURCE_LABELS[source]}</StatusPill>
}

const TRACK_STYLES: Record<LeadTrack, { className: string; icon: typeof Building2 }> = {
  b2b: { className: 'bg-indigo-900 text-white ring-indigo-950/30', icon: Building2 },
  b2c: { className: 'bg-orange-50 text-orange-800 ring-orange-500/30', icon: Zap },
}

/** `شرکتی`: a navy pill with a building; `فوری`: a coral pill with a bolt. */
export function TrackPill({ track }: { track: LeadTrack }) {
  const { className, icon: Icon } = TRACK_STYLES[track]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${className}`}
    >
      <Icon aria-hidden className="size-3" />
      {LEAD_TRACK_SHORT_LABELS[track]}
    </span>
  )
}

/** A stored stage, legacy ids included, as the board names it (`۱. تماس و پیگیری` ...). */
export function StagePill({ stage }: { stage: LeadStage }) {
  const normalized = normalizeSalesStage(stage)
  const label = isSalesStage(normalized) ? SALES_STAGE_STEP_LABELS[normalized] : LEAD_STAGE_LABELS[normalized]
  return <StatusPill tone={STAGE_TONES[normalized]}>{label}</StatusPill>
}

/** The print type with its contract rate (`غیرفلزی ۱۰٪`, `فلز ۶٪`). Cards show metal only; ledgers show all. */
export function PrintCategoryPill({
  category,
  isAlwaysShown = false,
}: {
  category: PrintCategory
  isAlwaysShown?: boolean
}) {
  if (category !== 'metal' && !isAlwaysShown) return null
  return <StatusPill tone={category === 'metal' ? 'amber' : 'slate'}>{PRINT_CATEGORY_RATE_LABELS[category]}</StatusPill>
}

export function PaymentPill({ status }: { status: CustomerPaymentStatus }) {
  return <StatusPill tone={PAYMENT_TONES[status]}>{CUSTOMER_PAYMENT_STATUS_LABELS[status]}</StatusPill>
}

/** Whether the client has paid the team. As a pill, or as the label of a toggle button. */
export function SettlementLabel({ isSettled }: { isSettled: boolean }) {
  const Icon = isSettled ? CircleCheck : Hourglass
  return (
    <>
      <Icon aria-hidden className="size-3" />
      {isSettled ? CLIENT_SETTLEMENT_LABELS.settled : CLIENT_SETTLEMENT_LABELS.pending}
    </>
  )
}

/** Read-only settlement state, for whoever cannot change it: a plain pill, never a button. */
export function SettlementPill({ isSettled }: { isSettled: boolean }) {
  return (
    <StatusPill tone={isSettled ? 'emerald' : 'slate'}>
      <SettlementLabel isSettled={isSettled} />
    </StatusPill>
  )
}

/** The calm mark of an order the client has settled. */
export function SettledOrderMark() {
  return (
    <StatusPill tone="emerald">
      <CircleCheck aria-hidden className="size-3" />
      {EMPLOYER_SETTLED_LABEL}
    </StatusPill>
  )
}

export function LostReasonPill({ reason }: { reason: LostReason }) {
  return <StatusPill tone="rose">{LOST_REASON_LABELS[reason]}</StatusPill>
}

/** `استعلام مجدد ۲` badge shown when a lead has gone through `۳ → ۲` re-quote rounds. */
export function ReQuoteBadge({ count }: { count?: number }) {
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) return null
  return (
    <StatusPill tone="amber">
      <RotateCcw aria-hidden className="size-3" />
      {toPersianDigits(`${SALES_REQUOTE_BADGE_LABEL} ${count}`)}
    </StatusPill>
  )
}

/** Small emerald mark once the referral card was sent to the client. */
export function ReferralMark({ referredAt }: { referredAt: ISODateTime | null }) {
  if (!referredAt) return null
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
      <span aria-hidden className="size-1.5 rounded-full bg-emerald-500" />
      ارجاع شد
      <span className="sr-only">{` در ${formatJalali(referredAt, 'long')}`}</span>
    </span>
  )
}
