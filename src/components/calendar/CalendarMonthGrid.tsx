import { CalendarCheck, Plus } from 'lucide-react'
import { useMemo } from 'react'
import type { ISODate, WeeklyTask } from '../../types'
import { toPersianDigits } from '../../utils/format'
import {
  formatJalali,
  formatRelativeDay,
  PERSIAN_WEEKDAYS,
  PERSIAN_WEEKDAYS_SHORT,
  type JalaliMonth,
} from '../../utils/jalali'
import { buttonClass, CARD } from '../ui'
import {
  buildMonthCells,
  CALENDAR_CATEGORIES,
  CALENDAR_DOT_CLASSES,
  isCalendarEventOverdue,
  type CalendarEvent,
} from './calendarEvents'
import { CalendarEventChip, CalendarEventRow } from './CalendarEventRow'

const FRIDAY = 6
const MAX_CHIPS = 3
const NO_EVENTS: readonly CalendarEvent[] = []

interface MonthGridProps {
  month: JalaliMonth
  eventsByDate: ReadonlyMap<ISODate, readonly CalendarEvent[]>
  today: ISODate
  selectedDate: ISODate
  onOpenDay: (date: ISODate) => void
  onSelectDay: (date: ISODate) => void
  onAddTask: (date: ISODate) => void
  onEditTask: (task: WeeklyTask) => void
}

function dayLabel(date: ISODate, count: number): string {
  return toPersianDigits(`${formatJalali(date, 'full')}، ${count > 0 ? `${count} مورد` : 'بدون مورد'}`)
}

export function CalendarMonthGrid(props: MonthGridProps) {
  const cells = useMemo(() => buildMonthCells(props.month), [props.month])
  return (
    <>
      <DesktopGrid {...props} cells={cells} />
      <MobileGrid {...props} cells={cells} />
    </>
  )
}

type GridProps = MonthGridProps & { cells: ReturnType<typeof buildMonthCells> }

function WeekdayHeader({ isShort }: { isShort: boolean }) {
  return (
    <div aria-hidden className="grid grid-cols-7 text-center text-xs font-medium text-ink-muted">
      {PERSIAN_WEEKDAYS.map((name, index) => (
        <span key={name} className={`py-2.5 ${index === FRIDAY ? 'opacity-75' : ''}`}>
          {isShort ? PERSIAN_WEEKDAYS_SHORT[index] : name}
        </span>
      ))}
    </div>
  )
}

