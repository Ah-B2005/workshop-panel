import { ArchiveRestore, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { GLOSSARY, LEAD_TRACK_SHORT_LABELS } from '../../constants/labels'
import { salesStageLabel } from '../../utils/salesWorkflow'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { Lead } from '../../types'
import { getLeadName } from '../../utils/finance'
import { formatJalaliDateTime } from '../../utils/jalali'
import { buttonClass, CARD, EmptyState } from '../ui'

/**
 * The only place soft-deleted leads are shown (companies from صندوق شرکت‌ها included). `بازیابی` follows the
 * same rule as deleting (`canDeleteLead`: a waiting company is its proposer's, and a settled order the project
 * manager's, so nobody else brings one back into the totals); the handler checks again, and a second click while
 * it saves does nothing.
 */
export function LeadTrash({ leads }: { leads: readonly Lead[] }) {
  const { restore } = useApp()
  const { canRestoreTrashedLead, ensureCanRestoreTrashedLead } = usePermissions()
  const toast = useToast()
  const busy = useRef(new Set<string>())
  const rows = [...leads].sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))

  const handleRestore = async (lead: Lead) => {
    if (busy.current.has(lead.id) || !ensureCanRestoreTrashedLead(lead)) return
    busy.current.add(lead.id)
    try {
      await restore('leads', lead.id)
      toast.success(`«${getLeadName(lead) || 'بدون نام'}» بازیابی شد.`)
    } catch {
      toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
    } finally {
      busy.current.delete(lead.id)
    }
  }

  return (
    <section aria-label={GLOSSARY.trash} className={CARD}>
      {rows.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {rows.map((lead) => (
            <li key={lead.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium break-words text-slate-800">{getLeadName(lead) || 'بدون نام'}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {LEAD_TRACK_SHORT_LABELS[lead.track]}، {salesStageLabel(lead.stage)}
                  {lead.deletedAt && ` · حذف در ${formatJalaliDateTime(lead.deletedAt, 'short')}`}
                </p>
              </div>
              {canRestoreTrashedLead(lead) && (
                <button type="button" onClick={() => handleRestore(lead)} className={buttonClass('secondary', 'sm')}>
                  <ArchiveRestore aria-hidden className="size-3.5" />
                  بازیابی
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Trash2}
          title={`${GLOSSARY.trash} خالی است`}
          description="سرنخ‌هایی که به سطل زباله می‌روند اینجا می‌مانند تا بازیابی شوند."
        />
      )}
    </section>
  )
}
