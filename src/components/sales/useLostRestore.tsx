import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LOST_ARCHIVE_LABEL, SALES_STAGE_STEP_LABELS, SALES_TAB_LABELS } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { ISODate, Lead, SalesContactOwnerId } from '../../types'
import { getLeadName } from '../../utils/finance'
import {
  buildSafeLeadUndoPatch,
  leadStageSnapshot,
  reopenFromLostPatch,
  restoreFromLostPatch,
  type LostInfo,
} from '../../utils/salesWorkflow'
import { ReopenLeadModal } from './SalesRelayModals'

/**
 * `بازگردانی به جریان` / `بازگشایی به مرحله ۱`, for the archive list and the drawer:
 * - A rejected inbox company returns to `صندوق شرکت‌ها` (`canTriageCompany`).
 * - Any other archived lead opens the compact `ReopenLeadModal` (`contactOwnerId` + `followUpDate`), preserves
 *   `hasWorkshopHistory` so hard-delete can never be bypassed, checks live stored stage, and supports safe Undo.
 */
export function useLostRestore() {
  const { data, update } = useApp()
  const permissions = usePermissions()
  const toast = useToast()
  const today = useToday()
  const busy = useRef(new Set<string>())
  const [reopening, setReopening] = useState<{ lead: Lead; info: LostInfo; onDone?: () => void } | null>(null)
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])
  const liveLead = (lead: Lead): Lead => latest.current.leads.find((candidate) => candidate.id === lead.id) ?? lead

  const canRestore = (lead: Lead, info: LostInfo): boolean =>
    info.isRejectedCompany
      ? permissions.canTriage
      : permissions.canMutateLead(lead) && permissions.canTransitionLead(lead, 'call_queue')
  const ensureCanWrite = (lead: Lead, info: LostInfo, patch: Readonly<Record<string, unknown>>): boolean =>
    info.isRejectedCompany ? permissions.ensureCanTriage() : permissions.ensureLeadPatch(lead, patch)

  const commit = async (
    rendered: Lead,
    info: LostInfo,
    patch: ReturnType<typeof restoreFromLostPatch>,
    onDone?: () => void,
  ): Promise<boolean> => {
    const lead = liveLead(rendered)
    if (lead.stage !== 'lost') {
      toast.error('وضعیت این مورد در تب دیگری تغییر کرده است؛ لطفاً صفحه را بررسی کنید.')
      return false
    }
    if (busy.current.has(lead.id)) return false
    if (!ensureCanWrite(lead, info, patch)) return false
    busy.current.add(lead.id)
    const before = leadStageSnapshot(lead)
    const name = getLeadName(lead) || 'بدون نام'
    try {
      await update('leads', lead.id, patch, 'بازگردانی به جریان')
    } catch {
      toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
      return false
    } finally {
      busy.current.delete(lead.id)
    }
    onDone?.()
    toast.success(
      info.isRejectedCompany
        ? `«${name}» به «${SALES_TAB_LABELS.inbox}» برگشت.`
        : `«${name}» به «${SALES_STAGE_STEP_LABELS.call_queue}» بازگشایی شد.`,
      {
        label: 'بازگردانی',
        onClick: async () => {
          const now = liveLead(lead)
          const safeUndo = buildSafeLeadUndoPatch(now, before, patch)
          if (Object.keys(safeUndo).length === 0) {
            toast.error('این مورد پس از بازگشایی تغییر کرده و بازگردانی خودکار ممکن نیست.')
            return
          }
          if (!ensureCanWrite(now, info, safeUndo)) return
          try {
            await update('leads', lead.id, safeUndo, `دوباره به «${LOST_ARCHIVE_LABEL}» رفت`)
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      },
    )
    return true
  }

  /** Direct restore for rejected inbox companies; opens `ReopenLeadModal` for archived pipeline leads. */
  const restore = async (rendered: Lead, info: LostInfo, onDone?: () => void): Promise<boolean> => {
    const lead = liveLead(rendered)
    if (lead.stage !== 'lost') return false
    if (info.isRejectedCompany) {
      return commit(lead, info, restoreFromLostPatch(lead, info, today), onDone)
    }
    if (!permissions.ensureCanTransitionLead(lead, 'call_queue')) return false
    setReopening({ lead, info, onDone })
    return false
  }

  const overlay: ReactNode = reopening ? (
    <ReopenLeadModal
      lead={reopening.lead}
      onCancel={() => setReopening(null)}
      onConfirm={async (input: { contactOwnerId: SalesContactOwnerId; followUpDate: ISODate }) => {
        const current = liveLead(reopening.lead)
        const patch = reopenFromLostPatch(current, input)
        const isDone = await commit(current, reopening.info, patch, reopening.onDone)
        if (isDone) setReopening(null)
        return isDone
      }}
    />
  ) : null

  return { canRestore, restore, overlay }
}
