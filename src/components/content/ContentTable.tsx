import { ArrowDown, ArrowUp, ArrowUpDown, FileSearch } from 'lucide-react'
import { useId, useState } from 'react'
import { RESERVE_CONTENT_LABEL } from '../../constants/labels'
import { findUser } from '../../constants/team'
import type { ContentItem, ContentStage, ContentTrack, ISODate } from '../../types'
import {
  getStageLabel,
  getStageTone,
  getTrackStages,
  isReelsStage,
  isTextStage,
} from '../../utils/contentWorkflow'
import { toPersianDigits } from '../../utils/format'
import { compareSortValues, type SortDirection, type SortValue } from '../../utils/sort'
import { DeadlinePill } from '../DeadlinePill'
import { StatusPill } from '../StatusPill'
import { CARD, EmptyState, INPUT } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { PlatformBadges, PublishLinkChips } from './ContentLinks'

type SortKey = 'title' | 'stage' | 'assignee' | 'stageDeadline' | 'publishDate'

interface Sort {
  key: SortKey
  direction: SortDirection
}

const SORT_LABELS: Record<SortKey, string> = {
  title: 'عنوان',
  stage: 'مرحله',
  assignee: 'مسئول',
  stageDeadline: 'ددلاین مرحله',
  publishDate: 'تاریخ انتشار',
}

/**
 * A row's value for the sorted column. Missing dates (and the stage deadline of a published item, which shows
 * as «—») have none: they stay at the bottom in both directions.
 */
function sortValueOf(item: ContentItem, key: SortKey, stages: readonly ContentStage[]): SortValue {
  switch (key) {
    case 'title':
      return item.title
    case 'stage':
      return stages.indexOf(item.stage)
    case 'assignee':
      return findUser(item.assigneeId)?.name ?? null
    case 'stageDeadline':
      return item.stage === 'published' ? null : item.stageDeadline
    case 'publishDate':
      return item.publishDate
  }
}

interface ContentTableProps {
  track: ContentTrack
  items: readonly ContentItem[]
  today: ISODate
  onOpen: (item: ContentItem) => void
}

/** Sortable, filterable list of the same cards. Fixed layout: never scrolls sideways. */
export function ContentTable({ track, items, today, onOpen }: ContentTableProps) {
  const id = useId()
  const stages = getTrackStages(track)
  const [sort, setSort] = useState<Sort>({ key: 'stage', direction: 'asc' })
  const [stageFilter, setStageFilter] = useState<ContentStage | 'all'>('all')

  const filtered = items.filter((item) => stageFilter === 'all' || item.stage === stageFilter)
  const rows = [...filtered].sort(
    (a, b) =>
      compareSortValues(sortValueOf(a, sort.key, stages), sortValueOf(b, sort.key, stages), sort.direction) ||
      b.updatedAt.localeCompare(a.updatedAt),
  )

  const toggleSort = (key: SortKey) =>
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' },
    )

  const header = (key: SortKey, className = '') => {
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
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-3 py-3">
        <label htmlFor={`${id}-stage`} className="text-sm text-slate-600">
          مرحله
        </label>
        <select
          id={`${id}-stage`}
          value={stageFilter}
          onChange={(event) => {
            const value = event.target.value
            setStageFilter(value === 'all' || isReelsStage(value) || isTextStage(value) ? value : 'all')
          }}
          className={`${INPUT} w-auto min-w-44`}
        >
          <option value="all">همه مرحله‌ها</option>
          {stages.map((stage) => (
            <option key={stage} value={stage}>
              {getStageLabel(track, stage)}
            </option>
          ))}
        </select>
        <p className="ms-auto text-xs text-slate-500">{toPersianDigits(`${rows.length} مورد`)}</p>
      </div>

      {rows.length > 0 ? (
        <table className="w-full table-fixed text-sm">
          <thead className="border-b border-slate-100 bg-slate-50/60">
            <tr>
              {header('title', 'w-auto')}
              {header('stage', 'w-32 sm:w-40')}
              {header('assignee', 'hidden w-32 md:table-cell')}
              {header('stageDeadline', 'hidden w-36 lg:table-cell')}
              {header('publishDate', 'hidden w-36 sm:table-cell')}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((item) => {
              const assignee = findUser(item.assigneeId)
              const isPublished = item.stage === 'published'
              return (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      className="block w-full text-start font-medium break-words text-slate-900 hover:text-indigo-700"
                    >
                      {item.title}
                    </button>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                      <PlatformBadges item={item} />
                      {item.revisionCount > 0 && (
                        <span className="text-rose-600">{toPersianDigits(`${item.revisionCount} اصلاح`)}</span>
                      )}
                    </span>
                    {isPublished && (
                      <span className="mt-1.5 block">
                        <PublishLinkChips item={item} />
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusPill tone={getStageTone(item.stage)}>
                      <span className="truncate">{getStageLabel(item.track, item.stage)}</span>
                    </StatusPill>
                  </td>
                  <td className="hidden px-3 py-2.5 md:table-cell">
                    {assignee && (
                      <span className="flex items-center gap-1.5 text-xs text-slate-700">
                        <UserAvatar user={assignee} size="sm" isDecorative />
                        <span className="truncate">{assignee.name}</span>
                      </span>
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 lg:table-cell">
                    {isPublished || !item.stageDeadline ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      <DeadlinePill date={item.stageDeadline} today={today} />
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 sm:table-cell">
                    {item.isReserveContent && !isPublished ? (
                      <StatusPill tone="sky">{RESERVE_CONTENT_LABEL}</StatusPill>
                    ) : item.publishDate ? (
                      <DeadlinePill date={item.publishDate} isSettled={isPublished} today={today} />
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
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
