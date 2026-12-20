import { useId, useState, type FormEvent } from 'react'
import { PHASE_ZERO_GROUP_LABELS, PHASE_ZERO_GROUPS } from '../../constants/labels'
import { TEAM_IDS } from '../../constants/team'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { ISODate, PhaseZeroGroup, PhaseZeroItem, UserId } from '../../types'
import { isActive } from '../../utils/entities'
import { createdForMessage } from '../../utils/permissions'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { MemberPicker } from '../MemberPicker'
import { buttonClass, ChipToggle, Field, INPUT, TEXTAREA } from '../ui'

export type PhaseZeroModalState = { item: PhaseZeroItem } | { item: null; group: PhaseZeroGroup }

/** Adds or edits one item of the launch checklist (`چک‌لیست فاز صفر`). */
export function PhaseZeroItemModal({ state, onClose }: { state: PhaseZeroModalState; onClose: () => void }) {
  const { data, create, update } = useApp()
  const currentUser = useCurrentUser()
  const { ensureCanMutate } = usePermissions()
  const toast = useToast()
  const id = useId()
  const titleId = `${id}-heading`
  const item = state.item

  const [title, setTitle] = useState(item?.title ?? '')
  const [group, setGroup] = useState<PhaseZeroGroup>(item ? item.group : state.group)
  const [assigneeId, setAssigneeId] = useState<UserId>(item?.assigneeId ?? currentUser.id)
  const [dueDate, setDueDate] = useState<ISODate | null>(item?.dueDate ?? null)
  const [note, setNote] = useState(item?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    // The stored item's assignee decides, never the one picked in this form.
    const stored = item ? (data.phaseZero.find((candidate) => candidate.id === item.id) ?? item) : null
    if (stored && !ensureCanMutate(stored.assigneeId)) return
    const trimmed = title.trim()
    if (!trimmed) {
      setError('عنوان مورد را وارد کنید.')
      return
    }
    setIsSaving(true)
    const fields = { title: trimmed, group, assigneeId, dueDate, note: note.trim() }
    try {
      if (item) {
        await update('phaseZero', item.id, fields, 'جزئیات مورد ویرایش شد')
        toast.success('مورد ویرایش شد.')
      } else {
        const order = Math.max(0, ...data.phaseZero.filter(isActive).map((current) => current.order)) + 1
        await create('phaseZero', { ...fields, order, isDone: false, completedAt: null })
        toast.success(
          createdForMessage(`«${trimmed}»`, assigneeId, currentUser.id) ??
            `«${trimmed}» به چک‌لیست فاز صفر اضافه شد.`,
        )
      }
      onClose()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title={item ? 'ویرایش مورد فاز صفر' : 'مورد جدید فاز صفر'}
        subtitle="مواردی که با مهلت ثبت شوند در تقویم هم دیده می‌شوند."
        onClose={onClose}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <Field label="عنوان مورد" htmlFor={`${id}-title`} isRequired error={error}>
            <input
              id={`${id}-title`}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                setError(null)
              }}
              aria-invalid={Boolean(error)}
              autoComplete="off"
              className={INPUT}
              data-autofocus
            />
          </Field>

          <div role="group" aria-label="دسته">
            <p className="mb-1.5 text-sm font-medium text-slate-700">دسته</p>
            <div className="flex flex-wrap gap-1.5">
              {PHASE_ZERO_GROUPS.map((option) => (
                <ChipToggle key={option} isSelected={group === option} onClick={() => setGroup(option)}>
                  {PHASE_ZERO_GROUP_LABELS[option]}
                </ChipToggle>
              ))}
            </div>
          </div>

          <MemberPicker
            label="مسئول"
            options={TEAM_IDS}
            value={assigneeId}
            onChange={(value) => value && setAssigneeId(value)}
          />

          <JalaliDatePicker label="مهلت انجام (اختیاری)" value={dueDate} onChange={setDueDate} isClearable />

          <Field label="یادداشت (اختیاری)" htmlFor={`${id}-note`}>
            <textarea
              id={`${id}-note`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              className={TEXTAREA}
            />
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            {item ? 'ذخیره تغییرات' : 'ثبت مورد'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
