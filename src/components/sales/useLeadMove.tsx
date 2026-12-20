import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  LOST_ARCHIVE_LABEL,
  SALES_CANT_PRODUCE_LABEL,
  SALES_RELAY_ACTION_LABELS,
  SALES_REQUOTE_BADGE_LABEL,
  SALES_STAGE_STEP_LABELS,
} from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { EntityPatch, Lead, LostReason, SalesStage } from '../../types'
import { getLeadName } from '../../utils/finance'
import { calculateCommission } from '../../utils/financeSelectors'
import { formatToman, toPersianDigits } from '../../utils/format'
import { isAllowedLeadTransition, SETTLED_ORDER_TEXT } from '../../utils/permissions'
import {
  buildSafeLeadUndoPatch,
  leadStageSnapshot,
  lostPatch,
  mergeDirtyIntoMovePatch,
  missingInfoPatch,
  orderGatePatch,
  quoteGatePatch,
  reQuotePatch,
  salesStageLabel,
  salesStageOf,
  stageMovePatch,
  toWorkshopPatch,
  type NormalizedLeadStage,
} from '../../utils/salesWorkflow'
import { LostReasonModal } from './LostReasonModal'
import { OrderGateModal } from './OrderGateModal'
import { MissingInfoModal, QuoteGateModal, ReQuoteModal, ToWorkshopModal } from './SalesRelayModals'

/** Called after a successful write, with what was written (the drawer folds it into its form). */
type OnDone = (patch: EntityPatch<'leads'>) => void

/** Optional context supplied when initiating a move from `LeadDrawer` (dirty fields + expected source stage). */
export interface MoveOptions {
  /** The stage the screen expects the lead to currently be in (concurrent-tab stale-stage guard). */
  expectedFrom?: NormalizedLeadStage
  /** Dirty (changed-since-open) fields from `LeadDrawer` to merge atomically with the move. */
  dirtyPatch?: EntityPatch<'leads'>
  /** Optional quick default reason when archiving from Stage 2 (`عدم امکان تولید`). */
  defaultLostReason?: LostReason
  onDone?: OnDone
}

type ActiveModal =
  | { kind: 'to_workshop'; lead: Lead; expectedFrom: NormalizedLeadStage; dirtyPatch?: EntityPatch<'leads'>; onDone?: OnDone }
  | { kind: 'quote'; mode: 'workshop' | 'direct'; lead: Lead; expectedFrom: NormalizedLeadStage; dirtyPatch?: EntityPatch<'leads'>; onDone?: OnDone }
  | { kind: 'missing_info'; lead: Lead; expectedFrom: NormalizedLeadStage; dirtyPatch?: EntityPatch<'leads'>; onDone?: OnDone }
  | { kind: 're_quote'; lead: Lead; expectedFrom: NormalizedLeadStage; dirtyPatch?: EntityPatch<'leads'>; onDone?: OnDone }
  | { kind: 'order'; lead: Lead; expectedFrom: NormalizedLeadStage; dirtyPatch?: EntityPatch<'leads'>; onDone?: OnDone }
  | { kind: 'archive'; lead: Lead; expectedFrom: NormalizedLeadStage; dirtyPatch?: EntityPatch<'leads'>; defaultReason?: LostReason; onDone?: OnDone }

function normalizeCallback(onDoneOrOptions?: OnDone | MoveOptions): MoveOptions {
  if (!onDoneOrOptions) return {}
  return typeof onDoneOrOptions === 'function' ? { onDone: onDoneOrOptions } : onDoneOrOptions
}

/**
 * The single shared controller for every sales relay transition across the entire app: Pipeline Board,
 * `LeadDrawer` buttons & stage chips, and Dashboard quick actions.
 *
 * Guarantees:
 * - Strict transition matrix (`1→4` and `2→4` blocked).
 * - Live permission re-check against the currently signed-in member and the live stored `Lead`.
 * - Concurrent-tab stale-stage guard (refuses if live stored stage moved since the action started).
 * - Atomic merge of dirty (changed-only) `LeadDrawer` fields into the move write.
 * - One atomic write + one-click safe Undo (re-checks permissions and skips keys edited after the move).
 */
