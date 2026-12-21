import { BellRing } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { REORDER_REMINDER_DAYS } from '../../constants/contract'
import { SALES_STAGE_STEP_LABELS } from '../../constants/labels'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { Lead } from '../../types'
import { getLeadName } from '../../utils/finance'
import { formatToman, toPersianDigits } from '../../utils/format'
import { addDaysISO } from '../../utils/jalali'
import { buildReorderLead } from '../../utils/leadWorkflow'
import { DeadlinePill } from '../DeadlinePill'
import { buttonClass } from '../ui'
import { MemberEmblem } from '../website/WebsiteParts'
import { PrintCategoryPill } from './SalesPills'

/**
 * `یادآور سفارش مجدد`: past customers due for a check-in, shown above the board until handled. Every action
 * here changes the past customer's lead, so it is offered to its assignee and the project manager only.
 */
export function ReorderBanner({ leads, onOpen }: { leads: readonly Lead[]; onOpen: (lead: Lead) => void }) {
  const { data, create, update } = useApp()
  const currentUser = useCurrentUser()
  const { canMutateLead, ensureCanMutateLead } = usePermissions()
  const toast = useToast()
  const today = useToday()
  // One action per reminder at a time. The ref blocks a second click in the same tick (before the
  // re-render); the state disables that row's buttons.
  const busyRef = useRef<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  // The latest data, so an undo checks the lead as it is when clicked (it may have changed hands since).
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])
  if (leads.length === 0) return null
  const liveLead = (lead: Lead): Lead => latest.current.leads.find((candidate) => candidate.id === lead.id) ?? lead

  /** Runs `action` for `lead` unless another action of the banner is still running. */
  const runLocked = async (lead: Lead, action: () => Promise<void>) => {
    if (busyRef.current !== null || !ensureCanMutateLead(lead)) return
    busyRef.current = lead.id
    setBusyId(lead.id)
    try {
      await action()
    } finally {
      busyRef.current = null
      setBusyId(null)
    }
  }

  const handleFollowUp = (lead: Lead) =>
    runLocked(lead, async () => {
      try {
        const created = await create('leads', buildReorderLead(lead, currentUser.id, today))
        await update('leads', lead.id, { reorderDismissed: true }, 'پیگیری سفارش مجدد ثبت شد')
        toast.success(`پیگیری سفارش مجدد «${getLeadName(lead)}» در «${SALES_STAGE_STEP_LABELS.call_queue}» ثبت شد.`)
        onOpen(created)
      } catch {
        toast.error('ثبت پیگیری انجام نشد. دوباره تلاش کنید.')
      }
    })

  const handleSnooze = (lead: Lead) =>
    runLocked(lead, async () => {
      try {
        await update(
          'leads',
          lead.id,
          { reorderReminderDate: addDaysISO(today, REORDER_REMINDER_DAYS) },
          toPersianDigits(`یادآور سفارش مجدد ${REORDER_REMINDER_DAYS} روز عقب رفت`),
        )
        toast.success(toPersianDigits(`یادآور «${getLeadName(lead)}» ${REORDER_REMINDER_DAYS} روز دیگر برمی‌گردد.`))
      } catch {
        toast.error('تعویق انجام نشد. دوباره تلاش کنید.')
      }
    })

  const handleDismiss = (lead: Lead) =>
    runLocked(lead, async () => {
      try {
        await update('leads', lead.id, { reorderDismissed: true }, 'یادآور سفارش مجدد بسته شد')
        toast.success(`یادآور «${getLeadName(lead)}» بسته شد.`, {
          label: 'بازگردانی',
          onClick: async () => {
            if (!ensureCanMutateLead(liveLead(lead))) return
            try {
              await update('leads', lead.id, { reorderDismissed: false }, 'یادآور سفارش مجدد باز شد')
            } catch {
              toast.error('بازگردانی یادآور انجام نشد.')
            }
          },
        })
      } catch {
        toast.error('بستن یادآور انجام نشد. دوباره تلاش کنید.')
      }
    })

  return (
    <section aria-labelledby="reorder-title" className="relative overflow-hidden rounded-xl border border-edge bg-surface shadow-card">
      <span aria-hidden className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-tone-amber-dot" />
      <ul className="divide-y divide-edge-subtle">
        {leads.map((lead, idx) => (
          <li key={lead.id} className="studio-row-hover flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
            {idx === 0 && (
              <span
                id="reorder-title"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-tone-amber-border bg-tone-amber-bg px-2 py-0.5 text-[11px] font-semibold text-tone-amber-text"
              >
                <BellRing aria-hidden className="size-3 text-tone-amber-dot" />
                {toPersianDigits(`سفارش مجدد (${leads.length})`)}
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
              <button
                type="button"
                onClick={() => onOpen(lead)}
                className="text-start text-sm font-medium break-words text-ink hover:text-tone-cobalt-text"
              >
                {getLeadName(lead) || 'بدون نام'}
              </button>
              <DeadlinePill date={lead.reorderReminderDate} prefix="یادآور" today={today} />
              {lead.estimatedValue !== null && (
                <span className="text-xs text-ink-secondary tabular-nums">{formatToman(lead.estimatedValue)}</span>
              )}
              <PrintCategoryPill category={lead.printCategory} />
            </div>
            <MemberEmblem userId={lead.assigneeId} />
            {canMutateLead(lead) && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleFollowUp(lead)}
                  className={buttonClass('tonal', 'sm')}
                >
                  ثبت پیگیری مجدد
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleSnooze(lead)}
                  className={buttonClass('secondary', 'sm')}
                >
                  {toPersianDigits(`تعویق ${REORDER_REMINDER_DAYS} روزه`)}
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => handleDismiss(lead)}
                  className={buttonClass('ghost', 'sm')}
                >
                  بستن یادآور
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
