import { Pin, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { WIKI_CATEGORY_LABELS, WIKI_VISIBILITY_LABELS } from '../../constants/labels'
import { useApp, useCurrentUser } from '../../context/useApp'
import { useToast } from '../../hooks/useToast'
import type { ExternalLink, WikiArticle, WikiCategory, WikiVisibility } from '../../types'
import { createId } from '../../utils/id'
import { containsCredentialWarning } from '../../utils/passwordGuard'
import { isSafeHttpUrl, normalizeExternalUrl } from '../../utils/url'
import {
  canPinWikiNote,
  coerceWikiVisibility,
  getAllowedWikiVisibilities,
  getVisibleWikiCategories,
  resolveWikiVisibility,
  validateWikiNoteInput,
  wikiCredentialWarningFor,
  wikiSecurityNoticeFor,
} from '../../utils/wikiAccess'
import { DialogHeader, Modal } from '../Dialog'
import { buttonClass, ChipToggle, Field, INPUT, TEXTAREA } from '../ui'

export type WikiModalState = { article: WikiArticle } | { article: null; category: WikiCategory }

type Errors = Partial<Record<'title' | 'body' | 'links' | 'permission', string>>

/**
 * Adds or edits a `پایگاه دانش` note with strict 3-role category & visibility governance,
 * safe http(s) link checks, and a smart non-blocking credential keyword warning.
 */
export function WikiArticleModal({ state, onClose }: { state: WikiModalState; onClose: () => void }) {
  const { data, create, update, getSignedInUser } = useApp()
  const currentUser = useCurrentUser()
  const toast = useToast()
  const id = useId()
  const titleId = `${id}-heading`
  const article = state.article

  const allowedCategories = getVisibleWikiCategories(currentUser)
  const initialCategory = article
    ? article.category
    : allowedCategories.includes(state.category)
      ? state.category
      : (allowedCategories[0] ?? 'faq')
  const [title, setTitle] = useState(article?.title ?? '')
  const [category, setCategory] = useState<WikiCategory>(initialCategory)
  const [visibility, setVisibility] = useState<WikiVisibility>(() =>
    article
      ? resolveWikiVisibility(article)
      : (getAllowedWikiVisibilities(currentUser, initialCategory)[0] ?? 'all'),
  )
  const [body, setBody] = useState(article?.body ?? '')
  const [isPinned, setIsPinned] = useState(article?.isPinned ?? false)
  const [links, setLinks] = useState<ExternalLink[]>(article?.links ?? [])
  const [errors, setErrors] = useState<Errors>({})
  const [isSaving, setIsSaving] = useState(false)

  const allowedVisibilities = getAllowedWikiVisibilities(currentUser, category)
  const effectiveVisibility = coerceWikiVisibility(currentUser, category, visibility)
  const canPin = canPinWikiNote(currentUser)
  const showCredentialWarning = containsCredentialWarning(
    title,
    body,
    ...links.flatMap((link) => [link.label, link.url]),
  )

  const changeCategory = (nextCategory: WikiCategory) => {
    setCategory(nextCategory)
    setVisibility((current) => coerceWikiVisibility(currentUser, nextCategory, current))
    setErrors((current) => ({ ...current, permission: undefined }))
  }

  const changeLink = (linkId: string, patch: Partial<ExternalLink>) => {
    setLinks((current) => current.map((link) => (link.id === linkId ? { ...link, ...patch } : link)))
    setErrors((current) => ({ ...current, links: undefined }))
  }

  const validate = (filled: readonly ExternalLink[]): Errors => {
    const next: Errors = {}
    if (!title.trim()) next.title = 'عنوان یادداشت را وارد کنید.'
    if (!body.trim() && filled.length === 0) next.body = 'متن یادداشت یا دست‌کم یک لینک لازم است.'
    if (filled.some((link) => !link.label.trim() || !isSafeHttpUrl(link.url))) {
      next.links = 'هر لینک یک عنوان و یک نشانی معتبر (http یا https) لازم دارد.'
    }
    const liveArticle = article ? (data.wiki.find((candidate) => candidate.id === article.id) ?? article) : null
    const permError = validateWikiNoteInput(
      getSignedInUser(),
      { category, visibility: effectiveVisibility },
      liveArticle,
    )
    if (permError) next.permission = permError
    return next
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    const filled = links.filter((link) => link.label.trim() || link.url.trim())
    const nextErrors = validate(filled)
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return

    const fields = {
      title: title.trim(),
      category,
      visibility: effectiveVisibility,
      body: body.trim(),
      isPinned: canPin ? isPinned : Boolean(article?.isPinned),
      links: filled.map((link) => ({
        id: link.id,
        label: link.label.trim(),
        url: normalizeExternalUrl(link.url) ?? link.url.trim(),
      })),
    }
    setIsSaving(true)
    try {
      if (article) {
        await update('wiki', article.id, fields, 'یادداشت ویرایش شد')
        toast.success('یادداشت ویرایش شد.')
      } else {
        await create('wiki', fields)
        toast.success(`«${fields.title}» به پایگاه دانش اضافه شد.`)
      }
      onClose()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader titleId={titleId} title={article ? 'ویرایش یادداشت' : 'یادداشت جدید'} onClose={onClose} />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <p className="relative overflow-hidden rounded-lg border border-edge bg-subtle/60 px-3 py-2 ps-4 text-xs leading-6 text-ink-secondary">
            <span aria-hidden className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-tone-amber-dot" />
            <ShieldAlert aria-hidden className="me-1.5 inline-block size-3.5 align-[-3px] text-tone-amber-dot" />
            {wikiSecurityNoticeFor(currentUser)}
          </p>

          {showCredentialWarning && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-lg bg-tone-amber-bg px-3 py-2 text-xs leading-5 font-medium text-tone-amber-text ring-1 ring-amber-400/50 ring-inset"
            >
              <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-tone-amber-text" />
              {wikiCredentialWarningFor(currentUser)}
            </p>
          )}

          {errors.permission && (
            <p role="alert" className="rounded-lg bg-tone-crimson-bg px-3 py-2 text-sm text-tone-crimson-text ring-1 ring-tone-crimson-border ring-inset">
              {errors.permission}
            </p>
          )}

          <Field label="عنوان" htmlFor={`${id}-title`} isRequired error={errors.title}>
            <input
              id={`${id}-title`}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                setErrors((current) => ({ ...current, title: undefined }))
              }}
              aria-invalid={Boolean(errors.title)}
              autoComplete="off"
              className={INPUT}
              data-autofocus
            />
          </Field>

          <div role="group" aria-label="دسته">
            <p className="mb-1.5 text-sm font-medium text-ink-secondary">دسته</p>
            <div className="flex flex-wrap gap-1.5">
              {allowedCategories.map((option) => (
                <ChipToggle key={option} isSelected={category === option} onClick={() => changeCategory(option)}>
                  {WIKI_CATEGORY_LABELS[option]}
                </ChipToggle>
              ))}
            </div>
          </div>

          <div role="group" aria-label="سطح دسترسی">
            <p className="mb-1.5 text-sm font-medium text-ink-secondary">قابل مشاهده برای</p>
            <div className="flex flex-wrap gap-1.5">
              {allowedVisibilities.map((option) => (
                <ChipToggle
                  key={option}
                  isSelected={effectiveVisibility === option}
                  onClick={() => setVisibility(option)}
                >
                  {WIKI_VISIBILITY_LABELS[option]}
                </ChipToggle>
              ))}
            </div>
          </div>

          <Field
            label="متن"
            htmlFor={`${id}-body`}
            hint="هر خطی که با «- » شروع شود به‌صورت فهرست نشان داده می‌شود."
            error={errors.body}
          >
            <textarea
              id={`${id}-body`}
              value={body}
              onChange={(event) => {
                setBody(event.target.value)
                setErrors((current) => ({ ...current, body: undefined }))
              }}
              rows={8}
              aria-invalid={Boolean(errors.body)}
              className={TEXTAREA}
            />
          </Field>

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink-secondary">لینک‌ها</legend>
            <ul className="space-y-2">
              {links.map((link, index) => (
                <li key={link.id} className="flex flex-col gap-2 rounded-lg bg-subtle p-2 sm:flex-row sm:items-center">
                  <label htmlFor={`${id}-label-${link.id}`} className="sr-only">
                    {`عنوان لینک ${index + 1}`}
                  </label>
                  <input
                    id={`${id}-label-${link.id}`}
                    value={link.label}
                    onChange={(event) => changeLink(link.id, { label: event.target.value })}
                    placeholder="عنوان لینک"
                    autoComplete="off"
                    className={`${INPUT} sm:w-44`}
                  />
                  <label htmlFor={`${id}-url-${link.id}`} className="sr-only">
                    {`آدرس لینک ${index + 1}`}
                  </label>
                  <input
                    id={`${id}-url-${link.id}`}
                    value={link.url}
                    onChange={(event) => changeLink(link.id, { url: event.target.value })}
                    placeholder="https://..."
                    dir="ltr"
                    inputMode="url"
                    autoComplete="off"
                    className={`${INPUT} flex-1 text-start`}
                  />
                  <button
                    type="button"
                    onClick={() => setLinks((current) => current.filter((item) => item.id !== link.id))}
                    aria-label={`حذف لینک ${index + 1}`}
                    className="flex size-10 shrink-0 items-center justify-center self-end rounded-lg text-ink-muted transition-colors hover:bg-tone-crimson-bg hover:text-tone-crimson-text sm:self-auto"
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            {errors.links && (
              <p role="alert" className="mt-1.5 text-xs text-tone-crimson-text">
                {errors.links}
              </p>
            )}
            <button
              type="button"
              onClick={() => setLinks((current) => [...current, { id: createId(), label: '', url: '' }])}
              className={`${buttonClass('ghost', 'sm')} mt-2`}
            >
              <Plus aria-hidden className="size-3.5" />
              افزودن لینک
            </button>
          </fieldset>

          {canPin && (
            <ChipToggle isSelected={isPinned} onClick={() => setIsPinned((current) => !current)}>
              <Pin aria-hidden className="size-3.5" />
              سنجاق بالای فهرست
            </ChipToggle>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            {article ? 'ذخیره تغییرات' : 'ثبت یادداشت'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
