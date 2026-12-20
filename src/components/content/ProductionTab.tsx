import { Archive, Columns3, List, PackageOpen, Plus, Search, Trash2 } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { CONTENT_ARCHIVE_LABEL, CONTENT_TRACK_LABELS, GLOSSARY, RESERVE_BANK_LABEL } from '../../constants/labels'
import { TEAM } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { useToday } from '../../hooks/useToday'
import type { ContentItem, ContentTrack, UserId } from '../../types'
import { isArchivedContent, isParkedReserve, type QuickAction } from '../../utils/contentWorkflow'
import { isActive } from '../../utils/entities'
import { normalizeSearchText, toPersianDigits } from '../../utils/format'
import { ChipToggle, buttonClass, INPUT, SegmentedControl } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { BoardColumns } from './BoardColumns'
import { ContentArchive } from './ContentArchive'
import { ContentTable } from './ContentTable'
import { ReserveBank } from './ReserveBank'
import { TrashList } from './TrashList'
import { useStageMove } from './useStageMove'

type ViewMode = 'board' | 'list' | 'reserve' | 'archive'

function searchableText(item: ContentItem): string {
  const extra = item.track === 'reels' ? `${item.script} ${item.caption}` : item.body
  return normalizeSearchText(`${item.title} ${item.note} ${extra}`)
}

interface ProductionTabProps {
  track: ContentTrack
  onTrackChange: (track: ContentTrack) => void
  onOpen: (item: ContentItem) => void
  onCreate: () => void
  /** Sits in the toolbar beside the trash, e.g. `دانلود جدول انتشار`. */
  toolbarExtra?: ReactNode
}

/** بورد تولید: toolbar, board or list, `ذخیره‌ها`, `آرشیو` and the trash. */
export function ProductionTab({ track, onTrackChange, onOpen, onCreate, toolbarExtra }: ProductionTabProps) {
  const { data } = useApp()
  const { move, release, removeIdea, gateDialog } = useStageMove()
  const today = useToday()
  const searchId = useId()
  const [view, setView] = useState<ViewMode>('board')
  const [assignee, setAssignee] = useState<UserId | 'all'>('all')
  const [query, setQuery] = useState('')
  const [isTrashOpen, setIsTrashOpen] = useState(false)

  const deleted = data.content.filter((item) => !isActive(item))
  // Published before this Jalali month: off the board and the list, into `آرشیو` (follows midnight rollover).
  const archived = data.content.filter((item) => isActive(item) && isArchivedContent(item, today))
  // Approved without a publish date: off the active `آماده انتشار` column, into `ذخیره‌ها`.
  const reserves = data.content.filter((item) => isActive(item) && isParkedReserve(item))
  const normalizedQuery = normalizeSearchText(query)
  const items = data.content.filter(
    (item) =>
      isActive(item) &&
      !isArchivedContent(item, today) &&
      !isParkedReserve(item) &&
      item.track === track &&
      (assignee === 'all' || item.assigneeId === assignee) &&
      (!normalizedQuery || searchableText(item).includes(normalizedQuery)),
  )

  // Every card button goes through the one controller (`useStageMove`): permission, the gate, one write, undo.
  const handleQuickAction = (item: ContentItem, action: QuickAction) => {
    if (action.kind === 'delete') void removeIdea(item)
    else if (action.kind === 'release') release(item)
    else move(item, action.target)
  }
  const isTrackFree = view === 'archive' || view === 'reserve'

  return (
    <div className="space-y-4">
      {/* Two compact rows: what you look at (track, view) and what you do (trash, new), then who and what. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* The archive and the reserve bank list both tracks together, each with its own track filter. */}
          {!isTrackFree && (
            <SegmentedControl
              label="مسیر تولید"
              value={track}
              onChange={onTrackChange}
              options={[
                { value: 'reels', label: CONTENT_TRACK_LABELS.reels },
                { value: 'text', label: CONTENT_TRACK_LABELS.text },
              ]}
            />
          )}
          <SegmentedControl
            label="نوع نمایش"
            value={view}
            onChange={setView}
            options={[
              { value: 'board', label: 'نمای بورد', icon: Columns3 },
              { value: 'list', label: 'نمای فهرستی', icon: List },
              { value: 'reserve', label: RESERVE_BANK_LABEL, icon: PackageOpen, count: reserves.length },
              { value: 'archive', label: CONTENT_ARCHIVE_LABEL, icon: Archive, count: archived.length },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toolbarExtra}
          <button
            type="button"
            aria-pressed={isTrashOpen}
            onClick={() => setIsTrashOpen((current) => !current)}
            className={`${buttonClass(isTrashOpen ? 'primary' : 'secondary')}`}
          >
            <Trash2 aria-hidden className="size-4" />
            {toPersianDigits(`${GLOSSARY.trash} (${deleted.length})`)}
          </button>
          <button type="button" onClick={onCreate} className={buttonClass('primary')}>
            <Plus aria-hidden className="size-4" />
            محتوای جدید
          </button>
        </div>
      </div>

      {isTrashOpen ? (
        <TrashList items={deleted} />
      ) : view === 'archive' ? (
        <ContentArchive items={archived} onOpen={onOpen} />
      ) : view === 'reserve' ? (
        <ReserveBank items={reserves} onOpen={onOpen} onRelease={release} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="فیلتر مسئول" className="flex flex-wrap gap-1.5">
              <ChipToggle isSelected={assignee === 'all'} onClick={() => setAssignee('all')}>
                همه
              </ChipToggle>
              {TEAM.map((user) => (
                <ChipToggle
                  key={user.id}
                  isSelected={assignee === user.id}
                  onClick={() => setAssignee(assignee === user.id ? 'all' : user.id)}
                >
                  <UserAvatar
                    user={user}
                    size="sm"
                    tone={assignee === user.id ? 'inverted' : 'default'}
                    isDecorative
                  />
                  {user.name}
                </ChipToggle>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <label htmlFor={searchId} className="sr-only">
                جستجو در محتوا
              </label>
              <Search
                aria-hidden
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                id={searchId}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="جستجو در عنوان، سناریو و یادداشت"
                className={`${INPUT} ps-9`}
              />
            </div>
          </div>

          {view === 'board' ? (
            <BoardColumns
              track={track}
              items={items}
              today={today}
              onOpen={onOpen}
              onQuickAction={handleQuickAction}
            />
          ) : (
            <ContentTable key={track} track={track} items={items} today={today} onOpen={onOpen} />
          )}
        </>
      )}
      {gateDialog}
    </div>
  )
}