function DesktopGrid({ cells, eventsByDate, today, onOpenDay, onAddTask }: GridProps) {
  return (
    <div className={`${CARD} hidden overflow-hidden md:block`}>
      <div className="border-b border-edge bg-subtle">
        <WeekdayHeader isShort={false} />
      </div>
      <div className="grid grid-cols-7 gap-px bg-edge">
        {cells.map((cell, index) => {
          if (!cell) return <div key={`empty-${index}`} aria-hidden className="min-h-28 bg-subtle/60" />
          const events = eventsByDate.get(cell.iso) ?? NO_EVENTS
          const isToday = cell.iso === today
          const hidden = events.length - MAX_CHIPS

          return (
            <div
              key={cell.iso}
              className={`group relative flex min-h-28 flex-col gap-1 p-1.5 ${
                isToday
                  ? 'bg-elevated'
                  : cell.weekday === FRIDAY
                    ? 'bg-rail dark:bg-canvas/70'
                    : 'bg-surface'
              }`}
            >
              {isToday && (
                <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-accent" />
              )}
              <button
                type="button"
                onClick={() => onOpenDay(cell.iso)}
                aria-label={dayLabel(cell.iso, events.length)}
                className="absolute inset-0 transition-[background-color] duration-150 outline-none hover:bg-accent-soft/60 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
              />
              <div className="pointer-events-none relative flex min-h-7 items-center gap-1.5">
                <span
                  className={`flex size-6 items-center justify-center rounded-full text-xs tabular-nums ${
                    isToday ? 'bg-accent font-semibold text-accent-ink' : 'font-semibold text-ink-secondary'
                  }`}
                >
                  {toPersianDigits(cell.jd)}
                </span>
                {isToday && (
                  <span className="rounded-full border border-accent-border bg-accent-soft px-1.5 text-[10px] leading-4 font-semibold text-accent-text">
                    امروز
                  </span>
                )}
              </div>
              <ul className="pointer-events-none relative space-y-1">
                {events.slice(0, MAX_CHIPS).map((event) => (
                  <li key={event.key}>
                    <CalendarEventChip event={event} today={today} />
                  </li>
                ))}
              </ul>
              {hidden > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenDay(cell.iso)}
                  className="relative z-[1] mt-0.5 inline-flex w-fit items-center rounded-full border border-edge bg-subtle px-2 py-0.5 text-[10px] font-medium text-accent-text tabular-nums transition-colors hover:border-accent-border hover:bg-accent-soft"
                >
                  {toPersianDigits(`+${hidden} مورد دیگر`)}
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddTask(cell.iso)}
                aria-label={`افزودن کار عمومی برای ${formatJalali(cell.iso, 'long')}`}
                className="absolute end-1 top-1 z-10 flex size-7 items-center justify-center rounded-md border border-edge bg-elevated text-ink-muted opacity-0 shadow-card transition-[opacity,color] duration-150 group-hover:opacity-100 hover:text-accent-text focus-visible:opacity-100"
              >
                <Plus aria-hidden className="size-4" />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MobileGrid({
  cells,
  eventsByDate,
  today,
  selectedDate,
  onSelectDay,
  onAddTask,
  onEditTask,
}: GridProps) {
  const selectedEvents = eventsByDate.get(selectedDate) ?? NO_EVENTS

  return (
    <div className="space-y-3 md:hidden">
      <div className={`${CARD} p-2`}>
        <WeekdayHeader isShort />
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell, index) => {
            if (!cell) return <span key={`empty-${index}`} aria-hidden />
            const events = eventsByDate.get(cell.iso) ?? NO_EVENTS
            const isSelected = cell.iso === selectedDate
            const isToday = cell.iso === today
            const categories = CALENDAR_CATEGORIES.filter((category) =>
              events.some((event) => event.category === category),
            )
            const hasOverdue = events.some((event) => isCalendarEventOverdue(event, today))

            return (
              <button
                key={cell.iso}
                type="button"
                aria-pressed={isSelected}
                aria-label={dayLabel(cell.iso, events.length)}
                onClick={() => onSelectDay(cell.iso)}
                className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-sm tabular-nums transition-[background-color,color] duration-150 ${
                  isSelected
                    ? 'bg-accent font-semibold text-accent-ink'
                    : isToday
                      ? 'font-semibold text-accent-text ring-1 ring-accent ring-inset'
                      : cell.weekday === FRIDAY
                        ? 'bg-subtle text-ink-muted'
                        : 'text-ink-secondary hover:bg-hover hover:text-ink'
                }`}
              >
                {toPersianDigits(cell.jd)}
                <span aria-hidden className="flex h-1.5 items-center gap-0.5">
                  {categories.map((category) => (
                    <span
                      key={category}
                      className={`size-1.5 rounded-full ${CALENDAR_DOT_CLASSES[category]} ${isSelected ? 'ring-1 ring-accent-ink/70' : ''}`}
                    />
                  ))}
                  {hasOverdue && (
                    <span className={`size-1.5 rounded-full bg-tone-crimson-dot ${isSelected ? 'ring-1 ring-accent-ink/70' : ''}`} />
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <DayAgendaCard
        date={selectedDate}
        events={selectedEvents}
        today={today}
        onAddTask={onAddTask}
        onEditTask={onEditTask}
      />
    </div>
  )
}

function DayAgendaCard({
  date,
  events,
  today,
  onAddTask,
  onEditTask,
}: {
  date: ISODate
  events: readonly CalendarEvent[]
  today: ISODate
  onAddTask: (date: ISODate) => void
  onEditTask: (task: WeeklyTask) => void
}) {
  const relative = formatRelativeDay(date, today)
  return (
    <section aria-label={`کارهای ${formatJalali(date, 'full')}`} className={`${CARD} overflow-hidden`}>
      <header className="flex items-center justify-between gap-2 border-b border-edge px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink tabular-nums">{formatJalali(date, 'full')}</h2>
          <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
            {toPersianDigits(`${relative === '—' ? '' : `${relative} · `}${events.length} مورد`)}
          </p>
        </div>
      </header>
      {events.length > 0 ? (
        <ul className="divide-y divide-edge-subtle">
          {events.map((event) => (
            <CalendarEventRow key={event.key} event={event} today={today} onEditTask={onEditTask} />
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 px-4 py-5 text-sm text-ink-muted">
          <CalendarCheck aria-hidden className="size-4 text-ink-muted" />
          برای این روز کاری ثبت نشده است.
        </p>
      )}
      <div className="border-t border-edge-subtle px-4 py-3">
        <button type="button" onClick={() => onAddTask(date)} className={`${buttonClass('secondary')} w-full`}>
          <Plus aria-hidden className="size-4" />
          ثبت کار برای این روز
        </button>
      </div>
    </section>
  )
}
