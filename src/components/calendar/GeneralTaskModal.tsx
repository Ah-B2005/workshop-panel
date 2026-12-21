import { useId } from 'react'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import type { ISODate, WeeklyTask } from '../../types'
import { DialogHeader, Modal } from '../Dialog'
import { GeneralTaskForm } from './GeneralTaskForm'

export type GeneralTaskModalState = { task: WeeklyTask } | { task: null; date: ISODate }

/**
 * Adds or edits a general task (`کار عمومی`). Saved tasks show in the calendar at once, and in the dashboard's
 * `کارهای فوری و امروز` while they are due today or overdue, since all of them read the same records.
 * Someone else's task opens read-only for a member (`utils/permissions.ts`); the check reads the stored task,
 * so it follows a switch of member or a hand-off made in another tab while the form is open.
 */
export function GeneralTaskModal({
  state,
  hideAreaPicker = false,
  onClose,
}: {
  state: GeneralTaskModalState
  hideAreaPicker?: boolean
  onClose: () => void
}) {
  const { data } = useApp()
  const { canMutate } = usePermissions()
  const titleId = useId()
  const task = state.task
  const stored = task ? (data.tasks.find((candidate) => candidate.id === task.id) ?? task) : null
  const isReadOnly = stored !== null && !canMutate(stored.assigneeId)

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title={!task ? 'کار عمومی جدید' : isReadOnly ? 'جزئیات کار عمومی' : 'ویرایش کار عمومی'}
        subtitle="در تقویم و در صورت فوری بودن، در داشبورد دیده می‌شود."
        onClose={onClose}
      />
      <GeneralTaskForm
        task={stored}
        defaultDate={task ? null : state.date}
        isReadOnly={isReadOnly}
        hideAreaPicker={hideAreaPicker}
        onDone={onClose}
      />
    </Modal>
  )
}
