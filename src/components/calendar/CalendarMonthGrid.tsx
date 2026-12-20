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
  /** Desktop: a click on a day opens its drawer. */
  onOpenDay: (date: ISODate) => void
  /** Phones: a tap selects the day for the agenda below the grid. */
  onSelectDay: (date: ISODate) => void
  onAddTask: (date: ISODate) => void
  onEditTask: (task: WeeklyTask) => void
}

function dayLabel(date: ISODate, count: number): string {
  return toPersianDigits(`${formatJalali(date, 'full')}، ${count > 0 ? `${count} مورد` : 'بدون مورد'}`)
}

/** Month view: a full-width 7-column grid on desktop, a compact touch grid with a day agenda on phones. */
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
    <div aria-hidden className="grid grid-cols-7 text-center text-xs font-medium text-slate-500">
      {PERSIAN_WEEKDAYS.map((name, index) => (
        <span key={name} className={`py-2 ${index === FRIDAY ? 'text-slate-400' : ''}`}>
          {isShort ? PERSIAN_WEEKDAYS_SHORT[index] : name}
        </span>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Desktop
// ---------------------------------------------------------------------------

function DesktopGrid({ cells, eventsByDate, today, onOpenDay, onAddTask }: GridProps) {
  return (
    <div className={`${CARD} hidden overflow-hidden md:block`}>
      <div className="border-b border-slate-200 bg-slate-50/80">
        <WeekdayHeader isShort={false} />
      </div>
      <div className="grid grid-cols-7 gap-px bg-slate-200/80">
        {cells.map((cell, index) => {
          if (!cell) return <div key={`empty-${index}`} aria-hidden className="min-h-28 bg-slate-50/70" />
          const events = eventsByDate.get(cell.iso) ?? NO_EVENTS
          const isToday = cell.iso === today
          const hidden = events.length - MAX_CHIPS

          return (
            <div
              key={cell.iso}
              className={`group relative flex min-h-28 flex-col gap-1 p-1.5 ${
                cell.weekday === FRIDAY ? 'bg-slate-50' : 'bg-white'
              } ${isToday ? 'ring-2 ring-indigo-400 ring-inset' : ''}`}
            >
              {/* The whole cell opens the day; its content lets clicks through. */}
              <button
                type="button"
                onClick={() => onOpenDay(cell.iso)}
                aria-label={dayLabel(cell.iso, events.length)}
                className="absolute inset-0 transition-colors outline-none hover:bg-indigo-50/40 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
              />
              <div className="pointer-events-none relative flex min-h-7 items-center gap-1.5">
                <span
                  className={`flex size-6 items-center justify-center rounded-full text-xs tabular-nums ${
                    isToday ? 'bg-indigo-600 font-bold text-white' : 'font-semibold text-slate-700'
                  }`}
                >
                  {toPersianDigits(cell.jd)}
                </span>
                {isToday && (
                  <span className="rounded-full bg-indigo-50 px-1.5 text-[10px] leading-4 font-semibold text-indigo-700">
                    امروز
                  </span>
                )}
              </div>
              <ul className="pointer-events-none relative space-y-0.5">
                {events.slice(0, MAX_CHIPS).map((event) => (
                  <li key={event.key}>
                    <CalendarEventChip event={event} today={today} />
                  </li>
                ))}
              </ul>
              {hidden > 0 && (
                <span className="pointer-events-none relative px-1 text-[11px] font-medium text-indigo-600">
                  {toPersianDigits(`+${hidden} مورد دیگر`)}
                </span>
              )}
              <button
                type="button"
                onClick={() => onAddTask(cell.iso)}
                aria-label={`افزودن کار عمومی برای ${formatJalali(cell.iso, 'long')}`}
                className="absolute end-1 top-1 z-10 flex size-7 items-center justify-center rounded-md bg-white text-slate-500 opacity-0 shadow-xs ring-1 ring-slate-200 transition-opacity group-hover:opacity-100 hover:text-indigo-700 focus-visible:opacity-100"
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

// ---------------------------------------------------------------------------
// Phones
// ---------------------------------------------------------------------------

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
                className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-sm tabular-nums transition-colors ${
                  isSelected
                    ? 'bg-indigo-600 font-bold text-white'
                    : isToday
                      ? 'font-bold text-indigo-700 ring-1 ring-indigo-400 ring-inset'
                      : cell.weekday === FRIDAY
                        ? 'bg-slate-50 text-slate-500'
                        : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {toPersianDigits(cell.jd)}
                <span aria-hidden className="flex h-1.5 items-center gap-0.5">
                  {categories.map((category) => (
                    <span
                      key={category}
                      className={`size-1.5 rounded-full ${CALENDAR_DOT_CLASSES[category]} ${isSelected ? 'ring-1 ring-white' : ''}`}
                    />
                  ))}
                  {hasOverdue && (
                    <span className={`size-1.5 rounded-full bg-rose-500 ${isSelected ? 'ring-1 ring-white' : ''}`} />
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

/** The selected day under the phone grid: every event in full, plus a shortcut to add a task that day. */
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
    <section aria-label={`کارهای ${formatJalali(date, 'full')}`} className={CARD}>
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">{formatJalali(date, 'full')}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {toPersianDigits(`${relative === '—' ? '' : `${relative} · `}${events.length} مورد`)}
          </p>
        </div>
      </header>
      {events.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {events.map((event) => (
            <CalendarEventRow key={event.key} event={event} today={today} onEditTask={onEditTask} />
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 px-4 py-5 text-sm text-slate-500">
          <CalendarCheck aria-hidden className="size-4 text-slate-400" />
          برای این روز کاری ثبت نشده است.
        </p>
      )}
      <div className="border-t border-slate-100 px-4 py-3">
        <button type="button" onClick={() => onAddTask(date)} className={`${buttonClass('secondary')} w-full`}>
          <Plus aria-hidden className="size-4" />
          ثبت کار برای این روز
        </button>
      </div>
    </section>
  )
}
