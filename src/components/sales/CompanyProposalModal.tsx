import { Trash2 } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { B2B_INDUSTRY_SUGGESTIONS, SALES_TAB_LABELS } from '../../constants/labels'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { B2BLead, Lead } from '../../types'
import { isActive } from '../../utils/entities'
import { buildCompanyProposal, type CompanyProposalInput } from '../../utils/salesWorkflow'
import { DialogHeader, Modal } from '../Dialog'
import { ReadOnlyBanner } from '../ReadOnlyBanner'
import { buttonClass, ChipToggle, Field, INPUT, TEXTAREA } from '../ui'
import { ContactChip } from './ContactChip'
import { DuplicateWarning } from './DuplicateWarning'

export type CompanyProposalState = { mode: 'create' } | { mode: 'edit'; leadId: string }

type ProposalDraft = CompanyProposalInput

function draftOf(lead: B2BLead | null): ProposalDraft {
  return {
    companyName: lead?.companyName ?? '',
    industry: lead?.industry ?? '',
    contactName: lead?.contactName ?? '',
    phone: lead?.phone ?? '',
    request: lead?.request ?? '',
    note: lead?.note ?? '',
  }
}

/**
 * `+ معرفی شرکت جدید` and the proposal form of a company waiting in صندوق شرکت‌ها, the same for every member:
 * no figure, no stage, no assignee to pick. The proposer (or the project manager) may edit or delete it while it
 * waits; everyone else reads it. Typing the name or the contact shows the duplicate warning.
 */
export function CompanyProposalModal({ state, onClose }: { state: CompanyProposalState; onClose: () => void }) {
  const { data } = useApp()
  if (state.mode === 'create') return <ProposalForm lead={null} onClose={onClose} />
  const lead = data.leads.find((candidate) => candidate.id === state.leadId)
  // Decided, deleted or gone in the meantime: nothing left to propose.
  if (!lead || !isActive(lead) || lead.track !== 'b2b' || lead.stage !== 'wednesday_review') return null
  return <ProposalForm key={lead.id} lead={lead} onClose={onClose} />
}

