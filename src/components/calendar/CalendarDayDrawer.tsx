import { CalendarCheck, Plus } from 'lucide-react'
import { useId } from 'react'
import { CALENDAR_CATEGORY_LABELS } from '../../constants/labels'
import type { ISODate, WeeklyTask } from '../../types'
import { toPersianDigits } from '../../utils/format'
import { formatJalali, formatRelativeDay } from '../../utils/jalali'
import { DialogHeader, SlideOver } from '../Dialog'
import { buttonClass, EmptyState } from '../ui'
import {
  CALENDAR_CATEGORIES,
  CALENDAR_DOT_CLASSES,
  isCalendarEventOverdue,
  type CalendarEvent,
} from './calendarEvents'
import { CalendarEventRow } from './CalendarEventRow'

/** Everything on one day, grouped by category, with a shortcut to add a general task for that day. */
export function CalendarDayDrawer({
  date,
  events,
  today,
  onAddTask,
  onEditTask,
  onClose,
}: {
  date: ISODate
  /** Already filtered by the calendar's filters. */
  events: readonly CalendarEvent[]
  today: ISODate
  onAddTask: (date: ISODate) => void
  onEditTask: (task: WeeklyTask) => void
  onClose: () => void
}) {
  const titleId = useId()
  const overdue = events.filter((event) => isCalendarEventOverdue(event, today)).length
  const groups = CALENDAR_CATEGORIES.map((category) => ({
    category,
    events: events.filter((event) => event.category === category),
  })).filter((group) => group.events.length > 0)

  const relative = formatRelativeDay(date, today)
  const subtitle = toPersianDigits(
    `${relative === '—' ? '' : `${relative} · `}${events.length} مورد${overdue ? `، ${overdue} معوقه` : ''}`,
  )

  return (
    <SlideOver labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader titleId={titleId} title={formatJalali(date, 'full')} subtitle={subtitle} onClose={onClose} />

      <div className="flex-1 overflow-y-auto">
        {groups.length > 0 ? (
          groups.map((group) => (
            <section key={group.category} aria-labelledby={`${titleId}-${group.category}`} className="border-b border-slate-100">
              <h3
                id={`${titleId}-${group.category}`}
                className="flex items-center gap-2 bg-slate-50/80 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                <span aria-hidden className={`size-2 rounded-full ${CALENDAR_DOT_CLASSES[group.category]}`} />
                {CALENDAR_CATEGORY_LABELS[group.category]}
                <span className="text-slate-400 tabular-nums">{toPersianDigits(group.events.length)}</span>
              </h3>
              <ul className="divide-y divide-slate-100">
                {group.events.map((event) => (
                  <CalendarEventRow key={event.key} event={event} today={today} onEditTask={onEditTask} />
                ))}
              </ul>
            </section>
          ))
        ) : (
          <EmptyState
            icon={CalendarCheck}
            title="برای این روز کاری ثبت نشده"
            description="با فیلترهای فعلی موردی در این روز نیست."
          />
        )}
      </div>

      <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => onAddTask(date)} className={`${buttonClass('primary')} w-full sm:w-auto`}>
          <Plus aria-hidden className="size-4" />
          کار عمومی برای این روز
        </button>
      </div>
    </SlideOver>
  )
}
