import { useId, useState, type FormEvent } from 'react'
import { LEAD_SOURCE_LABELS, SALES_STAGE_STEP_LABELS } from '../../constants/labels'
import { B2B_FOLLOW_UP_OWNER, getUserName } from '../../constants/team'
import { useApp, useCurrentUser } from '../../context/useApp'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { LeadSource } from '../../types'
import { buildReferralLead, REFERRAL_SOURCES } from '../../utils/salesWorkflow'
import { DialogHeader, Modal } from '../Dialog'
import { buttonClass, ChipToggle, Field, INPUT, TEXTAREA } from '../ui'
import { DuplicateWarning } from './DuplicateWarning'

type Errors = Partial<Record<'name' | 'source' | 'contact' | 'request', string>>

/**
 * `+ معرفی مشتری جدید`: a customer who wrote to a page, a messenger or the site. It is handed at once to the
 * B2B follow-up owner as an urgent lead in stage 1, and the member who introduced it is kept in
 * `submittedBy`; from then on they see only where it stands, never a figure. No figure is asked here either.
 */
export function CustomerReferralForm({ onDone }: { onDone: () => void }) {
  const { create } = useApp()
  const currentUser = useCurrentUser()
  const toast = useToast()
  const today = useToday()
  const id = useId()
  const [name, setName] = useState('')
  const [source, setSource] = useState<LeadSource | null>(null)
  const [contact, setContact] = useState('')
  const [request, setRequest] = useState('')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [isSaving, setIsSaving] = useState(false)

  const clear = (key: keyof Errors) => setErrors((current) => ({ ...current, [key]: undefined }))

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving) return
    const nextErrors: Errors = {
      name: name.trim() ? undefined : 'نام مشتری یا پیج را وارد کنید.',
      source: source ? undefined : 'منبع را انتخاب کنید.',
      contact: contact.trim() ? undefined : 'شماره یا آیدی را وارد کنید.',
      request: request.trim() ? undefined : 'شرح درخواست را بنویسید.',
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean) || !source) return

    setIsSaving(true)
    try {
      await create('leads', buildReferralLead({ name, source, contact, request, note }, currentUser.id, today))
      toast.success(
        `«${name.trim()}» به ${getUserName(B2B_FOLLOW_UP_OWNER)} سپرده شد و در «${SALES_STAGE_STEP_LABELS.call_queue}» است.`,
      )
      onDone()
    } catch {
      toast.error('ثبت معرفی انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <Field label="نام مشتری / پیج" htmlFor={`${id}-name`} isRequired error={errors.name}>
          <input
            id={`${id}-name`}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              clear('name')
            }}
            aria-invalid={Boolean(errors.name)}
            autoComplete="off"
            className={INPUT}
            data-autofocus
          />
        </Field>

        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-secondary">
            منبع<span className="ms-1 text-tone-crimson-text">*</span>
          </p>
          <div role="group" aria-label="منبع" className="flex flex-wrap gap-1.5">
            {REFERRAL_SOURCES.map((option) => (
              <ChipToggle
                key={option}
                isSelected={source === option}
                onClick={() => {
                  setSource(option)
                  clear('source')
                }}
              >
                {LEAD_SOURCE_LABELS[option]}
              </ChipToggle>
            ))}
          </div>
          {errors.source && (
            <p role="alert" className="mt-1.5 text-xs text-tone-crimson-text">
              {errors.source}
            </p>
          )}
        </div>

        <Field label="شماره یا آیدی" htmlFor={`${id}-contact`} isRequired error={errors.contact}>
          <input
            id={`${id}-contact`}
            dir="auto"
            value={contact}
            onChange={(event) => {
              setContact(event.target.value)
              clear('contact')
            }}
            aria-invalid={Boolean(errors.contact)}
            autoComplete="off"
            className={INPUT}
          />
        </Field>

        <DuplicateWarning name={name} contact={contact} />

        <Field label="شرح درخواست" htmlFor={`${id}-request`} isRequired error={errors.request}>
          <textarea
            id={`${id}-request`}
            rows={3}
            value={request}
            onChange={(event) => {
              setRequest(event.target.value)
              clear('request')
            }}
            aria-invalid={Boolean(errors.request)}
            className={TEXTAREA}
          />
        </Field>

        <Field label="یادداشت" htmlFor={`${id}-note`} hint="اختیاری">
          <textarea
            id={`${id}-note`}
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className={TEXTAREA}
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
        <button type="button" onClick={onDone} className={buttonClass('ghost')}>
          انصراف
        </button>
        <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
          ثبت معرفی
        </button>
      </div>
    </form>
  )
}

export function CustomerReferralModal({ onClose }: { onClose: () => void }) {
  const titleId = useId()
  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title="معرفی مشتری جدید"
        subtitle={`پیگیری با ${getUserName(B2B_FOLLOW_UP_OWNER)} است؛ وضعیتش را در همین بخش می‌بینید.`}
        onClose={onClose}
      />
      <CustomerReferralForm onDone={onClose} />
    </Modal>
  )
}
