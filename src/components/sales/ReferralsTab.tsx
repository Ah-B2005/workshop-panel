import { CalendarDays, MessagesSquare, Plus } from 'lucide-react'
import { useState } from 'react'
import { REFERRAL_STATUS_LABELS, type ReferralStatus } from '../../constants/labels'
import { useApp, useCurrentUser } from '../../context/useApp'
import { isActive } from '../../utils/entities'
import { getLeadName } from '../../utils/finance'
import { toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { referralStatusOf } from '../../utils/salesWorkflow'
import { StatusPill, type PillTone } from '../StatusPill'
import { buttonClass, CARD, EmptyState } from '../ui'
import { CustomerReferralModal } from './CustomerReferralForm'
import { SourcePill } from './SalesPills'

const STATUS_TONES: Record<ReferralStatus, PillTone> = {
  following: 'sky',
  workshop: 'amber',
  quoted: 'indigo',
  ordered: 'emerald',
  archived: 'slate',
}

/**
 * `معرفی مشتری (پیج و پیام‌رسان)`: the customers this member introduced, newest first, with where each one
 * stands in words only (`در حال پیگیری` ... `سفارش ثبت شد`). A row opens nothing and changes nothing: the
 * customer is handed over, and no figure is ever shown here.
 */
export function ReferralsTab() {
  const { data } = useApp()
  const currentUser = useCurrentUser()
  const [isAdding, setIsAdding] = useState(false)

  const referrals = data.leads
    .filter((lead) => isActive(lead) && lead.submittedBy === currentUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-secondary">
          {toPersianDigits(`مشتریانی که از پیج و پیام‌رسان معرفی کرده‌اید (${referrals.length})`)}
        </p>
        <button type="button" onClick={() => setIsAdding(true)} className={buttonClass('primary')}>
          <Plus aria-hidden className="size-4" />
          معرفی مشتری جدید
        </button>
      </div>

      <section aria-label="مشتریان معرفی‌شده" className={CARD}>
        {referrals.length > 0 ? (
          <ul className="divide-y divide-edge-subtle">
            {referrals.map((lead) => {
              const status = referralStatusOf(lead)
              return (
                <li key={lead.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold break-words text-ink">{getLeadName(lead) || 'بدون نام'}</p>
                    {lead.request.trim() && (
                      <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-ink-secondary">{lead.request.trim()}</p>
                    )}
                    <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <SourcePill source={lead.source} />
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays aria-hidden className="size-3.5" />
                        {formatJalali(lead.createdAt, 'long')}
                      </span>
                    </p>
                  </div>
                  <StatusPill tone={STATUS_TONES[status]}>{REFERRAL_STATUS_LABELS[status]}</StatusPill>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState
            icon={MessagesSquare}
            title="هنوز مشتری‌ای معرفی نکرده‌اید"
            description="مشتری‌ای که در پیج یا پیام‌رسان پیام داده را معرفی کنید تا پیگیری‌اش همان روز شروع شود."
            action={
              <button type="button" onClick={() => setIsAdding(true)} className={buttonClass('secondary', 'sm')}>
                <Plus aria-hidden className="size-3.5" />
                معرفی مشتری جدید
              </button>
            }
          />
        )}
      </section>

      {isAdding && <CustomerReferralModal onClose={() => setIsAdding(false)} />}
    </div>
  )
}
