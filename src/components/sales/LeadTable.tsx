import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, FileSearch } from 'lucide-react'
import { useState } from 'react'
import { LEAD_SOURCE_LABELS } from '../../constants/labels'
import { findUser } from '../../constants/team'
import type { ISODate, Lead } from '../../types'
import { getLeadName } from '../../utils/finance'
import { formatToman, toPersianDigits } from '../../utils/format'
import { formatRelativeDay } from '../../utils/jalali'
import { isOpenSalesLead, salesStageOf } from '../../utils/salesWorkflow'
import { compareSortValues, type SortDirection, type SortValue } from '../../utils/sort'
import { DeadlinePill } from '../DeadlinePill'
import { CARD, EmptyState } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { ContactChip } from './ContactChip'
import { PrintCategoryPill, ReQuoteBadge, SettledOrderMark, StagePill, TrackPill } from './SalesPills'

type SortKey = 'followUp' | 'amount' | 'updated'

const SORT_LABELS: Record<SortKey, string> = {
  followUp: 'پیگیری بعدی',
  amount: 'مبلغ',
  updated: 'آخرین تغییر',
}

/** First click direction: soonest follow-up, largest amount, most recent change. */
const FIRST_DIRECTION: Record<SortKey, SortDirection> = {
  followUp: 'asc',
  amount: 'desc',
  updated: 'desc',
}

/** Closed leads, missing follow-ups and missing amounts have no value: they stay at the bottom either way. */
function sortValueOf(lead: Lead, key: SortKey): SortValue {
  switch (key) {
    case 'followUp':
      return isOpenSalesLead(lead) ? lead.followUpDate : null
    case 'amount':
      return lead.estimatedValue
    case 'updated':
      return lead.updatedAt
  }
}

/** The same leads as a sortable list. Fixed layout: columns drop away on small screens instead of scrolling. */
export function LeadTable({
  leads,
  today,
  onOpen,
}: {
  leads: readonly Lead[]
  today: ISODate
  onOpen: (lead: Lead) => void
}) {
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({
    key: 'followUp',
    direction: 'asc',
  })

  const rows = [...leads].sort(
    (a, b) =>
      compareSortValues(sortValueOf(a, sort.key), sortValueOf(b, sort.key), sort.direction) ||
      b.updatedAt.localeCompare(a.updatedAt),
  )

  const toggleSort = (key: SortKey) =>
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: FIRST_DIRECTION[key] },
    )

  const sortableHeader = (key: SortKey, className: string) => {
    const isSorted = sort.key === key
    const Icon = !isSorted ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
    return (
      <th
        scope="col"
        aria-sort={isSorted ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={`px-3 py-2 text-start text-xs font-medium text-ink-muted ${className}`}
      >
        <button
          type="button"
          onClick={() => toggleSort(key)}
          className="-mx-1 inline-flex min-h-8 items-center gap-1 rounded px-1 hover:text-ink"
        >
          {SORT_LABELS[key]}
          <Icon aria-hidden className={`size-3 ${isSorted ? 'text-accent-text' : 'text-ink-muted'}`} />
        </button>
      </th>
    )
  }

  return (
    <section className={CARD}>
      <div className="flex items-center justify-between border-b border-edge-subtle px-3 py-2.5">
        <span className="text-xs font-medium text-ink-secondary">فهرست سرنخ‌ها و سفارش‌ها</span>
        <p className="rounded-full border border-edge bg-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary tabular-nums">
          {toPersianDigits(`${rows.length} مورد`)}
        </p>
      </div>
      {rows.length > 0 ? (
        <table className="w-full table-fixed text-sm">
          <thead className="border-b border-edge-subtle bg-subtle/70">
            <tr>
              <th scope="col" className="w-auto px-3 py-2 text-start text-xs font-medium text-ink-muted">
                نام
              </th>
              <th scope="col" className="w-36 px-3 py-2 text-start text-xs font-medium text-ink-muted sm:w-44">
                مرحله
              </th>
              <th
                scope="col"
                className="hidden w-32 px-3 py-2 text-start text-xs font-medium text-ink-muted md:table-cell"
              >
                مسئول
              </th>
              {sortableHeader('followUp', 'hidden w-36 sm:table-cell')}
              {sortableHeader('amount', 'hidden w-40 lg:table-cell')}
              {sortableHeader('updated', 'hidden w-32 xl:table-cell')}
              <th scope="col" className="w-9 px-2 py-2">
                <span className="sr-only">مشاهده</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-edge-subtle">
            {rows.map((lead) => {
              const assignee = findUser(lead.assigneeId)
              return (
                <tr key={lead.id} className="studio-row-hover group">
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => onOpen(lead)}
                        className="text-start font-medium break-words text-ink hover:text-tone-cobalt-text"
                      >
                        {getLeadName(lead) || 'بدون نام'}
                      </button>
                      <TrackPill track={lead.track} />
                      {lead.referredAt && <span className="text-[11px] font-medium text-tone-emerald-text">ارجاع شد</span>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-muted">
                      <span>{LEAD_SOURCE_LABELS[lead.source]}</span>
                      {lead.phone.trim() && <ContactChip value={lead.phone} />}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex flex-wrap items-center gap-1">
                      <StagePill stage={lead.stage} />
                      <ReQuoteBadge count={lead.reQuoteCount} />
                      {lead.stage === 'won' && lead.clientSettled && <SettledOrderMark />}
                    </span>
                  </td>
                  <td className="hidden px-3 py-2.5 md:table-cell">
                    {assignee && (
                      <span className="flex items-center gap-1.5 text-xs text-ink-secondary">
                        <UserAvatar user={assignee} size="sm" isDecorative />
                        <span className="truncate">{assignee.name}</span>
                      </span>
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 sm:table-cell">
                    {isOpenSalesLead(lead) && lead.followUpDate ? (
                      <DeadlinePill date={lead.followUpDate} today={today} />
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 lg:table-cell">
                    {lead.estimatedValue !== null && salesStageOf(lead) !== 'call_queue' ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-ink-secondary tabular-nums">{formatToman(lead.estimatedValue)}</span>
                        <PrintCategoryPill category={lead.printCategory} />
                      </span>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 text-xs text-ink-muted xl:table-cell">
                    {formatRelativeDay(lead.updatedAt, today)}
                  </td>
                  <td className="px-2 py-2.5 text-end">
                    <ChevronLeft aria-hidden className="studio-chevron inline-block size-4 text-ink-muted group-hover:text-ink" />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <EmptyState icon={FileSearch} title="موردی با این فیلترها پیدا نشد" />
      )}
    </section>
  )
}
