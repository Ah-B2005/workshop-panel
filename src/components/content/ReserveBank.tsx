import { Archive, Search, Send } from 'lucide-react'
import { useId, useState } from 'react'
import {
  CONTENT_TRACK_LABELS,
  RESERVE_BANK_LABEL,
  RESERVE_TRACK_FILTER_LABELS,
} from '../../constants/labels'
import { findUser } from '../../constants/team'
import { usePermissions } from '../../hooks/usePermissions'
import type { ContentItem, ContentTrack } from '../../types'
import { FINAL_LINK_LABEL, RELEASE_RESERVE_LABEL } from '../../utils/contentWorkflow'
import { normalizeSearchText } from '../../utils/format'
import { formatJalali, parseISO, toISODate } from '../../utils/jalali'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD, EmptyState, INPUT, SegmentedControl } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { LinkChip, PlatformBadges } from './ContentLinks'

type TrackFilter = ContentTrack | 'all'

function searchableText(item: ContentItem): string {
  const extra = item.track === 'reels' ? `${item.script} ${item.caption}` : item.body
  return normalizeSearchText(`${item.title} ${item.note} ${extra}`)
}

/**
 * `ذخیره‌ها`: approved content parked without a publish date (`isParkedReserve`), both tracks in one list,
 * newest approval first, filtered by track and text. A row opens the usual drawer; the project manager alone
 * releases one with `ارسال به صف انتشار` (a target day, then it joins `آماده انتشار` for the uploader).
 * Nothing here can be published straight away.
 */
export function ReserveBank({
  items,
  onOpen,
  onRelease,
}: {
  items: readonly ContentItem[]
  onOpen: (item: ContentItem) => void
  onRelease: (item: ContentItem) => void
}) {
  const id = useId()
  const { canManageSchedule } = usePermissions()
  const [track, setTrack] = useState<TrackFilter>('all')
  const [query, setQuery] = useState('')
  const normalizedQuery = normalizeSearchText(query)
  const filtered = items
    .filter(
      (item) =>
        (track === 'all' || item.track === track) &&
        (!normalizedQuery || searchableText(item).includes(normalizedQuery)),
    )
    .sort((a, b) => b.stageEnteredAt.localeCompare(a.stageEnteredAt) || a.title.localeCompare(b.title, 'fa'))

  return (
    <div className="space-y-4">
      <div className={`${CARD} flex flex-wrap items-center gap-2 p-3`}>
        <SegmentedControl
          label="مسیر"
          value={track}
          onChange={setTrack}
          options={[
            { value: 'all', label: RESERVE_TRACK_FILTER_LABELS.all },
            { value: 'reels', label: RESERVE_TRACK_FILTER_LABELS.reels },
            { value: 'text', label: RESERVE_TRACK_FILTER_LABELS.text },
          ]}
        />
        <div className="relative w-full sm:ms-auto sm:w-64">
          <label htmlFor={`${id}-search`} className="sr-only">
            جستجو در ذخیره‌ها
          </label>
          <Search
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
          />
          <input
            id={`${id}-search`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="جستجو در ذخیره‌ها"
            className={`${INPUT} ps-9`}
          />
        </div>
      </div>

      {filtered.length > 0 ? (
        <section aria-label={RESERVE_BANK_LABEL} className={CARD}>
          <ul className="divide-y divide-edge-subtle">
            {filtered.map((item) => (
              <ReserveRow
                key={item.id}
                item={item}
                canRelease={canManageSchedule}
                onOpen={onOpen}
                onRelease={onRelease}
              />
            ))}
          </ul>
        </section>
      ) : (
        <div className={CARD}>
          <EmptyState
            icon={Archive}
            title={items.length > 0 ? 'موردی با این فیلترها پیدا نشد' : `${RESERVE_BANK_LABEL} خالی است`}
            description={
              items.length > 0
                ? undefined
                : 'محتوایی که با «محتوای ذخیره (بدون تاریخ انتشار)» تایید شود، اینجا می‌ماند تا به صف انتشار برود.'
            }
          />
        </div>
      )}
    </div>
  )
}

function ReserveRow({
  item,
  canRelease,
  onOpen,
  onRelease,
}: {
  item: ContentItem
  canRelease: boolean
  onOpen: (item: ContentItem) => void
  onRelease: (item: ContentItem) => void
}) {
  const owner = findUser(item.assigneeId)
  // The local day it was approved into the bank (never a UTC slice of the timestamp).
  const enteredAt = parseISO(item.stageEnteredAt)
  const approvedDay = enteredAt ? toISODate(enteredAt) : null
  return (
    <li className="studio-row-hover flex flex-wrap items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="text-start text-sm font-semibold break-words text-ink hover:text-tone-cobalt-text"
        >
          {item.title}
        </button>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <StatusPill tone={item.track === 'reels' ? 'indigo' : 'sky'}>{CONTENT_TRACK_LABELS[item.track]}</StatusPill>
          <PlatformBadges item={item} />
          {approvedDay && (
            <span className="text-xs text-ink-muted">
              تایید: <time dateTime={approvedDay}>{formatJalali(approvedDay)}</time>
            </span>
          )}
        </div>
        {item.track === 'reels' && (
          <div className="mt-2 empty:hidden">
            <LinkChip
              url={item.finalFileUrl}
              label={FINAL_LINK_LABEL}
              accessibleLabel={`باز کردن ${FINAL_LINK_LABEL}: ${item.title}`}
            />
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {owner && (
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
            <UserAvatar user={owner} size="sm" isDecorative />
            <span className="hidden sm:inline">{owner.name}</span>
          </span>
        )}
        {canRelease && (
          <button type="button" onClick={() => onRelease(item)} className={buttonClass('tonal', 'sm')}>
            <Send aria-hidden className="size-3.5" />
            {RELEASE_RESERVE_LABEL}
          </button>
        )}
      </div>
    </li>
  )
}
