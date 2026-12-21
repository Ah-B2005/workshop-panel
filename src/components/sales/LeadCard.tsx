import { Archive, ClipboardCopy, GripVertical, RotateCcw } from 'lucide-react'
import type { DragEvent } from 'react'
import { SALES_RELAY_ACTION_LABELS } from '../../constants/labels'
import { findUser } from '../../constants/team'
import { usePermissions } from '../../hooks/usePermissions'
import type { ISODate, Lead, LostReason, SalesStage } from '../../types'
import { getLeadName } from '../../utils/finance'
import { orderCommission } from '../../utils/financeSelectors'
import { formatToman } from '../../utils/format'
import { isOpenSalesLead, salesStageOf } from '../../utils/salesWorkflow'
import { DeadlinePill } from '../DeadlinePill'
import { buttonClass } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { ContactChip } from './ContactChip'
import {
  PaymentPill,
  PrintCategoryPill,
  ReferralMark,
  ReQuoteBadge,
  SettledOrderMark,
  SourcePill,
  TrackPill,
} from './SalesPills'

export interface LeadCardHandlers {
  onOpen: (lead: Lead) => void
  /** Every move goes through `useLeadMove`: opens the right gate modal and blocks illegal jumps. */
  onMove: (lead: Lead, stage: SalesStage) => void
  /** `ناموفق / بایگانی` (or `عدم امکان تولید` in Stage 2). */
  onArchive: (lead: Lead, defaultLostReason?: LostReason) => void
  onCopyReferral: (lead: Lead) => void
}

/** The referral card is worth copying once the workshop is involved (stage 2 on); the drawer always has it. */
const REFERRAL_STAGES: ReadonlySet<string> = new Set(['awaiting_workshop', 'pricing', 'won'])

/**
 * One lead on the sales board. The whole card opens the drawer; actions sit above that layer and show only to
 * whoever may change the lead (`canMutateLead`), who can also drag it to another column. A settled order is
 * never dragged by anyone but the project manager. The contact chip still calls, mails or copies.
 */
