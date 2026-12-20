import { ArrowDown, ArrowUp, ArrowUpDown, FileSearch } from 'lucide-react'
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
        className={`px-3 py-2 text-start text-xs font-medium text-slate-500 ${className}`}
      >
        <button
          type="button"
          onClick={() => toggleSort(key)}
          className="-mx-1 inline-flex min-h-8 items-center gap-1 rounded px-1 hover:text-slate-900"
        >
          {SORT_LABELS[key]}
          <Icon aria-hidden className={`size-3 ${isSorted ? 'text-indigo-600' : 'text-slate-300'}`} />
        </button>
      </th>
    )
  }

  return (
    <section className={CARD}>
      <div className="flex items-center border-b border-slate-100 px-3 py-2.5">
        <p className="ms-auto text-xs text-slate-500">{toPersianDigits(`${rows.length} مورد`)}</p>
      </div>
      {rows.length > 0 ? (
        <table className="w-full table-fixed text-sm">
          <thead className="border-b border-slate-100 bg-slate-50/60">
            <tr>
              <th scope="col" className="w-auto px-3 py-2 text-start text-xs font-medium text-slate-500">
                نام
              </th>
              <th scope="col" className="w-36 px-3 py-2 text-start text-xs font-medium text-slate-500 sm:w-44">
                مرحله
              </th>
              <th
                scope="col"
                className="hidden w-32 px-3 py-2 text-start text-xs font-medium text-slate-500 md:table-cell"
              >
                مسئول
              </th>
              {sortableHeader('followUp', 'hidden w-36 sm:table-cell')}
              {sortableHeader('amount', 'hidden w-40 lg:table-cell')}
              {sortableHeader('updated', 'hidden w-32 xl:table-cell')}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((lead) => {
              const assignee = findUser(lead.assigneeId)
              return (
                <tr key={lead.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onOpen(lead)}
                      className="block w-full text-start font-medium break-words text-slate-900 hover:text-indigo-700"
                    >
                      {getLeadName(lead) || 'بدون نام'}
                    </button>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                      <TrackPill track={lead.track} />
                      <span>{LEAD_SOURCE_LABELS[lead.source]}</span>
                      {lead.referredAt && <span className="text-emerald-700">ارجاع شد</span>}
                    </span>
                    {lead.phone.trim() && (
                      // min-w-0 + the chip's max-w-full: a long link truncates inside the fixed-layout cell.
                      <div className="mt-1.5 flex min-w-0">
                        <ContactChip value={lead.phone} />
                      </div>
                    )}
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
                      <span className="flex items-center gap-1.5 text-xs text-slate-700">
                        <UserAvatar user={assignee} size="sm" isDecorative />
                        <span className="truncate">{assignee.name}</span>
                      </span>
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 sm:table-cell">
                    {isOpenSalesLead(lead) && lead.followUpDate ? (
                      <DeadlinePill date={lead.followUpDate} today={today} />
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 lg:table-cell">
                    {lead.estimatedValue !== null && salesStageOf(lead) !== 'call_queue' ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-slate-700 tabular-nums">{formatToman(lead.estimatedValue)}</span>
                        <PrintCategoryPill category={lead.printCategory} />
                      </span>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 text-xs text-slate-500 xl:table-cell">
                    {formatRelativeDay(lead.updatedAt, today)}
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
