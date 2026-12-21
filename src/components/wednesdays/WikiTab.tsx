import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ExternalLink,
  Link2,
  Pin,
  PinOff,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { useId, useState } from 'react'
import { WIKI_CATEGORY_LABELS, WIKI_VISIBILITY_LABELS } from '../../constants/labels'
import { findUser, getUserName } from '../../constants/team'
import { useApp, useCurrentUser } from '../../context/useApp'
import { useToast } from '../../hooks/useToast'
import type { WikiArticle, WikiCategory } from '../../types'
import { copyText } from '../../utils/clipboard'
import { isActive } from '../../utils/entities'
import { normalizeSearchText } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { EXTERNAL_LINK_PROPS, isSafeHttpUrl, normalizeExternalUrl } from '../../utils/url'
import {
  canCreateWikiNote,
  canDeleteWikiNote,
  canEditWikiNote,
  canPinWikiNote,
  canPurgeWikiNote,
  canRestoreWikiNote,
  canViewWikiNote,
  getAllowedWikiVisibilities,
  getVisibleWikiCategories,
  resolveWikiCreator,
  resolveWikiVisibility,
  wikiSecurityNoticeFor,
} from '../../utils/wikiAccess'
import { buildWikiCopyText, parseWikiBody } from '../../utils/wikiText'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD, ChipToggle, EmptyState, INPUT } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { ItemActions, NoMatch, SCROLL_STRIP, TrashList, TrashToggle } from '../website/WebsiteParts'
import { WikiArticleModal, type WikiModalState } from './WikiArticleModal'

type CategoryFilter = WikiCategory | 'all'

function searchableText(article: WikiArticle): string {
  return normalizeSearchText(`${article.title} ${article.body} ${article.links.map((link) => link.label).join(' ')}`)
}

/** Pinned first, then the most recently edited. */
function compareArticles(a: WikiArticle, b: WikiArticle): number {
  return Number(b.isPinned) - Number(a.isPinned) || b.updatedAt.localeCompare(a.updatedAt)
}

function isLongWikiBody(body: string): boolean {
  return body.length > 240 || body.split(/\r?\n/).length > 4
}