export function LeadCard({
  lead,
  today,
  onOpen,
  onMove,
  onArchive,
  onCopyReferral,
  onDragStart,
  onDragEnd,
}: LeadCardHandlers & {
  lead: Lead
  today: ISODate
  onDragStart?: (lead: Lead) => void
  onDragEnd?: () => void
}) {
  const { canMutateLead, canTransitionLead, isSettledLocked } = usePermissions()
  const assignee = findUser(lead.assigneeId)
  const name = getLeadName(lead) || 'بدون نام'
  const stage = salesStageOf(lead)
  const canAct = canMutateLead(lead)
  // Moving it (buttons or drag): never a settled order, except by the project manager.
  const canMove = canAct && !isSettledLocked(lead)
  const canToWorkshop = canTransitionLead(lead, 'awaiting_workshop')
  const canDirectQuote = stage === 'call_queue' && canTransitionLead(lead, 'pricing')
  const canSubmitQuote = stage === 'awaiting_workshop' && canTransitionLead(lead, 'pricing')
  const canNeedInfo = stage === 'awaiting_workshop' && canTransitionLead(lead, 'call_queue')
  const canCantProduce = stage === 'awaiting_workshop' && canTransitionLead(lead, 'lost')
  const canReQuote = stage === 'pricing' && canTransitionLead(lead, 'awaiting_workshop')
  const canConfirmOrder = stage === 'pricing' && canTransitionLead(lead, 'won')
  const canArchive = stage === 'pricing' && canTransitionLead(lead, 'lost')
  const hasActions =
    canToWorkshop ||
    canDirectQuote ||
    canSubmitQuote ||
    canNeedInfo ||
    canCantProduce ||
    canReQuote ||
    canConfirmOrder ||
    canArchive ||
    (canAct && REFERRAL_STAGES.has(stage))
  const detail =
    lead.track === 'b2b'
      ? [lead.contactName.trim(), lead.industry.trim()].filter(Boolean).join('، ')
      : lead.request.trim()

  const handleDragStart = (event: DragEvent<HTMLElement>) => {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', lead.id)
    onDragStart?.(lead)
  }

  return (
    <article
      draggable={canMove && Boolean(onDragStart)}
      onDragStart={canMove ? handleDragStart : undefined}
      onDragEnd={onDragEnd}
      className={`studio-card-hover relative rounded-xl border border-edge bg-surface p-3 shadow-card focus-within:ring-2 focus-within:ring-accent-ring ${canMove && onDragStart ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <TrackPill track={lead.track} />
        <SourcePill source={lead.source} />
        <PrintCategoryPill category={lead.printCategory} />
        {canMove && onDragStart && (
          <GripVertical aria-hidden className="ms-auto hidden size-4 text-ink-muted sm:block" />
        )}
      </div>

      <h4 className="mt-2 text-sm leading-6 font-semibold break-words text-ink">
        <button
          type="button"
          onClick={() => onOpen(lead)}
          className="text-start after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
        >
          {name}
        </button>
      </h4>
      {detail && <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted">{detail}</p>}
      {lead.phone.trim() && (
        // The chip sits above the card's click layer (`relative z-10`), so it calls, mails or copies.
        <div className="mt-2 flex min-w-0">
          <ContactChip value={lead.phone} />
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {isOpenSalesLead(lead) && (
          <DeadlinePill
            date={lead.followUpDate}
            prefix={stage === 'awaiting_workshop' ? 'ددلاین کارگاه' : 'پیگیری'}
            today={today}
          />
        )}
        <ReQuoteBadge count={lead.reQuoteCount} />
        {lead.estimatedValue !== null && stage !== 'call_queue' && (
          <span className="text-xs font-medium text-ink-secondary tabular-nums">{formatToman(lead.estimatedValue)}</span>
        )}
      </div>
      {stage === 'won' && (
        <div className="mt-2 rounded-lg border border-edge-subtle bg-subtle/60 px-2.5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <PaymentPill status={lead.paymentStatus} />
            {lead.clientSettled && <SettledOrderMark />}
          </div>
          <p className="mt-1.5 text-xs font-medium text-tone-emerald-text tabular-nums">
            سهم پورسانت تیم: {formatToman(orderCommission(lead))}
          </p>
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        {assignee && (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-ink-secondary">
            <UserAvatar user={assignee} size="sm" isDecorative />
            <span className="truncate">{assignee.name}</span>
          </span>
        )}
        <ReferralMark referredAt={lead.referredAt} />
      </div>

      {hasActions && (
        <div className="relative z-10 mt-3 space-y-1.5 border-t border-edge-subtle pt-3">
          {stage === 'call_queue' && canToWorkshop && (
            <button
              type="button"
              onClick={() => onMove(lead, 'awaiting_workshop')}
              className={`${buttonClass('tonal', 'sm')} w-full`}
            >
              {SALES_RELAY_ACTION_LABELS.toWorkshop}
            </button>
          )}
          {stage === 'awaiting_workshop' && canSubmitQuote && (
            <button
              type="button"
              onClick={() => onMove(lead, 'pricing')}
              className={`${buttonClass('tonal', 'sm')} w-full`}
            >
              {SALES_RELAY_ACTION_LABELS.submitQuote}
            </button>
          )}
          {stage === 'pricing' && canConfirmOrder && (
            <button
              type="button"
              onClick={() => onMove(lead, 'won')}
              className={`${buttonClass('tonal', 'sm')} w-full`}
            >
              {SALES_RELAY_ACTION_LABELS.confirmOrder}
            </button>
          )}
          <div className="flex flex-wrap gap-1.5">
            {stage === 'call_queue' && canDirectQuote && (
              <button
                type="button"
                onClick={() => onMove(lead, 'pricing')}
                className={`${buttonClass('secondary', 'sm')} flex-1`}
              >
                {SALES_RELAY_ACTION_LABELS.directQuote}
              </button>
            )}
            {stage === 'awaiting_workshop' && (
              <>
                {canNeedInfo && (
                  <button
                    type="button"
                    onClick={() => onMove(lead, 'call_queue')}
                    className={`${buttonClass('secondary', 'sm')} flex-1`}
                  >
                    {SALES_RELAY_ACTION_LABELS.needMoreInfo}
                  </button>
                )}
                {canCantProduce && (
                  <button
                    type="button"
                    onClick={() => onArchive(lead, 'beyond_capacity')}
                    className={buttonClass('danger', 'sm')}
                  >
                    {SALES_RELAY_ACTION_LABELS.cantProduce}
                  </button>
                )}
              </>
            )}
            {stage === 'pricing' && (
              <div className="flex w-full flex-nowrap items-center gap-1">
                {canReQuote && (
                  <button
                    type="button"
                    onClick={() => onMove(lead, 'awaiting_workshop')}
                    className={`${buttonClass('secondary', 'sm')} min-w-0 flex-1 px-2 text-[11px]`}
                  >
                    <RotateCcw aria-hidden className="size-3 shrink-0" />
                    <span className="truncate">{SALES_RELAY_ACTION_LABELS.reQuote}</span>
                  </button>
                )}
                {canAct && REFERRAL_STAGES.has(stage) && (
                  <button
                    type="button"
                    onClick={() => onCopyReferral(lead)}
                    aria-label="کپی کارت ارجاع"
                    title="کپی کارت ارجاع"
                    className={`${buttonClass('ghost', 'sm')} shrink-0 px-2 text-[11px]`}
                  >
                    <ClipboardCopy aria-hidden className="size-3.5" />
                  </button>
                )}
                {canArchive && (
                  <button
                    type="button"
                    onClick={() => onArchive(lead)}
                    aria-label={SALES_RELAY_ACTION_LABELS.archive}
                    title={SALES_RELAY_ACTION_LABELS.archive}
                    className={`${buttonClass('danger', 'sm')} shrink-0 px-2 text-[11px]`}
                  >
                    <Archive aria-hidden className="size-3.5" />
                  </button>
                )}
              </div>
            )}
            {stage !== 'pricing' && canAct && REFERRAL_STAGES.has(stage) && (
              <button
                type="button"
                onClick={() => onCopyReferral(lead)}
                className={`${buttonClass('ghost', 'sm')} ${stage === 'won' ? 'w-full' : ''}`}
              >
                <ClipboardCopy aria-hidden className="size-3.5" />
                کپی کارت ارجاع
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  )
}
