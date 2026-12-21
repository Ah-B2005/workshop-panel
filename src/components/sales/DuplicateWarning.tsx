import { AlertTriangle } from 'lucide-react'
import { LOST_ARCHIVE_LABEL, LOST_REASON_LABELS } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { formatJalali } from '../../utils/jalali'
import { findDuplicateLeads, type DuplicateReason } from '../../utils/leadMatch'

const REASON_LABELS: Record<DuplicateReason, string> = {
  name: 'نام یکسان',
  phone: 'شماره یکسان',
  handle: 'آیدی یکسان',
}

/**
 * The amber, non-blocking duplicate note of `+ معرفی شرکت جدید` and `+ معرفی مشتری جدید`, for every member:
 * the matched name, why it matched and a day (the archive's reason when it was archived). Never a figure.
 * Saving stays possible: a returning customer is not a mistake.
 */
export function DuplicateWarning({ name, contact, excludeId }: { name: string; contact: string; excludeId?: string }) {
  const { data } = useApp()
  const matches = findDuplicateLeads(data.leads, { name, contact }, { excludeId })

  return (
    <div aria-live="polite">
      {matches.length > 0 && (
        <div className="rounded-lg border border-tone-amber-border bg-tone-amber-bg px-3 py-2.5 text-xs leading-6 text-tone-amber-text">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle aria-hidden className="size-3.5 text-tone-amber-dot" />
            شاید تکراری باشد؛ اگر مشتری دوباره آمده، ثبت را ادامه دهید.
          </p>
          <ul className="mt-1 space-y-0.5">
            {matches.map((match) => (
              <li key={match.leadId}>
                {`«${match.name}» · ${REASON_LABELS[match.reason]}`}
                {match.lostReason
                  ? ` · در ${LOST_ARCHIVE_LABEL} (${LOST_REASON_LABELS[match.lostReason]})${match.date ? ` از ${formatJalali(match.date, 'long')}` : ''}`
                  : match.date
                    ? ` · ثبت‌شده در ${formatJalali(match.date, 'long')}`
                    : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
