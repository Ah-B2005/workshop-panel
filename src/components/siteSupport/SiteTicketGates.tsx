import { useId, useState, type FormEvent } from 'react'
import {
  SITE_CHANGED_PAGE_LABEL,
  SITE_GLOBAL_CHANGE_LABEL,
  SITE_REVISION_ROUND_LABEL,
  SITE_REVISION_SOURCE_LABELS,
  SITE_TICKET_ACTION_LABELS,
} from '../../constants/labels'
import type { ISODate, SiteRevisionSource } from '../../types'
import { toPersianDigits } from '../../utils/format'
import {
  checkDeliveryGate,
  checkRevisionInput,
  SITE_REVISION_SOURCES,
  type RevisionErrors,
  type RevisionInput,
  type SiteTicket,
} from '../../utils/siteSupport'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { buttonClass, ChipToggle, Field, INPUT, TEXTAREA } from '../ui'

/**
 * The two gates of پشتیبانی سایت, opened only by `useSiteTicketActions`: the delivery gate of stage 2 → 3 and
 * the `نیاز به بازنگری` modal of stage 3. Each one keeps its own double-submit guard; `onConfirm` resolves
 * `true` once the write is saved (the gate then closes), `false` to stay open.
 */

function GateFooter({ isSaving, submitLabel, onCancel }: { isSaving: boolean; submitLabel: string; onCancel: () => void }) {
  return (
    <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
        انصراف
      </button>
      <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
        {submitLabel}
      </button>
    </div>
  )
}

export function SiteDeliveryGateModal({
  ticket,
  onCancel,
  onConfirm,
}: {
  ticket: SiteTicket
  onCancel: () => void
  onConfirm: (gate: { changedPageUrl: string; isGlobalChange: boolean }) => Promise<boolean>
}) {
  const titleId = useId()
  const id = useId()
  const [url, setUrl] = useState(ticket.changedPageUrl)
  const [isGlobalChange, setIsGlobalChange] = useState(ticket.isGlobalChange)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // The gate may sit inside a drawer's form: its submit never reaches the drawer.
    event.stopPropagation()
    if (isSaving) return
    const check = checkDeliveryGate({ url, isGlobalChange })
    if (!check.ok) {
      setError(check.error)
      return
    }
    setIsSaving(true)
    const isSaved = await onConfirm({ changedPageUrl: check.changedPageUrl, isGlobalChange: check.isGlobalChange })
    if (!isSaved) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title={SITE_TICKET_ACTION_LABELS.deliverConfirm}
        subtitle={ticket.title}
        onClose={onCancel}
      />
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto px-5 py-5">
          <Field
            label={SITE_CHANGED_PAGE_LABEL}
            htmlFor={`${id}-url`}
            isRequired={!isGlobalChange}
            hint="نشانی صفحه‌ای که تغییر کرده، تا کارفرما همان را ببیند."
            error={error ?? undefined}
          >
            <input
              id={`${id}-url`}
              dir="ltr"
              type="url"
              inputMode="url"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value)
                setError(null)
              }}
              aria-invalid={Boolean(error)}
              className={`${INPUT} text-start`}
              data-autofocus
            />
          </Field>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-ink-secondary">
            <input
              type="checkbox"
              checked={isGlobalChange}
              onChange={(event) => {
                setIsGlobalChange(event.target.checked)
                setError(null)
              }}
              className="size-4 rounded border-edge-strong text-accent-text outline-none focus:ring-2 focus:ring-accent-ring focus:outline-none"
            />
            {SITE_GLOBAL_CHANGE_LABEL}
            <span className="text-xs text-ink-muted">(بدون لینک صفحه)</span>
          </label>
        </div>
        <GateFooter isSaving={isSaving} submitLabel="ارسال برای تایید" onCancel={onCancel} />
      </form>
    </Modal>
  )
}

export function SiteRevisionModal({
  ticket,
  onCancel,
  onConfirm,
}: {
  ticket: SiteTicket
  onCancel: () => void
  onConfirm: (input: RevisionInput) => Promise<boolean>
}) {
  const titleId = useId()
  const id = useId()
  const [source, setSource] = useState<SiteRevisionSource | null>(null)
  const [note, setNote] = useState('')
  const [deadline, setDeadline] = useState<ISODate | null>(null)
  const [errors, setErrors] = useState<RevisionErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  const round = Math.max(ticket.revisionCount, ticket.revisionHistory.length) + 1

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const input: RevisionInput = { source, note, deadline }
    const nextErrors = checkRevisionInput(input)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setIsSaving(true)
    const isSaved = await onConfirm(input)
    if (!isSaved) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader
        titleId={titleId}
        title={SITE_TICKET_ACTION_LABELS.needsRevision}
        subtitle={toPersianDigits(`${ticket.title} — ${SITE_REVISION_ROUND_LABEL} ${round}`)}
        onClose={onCancel}
      />
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto px-5 py-5">
          <div>
            <p className="mb-1.5 text-sm font-medium text-ink-secondary">
              منبع بازنگری<span className="ms-1 text-tone-crimson-text">*</span>
            </p>
            {/* No source is picked in advance: who asked for the round is a conscious choice. */}
            <div role="group" aria-label="منبع بازنگری" className="flex flex-wrap gap-1.5">
              {SITE_REVISION_SOURCES.map((value) => (
                <ChipToggle
                  key={value}
                  isSelected={source === value}
                  onClick={() => {
                    setSource(value)
                    setErrors((current) => ({ ...current, source: undefined }))
                  }}
                >
                  {SITE_REVISION_SOURCE_LABELS[value]}
                </ChipToggle>
              ))}
            </div>
            {errors.source && (
              <p role="alert" className="mt-1.5 text-xs text-tone-crimson-text">
                {errors.source}
              </p>
            )}
          </div>
          <Field label="چه چیزی باید بازنگری شود؟" htmlFor={`${id}-note`} isRequired error={errors.note}>
            <textarea
              id={`${id}-note`}
              rows={4}
              value={note}
              onChange={(event) => {
                setNote(event.target.value)
                setErrors((current) => ({ ...current, note: undefined }))
              }}
              aria-invalid={Boolean(errors.note)}
              className={TEXTAREA}
              data-autofocus
            />
          </Field>
          <JalaliDatePicker
            label="مهلت این بازنگری"
            value={deadline}
            onChange={setDeadline}
            isClearable
            placeholder="اختیاری"
            error={errors.deadline}
          />
        </div>
        <GateFooter isSaving={isSaving} submitLabel="ثبت بازنگری" onCancel={onCancel} />
      </form>
    </Modal>
  )
}
