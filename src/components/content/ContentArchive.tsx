import { Archive, Search } from 'lucide-react'
import { useId, useState } from 'react'
import { ARCHIVE_TRACK_FILTER_LABELS, CONTENT_ARCHIVE_LABEL, PLATFORM_LABELS } from '../../constants/labels'
import { findUser, TEAM } from '../../constants/team'
import type { ContentItem, ContentPlatform, ContentTrack, JalaliMonthKey, UserId } from '../../types'
import {
  getContentPlatforms,
  getPublishedDay,
  getPublishedMonthKey,
  PLATFORM_ORDER,
} from '../../utils/contentWorkflow'
import { normalizeSearchText, toPersianDigits } from '../../utils/format'
import { formatJalali, formatJalaliMonthKey } from '../../utils/jalali'
import { StatusPill } from '../StatusPill'
import { CARD, ChipToggle, EmptyState, INPUT, SegmentedControl, SELECT_AUTO } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { PlatformBadges, PublishLinkChips } from './ContentLinks'

type TrackFilter = ContentTrack | 'all'

function searchableText(item: ContentItem): string {
  const extra = item.track === 'reels' ? `${item.script} ${item.caption}` : item.body
  return normalizeSearchText(`${item.title} ${item.note} ${extra}`)
}

interface MonthGroup {
  key: JalaliMonthKey
  items: ContentItem[]
}

/** Newest month first; inside a month, the latest publish day first. */
function groupByMonth(items: readonly ContentItem[]): MonthGroup[] {
  const groups = new Map<JalaliMonthKey, ContentItem[]>()
  for (const item of items) {
    const key = getPublishedMonthKey(item)
    if (!key) continue
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, monthItems]) => ({
      key,
      items: monthItems.sort(
        (a, b) => (getPublishedDay(b) ?? '').localeCompare(getPublishedDay(a) ?? '') || a.title.localeCompare(b.title),
      ),
    }))
}

/**
 * `آرشیو`: content published before the current Jalali month, both tracks in one list (so the track switcher
 * is hidden), filtered by month, track, platform, member and text, grouped by month. A row opens the usual
 * drawer, read-only for someone else's card; deleting from there sends it to the trash, and restoring it
 * brings it back here.
 */
