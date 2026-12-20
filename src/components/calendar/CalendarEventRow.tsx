import { ChevronLeft, Pencil, Repeat, Trash2 } from 'lucide-react'
import { CALENDAR_CATEGORY_LABELS } from '../../constants/labels'
import { findUser, TEAM } from '../../constants/team'
import type { ISODate, WeeklyTask } from '../../types'
import { StatusPill } from '../StatusPill'
import { TaskCheckbox } from '../TaskCheckbox'
import { TaskDescription } from '../TaskDescription'
import { UserAvatar } from '../UserAvatar'
import {
  CALENDAR_CATEGORY_TONES,
  CALENDAR_DOT_CLASSES,
  isCalendarEventOverdue,
  type CalendarEvent,
} from './calendarEvents'
import { useCalendarActions } from './useCalendarActions'

const ICON_BUTTON =
  'flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700'

function isWholeTeam(event: CalendarEvent): boolean {
  return event.assigneeIds.length >= TEAM.length
}

/** Who is on it, as emblems at the end of the row (the name shows on hover). */
function AssigneeEmblems({ event }: { event: CalendarEvent }) {
  if (isWholeTeam(event)) return null
  return (
    <>
      {event.assigneeIds.map((id) => {
        const user = findUser(id)
        return user ? <UserAvatar key={id} user={user} size="sm" /> : null
      })}
    </>
  )
}

/**
 * A full, untruncated event: category, title, status and overdue pill, with the member's emblem at the end.
 * Clicking it opens the record in its module. A general task opens its form instead, and has its own tick,
 * edit and delete controls, shown only to its assignee and the project manager; anyone else sees the tick
 * disabled and opens the form read-only.
 */
export function CalendarEventRow({
  event,
  today,
  onEditTask,
}: {
  event: CalendarEvent
  today: ISODate
  onEditTask: (task: WeeklyTask) => void
}) {
  const { findTask, canMutateTask, openLink, toggleTask, deleteTask } = useCalendarActions()
  const task = event.link.kind === 'task' ? findTask(event.link.taskId) : null
  const canChangeTask = task !== null && canMutateTask(task)
  const isOverdue = isCalendarEventOverdue(event, today)

  const open = () => {
    if (task) onEditTask(task)
    else openLink(event.link)
  }

  return (
    <li className="flex items-start gap-2.5 px-3 py-2.5">
      {task ? (
        <TaskCheckbox
          isChecked={task.isDone}
          label={`${task.isDone ? 'برگرداندن به کارهای باز' : 'علامت انجام شد'}: ${task.title}`}
          isLocked={!canChangeTask}
          ownerId={task.assigneeId}
          onToggle={() => toggleTask(task)}
          className="-m-1.5 size-11 sm:size-9"
        />
      ) : (
        <span aria-hidden className="flex size-6 shrink-0 items-center justify-center">
          {event.isRecurring ? (
            <Repeat className="size-3.5 text-amber-600" />
          ) : (
            <span className={`size-2 rounded-full ${CALENDAR_DOT_CLASSES[event.category]}`} />
          )}
        </span>
      )}

      <div className="min-w-0 flex-1">
        <button type="button" onClick={open} className="group block w-full rounded-md text-start">
          <span
            className={`block text-sm leading-6 font-medium break-words ${
              !event.isCompleted
                ? 'text-slate-900 group-hover:text-indigo-700'
                : event.isRecurring
                  ? 'text-slate-500 group-hover:text-indigo-700'
                  : 'text-slate-400 line-through'
            }`}
          >
            {event.title}
          </span>
        </button>
        {task?.description && <TaskDescription text={task.description} />}
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          <StatusPill tone={CALENDAR_CATEGORY_TONES[event.category]}>
            {CALENDAR_CATEGORY_LABELS[event.category]}
          </StatusPill>
          {/* A ticked box already says done or open; rows without one keep their status. */}
          {!task && <StatusPill tone={event.statusTone}>{event.statusLabel}</StatusPill>}
          {isOverdue && <StatusPill tone="rose">معوقه</StatusPill>}
          {isWholeTeam(event) && <StatusPill tone="slate">همه تیم</StatusPill>}
        </span>
      </div>

      <span className="flex shrink-0 items-center gap-2">
        <AssigneeEmblems event={event} />
        {task ? (
          canChangeTask && (
            <span className="flex gap-0.5">
              <button
                type="button"
                onClick={() => onEditTask(task)}
                aria-label={`ویرایش ${task.title}`}
                className={ICON_BUTTON}
              >
                <Pencil aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => deleteTask(task)}
                aria-label={`انتقال ${task.title} به سطل زباله`}
                className={`${ICON_BUTTON} hover:bg-rose-50 hover:text-rose-700`}
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </span>
          )
        ) : (
          <ChevronLeft aria-hidden className="size-4 text-slate-300" />
        )}
      </span>
    </li>
  )
}

const COMPACT_TONES: Record<CalendarEvent['category'], string> = {
  content: 'bg-indigo-50 text-indigo-800',
  sales: 'bg-emerald-50 text-emerald-800',
  website: 'bg-sky-50 text-sky-800',
  general: 'bg-amber-50 text-amber-900',
}

/**
 * Struck through when done. A held meeting is only muted: it took place, it was not a task that got done.
 */
function completedChipClass(event: CalendarEvent): string {
  return event.isRecurring ? 'bg-slate-50 text-slate-500' : 'bg-slate-50 text-slate-400 line-through'
}

/** One line in a month cell. Not a control: the whole cell opens the day. Never shows a description. */
export function CalendarEventChip({ event, today }: { event: CalendarEvent; today: ISODate }) {
  const isOverdue = isCalendarEventOverdue(event, today)
  return (
    <span
      className={`flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] leading-4 ${
        event.isCompleted ? completedChipClass(event) : COMPACT_TONES[event.category]
      }`}
    >
      {isOverdue && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-rose-500" />}
      <span className="truncate">{event.title}</span>
      {isOverdue && <span className="sr-only">(معوقه)</span>}
    </span>
  )
}
