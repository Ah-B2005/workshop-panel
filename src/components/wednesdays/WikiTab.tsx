import { BookOpen, ClipboardCopy, Pin, Plus, Search, ShieldAlert } from 'lucide-react'
import { useId, useState } from 'react'
import { WIKI_CATEGORIES, WIKI_CATEGORY_LABELS, WIKI_SECURITY_NOTICE } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { useToast } from '../../hooks/useToast'
import type { WikiArticle, WikiCategory } from '../../types'
import { copyText } from '../../utils/clipboard'
import { isActive } from '../../utils/entities'
import { normalizeSearchText } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { buildWikiCopyText, parseWikiBody, usableWikiLinks } from '../../utils/wikiText'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD, ChipToggle, EmptyState, INPUT } from '../ui'
import { ExternalLinkChip, ItemActions, NoMatch, SCROLL_STRIP, TrashList, TrashToggle } from '../website/WebsiteParts'
import { WikiArticleModal, type WikiModalState } from './WikiArticleModal'

type CategoryFilter = WikiCategory | 'all'

function searchableText(article: WikiArticle): string {
  return normalizeSearchText(`${article.title} ${article.body} ${article.links.map((link) => link.label).join(' ')}`)
}

/** Pinned first, then the most recently edited. */
function compareArticles(a: WikiArticle, b: WikiArticle): number {
  return Number(b.isPinned) - Number(a.isPinned) || b.updatedAt.localeCompare(a.updatedAt)
}

/** `پایگاه دانش`: FAQs, call scripts, important links and the contract summary. Never any password. */
export function WikiTab() {
  const { data, softDelete, restore } = useApp()
  const toast = useToast()
  const searchId = useId()
  const [category, setCategory] = useState<CategoryFilter>('all')
  const [query, setQuery] = useState('')
  const [isTrashOpen, setIsTrashOpen] = useState(false)
  const [modal, setModal] = useState<WikiModalState | null>(null)

  const live = data.wiki.filter(isActive)
  const trashed = data.wiki
    .filter((article) => !isActive(article))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
  const normalizedQuery = normalizeSearchText(query)
  const shown = live
    .filter(
      (article) =>
        (category === 'all' || article.category === category) &&
        (!normalizedQuery || searchableText(article).includes(normalizedQuery)),
    )
    .sort(compareArticles)

  const restoreArticle = async (article: WikiArticle) => {
    try {
      await restore('wiki', article.id)
      toast.success(`«${article.title}» بازیابی شد.`)
    } catch {
      toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
    }
  }

  const remove = async (article: WikiArticle) => {
    try {
      await softDelete('wiki', article.id)
      toast.success(`«${article.title}» به سطل زباله رفت.`, {
        label: 'بازگردانی',
        onClick: () => restoreArticle(article),
      })
    } catch {
      toast.error('انتقال به سطل زباله انجام نشد.')
    }
  }

  const addButton = (
    <button
      type="button"
      onClick={() => setModal({ article: null, category: category === 'all' ? 'faq' : category })}
      className={buttonClass('primary', 'sm')}
    >
      <Plus aria-hidden className="size-3.5" />
      یادداشت جدید
    </button>
  )

  return (
    <div className="space-y-4">
      <p
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 font-medium text-amber-900"
      >
        <ShieldAlert aria-hidden className="mt-0.5 size-4.5 shrink-0 text-amber-600" />
        {WIKI_SECURITY_NOTICE}
      </p>

      <div className={`${CARD} flex flex-col gap-3 p-3`}>
        <div className={SCROLL_STRIP} role="group" aria-label="فیلتر دسته">
          <ChipToggle isSelected={category === 'all'} onClick={() => setCategory('all')}>
            همه
          </ChipToggle>
          {WIKI_CATEGORIES.map((option) => (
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
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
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
            <TrashToggle count={trashed.length} isOpen={isTrashOpen} onToggle={() => setIsTrashOpen((open) => !open)} />
            {addButton}
          </div>
        </div>
      </div>

      {isTrashOpen ? (
        <TrashList items={trashed} isReadOnly={false} onRestore={restoreArticle} />
      ) : live.length === 0 ? (
        <div className={CARD}>
          <EmptyState
            icon={BookOpen}
            title="پایگاه دانش خالی است"
            description="پرسش‌های فنی، اسکریپت‌های تماس و لینک‌های مهم تیم را اینجا جمع کنید."
            action={addButton}
          />
        </div>
      ) : shown.length === 0 ? (
        <NoMatch />
      ) : (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {shown.map((article) => (
            <li key={article.id}>
              <ArticleCard article={article} onEdit={() => setModal({ article })} onDelete={() => remove(article)} />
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
  onEdit,
  onDelete,
}: {
  article: WikiArticle
  onEdit: () => void
  onDelete: () => void
}) {
  const toast = useToast()
  const blocks = parseWikiBody(article.body)
  const links = usableWikiLinks(article)

  const copy = async () => {
    if (await copyText(buildWikiCopyText(article))) toast.success(`متن «${article.title}» کپی شد.`)
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  return (
    <article className={`${CARD} flex h-full flex-col p-4`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill tone="indigo">{WIKI_CATEGORY_LABELS[article.category]}</StatusPill>
            {article.isPinned && (
              <StatusPill tone="amber">
                <Pin aria-hidden className="size-3" />
                سنجاق‌شده
              </StatusPill>
            )}
          </div>
          <h3 className="mt-2 text-sm leading-6 font-semibold break-words text-slate-900">{article.title}</h3>
        </div>
        <ItemActions title={article.title} onEdit={onEdit} onDelete={onDelete} />
      </div>

      <div className="mt-2 flex-1 space-y-2 text-sm leading-7 break-words text-slate-700">
        {blocks.map((block, index) =>
          block.kind === 'list' ? (
            <ul key={index} className="list-disc space-y-1 ps-5 marker:text-slate-400">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{item}</li>
              ))}
            </ul>
          ) : (
            <p key={index}>{block.text}</p>
          ),
        )}
      </div>

      {links.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-2">
          {links.map((link) => (
            <ExternalLinkChip key={link.id} url={link.href} label={link.label} />
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <span className="text-xs text-slate-400">{`به‌روزرسانی: ${formatJalali(article.updatedAt, 'short')}`}</span>
        <button type="button" onClick={copy} className={buttonClass('secondary', 'sm')}>
          <ClipboardCopy aria-hidden className="size-3.5" />
          کپی متن
        </button>
      </div>
    </article>
  )
}