export function ContentArchive({ items, onOpen }: { items: readonly ContentItem[]; onOpen: (item: ContentItem) => void }) {
  const id = useId()
  const [month, setMonth] = useState<JalaliMonthKey | 'all'>('all')
  const [track, setTrack] = useState<TrackFilter>('all')
  const [platform, setPlatform] = useState<ContentPlatform | 'all'>('all')
  const [member, setMember] = useState<UserId | 'all'>('all')
  const [query, setQuery] = useState('')

  const months = groupByMonth(items).map((group) => group.key)
  // A month that emptied out (its last card was restored to the board or deleted) falls back to all months.
  const activeMonth = month !== 'all' && months.includes(month) ? month : 'all'
  const normalizedQuery = normalizeSearchText(query)
  const filtered = items.filter(
    (item) =>
      (activeMonth === 'all' || getPublishedMonthKey(item) === activeMonth) &&
      (track === 'all' || item.track === track) &&
      (platform === 'all' || getContentPlatforms(item).includes(platform)) &&
      (member === 'all' || item.assigneeId === member) &&
      (!normalizedQuery || searchableText(item).includes(normalizedQuery)),
  )
  const groups = groupByMonth(filtered)

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-3 p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`${id}-month`} className="text-sm text-ink-secondary">
            ماه
          </label>
          <select
            id={`${id}-month`}
            value={activeMonth}
            onChange={(event) => {
              const value = event.target.value
              setMonth(months.includes(value) ? value : 'all')
            }}
            className={`${SELECT_AUTO} w-44 shrink-0 sm:min-h-9 sm:text-xs`}
          >
            <option value="all">همه ماه‌ها</option>
            {months.map((key) => (
              <option key={key} value={key}>
                {formatJalaliMonthKey(key)}
              </option>
            ))}
          </select>
          <SegmentedControl
            label="مسیر"
            value={track}
            onChange={setTrack}
            options={[
              { value: 'all', label: ARCHIVE_TRACK_FILTER_LABELS.all },
              { value: 'reels', label: ARCHIVE_TRACK_FILTER_LABELS.reels },
              { value: 'text', label: ARCHIVE_TRACK_FILTER_LABELS.text },
            ]}
          />
          <div className="relative w-full sm:ms-auto sm:w-64">
            <label htmlFor={`${id}-search`} className="sr-only">
              جستجو در آرشیو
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
              placeholder="جستجو در آرشیو"
              className={`${INPUT} ps-9`}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div role="group" aria-label="فیلتر پلتفرم" className="flex flex-wrap gap-1.5">
            <ChipToggle isSelected={platform === 'all'} onClick={() => setPlatform('all')}>
              همه پلتفرم‌ها
            </ChipToggle>
            {PLATFORM_ORDER.map((option) => (
              <ChipToggle
                key={option}
                isSelected={platform === option}
                onClick={() => setPlatform(platform === option ? 'all' : option)}
              >
                {PLATFORM_LABELS[option]}
              </ChipToggle>
            ))}
          </div>
          <div role="group" aria-label="فیلتر مسئول" className="flex flex-wrap gap-1.5">
            <ChipToggle isSelected={member === 'all'} onClick={() => setMember('all')}>
              همه
            </ChipToggle>
            {TEAM.map((user) => (
              <ChipToggle
                key={user.id}
                isSelected={member === user.id}
                onClick={() => setMember(member === user.id ? 'all' : user.id)}
              >
                <UserAvatar user={user} size="sm" isDecorative />
                {user.name}
              </ChipToggle>
            ))}
          </div>
        </div>
      </div>

      {groups.length > 0 ? (
        groups.map((group) => (
          <section key={group.key} aria-labelledby={`${id}-${group.key}`} className={CARD}>
            <header className="flex items-center gap-2 border-b border-edge-subtle px-4 py-2.5">
              <h3 id={`${id}-${group.key}`} className="text-sm font-semibold text-ink">
                {formatJalaliMonthKey(group.key)}
              </h3>
              <StatusPill tone="slate">{toPersianDigits(`${group.items.length} محتوا`)}</StatusPill>
            </header>
            <ul className="divide-y divide-edge-subtle">
              {group.items.map((item) => (
                <ArchiveRow key={item.id} item={item} onOpen={onOpen} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <div className={CARD}>
          <EmptyState
            icon={Archive}
            title={items.length > 0 ? 'موردی با این فیلترها پیدا نشد' : `${CONTENT_ARCHIVE_LABEL} هنوز خالی است`}
            description={
              items.length > 0
                ? undefined
                : 'محتوای منتشرشده‌ی ماه‌های قبل، با شروع هر ماه شمسی خودکار به اینجا می‌آید.'
            }
          />
        </div>
      )}
    </div>
  )
}

function ArchiveRow({ item, onOpen }: { item: ContentItem; onOpen: (item: ContentItem) => void }) {
  const assignee = findUser(item.assigneeId)
  const day = getPublishedDay(item)
  return (
    <li className="studio-row-hover flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="text-start text-sm font-semibold break-words text-ink hover:text-tone-cobalt-text"
        >
          {item.title}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
          <PlatformBadges item={item} />
          {day && (
            <span>
              انتشار: <time dateTime={day}>{formatJalali(day)}</time>
            </span>
          )}
        </div>
        <div className="mt-2 empty:hidden">
          <PublishLinkChips item={item} />
        </div>
      </div>
      {assignee && (
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-ink-secondary">
          <UserAvatar user={assignee} size="sm" isDecorative />
          <span className="hidden sm:inline">{assignee.name}</span>
        </span>
      )}
    </li>
  )
}
