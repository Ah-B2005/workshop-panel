import { Pin, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { WIKI_CATEGORIES, WIKI_CATEGORY_LABELS, WIKI_SECURITY_NOTICE } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { useToast } from '../../hooks/useToast'
import type { ExternalLink, WikiArticle, WikiCategory } from '../../types'
import { createId } from '../../utils/id'
import { containsPasswordLikeText, PASSWORD_GUARD_ERROR } from '../../utils/passwordGuard'
import { normalizeExternalUrl } from '../../utils/url'
import { DialogHeader, Modal } from '../Dialog'
import { buttonClass, ChipToggle, Field, INPUT, TEXTAREA } from '../ui'

export type WikiModalState = { article: WikiArticle } | { article: null; category: WikiCategory }

type Errors = Partial<Record<'title' | 'body' | 'links' | 'guard', string>>

/**
 * Adds or edits a پایگاه دانش article. Text that looks like a password or a login is refused (`passwordGuard`):
 * the knowledge base holds no secrets, only how-tos and links.
 */
export function WikiArticleModal({ state, onClose }: { state: WikiModalState; onClose: () => void }) {
  const { create, update } = useApp()
  const toast = useToast()
  const id = useId()
  const titleId = `${id}-heading`
  const article = state.article

  const [title, setTitle] = useState(article?.title ?? '')
  const [category, setCategory] = useState<WikiCategory>(article ? article.category : state.category)
  const [body, setBody] = useState(article?.body ?? '')
  const [isPinned, setIsPinned] = useState(article?.isPinned ?? false)
  const [links, setLinks] = useState<ExternalLink[]>(article?.links ?? [])
  const [errors, setErrors] = useState<Errors>({})
  const [isSaving, setIsSaving] = useState(false)

  const changeLink = (linkId: string, patch: Partial<ExternalLink>) => {
    setLinks((current) => current.map((link) => (link.id === linkId ? { ...link, ...patch } : link)))
    setErrors((current) => ({ ...current, links: undefined, guard: undefined }))
  }

  const validate = (filled: readonly ExternalLink[]): Errors => {
    const next: Errors = {}
    if (!title.trim()) next.title = 'عنوان یادداشت را وارد کنید.'
    if (!body.trim() && filled.length === 0) next.body = 'متن یادداشت یا دست‌کم یک لینک لازم است.'
    if (filled.some((link) => !link.label.trim() || !normalizeExternalUrl(link.url))) {
      next.links = 'هر لینک یک عنوان و یک نشانی معتبر (http یا https) لازم دارد.'
    }
    const texts = [title, body, ...filled.flatMap((link) => [link.label, link.url])]
    if (containsPasswordLikeText(...texts)) next.guard = PASSWORD_GUARD_ERROR
    return next
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    // A row left completely empty is dropped rather than reported.
    const filled = links.filter((link) => link.label.trim() || link.url.trim())
    const nextErrors = validate(filled)
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return

    const fields = {
      title: title.trim(),
      category,
      body: body.trim(),
      isPinned,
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
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900 ring-1 ring-amber-600/20 ring-inset">
            <ShieldAlert aria-hidden className="mt-1 size-3.5 shrink-0" />
            {WIKI_SECURITY_NOTICE}
          </p>
          {errors.guard && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-600/20 ring-inset">
              {errors.guard}
            </p>
          )}

          <Field label="عنوان" htmlFor={`${id}-title`} isRequired error={errors.title}>
            <input
              id={`${id}-title`}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                setErrors((current) => ({ ...current, title: undefined, guard: undefined }))
              }}
              aria-invalid={Boolean(errors.title)}
              autoComplete="off"
              className={INPUT}
              data-autofocus
            />
          </Field>

          <div role="group" aria-label="دسته">
            <p className="mb-1.5 text-sm font-medium text-slate-700">دسته</p>
            <div className="flex flex-wrap gap-1.5">
              {WIKI_CATEGORIES.map((option) => (
                <ChipToggle key={option} isSelected={category === option} onClick={() => setCategory(option)}>
                  {WIKI_CATEGORY_LABELS[option]}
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
                setErrors((current) => ({ ...current, body: undefined, guard: undefined }))
              }}
              rows={9}
              aria-invalid={Boolean(errors.body)}
              className={TEXTAREA}
            />
          </Field>

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-slate-700">لینک‌ها</legend>
            <ul className="space-y-2">
              {links.map((link, index) => (
                <li key={link.id} className="flex flex-col gap-2 rounded-lg bg-slate-50 p-2 sm:flex-row sm:items-center">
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
                    placeholder="آدرس"
                    dir="ltr"
                    inputMode="url"
                    autoComplete="off"
                    className={`${INPUT} flex-1 text-start`}
                  />
                  <button
                    type="button"
                    onClick={() => setLinks((current) => current.filter((item) => item.id !== link.id))}
                    aria-label={`حذف لینک ${index + 1}`}
                    className="flex size-10 shrink-0 items-center justify-center self-end rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-700 sm:self-auto"
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            {errors.links && (
              <p role="alert" className="mt-1.5 text-xs text-rose-700">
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

          <ChipToggle isSelected={isPinned} onClick={() => setIsPinned((current) => !current)}>
            <Pin aria-hidden className="size-3.5" />
            سنجاق بالای فهرست
          </ChipToggle>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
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