/** `پایگاه دانش`: role-scoped knowledge base with strict visibility, ownership governance, and safe links. */
export function WikiTab() {
  const { data, update, softDelete, restore, getSignedInUser } = useApp()
  const currentUser = useCurrentUser()
  const toast = useToast()
  const searchId = useId()
  const [requestedCategory, setCategory] = useState<CategoryFilter>('all')
  const [query, setQuery] = useState('')
  const [isTrashOpen, setIsTrashOpen] = useState(false)
  const [modal, setModal] = useState<WikiModalState | null>(null)

  const allowedCategories = getVisibleWikiCategories(currentUser)
  // Auto-reset disallowed filter during render on member switch (zero effects).
  const category: CategoryFilter =
    requestedCategory === 'all' || allowedCategories.includes(requestedCategory) ? requestedCategory : 'all'

  // Auto-close unauthorized modal during render on member switch.
  if (modal) {
    const allowed = modal.article
      ? canEditWikiNote(currentUser, modal.article)
      : allowedCategories.includes(modal.category)
    if (!allowed) setModal(null)
  }

  const visibleLive = data.wiki.filter((article) => isActive(article) && canViewWikiNote(currentUser, article))
  const visibleTrashed = data.wiki
    .filter((article) => !isActive(article) && canViewWikiNote(currentUser, article))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))

  const normalizedQuery = normalizeSearchText(query)
  const shown = visibleLive
    .filter(
      (article) =>
        (category === 'all' || article.category === category) &&
        (!normalizedQuery || searchableText(article).includes(normalizedQuery)),
    )
    .sort(compareArticles)

  const canPin = canPinWikiNote(currentUser)
  const canPurge = canPurgeWikiNote(currentUser)
  const notice = wikiSecurityNoticeFor(currentUser)

  const restoreArticle = async (article: WikiArticle) => {
    const actor = getSignedInUser()
    const live = data.wiki.find((candidate) => candidate.id === article.id) ?? article
    if (!canRestoreWikiNote(actor, live)) {
      toast.error('فقط یادداشت‌های غیرسنجاق‌شده خودتان قابل بازیابی هستند.')
      return
    }
    try {
      await restore('wiki', live.id)
      toast.success(`«${live.title}» بازیابی شد.`)
    } catch {
      toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
    }
  }

  const remove = async (article: WikiArticle) => {
    const actor = getSignedInUser()
    const live = data.wiki.find((candidate) => candidate.id === article.id) ?? article
    if (!canDeleteWikiNote(actor, live)) {
      toast.error('فقط یادداشت‌های غیرسنجاق‌شده خودتان قابل حذف هستند.')
      return
    }
    try {
      await softDelete('wiki', live.id)
      toast.success(`«${live.title}» به سطل زباله رفت.`, {
        label: 'بازگردانی',
        onClick: () => void restoreArticle(live),
      })
    } catch {
      toast.error('انتقال به سطل زباله انجام نشد.')
    }
  }

  const togglePin = async (article: WikiArticle) => {
    const actor = getSignedInUser()
    if (!canPinWikiNote(actor)) {
      toast.error('سنجاق کردن یادداشت فقط با بیک‌محمدلو است.')
      return
    }
    const live = data.wiki.find((candidate) => candidate.id === article.id) ?? article
    const nextPinned = !live.isPinned
    try {
      await update('wiki', live.id, { isPinned: nextPinned }, nextPinned ? 'سنجاق شد' : 'سنجاق برداشته شد')
      toast.success(nextPinned ? `«${live.title}» سنجاق شد.` : `سنجاق «${live.title}» برداشته شد.`, {
        label: 'بازگردانی',
        onClick: async () => {
          if (!canPinWikiNote(getSignedInUser())) return
          try {
            await update('wiki', live.id, { isPinned: !nextPinned }, 'تغییر سنجاق برگردانده شد')
          } catch {
            toast.error('بازگردانی انجام نشد.')
          }
        },
      })
    } catch {
      toast.error('تغییر سنجاق انجام نشد.')
    }
  }

  const defaultCreateCategory = category !== 'all' ? category : (allowedCategories[0] ?? 'faq')
  const defaultVis = getAllowedWikiVisibilities(currentUser, defaultCreateCategory)[0] ?? 'all'
  const canCreateHere = canCreateWikiNote(currentUser, defaultCreateCategory, defaultVis)

  const addButton = canCreateHere ? (
    <button
      type="button"
      onClick={() => setModal({ article: null, category: defaultCreateCategory })}
      className={buttonClass('primary', 'sm')}
    >
      <Plus aria-hidden className="size-3.5" />
      یادداشت جدید
    </button>
  ) : null

  return (
    <div className="space-y-4">
      <p
        role="note"
        className="relative flex items-start gap-2.5 overflow-hidden rounded-xl border border-edge bg-surface px-4 py-2.5 text-xs leading-6 font-medium text-ink-secondary shadow-card sm:text-sm"
      >
        <span aria-hidden className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-tone-amber-dot" />
        <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-tone-amber-dot" />
        {notice}
      </p>

      <div className="flex flex-col gap-3">
        <div className={SCROLL_STRIP} role="group" aria-label="فیلتر دسته">
          <ChipToggle isSelected={category === 'all'} onClick={() => setCategory('all')}>
            همه
          </ChipToggle>
          {allowedCategories.map((option) => (
            <ChipToggle
              key={option}
              isSelected={category === option}
              onClick={() => setCategory(category === option ? 'all' : option)}
            >
              <span className="whitespace-nowrap">{WIKI_CATEGORY_LABELS[option]}</span>
            </ChipToggle>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <label htmlFor={searchId} className="sr-only">
              جستجو در پایگاه دانش
            </label>
            <Search
              aria-hidden
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
            />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="جستجو در عنوان، متن و لینک‌ها"
              className={`${INPUT} ps-9`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TrashToggle
              count={visibleTrashed.length}
              isOpen={isTrashOpen}
              onToggle={() => setIsTrashOpen((open) => !open)}
            />
            {addButton}
          </div>
        </div>
      </div>

      {isTrashOpen ? (
        <div className="space-y-2">
          <TrashList
            items={visibleTrashed}
            isReadOnly={false}
            canRestore={(article) => canRestoreWikiNote(currentUser, article)}
            onRestore={(article) => void restoreArticle(article)}
          />
          {canPurge && visibleTrashed.length > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-ink-muted">
              <Trash2 aria-hidden className="size-3.5" />
              موارد سطل زباله تا زمانی که بازیابی شوند نگهداری می‌شوند.
            </p>
          )}
        </div>
      ) : visibleLive.length === 0 ? (
        <div className={CARD}>
          <EmptyState
            icon={BookOpen}
            title="پایگاه دانش خالی است"
            description="پرسش‌های فنی، راهنماها و لینک‌های مهم تیم را اینجا جمع کنید."
            action={addButton}
          />
        </div>
      ) : shown.length === 0 ? (
        <NoMatch />
      ) : (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {shown.map((article, index) => (
            <li
              key={article.id}
              style={index < 6 ? { animationDelay: `${index * 50}ms` } : undefined}
              className="motion-safe:animate-card-in"
            >
              <ArticleCard
                article={article}
                canEdit={canEditWikiNote(currentUser, article)}
                canPin={canPin}
                onEdit={() => setModal({ article })}
                onDelete={() => void remove(article)}
                onTogglePin={() => void togglePin(article)}
              />
            </li>
          ))}
        </ul>
      )}

      {modal && <WikiArticleModal state={modal} onClose={() => setModal(null)} />}
    </div>
  )
}

function ArticleCard({
  article,
  canEdit,
  canPin,
  onEdit,
  onDelete,
  onTogglePin,
}: {
  article: WikiArticle
  canEdit: boolean
  canPin: boolean
  onEdit: () => void
  onDelete: () => void
  onTogglePin: () => void
}) {
  const toast = useToast()
  const [expanded, setExpanded] = useState(false)
  const blocks = parseWikiBody(article.body)
  const visibility = resolveWikiVisibility(article)
  const creatorId = resolveWikiCreator(article)
  const creator = findUser(creatorId)
  const creatorName = getUserName(creatorId)
  const isLong = isLongWikiBody(article.body)
  const safeLinks = article.links.flatMap((link) => {
    if (!isSafeHttpUrl(link.url)) return []
    const href = normalizeExternalUrl(link.url)
    return href ? [{ id: link.id, label: link.label.trim() || href, href }] : []
  })

  const copyBody = async () => {
    if (await copyText(buildWikiCopyText(article))) toast.success(`متن «${article.title}» کپی شد.`)
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  const copyLink = async (href: string, label: string) => {
    if (await copyText(href)) toast.success(`لینک «${label}» کپی شد.`)
    else toast.error('کپی لینک انجام نشد.')
  }

  const visibilityTone =
    visibility === 'beik_only'
      ? 'rose'
      : visibility === 'sales_team'
        ? 'emerald'
        : visibility === 'site_social_team'
          ? 'sky'
          : 'slate'

  return (
    <article className="studio-card-hover flex h-full flex-col rounded-xl border border-edge bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill tone="slate" variant="ghost">{WIKI_CATEGORY_LABELS[article.category]}</StatusPill>
            <StatusPill tone={visibilityTone}>{WIKI_VISIBILITY_LABELS[visibility]}</StatusPill>
            {article.isPinned && <span className="sr-only">سنجاق‌شده</span>}
          </div>
          <h3 className="mt-2 text-sm leading-6 font-semibold break-words text-ink">{article.title}</h3>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {canPin ? (
            <button
              type="button"
              onClick={onTogglePin}
              aria-label={article.isPinned ? `برداشتن سنجاق ${article.title}` : `سنجاق کردن ${article.title}`}
              className={`flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-tone-amber-bg hover:text-tone-amber-text ${
                article.isPinned ? 'text-tone-amber-dot' : 'quiet-action text-ink-muted'
              }`}
            >
              {article.isPinned ? <PinOff aria-hidden className="size-4" /> : <Pin aria-hidden className="size-4" />}
            </button>
          ) : (
            article.isPinned && (
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center text-tone-amber-dot">
                <Pin className="size-4" />
              </span>
            )
          )}
          {canEdit && <ItemActions title={article.title} onEdit={onEdit} onDelete={onDelete} />}
        </div>
      </div>

      <div
        className={`relative mt-2 flex-1 space-y-2 text-sm leading-7 break-words text-ink-secondary ${
          isLong && !expanded ? 'max-h-[7.2rem] overflow-hidden' : ''
        }`}
      >
        {blocks.map((block, index) =>
          block.kind === 'list' ? (
            <ul key={index} className="list-disc space-y-1 ps-5 marker:text-ink-muted">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{item}</li>
              ))}
            </ul>
          ) : (
            <p key={index}>{block.text}</p>
          ),
        )}
        {isLong && !expanded && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-surface to-transparent"
          />
        )}
      </div>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="group mt-1.5 inline-flex w-fit items-center gap-1 text-xs font-medium text-tone-cobalt-text hover:text-tone-cobalt-text"
        >
          {expanded ? (
            <>
              <ChevronUp aria-hidden className="size-3.5 transition-transform duration-150 group-hover:-translate-y-0.5" />
              بستن
            </>
          ) : (
            <>
              <ChevronDown aria-hidden className="size-3.5 transition-transform duration-150 group-hover:translate-y-0.5" />
              نمایش کامل
            </>
          )}
        </button>
      )}

      {safeLinks.length > 0 && (
        <div className="mt-3 mb-1 flex flex-wrap gap-2 border-t border-edge-subtle pt-2.5">
          {safeLinks.map((link) => (
            <span
              key={link.id}
              className="inline-flex items-center gap-1 rounded-lg bg-subtle px-2 py-1 text-xs ring-1 ring-edge ring-inset"
            >
              <a
                href={link.href}
                {...EXTERNAL_LINK_PROPS}
                className="inline-flex items-center gap-1 font-medium text-tone-cobalt-text hover:text-tone-cobalt-text hover:underline"
              >
                <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                {link.label}
              </a>
              <button
                type="button"
                onClick={() => void copyLink(link.href, link.label)}
                aria-label={`کپی لینک ${link.label}`}
                className="flex size-6 items-center justify-center rounded text-ink-muted hover:bg-edge hover:text-ink"
              >
                <Link2 aria-hidden className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-edge-subtle pt-3">
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
          {creator && <UserAvatar user={creator} size="xs" isDecorative />}
          <span>{`${creatorName} · به‌روزرسانی: ${formatJalali(article.updatedAt, 'short')}`}</span>
        </span>
        <button type="button" onClick={() => void copyBody()} className={buttonClass('secondary', 'sm')}>
          <ClipboardCopy aria-hidden className="size-3.5" />
          کپی متن
        </button>
      </div>
    </article>
  )
}
