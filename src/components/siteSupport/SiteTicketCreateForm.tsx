import { useId, useState, type FormEvent } from 'react'
import {
  SITE_REQUEST_SOURCE_LABELS,
  SITE_TICKET_CATEGORY_LABELS,
  SITE_TICKET_PRIORITY_LABELS,
  WEBSITE_SECURITY_NOTICE,
} from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToday } from '../../hooks/useToday'
import {
  emptySiteTicketDraft,
  hasDraftErrors,
  SITE_EXECUTOR_IDS,
  SITE_TICKET_CATEGORIES,
  SITE_TICKET_PRIORITIES,
  validateSiteTicketDraft,
  type SiteTicketDraft,
  type SiteTicketDraftErrors,
} from '../../utils/siteSupport'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { MemberPicker } from '../MemberPicker'
import { buttonClass, ChipToggle, Field, INPUT, SegmentedControl, TEXTAREA } from '../ui'
import { useSiteTicketActions } from './useSiteTicketActions'

/**
 * A new ticket of پشتیبانی سایت, always in `۱. ثبت درخواست`. The board's `+ درخواست جدید` and Quick Add share it.
 * The source choice exists only for the project manager; anyone else records a `پیشنهاد تیم`.
 */
export function SiteTicketCreateForm({ onDone, onCreated }: { onDone: () => void; onCreated?: (id: string) => void }) {
  const { getSignedInUser } = useApp()
  const { siteSourceOptions } = usePermissions()
  const actions = useSiteTicketActions()
  const today = useToday()
  const id = useId()
  const [draft, setDraft] = useState<SiteTicketDraft>(() => emptySiteTicketDraft(siteSourceOptions[0] ?? 'team_proposal'))
  const [errors, setErrors] = useState<SiteTicketDraftErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  // A source left over from another member (a switch while the form is open) falls back to theirs.
  const source = siteSourceOptions.includes(draft.requestSource) ? draft.requestSource : siteSourceOptions[0]

  const set = <K extends keyof SiteTicketDraft>(key: K, value: SiteTicketDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving || !source || !getSignedInUser()) return
    const next = { ...draft, requestSource: source }
    const nextErrors = validateSiteTicketDraft(next)
    setErrors(nextErrors)
    if (hasDraftErrors(nextErrors)) return
    setIsSaving(true)
    const ticket = await actions.create(next)
    if (!ticket) {
      setIsSaving(false)
      return
    }
    onCreated?.(ticket.id)
    onDone()
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {siteSourceOptions.length > 1 && source && (
          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-secondary">منبع</p>
            <SegmentedControl
              label="منبع"
              isFullWidth
              value={source}
              onChange={(value) => set('requestSource', value)}
              options={siteSourceOptions.map((value) => ({ value, label: SITE_REQUEST_SOURCE_LABELS[value] }))}
            />
          </div>
        )}
        <Field label="عنوان درخواست" htmlFor={`${id}-title`} isRequired error={errors.title}>
          <input
            id={`${id}-title`}
            value={draft.title}
            onChange={(event) => set('title', event.target.value)}
            aria-invalid={Boolean(errors.title)}
            autoComplete="off"
            className={INPUT}
            data-autofocus
          />
        </Field>
        <Field label="شرح درخواست" htmlFor={`${id}-description`} error={errors.description}>
          <textarea
            id={`${id}-description`}
            rows={3}
            value={draft.description}
            onChange={(event) => set('description', event.target.value)}
            className={TEXTAREA}
          />
        </Field>
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-secondary">دسته</p>
          <div role="group" aria-label="دسته" className="flex flex-wrap gap-1.5">
            {SITE_TICKET_CATEGORIES.map((category) => (
              <ChipToggle key={category} isSelected={draft.category === category} onClick={() => set('category', category)}>
                {SITE_TICKET_CATEGORY_LABELS[category]}
              </ChipToggle>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-secondary">اولویت</p>
          <SegmentedControl
            label="اولویت"
            isFullWidth
            value={draft.priority}
            onChange={(value) => set('priority', value)}
            options={SITE_TICKET_PRIORITIES.map((value) => ({ value, label: SITE_TICKET_PRIORITY_LABELS[value] }))}
          />
        </div>
        <div className="space-y-4">
          <MemberPicker
            label="مسئول انجام"
            options={SITE_EXECUTOR_IDS}
            value={draft.assigneeId}
            onChange={(value) => value && set('assigneeId', value)}
          />
          <JalaliDatePicker
            label="مهلت انجام"
            value={draft.dueDate}
            onChange={(value) => set('dueDate', value)}
            min={today}
            isClearable
            placeholder="اختیاری"
            error={errors.dueDate}
          />
        </div>
        <p className="relative overflow-hidden rounded-lg border border-edge bg-subtle/60 px-3 py-2 ps-4 text-xs leading-6 text-ink-secondary">
          <span aria-hidden className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-tone-amber-dot" />
          {WEBSITE_SECURITY_NOTICE}
        </p>
      </div>
      <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
        <button type="button" onClick={onDone} className={buttonClass('ghost')}>
          انصراف
        </button>
        <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
          ثبت درخواست
        </button>
      </div>
    </form>
  )
}
