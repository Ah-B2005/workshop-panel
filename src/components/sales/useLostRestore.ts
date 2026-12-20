import { useEffect, useRef } from 'react'
import { LOST_ARCHIVE_LABEL, SALES_STAGE_STEP_LABELS, SALES_TAB_LABELS } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { Lead } from '../../types'
import { getLeadName } from '../../utils/finance'
import { leadStageSnapshot, restoreFromLostPatch, type LostInfo } from '../../utils/salesWorkflow'

/**
 * `بازگردانی به جریان`, for the archive list and the drawer: a lead goes back to stage 1 for today, a rejected
 * company back to صندوق شرکت‌ها, and the archive fields are cleared. A rejected company is a company decision
 * (`canTriageCompany`); any other lead follows its owner. Both are checked again on write and on undo, and a
 * second click while it saves does nothing.
 */
export function useLostRestore() {
  const { data, update } = useApp()
  const permissions = usePermissions()
  const toast = useToast()
  const today = useToday()
  const busy = useRef(new Set<string>())
  // The latest data: the write and its undo check the record as it is when they run, not as it was rendered.
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])
  const liveLead = (lead: Lead): Lead => latest.current.leads.find((candidate) => candidate.id === lead.id) ?? lead

  // A rejected company is a company decision; any other lead follows the lead rules (its owner, and a settled
  // order stays with the project manager).
  const canRestore = (lead: Lead, info: LostInfo): boolean =>
    info.isRejectedCompany ? permissions.canTriage : permissions.canMutateLead(lead) && !permissions.isSettledLocked(lead)
  const ensureCanWrite = (lead: Lead, info: LostInfo, patch: Readonly<Record<string, unknown>>): boolean =>
    info.isRejectedCompany ? permissions.ensureCanTriage() : permissions.ensureLeadPatch(lead, patch)

  const restore = async (rendered: Lead, info: LostInfo): Promise<boolean> => {
    const lead = liveLead(rendered)
    if (lead.stage !== 'lost' || busy.current.has(lead.id)) return false
    const patch = restoreFromLostPatch(lead, info, today)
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
    toast.success(
      info.isRejectedCompany
        ? `«${name}» به «${SALES_TAB_LABELS.inbox}» برگشت.`
        : `«${name}» به «${SALES_STAGE_STEP_LABELS.call_queue}» برگشت.`,
      {
        label: 'بازگردانی',
        onClick: async () => {
          // Checked against the lead as it is now: if it was handed to someone else since, the undo is refused.
          if (!ensureCanWrite(liveLead(lead), info, before)) return
          try {
            await update('leads', lead.id, before, `دوباره به «${LOST_ARCHIVE_LABEL}» رفت`)
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      },
    )
    return true
  }

  return { canRestore, restore }
}
