import { Archive, Hand, ImageIcon, RotateCcw, Trash2 } from 'lucide-react'
import { LinkChip, PlatformBadges, PublishLinkChips } from './ContentLinks'
import { MANUAL_HANDOFF_PILL, RESERVE_CONTENT_LABEL } from '../../constants/labels'
import { findUser } from '../../constants/team'
import { usePermissions } from '../../hooks/usePermissions'
import type { ContentItem, ISODate } from '../../types'
import { getPublishLinks, getQuickActions, safeHref, type QuickAction } from '../../utils/contentWorkflow'
import { toPersianDigits } from '../../utils/format'
import { DeadlinePill } from '../DeadlinePill'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD } from '../ui'
import { UserAvatar } from '../UserAvatar'

interface ContentCardProps {
  item: ContentItem
  today: ISODate
  onOpen: (item: ContentItem) => void
  onQuickAction: (item: ContentItem, action: QuickAction) => void
}

/**
 * One card of the production board. The whole card opens the drawer; quick actions sit above that layer and
 * show only to whoever may press them: a move to the card's assignee and the project manager, `حذف` of a
 * stage-1 idea to its creator and the project manager, `ارسال به صف انتشار` to the project manager.
 * Anyone else opens the drawer read-only. (The board has no drag and drop: stages move only through these
 * buttons, the drawer and the dashboard, all through `useStageMove`.)
 */
export function ContentCard({ item, today, onOpen, onQuickAction }: ContentCardProps) {
  const { canMutate, canDeleteContent, canManageSchedule } = usePermissions()
  const assignee = findUser(item.assigneeId)
  const actions = getQuickActions(item).filter((action) =>
    action.kind === 'delete'
      ? canDeleteContent(item)
      : action.kind === 'release'
        ? canManageSchedule
        : canMutate(item.assigneeId),
  )
  const isPublished = item.stage === 'published'
  const revisionNotes = item.track === 'reels' && item.stage === 'needs_revision' ? item.revisionNotes : ''
  const isManualHandoff = item.track === 'reels' && item.rawFileHandedOffManually === true
  const showStageDeadline = !isPublished && item.stageDeadline !== item.publishDate

  return (
    <article className={`${CARD} relative p-3 focus-within:ring-2 focus-within:ring-indigo-500/30`}>
      <PlatformBadges item={item} />

      <h4 className="mt-1 text-sm leading-6 font-semibold text-slate-900">
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="text-start after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
        >
          {item.title}
        </button>
      </h4>

      {revisionNotes && (
        <p className="mt-2 line-clamp-2 rounded-lg bg-rose-50 px-2 py-1.5 text-xs leading-5 text-rose-800">
          {revisionNotes}
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {showStageDeadline && <DeadlinePill date={item.stageDeadline} prefix="ددلاین" today={today} />}
        {/* The target day, or the reserve pill: always one of them once a card is planned. */}
        {item.isReserveContent && !isPublished ? (
          <StatusPill tone="sky">
            <Archive aria-hidden className="size-3" />
            {RESERVE_CONTENT_LABEL}
          </StatusPill>
        ) : (
          <DeadlinePill date={item.publishDate} prefix="انتشار" isSettled={isPublished} today={today} />
        )}
        {isManualHandoff && (
          <StatusPill tone="slate">
            <Hand aria-hidden className="size-3" />
            {MANUAL_HANDOFF_PILL}
          </StatusPill>
        )}
        {item.coverStatus !== 'not_needed' && (
          <StatusPill tone={item.coverStatus === 'delivered' ? 'emerald' : 'amber'}>
            <ImageIcon aria-hidden className="size-3" />
            {item.coverStatus === 'delivered' ? 'کاور آماده' : 'کاور سفارش شد'}
          </StatusPill>
        )}
        {item.revisionCount > 0 && (
          <StatusPill tone="rose">
            <RotateCcw aria-hidden className="size-3" />
            {toPersianDigits(`${item.revisionCount} اصلاح`)}
          </StatusPill>
        )}
      </div>

      {/* Above the card's full-card button, so each link opens on its own; shown to every member. */}
      {(isPublished ? getPublishLinks(item).length > 0 : Boolean(safeHref(item.referenceLink))) && (
        <div className="relative z-10 mt-2.5 flex flex-wrap gap-1.5">
          {isPublished ? (
            <PublishLinkChips item={item} />
          ) : (
            <LinkChip url={item.referenceLink} label="نمونه" accessibleLabel={`باز کردن لینک نمونه: ${item.title}`} />
          )}
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        {assignee && (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-slate-600">
            <UserAvatar user={assignee} size="sm" isDecorative />
            <span className="truncate">{assignee.name}</span>
          </span>
        )}
      </div>

      {actions.length > 0 && (
        <div className="relative z-10 mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={() => onQuickAction(item, action)}
              aria-label={action.kind === 'delete' ? `حذف «${item.title}»` : undefined}
              className={`${buttonClass(quickActionVariant(action, actions.length), 'sm')} ${
                action.kind === 'delete' ? 'shrink-0' : 'flex-1'
              }`}
            >
              {action.kind === 'delete' && <Trash2 aria-hidden className="size-3.5" />}
              {action.label}
            </button>
          ))}
        </div>
      )}
    </article>
  )
}

function quickActionVariant(action: QuickAction, count: number): 'primary' | 'secondary' | 'danger' | 'ghost' {
  if (action.kind === 'delete') return 'ghost'
  if (action.kind === 'move' && action.target === 'needs_revision') return 'danger'
  // A step back (`بازگشت به ایده و متن`) never looks like the way forward.
  if (action.kind === 'move' && action.target === 'idea') return 'secondary'
  return count > 1 ? 'primary' : 'secondary'
}
