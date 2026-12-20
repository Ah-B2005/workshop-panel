import type { EntityPatch, NewEntity, TaskArea, TaskWeight, UserId, WeeklyTask } from '../types'
import { nowISO } from './jalali'

/** General tasks: the one-step work ticked off on the dashboard and in the calendar. */

/** Flips a task between open and done. */
export function taskDonePatch(task: WeeklyTask): EntityPatch<'tasks'> {
  return { isDone: !task.isDone, completedAt: task.isDone ? null : nowISO() }
}

/** Activity-log note for that flip. */
export function taskDoneNote(task: WeeklyTask): string {
  return task.isDone ? 'از حالت انجام‌شده برگشت' : 'انجام شد'
}

export interface TaskDraftValues {
  title: string
  /** Optional. Blank means no description. */
  description?: string
  area: TaskArea
  assigneeId: UserId
  dueDate: string
  weight: TaskWeight
}

/** Trimmed text, or `undefined` for a blank one: a task never stores an empty description. */
export function normalizeTaskDescription(text: string | null | undefined): string | undefined {
  const trimmed = text?.trim() ?? ''
  return trimmed ? trimmed : undefined
}

export function newTask(values: TaskDraftValues): NewEntity<'tasks'> {
  const { description, ...rest } = values
  const normalized = normalizeTaskDescription(description)
  return {
    ...rest,
    title: values.title.trim(),
    ...(normalized ? { description: normalized } : {}),
    isDone: false,
    completedAt: null,
  }
}

/**
 * The edit form's patch. `description` is always in it: clearing the field saves `undefined` (the key then
 * drops out of storage), so an edit can never fall back to the old text.
 */
export function editTaskPatch(values: TaskDraftValues): EntityPatch<'tasks'> {
  return {
    title: values.title.trim(),
    description: normalizeTaskDescription(values.description),
    area: values.area,
    assigneeId: values.assigneeId,
    dueDate: values.dueDate,
    weight: values.weight,
  }
}

/** Collapsed to two lines with a `نمایش بیشتر` toggle beyond two lines or 110 characters. */
export function isLongDescription(text: string): boolean {
  return text.split('\n').length > 2 || text.length > 110
}