function ProposalForm({ lead, onClose }: { lead: B2BLead | null; onClose: () => void }) {
  const { create, update, softDelete, restore } = useApp()
  const currentUser = useCurrentUser()
  const { canMutateLead, ensureCanMutateLead } = usePermissions()
  const toast = useToast()
  const id = useId()
  const titleId = `${id}-title`
  const [draft, setDraft] = useState(() => draftOf(lead))
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const isReadOnly = lead !== null && !canMutateLead(lead)
  // A second click on delete while the first is saving does nothing.
  const isDeleting = useRef(false)

  const set =<K extends keyof ProposalDraft>(key: K, value: ProposalDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    if (key === 'companyName') setError(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isSaving || isReadOnly) return
    if (!draft.companyName.trim()) {
      setError('نام شرکت را وارد کنید.')
      return
    }
    if (lead && !ensureCanMutateLead(lead)) return
    setIsSaving(true)
    const name = draft.companyName.trim()
    try {
      if (lead) {
        await update('leads', lead.id, {
          companyName: name,
          industry: draft.industry.trim(),
          contactName: draft.contactName.trim(),
          phone: draft.phone.trim(),
          request: draft.request.trim(),
          note: draft.note.trim(),
        })
        toast.success('تغییرات ذخیره شد.')
      } else {
        await create('leads', buildCompanyProposal(draft, currentUser.id))
        toast.success(`«${name}» به ${SALES_TAB_LABELS.inbox} اضافه شد و در جلسه چهارشنبه بررسی می‌شود.`)
      }
      onClose()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  const handleDelete = async (stored: Lead) => {
    if (isDeleting.current || isSaving || !ensureCanMutateLead(stored)) return
    isDeleting.current = true
    const name = draft.companyName.trim() || 'بدون نام'
    try {
      await softDelete('leads', stored.id)
    } catch {
      toast.error('انتقال به سطل زباله انجام نشد.')
      return
    } finally {
      isDeleting.current = false
    }
    toast.success(`«${name}» به سطل زباله رفت.`, {
      label: 'بازگردانی',
      onClick: async () => {
        if (!ensureCanMutateLead(stored)) return
        try {
          await restore('leads', stored.id)
          toast.success(`«${name}» بازیابی شد.`)
        } catch {
          toast.error('بازگردانی انجام نشد. از سطل زباله بازیابی کنید.')
        }
      },
    })
    onClose()
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title={lead ? lead.companyName.trim() || 'شرکت معرفی‌شده' : 'معرفی شرکت جدید'}
        subtitle={`در ${SALES_TAB_LABELS.inbox} می‌ماند تا جلسه چهارشنبه درباره‌اش تصمیم بگیرد.`}
        onClose={onClose}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {isReadOnly && lead && (
            <>
              <ReadOnlyBanner assigneeId={lead.suggestedBy} />
              {draft.phone.trim() && (
                <div className="flex min-w-0">
                  <ContactChip value={draft.phone} />
                </div>
              )}
            </>
          )}
          <fieldset disabled={isReadOnly} className="m-0 min-w-0 space-y-4 border-0 p-0">
            <Field label="نام شرکت" htmlFor={`${id}-name`} isRequired error={error}>
              <input
                id={`${id}-name`}
                value={draft.companyName}
                onChange={(event) => set('companyName', event.target.value)}
                aria-invalid={Boolean(error)}
                autoComplete="off"
                className={INPUT}
                data-autofocus={!lead || undefined}
              />
            </Field>
            <Field label="صنعت" htmlFor={`${id}-industry`}>
              <div role="group" aria-label="صنعت‌های پرتکرار" className="mb-2 flex flex-wrap gap-1.5">
                {B2B_INDUSTRY_SUGGESTIONS.map((industry) => (
                  <ChipToggle
                    key={industry}
                    isSelected={draft.industry.trim() === industry}
                    onClick={() => set('industry', draft.industry.trim() === industry ? '' : industry)}
                  >
                    {industry}
                  </ChipToggle>
                ))}
              </div>
              <input
                id={`${id}-industry`}
                value={draft.industry}
                onChange={(event) => set('industry', event.target.value)}
                placeholder="یا صنعت دیگری بنویسید"
                autoComplete="off"
                className={INPUT}
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="نام رابط" htmlFor={`${id}-contact`}>
                <input
                  id={`${id}-contact`}
                  value={draft.contactName}
                  onChange={(event) => set('contactName', event.target.value)}
                  autoComplete="off"
                  className={INPUT}
                />
              </Field>
              <Field label="راه ارتباط" htmlFor={`${id}-phone`}>
                <input
                  id={`${id}-phone`}
                  value={draft.phone}
                  onChange={(event) => set('phone', event.target.value)}
                  placeholder="شماره، آیدی یا سایت"
                  autoComplete="off"
                  className={INPUT}
                />
              </Field>
            </div>
            {!isReadOnly && <DuplicateWarning name={draft.companyName} contact={draft.phone} excludeId={lead?.id} />}
            <Field label="چرا این شرکت؟" htmlFor={`${id}-request`}>
              <textarea
                id={`${id}-request`}
                rows={3}
                value={draft.request}
                onChange={(event) => set('request', event.target.value)}
                className={TEXTAREA}
              />
            </Field>
            <Field
              label={
                <span>
                  یادداشت <span className="font-normal text-ink-muted">(اختیاری)</span>
                </span>
              }
              htmlFor={`${id}-note`}
            >
              <textarea
                id={`${id}-note`}
                rows={2}
                value={draft.note}
                onChange={(event) => set('note', event.target.value)}
                className={TEXTAREA}
              />
            </Field>
          </fieldset>
          {lead && !isReadOnly && (
            <div className="border-t border-edge pt-4">
              <button type="button" onClick={() => handleDelete(lead)} className={buttonClass('ghost', 'sm')}>
                <Trash2 aria-hidden className="size-3.5" />
                انتقال به سطل زباله
              </button>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          {isReadOnly ? (
            <button type="button" onClick={onClose} className={buttonClass('secondary')}>
              بستن
            </button>
          ) : (
            <>
              <button type="button" onClick={onClose} className={buttonClass('ghost')}>
                انصراف
              </button>
              <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
                {lead ? 'ذخیره تغییرات' : `ثبت در ${SALES_TAB_LABELS.inbox}`}
              </button>
            </>
          )}
        </div>
      </form>
    </Modal>
  )
}
