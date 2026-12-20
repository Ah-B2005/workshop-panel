import { useEffect, useRef } from 'react'
import { LOST_ARCHIVE_LABEL, SALES_STAGE_STEP_LABELS } from '../../constants/labels'
import { B2B_FOLLOW_UP_OWNER, getUserName } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { B2BLead, ISODate, LostReason, SalesContactOwnerId, WednesdayMeeting } from '../../types'
import {
  approveCompanyPatch,
  rejectCompanyPatch,
  TRIAGE_UNDO_NOTES,
  triageUndoPatch,
} from '../../utils/leadWorkflow'
import { restoreCompanyEntry, withApprovedCompany, withRejectedCompany } from '../../utils/meetingSession'
import { isSalesContactOwnerId } from '../../utils/permissions'
import { lostReasonText } from '../../utils/salesWorkflow'
import type { ChangeSession } from './useMeetingSession'

export type TriageKind = 'approve' | 'reject'
export interface RejectDecision {
  reason: LostReason
  note: string
}
export interface ApproveDecision {
  contactOwnerId?: SalesContactOwnerId
  followUpDate?: ISODate
}
type CompanyLists = Pick<WednesdayMeeting, 'approvedCompanies' | 'rejectedCompanies'>

/**
 * Approving or rejecting a company in صندوق شرکت‌ها or in the Wednesday session, on any day: both save the
 * lead and this week's session record together, so the minutes always list every decision, and the undo puts
 * both back. Approving moves it to stage 1 with the B2B follow-up owner, as a company; rejecting sends it to
 * `بایگانی ناموفق` with its reason (never to the trash). No task is created either way.
 * Only full sales access decides (`canTriageCompany`), checked again at the moment of writing and of undoing.
 * The returned function resolves to false when nothing changed.
 */
export function useCompanyTriage(change: ChangeSession) {
  const { data, update } = useApp()
  const { ensureCanTriage, ensureLeadPatch } = usePermissions()
  const toast = useToast()
  const today = useToday()
  // The latest data: a dialog opened earlier, or another tab, may have decided this company already.
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])
  const liveLead = (lead: B2BLead): B2BLead => {
    const found = latest.current.leads.find((candidate) => candidate.id === lead.id)
    return found && found.track === 'b2b' ? found : lead
  }
  const inFlight = useRef(new Set<string>())

  return async (
    rendered: B2BLead,
    kind: TriageKind,
    decision?: RejectDecision,
    approveOptions?: ApproveDecision,
  ): Promise<boolean> => {
    if (!ensureCanTriage()) return false
    const lead = liveLead(rendered)
    if (lead.stage !== 'wednesday_review' || lead.deletedAt || inFlight.current.has(lead.id)) return false
    inFlight.current.add(lead.id)
    try {
      return await decide(lead, kind, decision, approveOptions)
    } finally {
      inFlight.current.delete(lead.id)
    }
  }

  async function decide(
    lead: B2BLead,
    kind: TriageKind,
    decision?: RejectDecision,
    approveOptions?: ApproveDecision,
  ): Promise<boolean> {
    if (kind === 'reject' && !decision) return false
    const name = lead.companyName.trim() || 'بدون نام'
    const previousLead = triageUndoPatch(lead)
    const assignedOwner: SalesContactOwnerId = isSalesContactOwnerId(approveOptions?.contactOwnerId)
      ? approveOptions.contactOwnerId
      : B2B_FOLLOW_UP_OWNER
    const assignedOwnerName = getUserName(assignedOwner)
    const company = { leadId: lead.id, companyName: name }
    const reasonText = decision ? lostReasonText(decision.reason, decision.note) : ''
    // The session's lists as the decision found them, read inside the queued change (not from a render).
    const before: { lists: CompanyLists | null } = { lists: null }

    try {
      await update(
        'leads',
        lead.id,
        kind === 'approve' || !decision
          ? approveCompanyPatch(lead, today, approveOptions)
          : rejectCompanyPatch(lead, decision.reason, decision.note, today),
      )
    } catch {
      toast.error(kind === 'approve' ? 'تایید انجام نشد. دوباره تلاش کنید.' : 'رد کردن انجام نشد. دوباره تلاش کنید.')
      return false
    }
    try {
      await change(
        (current) => {
          before.lists = { approvedCompanies: current.approvedCompanies, rejectedCompanies: current.rejectedCompanies }
          return kind === 'approve'
            ? withApprovedCompany(current, company)
            : withRejectedCompany(current, { ...company, reason: reasonText })
        },
        kind === 'approve' ? `«${name}» در جلسه تایید شد` : `«${name}» در جلسه رد شد`,
      )
    } catch {
      // The session could not record it: the lead goes back too, so the two never disagree.
      await update('leads', lead.id, previousLead, TRIAGE_UNDO_NOTES[kind]).catch(() => undefined)
      toast.error('ثبت در صورت‌جلسه انجام نشد. دوباره تلاش کنید.')
      return false
    }

    toast.success(
      kind === 'approve'
        ? `«${name}» تایید شد و به «${SALES_STAGE_STEP_LABELS.call_queue}» ${assignedOwnerName} رفت.`
        : `«${name}» به «${LOST_ARCHIVE_LABEL}» رفت و در صورت‌جلسه ثبت شد.`,
      {
        label: 'بازگردانی',
        onClick: async () => {
          // The decision right, and the lead as it is now: once handed to someone else, it is theirs.
          if (!ensureCanTriage() || !ensureLeadPatch(liveLead(lead), previousLead)) return
          try {
            await update('leads', lead.id, previousLead, TRIAGE_UNDO_NOTES[kind])
            await change(
              (current) =>
                restoreCompanyEntry(current, before.lists ?? { approvedCompanies: [], rejectedCompanies: [] }, lead.id),
              `تصمیم درباره «${name}» برگردانده شد`,
            )
            toast.success(`تصمیم درباره «${name}» برگردانده شد.`)
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      },
    )
    return true
  }
}
