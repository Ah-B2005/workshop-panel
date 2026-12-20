import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { WeeklyTask } from '../../types'
import { isActive } from '../../utils/entities'
import { taskDoneNote, taskDonePatch } from '../../utils/tasks'
import type { CalendarLink } from './calendarEvents'

/**
 * What a calendar event can do: open its record elsewhere, or (general tasks) be ticked off or deleted.
 * A general task is ticked, edited and deleted only by its assignee or the project manager
 * (`utils/permissions.ts`): `canMutateTask` drives the row, and every handler checks again before it writes.
 */
export function useCalendarActions() {
  const {
    data,
    update,
    softDelete,
    restore,
    openContent,
    openContentTab,
    openLead,
    openWebsiteTab,
    openWednesdaysTab,
  } = useApp()
  const { canMutate, ensureCanMutate } = usePermissions()
  const toast = useToast()

  const findTask = (taskId: string): WeeklyTask | null =>
    data.tasks.find((task) => task.id === taskId && isActive(task)) ?? null

  const canMutateTask = (task: WeeklyTask) => canMutate(task.assigneeId)

  /** Each target is consumed once by the page it opens. Tasks open in place, so they are not handled here. */
  const openLink = (link: CalendarLink) => {
    switch (link.kind) {
      case 'content':
        openContent(link.contentId)
        break
      case 'shooting':
        openContentTab('shooting')
        break
      case 'lead':
        openLead(link.leadId)
        break
      case 'website':
        openWebsiteTab(link.tab, link.ticketId)
        break
      case 'wednesdays':
        openWednesdaysTab(link.tab, link.date)
        break
      case 'task':
        break
    }
  }

  const toggleTask = async (task: WeeklyTask) => {
    if (!ensureCanMutate(task.assigneeId)) return
    try {
      await update('tasks', task.id, taskDonePatch(task), taskDoneNote(task))
      if (!task.isDone) toast.success(`«${task.title}» انجام شد.`)
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
    }
  }

  const deleteTask = async (task: WeeklyTask) => {
    if (!ensureCanMutate(task.assigneeId)) return
    try {
      await softDelete('tasks', task.id)
      toast.success(`«${task.title}» به سطل زباله رفت.`, {
        label: 'بازگردانی',
        onClick: async () => {
          // Checked again when pressed, against whoever is signed in by then.
          if (!ensureCanMutate(task.assigneeId)) return
          try {
            await restore('tasks', task.id)
            toast.success(`«${task.title}» بازیابی شد.`)
          } catch {
            toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
    } catch {
      toast.error('انتقال به سطل زباله انجام نشد.')
    }
  }

  return { findTask, canMutateTask, openLink, toggleTask, deleteTask }
}
