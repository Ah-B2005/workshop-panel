import { AlertTriangle, History, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import {
  SITE_CHANGED_PAGE_LABEL,
  SITE_EXECUTION_NOTES_LABEL,
  SITE_GLOBAL_CHANGE_LABEL,
  SITE_REQUEST_SOURCE_LABELS,
  SITE_REVISION_ROUND_LABEL,
  SITE_REVISION_SOURCE_LABELS,
  SITE_TICKET_ACTION_LABELS,
  SITE_TICKET_CATEGORY_LABELS,
  SITE_TICKET_PRIORITY_LABELS,
  SITE_TICKET_STAGE_STEP_LABELS,
  WEBSITE_SECURITY_NOTICE,
} from '../../constants/labels'
import { findUser } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { toPersianDigits } from '../../utils/format'
import { formatJalali, formatJalaliDateTime } from '../../utils/jalali'
import { siteTicketOwnerId } from '../../utils/permissions'
import {
  draftFromSiteTicket,
  findLiveSiteTicket,
  hasDraftErrors,
  SITE_EXECUTOR_IDS,
  SITE_TICKET_CATEGORIES,
  SITE_TICKET_PRIORITIES,
  siteReviewPill,
  siteRevisionBadge,
  siteTicketDraftPatch,
  validateSiteTicketDraft,
  type SiteTicket,
  type SiteTicketDraft,
  type SiteTicketDraftErrors,
  type SiteTicketPatch,
} from '../../utils/siteSupport'
import { DialogHeader, SlideOver } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { MemberPicker } from '../MemberPicker'
import { ReadOnlyBanner } from '../ReadOnlyBanner'
import { StatusPill } from '../StatusPill'
import { buttonClass, ChipToggle, Field, INPUT, SegmentedControl, TEXTAREA } from '../ui'
import { ExternalLinkChip } from '../website/WebsiteParts'
import { useSiteTicketActions, type SiteActionOptions } from './useSiteTicketActions'

/**
 * One ticket of پشتیبانی سایت, over any page (the board or the dashboard). Rendered only for a member who sees the
 * module: a switch to anyone else draws nothing, in the same frame. Reads the live ticket on every render, so
 * a ticket trashed meanwhile closes it.
 */
export function SiteSupportDrawer({ ticketId, onClose }: { ticketId: string; onClose: () => void }) {
  const { data } = useApp()
  const { canAccessSite } = usePermissions()
  if (!canAccessSite) return null
  const ticket = findLiveSiteTicket(data, ticketId)
  if (!ticket) return null
  return <SiteTicketForm key={ticket.id} ticket={ticket} onClose={onClose} />
}

function SiteTicketForm({ ticket, onClose }: { ticket: SiteTicket; onClose: () => void }) {
  const permissions = usePermissions()
  const actions = useSiteTicketActions()
  const id = useId()
  const titleId = `${id}-title`
  const canEditSpecs = permissions.canEditSiteSpecs(ticket)
  const canEditNotes = permissions.canEditSiteNotes(ticket)
  const canDelete = permissions.canDeleteSiteTicket(ticket)

  const [savedDraft] = useState(() => draftFromSiteTicket(ticket))
  const [draft, setDraft] = useState<SiteTicketDraft>(savedDraft)
  const [errors, setErrors] = useState<SiteTicketDraftErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  const [isConfirmingClose, setIsConfirmingClose] = useState(false)
  const isDirty = JSON.stringify(draft) !== JSON.stringify(savedDraft)

  const set = <K extends keyof SiteTicketDraft>(key: K, value: SiteTicketDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
    setIsConfirmingClose(false)
  }

  const requestClose = () => {
    if (isDirty && !isSaving) setIsConfirmingClose(true)
    else onClose()
  }

  /** The drawer's checked edits, limited to what the member may change; `null` with the errors on screen. */
  const collectEdits = (): SiteTicketPatch | null => {
    const nextErrors = validateSiteTicketDraft(draft)
    setErrors(nextErrors)
    if (hasDraftErrors(nextErrors)) return null
    // Only what the member changed since opening: a field changed meanwhile elsewhere (another tab, an undo) and
    // left alone here keeps its newer stored value instead of being written back from the stale draft.
    const patch: Record<string, unknown> = { ...siteTicketDraftPatch({ ...ticket, ...savedDraft }, draft) }
    if (!canEditSpecs) for (const key of Object.keys(patch)) if (key !== 'executionNotes') delete patch[key]
    if (!canEditNotes) delete patch.executionNotes
    return patch as SiteTicketPatch
  }

  /** A stage step: valid edits go with it in one write; an invalid form stays open, a cancelled gate too. */
  const runStep = (step: (ticket: SiteTicket, options: SiteActionOptions) => unknown) => {
    if (isSaving) return
    const patch = collectEdits()
    if (!patch) return
    step(ticket, { draftPatch: Object.keys(patch).length > 0 ? patch : undefined, onDone: onClose })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    const patch = collectEdits()
    if (!patch) return
    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }
    setIsSaving(true)
    const isSaved = await actions.saveEdits(ticket, patch, onClose)
    if (!isSaved) setIsSaving(false)
  }

  const isReadOnly = !canEditSpecs && !canEditNotes
  const steps = stageSteps(ticket, permissions, actions)
  const executor = findUser(ticket.assigneeId)
  const badge = siteRevisionBadge(ticket)
  const reviewPill = ticket.stage === 'client_review' ? siteReviewPill(ticket.sentToClientAt) : null

  return (
    <SlideOver labelledBy={titleId} onRequestClose={requestClose}>
      <DialogHeader
        titleId={titleId}
        title={ticket.title || 'درخواست سایت'}
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusPill tone="slate">{SITE_TICKET_STAGE_STEP_LABELS[ticket.stage]}</StatusPill>
            <StatusPill tone={ticket.requestSource === 'client_request' ? 'indigo' : 'slate'}>
              {SITE_REQUEST_SOURCE_LABELS[ticket.requestSource]}
            </StatusPill>
            {ticket.priority === 'urgent' && <StatusPill tone="amber">{SITE_TICKET_PRIORITY_LABELS.urgent}</StatusPill>}
            {badge && <StatusPill tone="rose">{badge}</StatusPill>}
            {reviewPill && <StatusPill tone={reviewPill.tone}>{reviewPill.label}</StatusPill>}
          </span>
        }
        onClose={requestClose}
      />

      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {!canEditSpecs && <ReadOnlyBanner assigneeId={siteTicketOwnerId(ticket)} />}

          {steps.length > 0 && (
            <div role="group" aria-label="گام بعدی" className="flex flex-wrap gap-1.5 rounded-xl bg-subtle p-2.5">
              {steps.map((step) => (
                <button
                  key={step.label}
                  type="button"
                  onClick={() => runStep(step.run)}
                  className={buttonClass(step.variant, 'sm')}
                >
                  {step.label}
                </button>
              ))}
            </div>
          )}

          {(ticket.changedPageUrl || ticket.isGlobalChange) && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-edge px-3 py-2">
              <span className="text-xs font-medium text-ink-secondary">تحویل:</span>
              {ticket.changedPageUrl && <ExternalLinkChip url={ticket.changedPageUrl} label={SITE_CHANGED_PAGE_LABEL} />}
              {ticket.isGlobalChange && <StatusPill tone="sky">{SITE_GLOBAL_CHANGE_LABEL}</StatusPill>}
              {ticket.sentToClientAt && (
                <span className="text-xs text-ink-muted">
                  {`${SITE_TICKET_ACTION_LABELS.sentToClient}: ${formatJalaliDateTime(ticket.sentToClientAt, 'short')}`}
                </span>
              )}
            </div>
          )}

          <fieldset disabled={!canEditSpecs} className="m-0 min-w-0 space-y-5 border-0 p-0">
            <Field label="عنوان" htmlFor={`${id}-name`} isRequired error={errors.title}>
              <input
                id={`${id}-name`}
                value={draft.title}
                onChange={(event) => set('title', event.target.value)}
                aria-invalid={Boolean(errors.title)}
                autoComplete="off"
                className={INPUT}
              />
            </Field>
            <Field label="شرح درخواست" htmlFor={`${id}-description`} error={errors.description}>
              <textarea
                id={`${id}-description`}
                rows={4}
                value={draft.description}
                onChange={(event) => set('description', event.target.value)}
                className={TEXTAREA}
              />
            </Field>
            <div>
              <p className="mb-1.5 text-sm font-medium text-ink-secondary">دسته</p>
              <div role="group" aria-label="دسته" className="flex flex-wrap gap-1.5">
                {SITE_TICKET_CATEGORIES.map((category) => (
                  <ChipToggle
                    key={category}
                    isSelected={draft.category === category}
                    onClick={() => set('category', category)}
                  >
                    {SITE_TICKET_CATEGORY_LABELS[category]}
                  </ChipToggle>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              {/* `درخواست کارفرما` is the project manager's alone: a proposer never sees it as a choice. */}
              {permissions.siteSourceOptions.length > 1 && (
                <div>
                  <p className="mb-1.5 text-sm font-medium text-ink-secondary">منبع</p>
                  <SegmentedControl
                    label="منبع"
                    isFullWidth
                    value={draft.requestSource}
                    onChange={(value) => set('requestSource', value)}
                    options={permissions.siteSourceOptions.map((value) => ({
                      value,
                      label: SITE_REQUEST_SOURCE_LABELS[value],
                    }))}
                  />
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                isClearable
                placeholder="اختیاری"
                error={errors.dueDate}
              />
            </div>
          </fieldset>

          <fieldset disabled={!canEditNotes} className="m-0 min-w-0 border-0 p-0">
            <Field label={SITE_EXECUTION_NOTES_LABEL} htmlFor={`${id}-notes`} error={errors.executionNotes}>
              <textarea
                id={`${id}-notes`}
                rows={3}
                value={draft.executionNotes}
                onChange={(event) => set('executionNotes', event.target.value)}
                className={TEXTAREA}
              />
            </Field>
          </fieldset>

          <p className="rounded-lg bg-tone-amber-bg px-3 py-2 text-xs leading-6 text-tone-amber-text">{WEBSITE_SECURITY_NOTICE}</p>

          <TicketHistory ticket={ticket} />

          <p className="text-xs text-ink-muted">
            {toPersianDigits(
              `ثبت: ${formatJalali(ticket.requestedAt, 'long')}${executor ? ` · مسئول انجام: ${executor.name}` : ''}`,
            )}
          </p>

          {canDelete && (
            <div className="border-t border-edge pt-4">
              <button
                type="button"
                onClick={() => void actions.trash(ticket, onClose)}
                className={buttonClass('danger', 'sm')}
              >
                <Trash2 aria-hidden className="size-3.5" />
                انتقال به سطل زباله
              </button>
            </div>
          )}
        </div>

        {isConfirmingClose ? (
          <div
            role="alertdialog"
            aria-label="تغییرات ذخیره نشده"
            className="flex flex-wrap items-center gap-2 border-t border-tone-amber-border bg-tone-amber-bg px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
          >
            <AlertTriangle aria-hidden className="size-4 text-tone-amber-dot" />
            <p className="flex-1 text-sm text-tone-amber-text">تغییرات ذخیره نشده‌اند.</p>
            <button type="button" onClick={() => setIsConfirmingClose(false)} className={buttonClass('secondary', 'sm')}>
              ادامه ویرایش
            </button>
            <button type="button" onClick={onClose} className={buttonClass('danger', 'sm')}>
              بستن بدون ذخیره
            </button>
          </div>
        ) : (
          <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {isReadOnly ? (
              <button type="button" onClick={onClose} className={buttonClass('secondary')}>
                بستن
              </button>
            ) : (
              <>
                <button type="button" onClick={requestClose} className={buttonClass('ghost')}>
                  انصراف
                </button>
                <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
                  ذخیره تغییرات
                </button>
              </>
            )}
          </div>
        )}
      </form>
      {actions.overlay}
    </SlideOver>
  )
}

type Actions = ReturnType<typeof useSiteTicketActions>
type Permissions = ReturnType<typeof usePermissions>

interface Step {
  label: string
  variant: 'primary' | 'secondary' | 'danger'
  run: (ticket: SiteTicket, options: SiteActionOptions) => unknown
}

/** The ticket's next steps, each only for a member allowed to take it (the handler checks again). */
function stageSteps(ticket: SiteTicket, permissions: Permissions, actions: Actions): Step[] {
  switch (ticket.stage) {
    case 'requested':
      return permissions.canStartSiteTicket(ticket)
        ? [{ label: SITE_TICKET_ACTION_LABELS.start, variant: 'primary', run: actions.start }]
        : []
    case 'in_progress':
      return permissions.canDeliverSiteTicket(ticket)
        ? [{ label: SITE_TICKET_ACTION_LABELS.deliverConfirm, variant: 'primary', run: actions.requestDelivery }]
        : []
    case 'client_review':
      return permissions.canReviewSiteTicket(ticket)
        ? [
            { label: SITE_TICKET_ACTION_LABELS.approve, variant: 'primary', run: actions.approve },
            {
              label: ticket.sentToClientAt ? 'برداشتن «ارسال‌شده به کارفرما»' : `ثبت «${SITE_TICKET_ACTION_LABELS.sentToClient}»`,
              variant: 'secondary',
              run: actions.toggleSentToClient,
            },
            { label: SITE_TICKET_ACTION_LABELS.needsRevision, variant: 'danger', run: actions.requestRevision },
          ]
        : []
    case 'done':
      return permissions.canReopenSiteTicket(ticket)
        ? [{ label: SITE_TICKET_ACTION_LABELS.reopen, variant: 'secondary', run: actions.reopen }]
        : []
  }
}

/** `بازنگری ۱، ۲...`: every round sent back, oldest first. */
function TicketHistory({ ticket }: { ticket: SiteTicket }) {
  const id = useId()
  if (ticket.revisionHistory.length === 0) return null
  return (
    <section aria-labelledby={id} className="rounded-xl border border-edge">
      <h3 id={id} className="flex items-center gap-2 border-b border-edge-subtle px-3 py-2.5 text-sm font-semibold text-ink">
        <History aria-hidden className="size-4 text-ink-muted" />
        سابقه بازنگری‌ها
      </h3>
      <ol className="divide-y divide-edge-subtle">
        {ticket.revisionHistory.map((entry) => (
          <li key={`${entry.round}-${entry.at}`} className="space-y-1 px-3 py-2.5">
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              <StatusPill tone="rose">{toPersianDigits(`${SITE_REVISION_ROUND_LABEL} ${entry.round}`)}</StatusPill>
              <span>{SITE_REVISION_SOURCE_LABELS[entry.source]}</span>
              <span>·</span>
              <span>{formatJalaliDateTime(entry.at, 'short')}</span>
              <span>·</span>
              <span>{findUser(entry.by)?.name}</span>
              {entry.deadline && <span>{`· مهلت: ${formatJalali(entry.deadline, 'long')}`}</span>}
            </p>
            <p className="text-sm leading-6 break-words whitespace-pre-wrap text-ink-secondary">{entry.note}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
