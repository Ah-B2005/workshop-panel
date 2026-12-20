import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { useOverlay } from '../hooks/useOverlay'
import { useToday } from '../hooks/useToday'
import type { ISODate } from '../types'
import { toPersianDigits } from '../utils/format'
import {
  addDaysISO,
  addJalaliMonths,
  buildJalaliMonthGrid,
  formatJalali,
  formatJalaliMonth,
  isISODate,
  isoToJalali,
  jalaliMonthLength,
  jalaliToISO,
  PERSIAN_MONTHS,
  PERSIAN_WEEKDAYS,
  PERSIAN_WEEKDAYS_SHORT,
  persianWeekdayIndex,
  type JalaliMonth,
} from '../utils/jalali'

interface JalaliDatePickerProps {
  label: string
  /** ISO `YYYY-MM-DD`, or `null` when empty. */
  value: ISODate | null
  onChange: (value: ISODate | null) => void
  /** Earliest and latest selectable days, inclusive. */
  min?: ISODate
  max?: ISODate
  placeholder?: string
  /** Offers a button that empties the field. */
  isClearable?: boolean
  /** Keeps the label for screen readers only. */
  isLabelHidden?: boolean
  disabled?: boolean
  error?: string
}

/** Shamsi date field. Shows Jalali, and accepts and returns ISO `YYYY-MM-DD` strings. */
export function JalaliDatePicker({
  label,
  value,
  onChange,
  min,
  max,
  placeholder = 'انتخاب تاریخ',
  isClearable = false,
  isLabelHidden = false,
  disabled = false,
  error,
}: JalaliDatePickerProps) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const selected = value && isISODate(value) ? value : null

  const select = (next: ISODate | null) => {
    setIsOpen(false)
    if (next !== value) onChange(next)
  }

  return (
    <div>
      <span
        id={`${id}-label`}
        className={isLabelHidden ? 'sr-only' : 'mb-1.5 block text-sm font-medium text-slate-700'}
      >
        {label}
      </span>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={error ? `${id}-error` : undefined}
        onClick={() => setIsOpen((current) => !current)}
        className={`flex min-h-11 w-full items-center gap-2 rounded-lg border bg-white px-3 text-start text-sm transition-[border-color,box-shadow] outline-none hover:border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/25 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 ${
          error ? 'border-rose-400' : 'border-slate-200'
        }`}
      >
        <Calendar aria-hidden className="size-4 shrink-0 text-slate-400" />
        <span
          id={`${id}-value`}
          className={`flex-1 truncate ${selected ? 'text-slate-900' : 'text-slate-400'}`}
        >
          {selected ? formatJalali(selected, 'full') : placeholder}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-slate-400" />
      </button>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-rose-700">
          {error}
        </p>
      )}
      {isOpen && (
        <CalendarPanel
          label={label}
          triggerRef={triggerRef}
          selected={selected}
          min={min}
          max={max}
          isClearable={isClearable}
          onSelect={select}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Calendar panel: a popover on larger screens, a bottom sheet on phones
// ---------------------------------------------------------------------------

/** Matches Tailwind's `sm` breakpoint, where the sheet becomes a popover. */
const POPOVER_MIN_WIDTH = 640
const VIEWPORT_MARGIN = 8
const TRIGGER_GAP = 6

const ICON_BUTTON =
  'flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 sm:size-9'
const FOOTER_BUTTON =
  'min-h-11 rounded-lg px-3 text-sm font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent sm:min-h-9'

interface CalendarPanelProps {
  label: string
  triggerRef: RefObject<HTMLButtonElement | null>
  selected: ISODate | null
  min?: ISODate
  max?: ISODate
  isClearable: boolean
  onSelect: (value: ISODate | null) => void
  onClose: () => void
}

function getPopoverStyle(trigger: HTMLElement, panel: HTMLElement): CSSProperties {
  const viewportWidth = document.documentElement.clientWidth
  if (viewportWidth < POPOVER_MIN_WIDTH) return {}

  const rect = trigger.getBoundingClientRect()
  const spaceBelow = window.innerHeight - rect.bottom
  const neededSpace = panel.offsetHeight + TRIGGER_GAP + VIEWPORT_MARGIN
  const opensUpward = spaceBelow < neededSpace && rect.top > spaceBelow
  const top = opensUpward
    ? rect.top - TRIGGER_GAP - panel.offsetHeight
    : rect.bottom + TRIGGER_GAP

  // The page is RTL, so the inline start is measured from the viewport's right edge.
  const inlineStart = Math.min(
    viewportWidth - rect.right,
    viewportWidth - panel.offsetWidth - VIEWPORT_MARGIN,
  )
  return {
    top: Math.max(VIEWPORT_MARGIN, top),
    insetInlineStart: Math.max(VIEWPORT_MARGIN, inlineStart),
  }
}

function toJalaliOrThrow(iso: ISODate) {
  const jalali = isoToJalali(iso)
  if (!jalali) throw new RangeError(`Invalid ISO date: ${iso}`)
  return jalali
}

/** Same day number in another month, or that month's last day when it is shorter. */
function moveToMonth(iso: ISODate, { jy, jm }: JalaliMonth): ISODate {
  const { jd } = toJalaliOrThrow(iso)
  return jalaliToISO(jy, jm, Math.min(jd, jalaliMonthLength(jy, jm))) ?? iso
}

function CalendarPanel({
  label,
  triggerRef,
  selected,
  min,
  max,
  isClearable,
  onSelect,
  onClose,
}: CalendarPanelProps) {
  const today = useToday()
  const panelRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const shouldFocusDay = useRef(false)
  const [style, setStyle] = useState<CSSProperties>({})
  const [view, setView] = useState<'days' | 'months'>('days')

  const isSelectable = (iso: ISODate) => (!min || iso >= min) && (!max || iso <= max)

  // The day that keyboard focus sits on. The visible month always follows it.
  const [activeDay, setActiveDay] = useState<ISODate>(() => {
    if (selected) return selected
    if (min && today < min) return min
    if (max && today > max) return max
    return today
  })
  const { jy, jm } = toJalaliOrThrow(activeDay)

  useOverlay(panelRef, { onClose })

  const closeFromOutside = useEffectEvent((event: PointerEvent) => {
    const target = event.target
    if (!(target instanceof Node)) return
    // The backdrop closes on click instead, so a tap never reaches the page underneath.
    const ownElements = [panelRef.current, triggerRef.current, backdropRef.current]
    if (!ownElements.some((element) => element?.contains(target))) onClose()
  })

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => closeFromOutside(event)
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [])

  // Runs again when the number of weeks or the view changes the panel's height.
  useLayoutEffect(() => {
    const updatePosition = () => {
      if (triggerRef.current && panelRef.current) {
        setStyle(getPopoverStyle(triggerRef.current, panelRef.current))
      }
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [triggerRef, jy, jm, view])

  useEffect(() => {
    if (!shouldFocusDay.current) return
    shouldFocusDay.current = false
    panelRef.current?.querySelector<HTMLElement>(`[data-day="${activeDay}"]`)?.focus()
  }, [activeDay, view])

  const focusDay = (iso: ISODate) => {
    shouldFocusDay.current = true
    setActiveDay(iso)
  }

  const handleGridKeyDown = (event: KeyboardEvent) => {
    const weekday = persianWeekdayIndex(activeDay)
    // Days run from right to left, so the left arrow moves forward in time.
    const targets: Record<string, () => ISODate> = {
      ArrowLeft: () => addDaysISO(activeDay, 1),
      ArrowRight: () => addDaysISO(activeDay, -1),
      ArrowDown: () => addDaysISO(activeDay, 7),
      ArrowUp: () => addDaysISO(activeDay, -7),
      Home: () => addDaysISO(activeDay, -weekday),
      End: () => addDaysISO(activeDay, 6 - weekday),
      PageDown: () => moveToMonth(activeDay, addJalaliMonths({ jy, jm }, 1)),
      PageUp: () => moveToMonth(activeDay, addJalaliMonths({ jy, jm }, -1)),
    }
    const getTarget = targets[event.key]
    if (!getTarget) return
    event.preventDefault()
    focusDay(getTarget())
  }

  const step = view === 'days' ? 1 : 12
  const stepLabel = view === 'days' ? 'ماه' : 'سال'
  const shiftVisibleMonth = (delta: number) =>
    setActiveDay(moveToMonth(activeDay, addJalaliMonths({ jy, jm }, delta)))

  const chooseMonth = (month: number) => {
    shouldFocusDay.current = true
    setActiveDay(moveToMonth(activeDay, { jy, jm: month }))
    setView('days')
  }

  return createPortal(
    <>
      {/*
        On every screen size: dimmed under the phone sheet, clear beside the desktop popover. It takes the click
        that closes the picker, and stops it there: React passes portal events up to the parent Modal or SlideOver,
        whose own backdrop would otherwise close it too.
      */}
      <div
        ref={backdropRef}
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
        className="fixed inset-0 z-[54] bg-slate-900/30 sm:bg-transparent"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`تقویم شمسی: ${label}`}
        style={style}
        onClick={(event) => event.stopPropagation()}
        className="fixed inset-x-0 bottom-0 z-[55] rounded-t-2xl border border-slate-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-lg motion-safe:animate-sheet-in sm:inset-x-auto sm:bottom-auto sm:w-76 sm:rounded-xl sm:pb-3 sm:motion-safe:animate-pop-in"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label={`${stepLabel} قبل`}
            onClick={() => shiftVisibleMonth(-step)}
            className={ICON_BUTTON}
          >
            <ChevronRight aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            aria-label={view === 'days' ? 'انتخاب ماه و سال' : 'بازگشت به روزها'}
            onClick={() => setView(view === 'days' ? 'months' : 'days')}
            className="flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate-900 hover:bg-slate-100 sm:min-h-9"
          >
            <span aria-live="polite">
              {view === 'days' ? formatJalaliMonth({ jy, jm }) : toPersianDigits(jy)}
            </span>
            <ChevronDown
              aria-hidden
              className={`size-3.5 text-slate-400 ${view === 'months' ? 'rotate-180' : ''}`}
            />
          </button>
          <button
            type="button"
            aria-label={`${stepLabel} بعد`}
            onClick={() => shiftVisibleMonth(step)}
            className={ICON_BUTTON}
          >
            <ChevronLeft aria-hidden className="size-4" />
          </button>
        </div>

        {view === 'days' ? (
          <table role="grid" onKeyDown={handleGridKeyDown} className="mt-2 w-full table-fixed">
            <thead>
              <tr>
                {PERSIAN_WEEKDAYS_SHORT.map((shortName, index) => (
                  <th
                    key={shortName}
                    scope="col"
                    abbr={PERSIAN_WEEKDAYS[index]}
                    className="h-8 text-center text-xs font-medium text-slate-400"
                  >
                    {shortName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {buildJalaliMonthGrid({ jy, jm }).map((week, weekIndex) => (
                <tr key={weekIndex}>
                  {week.map((day, weekday) =>
                    day ? (
                      <td
                        key={day.iso}
                        role="gridcell"
                        aria-selected={day.iso === selected}
                        className="p-0.5"
                      >
                        <button
                          type="button"
                          data-day={day.iso}
                          data-autofocus={day.iso === activeDay ? '' : undefined}
                          tabIndex={day.iso === activeDay ? 0 : -1}
                          aria-label={formatJalali(day.iso, 'full')}
                          aria-current={day.iso === today ? 'date' : undefined}
                          aria-disabled={!isSelectable(day.iso)}
                          onClick={() => isSelectable(day.iso) && onSelect(day.iso)}
                          className={`flex h-10 w-full items-center justify-center rounded-lg text-sm tabular-nums sm:h-9 ${getDayStyle(
                            {
                              isSelected: day.iso === selected,
                              isToday: day.iso === today,
                              isDisabled: !isSelectable(day.iso),
                              isFriday: weekday === 6,
                            },
                          )}`}
                        >
                          {toPersianDigits(day.jd)}
                        </button>
                      </td>
                    ) : (
                      <td key={`empty-${weekday}`} role="gridcell" aria-hidden />
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {PERSIAN_MONTHS.map((monthName, index) => (
              <button
                key={monthName}
                type="button"
                aria-pressed={index + 1 === jm}
                onClick={() => chooseMonth(index + 1)}
                className={`min-h-12 rounded-lg text-sm ${
                  index + 1 === jm
                    ? 'bg-slate-900 font-semibold text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {monthName}
              </button>
            ))}
          </div>
        )}

        <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
          <button
            type="button"
            disabled={!isSelectable(today)}
            onClick={() => onSelect(today)}
            className={`${FOOTER_BUTTON} text-sky-700`}
          >
            امروز
          </button>
          {isClearable && selected && (
            <button
              type="button"
              onClick={() => onSelect(null)}
              className={`${FOOTER_BUTTON} text-slate-500`}
            >
              پاک کردن
            </button>
          )}
        </div>
      </div>
    </>,
    document.body,
  )
}

interface DayState {
  isSelected: boolean
  isToday: boolean
  isDisabled: boolean
  isFriday: boolean
}

function getDayStyle({ isSelected, isToday, isDisabled, isFriday }: DayState): string {
  if (isSelected) return 'bg-slate-900 font-semibold text-white'
  if (isDisabled) return 'cursor-not-allowed text-slate-300'
  const textColor = isFriday ? 'text-rose-600' : 'text-slate-700'
  const todayRing = isToday ? 'font-semibold ring-1 ring-sky-500 ring-inset' : ''
  return `${textColor} ${todayRing} hover:bg-slate-100`
}
