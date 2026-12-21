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
import { CARD } from '../ui'
import { isCalendarEventOverdue, type CalendarEvent, type DateRange } from './calendarEvents'
import { CalendarEventRow } from './CalendarEventRow'

const NO_EVENTS: readonly CalendarEvent[] = []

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
          const dayEvents = eventsByDate.get(date) ?? NO_EVENTS
          const count = dayEvents.length
          const hasOverdue = dayEvents.some((event) => isCalendarEventOverdue(event, today))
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
              className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-lg border text-xs transition-[background-color,border-color,color,box-shadow] duration-150 ${
                isToday
                  ? 'border-accent-border bg-elevated font-semibold text-ink shadow-card'
                  : isSelected
                    ? 'border-accent-border/70 bg-accent-soft/60 text-accent-text'
                    : 'border-transparent text-ink-secondary hover:bg-hover hover:text-ink'
              }`}
            >
              {isToday && (
                <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-accent" />
              )}
              <span className={isToday ? 'text-accent-text' : 'text-ink-muted'}>
                <span className="sm:hidden">{PERSIAN_WEEKDAYS_SHORT[weekday]}</span>
                <span className="hidden sm:inline">{PERSIAN_WEEKDAYS[weekday]}</span>
              </span>
              <span className="text-sm font-semibold tabular-nums">{toPersianDigits(isoToJalali(date)?.jd ?? '')}</span>
              <span className="flex items-center gap-1">
                <span
                  className={`min-w-5 rounded-full border px-1.5 text-[10px] leading-4 tabular-nums ${
                    count === 0
                      ? 'border-edge/50 bg-transparent text-ink-muted/60'
                      : isToday
                        ? 'border-accent-border bg-accent-soft text-accent-text'
                        : 'border-edge bg-subtle text-ink-secondary'
                  }`}
                >
                  {toPersianDigits(count)}
                </span>
                {hasOverdue && (
                  <span aria-hidden className="size-[5px] shrink-0 rounded-full bg-tone-crimson-dot" />
                )}
              </span>
            </button>
          )
        })}
      </nav>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {days.map((date, index) => {
          const events = eventsByDate.get(date) ?? NO_EVENTS
          const overdue = events.filter((event) => isCalendarEventOverdue(event, today)).length
          const isToday = date === today
          return (
            <section
              key={date}
              id={dayCardId(date)}
              aria-labelledby={`${dayCardId(date)}-title`}
              style={index < 6 ? { animationDelay: `${index * 50}ms` } : undefined}
              className={`studio-card-hover relative flex scroll-mt-20 flex-col overflow-hidden rounded-xl border bg-surface shadow-card motion-safe:animate-card-in ${
                isToday ? 'border-accent-border' : 'border-edge'
              }`}
            >
              {isToday && (
                <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-accent" />
              )}
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-edge px-4 py-3">
                <h2 id={`${dayCardId(date)}-title`} className="flex items-center gap-2 text-sm font-semibold text-ink tabular-nums">
                  {formatJalali(date, 'full')}
                  {isToday && <StatusPill tone="indigo">امروز</StatusPill>}
                </h2>
                <span className="flex items-center gap-1.5 text-xs text-ink-muted tabular-nums">
                  {toPersianDigits(`${events.length} مورد`)}
                  {overdue > 0 && <StatusPill tone="rose">{toPersianDigits(`${overdue} معوقه`)}</StatusPill>}
                </span>
              </header>
              {events.length > 0 ? (
                <ul className="flex-1 divide-y divide-edge-subtle">
                  {events.map((event) => (
                    <CalendarEventRow key={event.key} event={event} today={today} onEditTask={onEditTask} />
                  ))}
                </ul>
              ) : (
                <p className="flex-1 px-4 py-5 text-sm text-ink-muted">کاری برای این روز ثبت نشده است.</p>
              )}
              <div className="border-t border-edge-subtle px-3 py-2">
                <button
                  type="button"
                  onClick={() => onAddTask(date)}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-edge-strong bg-transparent px-3 text-xs font-medium text-ink-muted transition-[background-color,border-color,color] duration-150 hover:border-accent-border hover:bg-accent-soft/45 hover:text-ink sm:min-h-8"
                >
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
