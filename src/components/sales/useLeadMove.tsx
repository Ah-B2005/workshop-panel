import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LOST_ARCHIVE_LABEL, SALES_STAGE_STEP_LABELS } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { EntityPatch, Lead, SalesStage } from '../../types'
import { getLeadName } from '../../utils/finance'
import { calculateCommission } from '../../utils/financeSelectors'
import { formatToman } from '../../utils/format'
import { SETTLED_ORDER_TEXT } from '../../utils/permissions'
import { leadStageSnapshot, lostPatch, orderGatePatch, salesStageOf, stageMovePatch } from '../../utils/salesWorkflow'
import { LostReasonModal } from './LostReasonModal'
import { OrderGateModal } from './OrderGateModal'

/** Called after a successful write, with what was written (the drawer folds it into its form). */
type OnDone = (patch: EntityPatch<'leads'>) => void

/**
 * The one way a lead changes stage, for every path: the card buttons, drag and drop, the list and the drawer.
 * - Into `۴. سفارش قطعی` only through the order gate (`OrderGateModal`); cancelling it writes nothing.
 * - Out to `بایگانی ناموفق` only through the reason dialog (`LostReasonModal`).
 * - Out of stage 4 only while the order is not settled with the client, unless the project manager does it;
 *   the order's fields stay on the record and leave every total at once.
 * Each move is one write with an undo; ownership, the settlement right and the settled-order lock are checked
 * when it is written and again when it is undone, against the record as it is at that moment. A second move
 * of the same lead while one is saving is ignored.
 */
export function useLeadMove() {
  const { data, update } = useApp()
  const permissions = usePermissions()
  const toast = useToast()
  const today = useToday()
  const [gate, setGate] = useState<{ lead: Lead; onDone?: OnDone } | null>(null)
  const [archive, setArchive] = useState<{ lead: Lead; onDone?: OnDone } | null>(null)
  const inFlight = useRef(new Set<string>())
  // The latest data, for work that finishes after the render it started from (an undo, a dialog's save).
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])
  const liveLead = (lead: Lead): Lead => latest.current.leads.find((candidate) => candidate.id === lead.id) ?? lead

  const write = async (lead: Lead, patch: EntityPatch<'leads'>, message: string, onDone?: OnDone): Promise<boolean> => {
    const current = liveLead(lead)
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
    onDone?.(patch)
    toast.success(message, {
      label: 'بازگردانی',
      onClick: async () => {
        const now = liveLead(current)
        if (!permissions.ensureLeadPatch(now, before)) return
        try {
          await update('leads', current.id, before, 'انتقال برگردانده شد')
          toast.success('انتقال برگردانده شد.')
        } catch {
          toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
        }
      },
    })
    return true
  }

  /** Opens the gate for stage 4 and the reason dialog for nothing else: plain moves are written at once. */
  const requestMove = (lead: Lead, to: SalesStage, onDone?: OnDone): void => {
    const current = liveLead(lead)
    const from = salesStageOf(current)
    if (from === to || from === 'lost' || from === 'wednesday_review') return
    if (!permissions.ensureCanMutateLead(current)) return
    // A settled order stays where the project manager put it, in or out of stage 4 (not even the gate opens).
    if (permissions.isSettledLocked(current)) {
      toast.error(SETTLED_ORDER_TEXT)
      return
    }
    if (to === 'won') {
      setGate({ lead: current, onDone })
      return
    }
    const name = getLeadName(current) || 'بدون نام'
    const message =
      from === 'won'
        ? `«${name}» از «${SALES_STAGE_STEP_LABELS.won}» به «${SALES_STAGE_STEP_LABELS[to]}» برگشت و از جمع‌های مالی خارج شد.`
        : `«${name}» به «${SALES_STAGE_STEP_LABELS[to]}» رفت.`
    void write(current, stageMovePatch(to), message, onDone)
  }

  /** `ناموفق / بایگانی`. */
  const requestArchive = (lead: Lead, onDone?: OnDone): void => {
    const current = liveLead(lead)
    if (current.stage === 'lost' || current.stage === 'wednesday_review') return
    if (!permissions.ensureCanMutateLead(current)) return
    if (permissions.isSettledLocked(current)) {
      toast.error(SETTLED_ORDER_TEXT)
      return
    }
    setArchive({ lead: current, onDone })
  }

  const overlay: ReactNode = (
    <>
      {gate && (
        <OrderGateModal
          lead={gate.lead}
          canSettle={permissions.canSettle}
          onCancel={() => setGate(null)}
          onConfirm={async (draft, values) => {
            const name = getLeadName(gate.lead) || 'بدون نام'
            const commission = calculateCommission(values.amount, draft.printCategory)
            const isSaved = await write(
              gate.lead,
              orderGatePatch(draft, values),
              `سفارش قطعی «${name}» ثبت شد؛ سهم پورسانت تیم: ${formatToman(commission)}.`,
              gate.onDone,
            )
            if (isSaved) setGate(null)
            return isSaved
          }}
        />
      )}
      {archive && (
        <LostReasonModal
          title="ناموفق / بایگانی"
          subject={getLeadName(archive.lead) || 'بدون نام'}
          confirmLabel={`انتقال به «${LOST_ARCHIVE_LABEL}»`}
          onCancel={() => setArchive(null)}
          onConfirm={async (reason, note) => {
            const name = getLeadName(archive.lead) || 'بدون نام'
            const isSaved = await write(
              archive.lead,
              lostPatch(liveLead(archive.lead), reason, note, today),
              `«${name}» به «${LOST_ARCHIVE_LABEL}» رفت.`,
              archive.onDone,
            )
            if (isSaved) setArchive(null)
            return isSaved
          }}
        />
      )}
    </>
  )

  return { requestMove, requestArchive, overlay, isBusy: gate !== null || archive !== null }
}
