import { Plus } from 'lucide-react'
import { useId } from 'react'
import type { ISODate, WeeklyTask } from '../../types'
import { toPersianDigits } from '../../utils/format'
import {
  eachDayISO,
  formatJalali,
  isoToJalali,
  persianWeekdayIndex,
  PERSIAN_WEEKDAYS,
  PERSIAN_WEEKDAYS_SHORT,
} from '../../utils/jalali'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD } from '../ui'
import { isCalendarEventOverdue, type CalendarEvent, type DateRange } from './calendarEvents'
import { CalendarEventRow } from './CalendarEventRow'

const NO_EVENTS: readonly CalendarEvent[] = []

/** Week view: a 7-day jump strip, then one card per day with every event in full. */
export function CalendarWeekView({
  range,
  eventsByDate,
  today,
  selectedDate,
  onSelectDay,
  onAddTask,
  onEditTask,
}: {
  range: DateRange
  eventsByDate: ReadonlyMap<ISODate, readonly CalendarEvent[]>
  today: ISODate
  selectedDate: ISODate
  onSelectDay: (date: ISODate) => void
  onAddTask: (date: ISODate) => void
  onEditTask: (task: WeeklyTask) => void
}) {
  const idPrefix = useId()
  const days = eachDayISO(range.start, range.end)
  const dayCardId = (date: ISODate) => `${idPrefix}-day-${date}`

  const jumpTo = (date: ISODate) => {
    onSelectDay(date)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(dayCardId(date))?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    })
  }

  return (
    <div className="space-y-4">
      <nav aria-label="روزهای هفته" className={`${CARD} grid grid-cols-7 gap-1 p-1.5`}>
        {days.map((date) => {
          const count = (eventsByDate.get(date) ?? NO_EVENTS).length
          const weekday = persianWeekdayIndex(date)
          const isToday = date === today
          const isSelected = date === selectedDate
          return (
            <button
              key={date}
              type="button"
              aria-current={isToday ? 'date' : undefined}
              aria-label={toPersianDigits(`${formatJalali(date, 'full')}، ${count} مورد`)}
              onClick={() => jumpTo(date)}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg text-xs transition-colors ${
                isToday
                  ? 'bg-indigo-600 text-white'
                  : isSelected
                    ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200 ring-inset'
                    : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className={isToday ? 'text-indigo-100' : 'text-slate-400'}>
                <span className="sm:hidden">{PERSIAN_WEEKDAYS_SHORT[weekday]}</span>
                <span className="hidden sm:inline">{PERSIAN_WEEKDAYS[weekday]}</span>
              </span>
              <span className="text-sm font-bold tabular-nums">{toPersianDigits(isoToJalali(date)?.jd ?? '')}</span>
              <span
                className={`min-w-5 rounded-full px-1 text-[10px] leading-4 tabular-nums ${
                  count === 0
                    ? 'opacity-0'
                    : isToday
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {toPersianDigits(count)}
              </span>
            </button>
          )
        })}
      </nav>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {days.map((date) => {
          const events = eventsByDate.get(date) ?? NO_EVENTS
          const overdue = events.filter((event) => isCalendarEventOverdue(event, today)).length
          const isToday = date === today
          return (
            <section
              key={date}
              id={dayCardId(date)}
              aria-labelledby={`${dayCardId(date)}-title`}
              className={`${CARD} flex scroll-mt-20 flex-col ${isToday ? 'ring-2 ring-indigo-400' : ''}`}
            >
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <h2 id={`${dayCardId(date)}-title`} className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  {formatJalali(date, 'full')}
                  {isToday && <StatusPill tone="indigo">امروز</StatusPill>}
                </h2>
                <span className="flex items-center gap-1.5 text-xs text-slate-500">
                  {toPersianDigits(`${events.length} مورد`)}
                  {overdue > 0 && <StatusPill tone="rose">{toPersianDigits(`${overdue} معوقه`)}</StatusPill>}
                </span>
              </header>
              {events.length > 0 ? (
                <ul className="flex-1 divide-y divide-slate-100">
                  {events.map((event) => (
                    <CalendarEventRow key={event.key} event={event} today={today} onEditTask={onEditTask} />
                  ))}
                </ul>
              ) : (
                <p className="flex-1 px-4 py-5 text-sm text-slate-400">کاری برای این روز ثبت نشده است.</p>
              )}
              <div className="border-t border-slate-100 px-3 py-2">
                <button type="button" onClick={() => onAddTask(date)} className={buttonClass('ghost', 'sm')}>
                  <Plus aria-hidden className="size-3.5" />
                  افزودن کار
                </button>
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
