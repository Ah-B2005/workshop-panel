import { Archive, ArchiveRestore, Search } from 'lucide-react'
import { useId, useState } from 'react'
import {
  LEAD_TRACK_LABELS,
  LOST_ARCHIVE_LABEL,
  LOST_REASON_LABELS,
  LOST_REASONS,
  SALES_STAGE_STEP_LABELS,
  SALES_TAB_LABELS,
} from '../../constants/labels'
import { findUser } from '../../constants/team'
import { useApp } from '../../context/useApp'
import type { Lead, LeadTrack, LostReason } from '../../types'
import { getLeadName } from '../../utils/finance'
import { normalizeSearchText, toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { searchableLeadText } from '../../utils/leadWorkflow'
import { isSalesStage, rejectedCompanyIds, resolveLostInfo, type LostInfo } from '../../utils/salesWorkflow'
import { buttonClass, CARD, ChipToggle, EmptyState, INPUT, SegmentedControl } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { LostReasonPill, TrackPill } from './SalesPills'
import { useLostRestore } from './useLostRestore'

type TrackFilter = LeadTrack | 'all'

function originText(info: LostInfo): string | null {
  if (info.isRejectedCompany) return `رد شده در ${SALES_TAB_LABELS.inbox}`
  if (info.fromStage && isSalesStage(info.fromStage)) return `از «${SALES_STAGE_STEP_LABELS[info.fromStage]}»`
  return null
}

/**
 * `بایگانی ناموفق`: leads that did not work out and companies rejected in صندوق شرکت‌ها or the Wednesday
 * session, in one list (never the trash: deleted records stay in `سطل زباله`). Older records without a reason
 * read as `سایر`. `بازگردانی به جریان` sends a lead back to stage 1 for today and a rejected company back to the
 * inbox, clearing the archive fields; it follows the ownership rule (a company decision for a rejected company)
 * and is checked again on write and on undo.
 */
export function LostArchive({ leads, onOpen }: { leads: readonly Lead[]; onOpen: (lead: Lead) => void }) {
  const { data } = useApp()
  const { canRestore, restore, overlay } = useLostRestore()
  const searchId = useId()
  const [reason, setReason] = useState<LostReason | 'all'>('all')
  const [track, setTrack] = useState<TrackFilter>('all')
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const rejectedIds = rejectedCompanyIds(data.meetings)
  const normalizedQuery = normalizeSearchText(query)
  const rows = leads
    .map((lead) => ({ lead, info: resolveLostInfo(lead, rejectedIds) }))
    .filter(
      ({ lead, info }) =>
        (reason === 'all' || info.reason === reason) &&
        (track === 'all' || lead.track === track) &&
        (!normalizedQuery || `${searchableLeadText(lead)} ${normalizeSearchText(info.note)}`.includes(normalizedQuery)),
    )
    .sort((a, b) => (b.info.lostAt ?? '').localeCompare(a.info.lostAt ?? '') || b.lead.updatedAt.localeCompare(a.lead.updatedAt))

  const handleRestore = async (lead: Lead, info: LostInfo) => {
    if (busyId) return
    setBusyId(lead.id)
    await restore(lead, info)
    setBusyId(null)
  }

  return (
    <div className="space-y-3">
      {overlay}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            label="نوع سرنخ"
            value={track}
            onChange={setTrack}
            options={[
              { value: 'all', label: 'همه' },
              { value: 'b2b', label: LEAD_TRACK_LABELS.b2b },
              { value: 'b2c', label: LEAD_TRACK_LABELS.b2c },
            ]}
          />
        </div>
        <div className="relative w-full sm:w-72">
          <label htmlFor={searchId} className="sr-only">
            جستجو در بایگانی ناموفق
          </label>
          <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="جستجو در نام، تماس و توضیح"
            className={`${INPUT} ps-9`}
          />
        </div>
      </div>
      <div role="group" aria-label="فیلتر دلیل" className="flex flex-wrap gap-1.5">
        <ChipToggle isSelected={reason === 'all'} onClick={() => setReason('all')}>
          همه دلایل
        </ChipToggle>
        {LOST_REASONS.map((option) => (
          <ChipToggle key={option} isSelected={reason === option} onClick={() => setReason(reason === option ? 'all' : option)}>
            {LOST_REASON_LABELS[option]}
          </ChipToggle>
        ))}
      </div>

      <section aria-label={LOST_ARCHIVE_LABEL} className={`${CARD} overflow-hidden`}>
        <div className="flex items-center justify-between border-b border-edge-subtle px-4 py-2.5">
          <span className="text-xs font-medium text-ink-secondary">{LOST_ARCHIVE_LABEL}</span>
          <p className="rounded-full border border-edge bg-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary tabular-nums">
            {toPersianDigits(`${rows.length} مورد`)}
          </p>
        </div>
        {rows.length > 0 ? (
          <ul className="divide-y divide-edge-subtle">
            {rows.map(({ lead, info }) => {
              const assignee = findUser(lead.assigneeId)
              const origin = originText(info)
              return (
                <li key={lead.id} className="studio-row-hover flex flex-wrap items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <TrackPill track={lead.track} />
                      <LostReasonPill reason={info.reason} />
                      {info.lostAt && (
                        <span className="text-xs text-ink-muted">{formatJalali(info.lostAt, 'long')}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpen(lead)}
                      className="mt-1.5 block text-start text-sm font-semibold break-words text-ink hover:text-tone-cobalt-text"
                    >
                      {getLeadName(lead) || 'بدون نام'}
                    </button>
                    {info.note && <p className="mt-0.5 text-xs leading-5 break-words text-ink-secondary">{info.note}</p>}
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                      {origin && <span>{origin}</span>}
                      {assignee && (
                        <span className="inline-flex items-center gap-1">
                          <UserAvatar user={assignee} size="sm" isDecorative />
                          {assignee.name}
                        </span>
                      )}
                    </p>
                  </div>
                  {canRestore(lead, info) && (
                    <button
                      type="button"
                      disabled={busyId === lead.id}
                      onClick={() => handleRestore(lead, info)}
                      className={buttonClass('secondary', 'sm')}
                    >
                      <ArchiveRestore aria-hidden className="size-3.5" />
                      {info.isRejectedCompany ? 'بازگردانی به جریان' : 'بازگشایی به مرحله ۱'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState
            icon={Archive}
            title={leads.length > 0 ? 'موردی با این فیلترها پیدا نشد' : `${LOST_ARCHIVE_LABEL} خالی است`}
            description={
              leads.length > 0
                ? undefined
                : 'سرنخ‌های ناموفق و شرکت‌های ردشده با دلیلشان اینجا می‌مانند تا اگر لازم شد به جریان برگردند.'
            }
          />
        )}
      </section>
    </div>
  )
}
