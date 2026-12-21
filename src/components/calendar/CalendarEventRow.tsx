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
  'flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-[background-color,color] duration-150 hover:bg-hover hover:text-ink'

function isWholeTeam(event: CalendarEvent): boolean {
  return event.assigneeIds.length >= TEAM.length
}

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
    <li className="studio-row-hover flex items-start gap-2.5 px-3.5 py-2.5">
      <span className="flex size-6 shrink-0 items-center justify-center">
        {task ? (
          <TaskCheckbox
            isChecked={task.isDone}
            label={`${task.isDone ? 'برگرداندن به کارهای باز' : 'علامت انجام شد'}: ${task.title}`}
            isLocked={!canChangeTask}
            ownerId={task.assigneeId}
            onToggle={() => toggleTask(task)}
            className="size-11 sm:size-9"
          />
        ) : (
          <span aria-hidden className="flex size-6 items-center justify-center">
            {event.isRecurring ? (
              <Repeat className={`size-3.5 text-tone-amber-dot ${event.isCompleted ? 'opacity-40' : ''}`} />
            ) : (
              <span
                className={`size-2 rounded-full ${CALENDAR_DOT_CLASSES[event.category]} ${
                  event.isCompleted ? 'opacity-35' : ''
                }`}
              />
            )}
          </span>
        )}
      </span>

      <div className="min-w-0 flex-1">
        <button type="button" onClick={open} className="group block w-full rounded-md text-start">
          <span
            className={`block text-sm leading-6 font-medium break-words transition-colors duration-150 ${
              !event.isCompleted
                ? 'text-ink group-hover:text-accent-text'
                : event.isRecurring
                  ? 'text-ink-muted group-hover:text-accent-text'
                  : 'text-ink-muted line-through'
            }`}
          >
            {event.title}
          </span>
        </button>
        {task?.description && <TaskDescription text={task.description} />}
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <StatusPill tone={CALENDAR_CATEGORY_TONES[event.category]} variant="ghost">
            {CALENDAR_CATEGORY_LABELS[event.category]}
          </StatusPill>
          {!task && (
            <span className={event.isCompleted ? 'opacity-50' : ''}>
              <StatusPill tone={event.statusTone}>{event.statusLabel}</StatusPill>
            </span>
          )}
          {isOverdue && (
            <StatusPill tone="rose" isPulsing>
              معوقه
            </StatusPill>
          )}
          {isWholeTeam(event) && <StatusPill tone="slate">همه تیم</StatusPill>}
        </span>
      </div>

      <span className="flex shrink-0 items-center gap-2 self-center">
        <AssigneeEmblems event={event} />
        {/* Fixed trailing action slot keeps every member medallion aligned on one laser-straight vertical line */}
        <span className="flex w-[74px] shrink-0 items-center justify-end gap-0.5">
          {task ? (
            canChangeTask && (
              <>
                <button
                  type="button"
                  onClick={() => onEditTask(task)}
                  aria-label={`ویرایش ${task.title}`}
                  className={`${ICON_BUTTON} quiet-action`}
                >
                  <Pencil aria-hidden className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteTask(task)}
                  aria-label={`انتقال ${task.title} به سطل زباله`}
                  className={`${ICON_BUTTON} quiet-action hover:bg-tone-crimson-bg hover:text-tone-crimson-text`}
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </>
            )
          ) : (
            <ChevronLeft aria-hidden className="size-4 text-ink-muted" />
          )}
        </span>
      </span>
    </li>
  )
}

const COMPACT_TONES: Record<CalendarEvent['category'], { chip: string; stripe: string }> = {
  content: { chip: 'bg-tone-cobalt-bg text-tone-cobalt-text', stripe: 'bg-accent' },
  sales: { chip: 'bg-tone-emerald-bg text-tone-emerald-text', stripe: 'bg-tone-emerald-dot' },
  website: { chip: 'bg-tone-sky-bg text-tone-sky-text', stripe: 'bg-tone-sky-dot' },
  general: { chip: 'bg-tone-amber-bg text-tone-amber-text', stripe: 'bg-tone-amber-dot' },
}

function completedChipClass(event: CalendarEvent): string {
  return event.isRecurring
    ? 'bg-subtle text-ink-muted'
    : 'bg-subtle text-ink-muted line-through'
}

export function CalendarEventChip({ event, today }: { event: CalendarEvent; today: ISODate }) {
  const isOverdue = isCalendarEventOverdue(event, today)
  const stripe = event.isCompleted ? 'bg-edge-strong' : COMPACT_TONES[event.category].stripe
  const compactTitle = event.title.replace(/^انتشار:\s*/, '')
  return (
    <span
      className={`relative flex min-w-0 items-center gap-1 overflow-hidden rounded-md py-0.5 ps-2 pe-1.5 text-[11px] leading-4 ${
        event.isCompleted ? completedChipClass(event) : COMPACT_TONES[event.category].chip
      }`}
    >
      <span aria-hidden className={`absolute inset-y-0.5 start-0 w-[2px] rounded-full ${stripe}`} />
      {isOverdue && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-tone-crimson-dot" />}
      <span className="truncate">{compactTitle}</span>
      {isOverdue && <span className="sr-only">(معوقه)</span>}
    </span>
  )
}
