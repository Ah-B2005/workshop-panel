import { Archive } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { LOST_ARCHIVE_LABEL, LOST_REASON_LABELS, LOST_REASONS } from '../../constants/labels'
import type { LostReason } from '../../types'
import { lostInputError } from '../../utils/salesWorkflow'
import { DialogHeader, Modal } from '../Dialog'
import { buttonClass, ChipToggle, Field, TEXTAREA } from '../ui'

/**
 * `ناموفق / بایگانی` and `رد کردن`: one dialog for a lead leaving the pipeline and a company rejected in
 * صندوق شرکت‌ها or the Wednesday session. One click picks the reason; `سایر` needs a short note. It opens over
 * the board, a drawer or the session: Escape and the backdrop close only this dialog, and a second click on
 * the confirm button while it saves does nothing.
 */
export function LostReasonModal({
  title,
  subject,
  confirmLabel,
  defaultReason,
  onCancel,
  onConfirm,
}: {
  title: string
  /** The lead's or company's name. */
  subject: string
  confirmLabel: string
  /** Preselected reason (e.g. `beyond_capacity` for Stage 2 `عدم امکان تولید`). */
  defaultReason?: LostReason
  onCancel: () => void
  /** Writes the archive; resolves `true` once saved, and the caller closes the dialog. */
  onConfirm: (reason: LostReason, note: string) => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const [reason, setReason] = useState<LostReason | null>(() => defaultReason ?? null)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // React events bubble through portals: never let this submit reach a form behind the dialog.
    event.stopPropagation()
    if (isSaving) return
    const problem = lostInputError(reason, note)
    setError(problem)
    if (problem || !reason) return
    setIsSaving(true)
    const isSaved = await onConfirm(reason, note)
    if (!isSaved) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader titleId={titleId} title={title} subtitle={`«${subject}»`} onClose={onCancel} />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <p className="flex items-start gap-2 rounded-lg bg-subtle px-3 py-2.5 text-sm leading-6 text-ink-secondary">
            <Archive aria-hidden className="mt-1 size-4 shrink-0 text-ink-muted" />
            {`به «${LOST_ARCHIVE_LABEL}» می‌رود، نه سطل زباله؛ هر وقت لازم شد با «بازگردانی به جریان» برمی‌گردد.`}
          </p>
          <div>
            <p id={`${id}-reasons`} className="mb-1.5 text-sm font-medium text-ink-secondary">
              دلیل<span className="ms-1 text-tone-crimson-text">*</span>
            </p>
            <div role="group" aria-labelledby={`${id}-reasons`} className="flex flex-wrap gap-1.5">
              {LOST_REASONS.map((option) => (
                <ChipToggle
                  key={option}
                  isSelected={reason === option}
                  onClick={() => {
                    setReason(option)
                    setError(null)
                  }}
                >
                  {LOST_REASON_LABELS[option]}
                </ChipToggle>
              ))}
            </div>
          </div>
          <Field
            label="توضیح"
            htmlFor={`${id}-note`}
            isRequired={reason === 'other'}
            hint={reason === 'other' ? 'برای «سایر» یک توضیح کوتاه لازم است.' : 'اختیاری'}
          >
            <textarea
              id={`${id}-note`}
              rows={2}
              value={note}
              onChange={(event) => {
                setNote(event.target.value)
                setError(null)
              }}
              className={TEXTAREA}
            />
          </Field>
          {error && (
            <p role="alert" className="text-xs text-tone-crimson-text">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('danger')}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  )
}
