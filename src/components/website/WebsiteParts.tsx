import { ArchiveRestore, ExternalLink, Eye, Pencil, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { GLOSSARY } from '../../constants/labels'
import { findUser } from '../../constants/team'
import type { UserId } from '../../types'
import { toPersianDigits } from '../../utils/format'
import { formatJalaliDateTime } from '../../utils/jalali'
import { EXTERNAL_LINK_PROPS, normalizeExternalUrl } from '../../utils/url'
import { buttonClass, CARD, EmptyState } from '../ui'
import { UserAvatar } from '../UserAvatar'

/** Small pieces shared by پشتیبانی سایت and چهارشنبه‌ها و دانش (toolbars, trash lists, link and member chips). */

export const SCROLL_STRIP =
  'flex gap-1.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'

const ICON_BUTTON =
  'flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-hover hover:text-ink'

/** Two rows on small screens, one on wide ones: filters at the start, actions at the end. */
export function TabToolbar({ filters, actions }: { filters: ReactNode; actions: ReactNode }) {
  return (
    <div className={`${CARD} flex flex-col gap-3 p-3 xl:flex-row xl:items-center xl:justify-between`}>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{filters}</div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  )
}

export function TrashToggle({ count, isOpen, onToggle }: { count: number; isOpen: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={isOpen}
      onClick={onToggle}
      className={
        isOpen
          ? 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-edge-strong bg-elevated px-3 text-xs font-semibold whitespace-nowrap text-ink shadow-card transition-[background-color,border-color,color] duration-150 sm:min-h-8'
          : buttonClass('secondary', 'sm')
      }
    >
      <Trash2 aria-hidden className="size-3.5" />
      {toPersianDigits(`${GLOSSARY.trash} (${count})`)}
    </button>
  )
}

/**
 * Items in a tab's trash. `بازیابی` disappears while the project is archived (read-only), and on each item the
 * member may not change (`canRestore`, e.g. someone else's task); the restore handler checks again.
 */
export function TrashList<T extends { id: string; title: string; deletedAt?: string | null }>({
  items,
  isReadOnly,
  canRestore = () => true,
  onRestore,
}: {
  items: readonly T[]
  isReadOnly: boolean
  canRestore?: (item: T) => boolean
  onRestore: (item: T) => void
}) {
  if (items.length === 0) {
    return (
      <div className={CARD}>
        <EmptyState icon={Trash2} title={`${GLOSSARY.trash} خالی است`} />
      </div>
    )
  }
  return (
    <ul className={`${CARD} divide-y divide-edge-subtle`}>
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium break-words text-ink">{item.title}</p>
            {item.deletedAt && (
              <p className="mt-0.5 text-xs text-ink-muted">{`حذف در ${formatJalaliDateTime(item.deletedAt, 'short')}`}</p>
            )}
          </div>
          {!isReadOnly && canRestore(item) && (
            <button type="button" onClick={() => onRestore(item)} className={buttonClass('secondary', 'sm')}>
              <ArchiveRestore aria-hidden className="size-3.5" />
              بازیابی
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

export function ItemActions({ title, onEdit, onDelete }: { title: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <span className="flex shrink-0 gap-0.5">
      <button type="button" onClick={onEdit} aria-label={`ویرایش ${title}`} className={`${ICON_BUTTON} quiet-action`}>
        <Pencil aria-hidden className="size-4" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label={`انتقال ${title} به سطل زباله`}
        className={`${ICON_BUTTON} quiet-action hover:bg-tone-crimson-bg hover:text-tone-crimson-text`}
      >
        <Trash2 aria-hidden className="size-4" />
      </button>
    </span>
  )
}

/** In place of `ItemActions` on someone else's item: opens its form read-only. */
export function ViewButton({ title, onView }: { title: string; onView: () => void }) {
  return (
    <button type="button" onClick={onView} aria-label={`مشاهده ${title}`} title="مشاهده" className={ICON_BUTTON}>
      <Eye aria-hidden className="size-4" />
    </button>
  )
}

/** A safe external link (http or https only), or nothing when the saved text is not a usable address. */
export function ExternalLinkChip({ url, label }: { url: string; label: string }) {
  const href = normalizeExternalUrl(url)
  if (!href) return null
  return (
    <a
      href={href}
      {...EXTERNAL_LINK_PROPS}
      className="inline-flex min-h-8 items-center gap-1 rounded-md text-xs font-medium text-tone-cobalt-text hover:text-tone-cobalt-text hover:underline"
    >
      <ExternalLink aria-hidden className="size-3.5" />
      {label}
    </a>
  )
}

/** The responsible member, emblem and name, e.g. in a website item's footer. */
export function MemberChip({ userId }: { userId: UserId }) {
  const user = findUser(userId)
  if (!user) return null
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
      <UserAvatar user={user} size="sm" isDecorative />
      <span className="sr-only">مسئول: </span>
      {user.name}
    </span>
  )
}

/** The responsible member as an emblem alone, at the end of a list row (the name shows on hover). */
export function MemberEmblem({ userId }: { userId: UserId }) {
  const user = findUser(userId)
  return user ? <UserAvatar user={user} size="sm" /> : null
}

/** Shown when the tab has items but none match the filters. */
export function NoMatch() {
  return (
    <p role="status" className={`${CARD} px-4 py-6 text-center text-sm text-ink-muted`}>
      موردی با این فیلترها پیدا نشد.
    </p>
  )
}