export function useLeadMove() {
  const { data, update } = useApp()
  const permissions = usePermissions()
  const toast = useToast()
  const today = useToday()
  const [modal, setModal] = useState<ActiveModal | null>(null)
  const inFlight = useRef(new Set<string>())
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])
  const liveLead = (lead: Lead): Lead => latest.current.leads.find((candidate) => candidate.id === lead.id) ?? lead

  const verifyLiveStage = (current: Lead, expectedFrom: NormalizedLeadStage): boolean => {
    const liveStage = salesStageOf(current)
    if (liveStage !== expectedFrom) {
      toast.error(`وضعیت این مورد در تب دیگری به «${salesStageLabel(current.stage)}» تغییر کرده است؛ لطفاً صفحه را بررسی کنید.`)
      return false
    }
    return true
  }

  const write = async (
    lead: Lead,
    expectedFrom: NormalizedLeadStage,
    movePatch: EntityPatch<'leads'>,
    message: string,
    options?: { dirtyPatch?: EntityPatch<'leads'>; onDone?: OnDone },
  ): Promise<boolean> => {
    const current = liveLead(lead)
    if (!verifyLiveStage(current, expectedFrom)) return false
    const patch = options?.dirtyPatch ? mergeDirtyIntoMovePatch(options.dirtyPatch, movePatch) : movePatch
    if (!permissions.ensureLeadPatch(current, patch)) return false
    if (inFlight.current.has(current.id)) return false
    inFlight.current.add(current.id)
    const before = leadStageSnapshot(current)
    try {
      await update('leads', current.id, patch)
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      return false
    } finally {
      inFlight.current.delete(current.id)
    }
    options?.onDone?.(patch)
    toast.success(message, {
      label: 'بازگردانی',
      onClick: async () => {
        const now = liveLead(current)
        const safeUndo = buildSafeLeadUndoPatch(now, before, patch)
        if (Object.keys(safeUndo).length === 0) {
          toast.error('این مورد پس از انتقال تغییر کرده و بازگردانی خودکار ممکن نیست.')
          return
        }
        if (!permissions.ensureLeadPatch(now, safeUndo)) return
        try {
          await update('leads', current.id, safeUndo, 'انتقال برگردانده شد')
          toast.success('انتقال برگردانده شد.')
        } catch {
          toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
        }
      },
    })
    return true
  }

  /** Requests any sales stage transition; blocks illegal jumps, checks live stage & rights, opens the gate modal. */
  const requestMove = (lead: Lead, to: SalesStage, onDoneOrOptions?: OnDone | MoveOptions): void => {
    const opts = normalizeCallback(onDoneOrOptions)
    const current = liveLead(lead)
    const expectedFrom = opts.expectedFrom ?? salesStageOf(lead)
    if (!verifyLiveStage(current, expectedFrom)) return
    const from = salesStageOf(current)
    if (from === to || from === 'lost' || from === 'wednesday_review') return
    if (permissions.isSettledLocked(current)) {
      toast.error(SETTLED_ORDER_TEXT)
      return
    }
    if (!isAllowedLeadTransition(from, to)) {
      toast.error('این جابه‌جایی مستقیم مجاز نیست؛ لطفاً مراحل فروش را به ترتیب انجام دهید.')
      return
    }
    if (!permissions.ensureCanTransitionLead(current, to)) return

    if (from === 'call_queue' && to === 'awaiting_workshop') {
      setModal({ kind: 'to_workshop', lead: current, expectedFrom, dirtyPatch: opts.dirtyPatch, onDone: opts.onDone })
      return
    }
    if (from === 'call_queue' && to === 'pricing') {
      setModal({ kind: 'quote', mode: 'direct', lead: current, expectedFrom, dirtyPatch: opts.dirtyPatch, onDone: opts.onDone })
      return
    }
    if (from === 'awaiting_workshop' && to === 'pricing') {
      setModal({ kind: 'quote', mode: 'workshop', lead: current, expectedFrom, dirtyPatch: opts.dirtyPatch, onDone: opts.onDone })
      return
    }
    if (from === 'awaiting_workshop' && to === 'call_queue') {
      setModal({ kind: 'missing_info', lead: current, expectedFrom, dirtyPatch: opts.dirtyPatch, onDone: opts.onDone })
      return
    }
    if (from === 'pricing' && to === 'awaiting_workshop') {
      setModal({ kind: 're_quote', lead: current, expectedFrom, dirtyPatch: opts.dirtyPatch, onDone: opts.onDone })
      return
    }
    if (from === 'pricing' && to === 'won') {
      setModal({ kind: 'order', lead: current, expectedFrom, dirtyPatch: opts.dirtyPatch, onDone: opts.onDone })
      return
    }
    // `won -> pricing` (back from confirmed order)
    if (to === 'won') return
    const name = getLeadName(current) || 'بدون نام'
    const message =
      from === 'won'
        ? `«${name}» از «${SALES_STAGE_STEP_LABELS.won}» به «${SALES_STAGE_STEP_LABELS[to]}» برگشت و از جمع‌های مالی خارج شد.`
        : `«${name}» به «${SALES_STAGE_STEP_LABELS[to]}» رفت.`
    void write(current, expectedFrom, stageMovePatch(to), message, { dirtyPatch: opts.dirtyPatch, onDone: opts.onDone })
  }

  /** `ناموفق / بایگانی` (or `عدم امکان تولید` in Stage 2). */
  const requestArchive = (lead: Lead, onDoneOrOptions?: OnDone | MoveOptions): void => {
    const opts = normalizeCallback(onDoneOrOptions)
    const current = liveLead(lead)
    const expectedFrom = opts.expectedFrom ?? salesStageOf(lead)
    if (!verifyLiveStage(current, expectedFrom)) return
    if (current.stage === 'lost' || current.stage === 'wednesday_review') return
    if (permissions.isSettledLocked(current)) {
      toast.error(SETTLED_ORDER_TEXT)
      return
    }
    if (!permissions.ensureCanTransitionLead(current, 'lost')) return
    setModal({
      kind: 'archive',
      lead: current,
      expectedFrom,
      dirtyPatch: opts.dirtyPatch,
      defaultReason: opts.defaultLostReason,
      onDone: opts.onDone,
    })
  }

  const close = () => setModal(null)

  const overlay: ReactNode = modal ? (
    <>
      {modal.kind === 'to_workshop' && (
        <ToWorkshopModal
          lead={modal.lead}
          onCancel={close}
          onConfirm={async (input) => {
            const current = liveLead(modal.lead)
            const name = getLeadName(current) || 'بدون نام'
            const isSaved = await write(
              current,
              modal.expectedFrom,
              toWorkshopPatch(current, input),
              `«${name}» به «${SALES_STAGE_STEP_LABELS.awaiting_workshop}» ارسال شد.`,
              { dirtyPatch: modal.dirtyPatch, onDone: modal.onDone },
            )
            if (isSaved) close()
            return isSaved
          }}
        />
      )}
      {modal.kind === 'quote' && (
        <QuoteGateModal
          lead={modal.lead}
          mode={modal.mode}
          onCancel={close}
          onConfirm={async (draft, amount) => {
            const current = liveLead(modal.lead)
            const name = getLeadName(current) || 'بدون نام'
            const isSaved = await write(
              current,
              modal.expectedFrom,
              quoteGatePatch(current, draft, amount),
              `قیمت «${name}» ثبت شد و به «${SALES_STAGE_STEP_LABELS.pricing}» رفت.`,
              { dirtyPatch: modal.dirtyPatch, onDone: modal.onDone },
            )
            if (isSaved) close()
            return isSaved
          }}
        />
      )}
      {modal.kind === 'missing_info' && (
        <MissingInfoModal
          lead={modal.lead}
          onCancel={close}
          onConfirm={async (input) => {
            const current = liveLead(modal.lead)
            const name = getLeadName(current) || 'بدون نام'
            const isSaved = await write(
              current,
              modal.expectedFrom,
              missingInfoPatch(current, input),
              `«${name}» برای تکمیل اطلاعات به «${SALES_STAGE_STEP_LABELS.call_queue}» برگشت.`,
              { dirtyPatch: modal.dirtyPatch, onDone: modal.onDone },
            )
            if (isSaved) close()
            return isSaved
          }}
        />
      )}
      {modal.kind === 're_quote' && (
        <ReQuoteModal
          lead={modal.lead}
          onCancel={close}
          onConfirm={async (input) => {
            const current = liveLead(modal.lead)
            const patch = reQuotePatch(current, input)
            const name = getLeadName(current) || 'بدون نام'
            const round = typeof patch.reQuoteCount === 'number' ? patch.reQuoteCount : 1
            const isSaved = await write(
              current,
              modal.expectedFrom,
              patch,
              toPersianDigits(`«${name}» برای ${SALES_REQUOTE_BADGE_LABEL} ${round} به کارگاه برگشت.`),
              { dirtyPatch: modal.dirtyPatch, onDone: modal.onDone },
            )
            if (isSaved) close()
            return isSaved
          }}
        />
      )}
      {modal.kind === 'order' && (
        <OrderGateModal
          lead={modal.lead}
          canSettle={permissions.canSettle}
          onCancel={close}
          onConfirm={async (draft, values) => {
            const current = liveLead(modal.lead)
            const name = getLeadName(current) || 'بدون نام'
            const commission = calculateCommission(values.amount, draft.printCategory)
            const isSaved = await write(
              current,
              modal.expectedFrom,
              orderGatePatch(draft, values),
              `سفارش قطعی «${name}» ثبت شد؛ سهم پورسانت تیم: ${formatToman(commission)}.`,
              { dirtyPatch: modal.dirtyPatch, onDone: modal.onDone },
            )
            if (isSaved) close()
            return isSaved
          }}
        />
      )}
      {modal.kind === 'archive' && (
        <LostReasonModal
          title={modal.defaultReason === 'beyond_capacity' ? SALES_CANT_PRODUCE_LABEL : SALES_RELAY_ACTION_LABELS.archive}
          subject={getLeadName(modal.lead) || 'بدون نام'}
          confirmLabel={`انتقال به «${LOST_ARCHIVE_LABEL}»`}
          defaultReason={modal.defaultReason}
          onCancel={close}
          onConfirm={async (reason, note) => {
            const current = liveLead(modal.lead)
            const name = getLeadName(current) || 'بدون نام'
            const isSaved = await write(
              current,
              modal.expectedFrom,
              lostPatch(current, reason, note, today),
              `«${name}» به «${LOST_ARCHIVE_LABEL}» رفت.`,
              { dirtyPatch: modal.dirtyPatch, onDone: modal.onDone },
            )
            if (isSaved) close()
            return isSaved
          }}
        />
      )}
    </>
  ) : null

  return { requestMove, requestArchive, overlay, isBusy: modal !== null }
}
