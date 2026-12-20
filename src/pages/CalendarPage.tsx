import { Archive, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import {
  buildCalendarEvents,
  CALENDAR_CATEGORIES,
  CALENDAR_DOT_CLASSES,
  defaultCalendarFiltersFor,
  filterCalendarEvents,
  formatWeekTitle,
  groupEventsByDate,
  monthRange,
  weekRange,
  type CalendarFilters,
} from '../components/calendar/calendarEvents'
import { CalendarDayDrawer } from '../components/calendar/CalendarDayDrawer'
import { CalendarMonthGrid } from '../components/calendar/CalendarMonthGrid'
import { CalendarWeekView } from '../components/calendar/CalendarWeekView'
import { GeneralTaskModal, type GeneralTaskModalState } from '../components/calendar/GeneralTaskModal'
import { buttonClass, CARD, SegmentedControl } from '../components/ui'
import { UserAvatar } from '../components/UserAvatar'
import { TrashList, TrashToggle } from '../components/website/WebsiteParts'
import { CALENDAR_CATEGORY_LABELS, GLOSSARY, WEBSITE_TAB_LABELS } from '../constants/labels'
import { CALENDAR_HASH, isCalendarWeekHash } from '../constants/navigation'
import { TEAM } from '../constants/team'
import { useApp, useCurrentUser } from '../context/useApp'
import { usePermissions } from '../hooks/usePermissions'
import { useToast } from '../hooks/useToast'
import { useToday } from '../hooks/useToday'
import type { ISODate, UserId, WeeklyTask } from '../types'
import { isActive } from '../utils/entities'
import { toPersianDigits } from '../utils/format'
import {
  addDaysISO,
  addJalaliMonths,
  formatJalaliMonth,
  isInJalaliMonth,
  isInSamePersianWeek,
  jalaliMonthOf,
  jalaliMonthStartISO,
  startOfPersianWeekISO,
  type JalaliMonth,
} from '../utils/jalali'

type CalendarViewMode = 'month' | 'week'

const VIEW_OPTIONS = [
  { value: 'month', label: 'نمای ماهانه', icon: CalendarDays },
  { value: 'week', label: 'نمای هفتگی', icon: CalendarRange },
] as const

const SCROLL_STRIP =
  'flex gap-1.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'

function monthOf(day: ISODate): JalaliMonth {
  const month = jalaliMonthOf(day)
  if (!month) throw new RangeError(`Invalid ISO date: ${day}`)
  return month
}

/** تقویم ددلاین‌ها: every dated item of every module on one Shamsi calendar, by month or by week. */
export function CalendarPage() {
  const { data, restore } = useApp()
  const currentUser = useCurrentUser()
  const { canMutate, ensureCanMutate, hasSalesAccess, canAccessSite } = usePermissions()
  const toast = useToast()
  const today = useToday()
  const [isTrashOpen, setIsTrashOpen] = useState(false)
  // `مشاهده کل هفته در تقویم` (dashboard) opens `#/calendar?view=week`: read once, on arrival.
  const [view, setView] = useState<CalendarViewMode>(() =>
    isCalendarWeekHash(window.location.hash) ? 'week' : 'month',
  )
  const [month, setMonth] = useState<JalaliMonth>(() => monthOf(today))
  const [weekStart, setWeekStart] = useState<ISODate>(() => startOfPersianWeekISO(today))
  const [selectedDate, setSelectedDate] = useState<ISODate>(today)
  // Filters picked by hand belong to the member who picked them. Another member signing in (here or in
  // another tab) starts again from their own default, with no effect needed: the override simply no longer
  // matches.
  const [filterOverride, setFilterOverride] = useState<{ userId: UserId; filters: CalendarFilters } | null>(null)
  const [drawerDate, setDrawerDate] = useState<ISODate | null>(null)
  const [taskModal, setTaskModal] = useState<GeneralTaskModalState | null>(null)

  const filters =
    filterOverride?.userId === currentUser.id ? filterOverride.filters : defaultCalendarFiltersFor(currentUser)
  const range = useMemo(() => (view === 'month' ? monthRange(month) : weekRange(weekStart)), [view, month, weekStart])
  // Lead follow-ups and reorders belong to the sales desk: a member without full sales access sees none. The
  // tickets of پشتیبانی سایت exist only for the members who see that module.
  const events = useMemo(
    () => buildCalendarEvents(data, range, { includeSales: hasSalesAccess, includeSite: canAccessSite, today }),
    [data, range, hasSalesAccess, canAccessSite, today],
  )
  // A category pill only for what the member has: no `فروش` without full sales access, no `سایت` without
  // پشتیبانی سایت. A category left over in the filter falls back to `همه` while rendering.
  const categories = CALENDAR_CATEGORIES.filter(
    (category) => (category !== 'sales' || hasSalesAccess) && (category !== 'website' || canAccessSite),
  )
  // The archive toggle exists only while tickets of `آرشیو سایت` fall in the period on screen.
  const hasArchivedSite = events.some((event) => event.isArchived)
  const activeFilters: CalendarFilters = {
    ...filters,
    category: filters.category === 'all' || categories.includes(filters.category) ? filters.category : 'all',
    showArchivedWebsite: hasArchivedSite && filters.showArchivedWebsite,
  }
  const visible = filterCalendarEvents(events, activeFilters, today)
  const eventsByDate = groupEventsByDate(visible)
  const overdueCount = filterCalendarEvents(events, { ...activeFilters, isOverdueOnly: true }, today).length

  const setFilter = <K extends keyof CalendarFilters>(key: K, value: CalendarFilters[K]) =>
    setFilterOverride({ userId: currentUser.id, filters: { ...filters, [key]: value } })

  const showMonth = (next: JalaliMonth) => {
    setMonth(next)
    setSelectedDate(isInJalaliMonth(today, next) ? today : jalaliMonthStartISO(next))
  }
  const showWeek = (start: ISODate) => {
    setWeekStart(start)
    setSelectedDate(isInSamePersianWeek(today, start) ? today : start)
  }
  const step = (delta: 1 | -1) => {
    if (view === 'month') showMonth(addJalaliMonths(month, delta))
    else showWeek(addDaysISO(weekStart, 7 * delta))
  }
  const goToday = () => {
    setMonth(monthOf(today))
    setWeekStart(startOfPersianWeekISO(today))
    setSelectedDate(today)
  }

  /** The other view opens on the selected day, or today when it is in the period on screen. */
  const changeView = (next: CalendarViewMode) => {
    if (next === view) return
    if (next === 'week') {
      const anchor = isInJalaliMonth(selectedDate, month)
        ? selectedDate
        : isInJalaliMonth(today, month)
          ? today
          : jalaliMonthStartISO(month)
      setWeekStart(startOfPersianWeekISO(anchor))
      setSelectedDate(anchor)
    } else {
      const anchor = isInSamePersianWeek(selectedDate, weekStart)
        ? selectedDate
        : isInSamePersianWeek(today, weekStart)
          ? today
          : weekStart
      setMonth(monthOf(anchor))
      setSelectedDate(anchor)
    }
    setView(next)
    // The view picked here wins over the link that opened the page; a reload keeps the plain address.
    if (isCalendarWeekHash(window.location.hash)) window.history.replaceState(null, '', CALENDAR_HASH)
  }

  const openDay = (date: ISODate) => {
    setSelectedDate(date)
    setDrawerDate(date)
  }
  const addTask = (date: ISODate) => setTaskModal({ task: null, date })
  const editTask = (task: WeeklyTask) => setTaskModal({ task })

  // General tasks are the only records created and deleted here, so their trash lives here too. A task tagged
  // `سایت` stays out of it for a member who does not see پشتیبانی سایت, as it stays off the calendar.
  const deletedTasks = data.tasks
    .filter((task) => !isActive(task) && (task.area !== 'website' || canAccessSite))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
  const restoreTask = async (task: WeeklyTask) => {
    if (!ensureCanMutate(task.assigneeId)) return
    try {
      await restore('tasks', task.id)
      toast.success(`«${task.title}» بازیابی شد.`)
    } catch {
      toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
    }
  }

  const isMonth = view === 'month'
  const unit = isMonth ? 'ماه' : 'هفته'
  const title = isMonth ? formatJalaliMonth(month) : formatWeekTitle(range)
  const hasNarrowingFilter =
    activeFilters.category !== 'all' || activeFilters.assigneeId !== 'all' || activeFilters.isOverdueOnly

  return (
    <div className="space-y-4">
      <section aria-label="کنترل‌های تقویم" className={`${CARD} divide-y divide-slate-100`}>
        {/* Row 1: period navigation, view and the new-task button. */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => step(-1)} className={buttonClass('secondary', 'sm')}>
              <ChevronRight aria-hidden className="size-4" />
              <span className="sr-only sm:not-sr-only">{`${unit} قبل`}</span>
            </button>
            <h2 aria-live="polite" className="min-w-0 px-1.5 text-base font-bold text-slate-900 sm:text-lg">
              {title}
            </h2>
            <button type="button" onClick={() => step(1)} className={buttonClass('secondary', 'sm')}>
              <span className="sr-only sm:not-sr-only">{`${unit} بعد`}</span>
              <ChevronLeft aria-hidden className="size-4" />
            </button>
            <button type="button" onClick={goToday} className={`${buttonClass('ghost', 'sm')} ms-1`}>
              امروز
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl label="نمای تقویم" options={VIEW_OPTIONS} value={view} onChange={changeView} />
            <TrashToggle
              count={deletedTasks.length}
              isOpen={isTrashOpen}
              onToggle={() => setIsTrashOpen((current) => !current)}
            />
            <button type="button" onClick={() => addTask(selectedDate)} className={buttonClass('primary')}>
              <Plus aria-hidden className="size-4" />
              کار عمومی جدید
            </button>
          </div>
        </div>

        {/* Row 2: what to show. */}
        <div className="flex flex-col gap-2.5 p-3 xl:flex-row xl:items-center xl:justify-between">
          <div role="group" aria-label="دسته‌بندی" className={`-mx-3 px-3 xl:mx-0 xl:px-0 ${SCROLL_STRIP}`}>
            <FilterPill isSelected={activeFilters.category === 'all'} onClick={() => setFilter('category', 'all')}>
              همه
            </FilterPill>
            {categories.map((category) => (
              <FilterPill
                key={category}
                isSelected={activeFilters.category === category}
                onClick={() => setFilter('category', category)}
                dotClass={CALENDAR_DOT_CLASSES[category]}
              >
                {CALENDAR_CATEGORY_LABELS[category]}
              </FilterPill>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="مسئول" className={`max-w-full ${SCROLL_STRIP}`}>
              <FilterPill
                isSelected={activeFilters.assigneeId === 'all'}
                onClick={() => setFilter('assigneeId', 'all')}
              >
                همه تیم
              </FilterPill>
              {TEAM.map((user) => {
                const isSelected = activeFilters.assigneeId === user.id
                return (
                  <FilterPill
                    key={user.id}
                    isSelected={isSelected}
                    onClick={() => setFilter('assigneeId', user.id)}
                    hasEmblem
                  >
                    <UserAvatar user={user} size="sm" tone={isSelected ? 'inverted' : 'default'} isDecorative />
                    {user.name}
                  </FilterPill>
                )
              })}
            </div>
            <FilterPill
              isSelected={activeFilters.isOverdueOnly}
              onClick={() => setFilter('isOverdueOnly', !activeFilters.isOverdueOnly)}
            >
              فقط معوقه‌ها
              {overdueCount > 0 && (
                <span className="rounded-full bg-rose-600 px-1.5 text-[10px] leading-4 font-semibold text-white tabular-nums">
                  {toPersianDigits(overdueCount)}
                </span>
              )}
            </FilterPill>
            {hasArchivedSite && (
              <button
                type="button"
                aria-pressed={activeFilters.showArchivedWebsite}
                onClick={() => setFilter('showArchivedWebsite', !activeFilters.showArchivedWebsite)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs transition-colors sm:min-h-9 ${
                  activeFilters.showArchivedWebsite
                    ? 'bg-slate-700 font-medium text-white'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                }`}
              >
                <Archive aria-hidden className="size-3.5" />
                {`نمایش ${WEBSITE_TAB_LABELS.archive}`}
              </button>
            )}
          </div>
        </div>
      </section>

      {isTrashOpen && (
        <section aria-label={`${GLOSSARY.trash}: کارهای عمومی`} className="space-y-2">
          <p className="text-sm text-slate-600">کارهای عمومی حذف‌شده؛ با بازیابی، دوباره در تقویم و داشبورد دیده می‌شوند.</p>
          <TrashList
            items={deletedTasks}
            isReadOnly={false}
            canRestore={(task) => canMutate(task.assigneeId)}
            onRestore={restoreTask}
          />
        </section>
      )}

      {!isTrashOpen && visible.length === 0 && (
        <p role="status" className="rounded-lg bg-white px-4 py-3 text-sm text-slate-500 ring-1 ring-slate-200">
          {activeFilters.isOverdueOnly
            ? `در این ${unit} کار معوقه‌ای نیست.`
            : hasNarrowingFilter
              ? `با فیلترهای فعلی موردی در این ${unit} نیست.`
              : `در این ${unit} موردی ثبت نشده است.`}
        </p>
      )}

      {isTrashOpen ? null : isMonth ? (
        <CalendarMonthGrid
          month={month}
          eventsByDate={eventsByDate}
          today={today}
          selectedDate={selectedDate}
          onOpenDay={openDay}
          onSelectDay={setSelectedDate}
          onAddTask={addTask}
          onEditTask={editTask}
        />
      ) : (
        <CalendarWeekView
          range={range}
          eventsByDate={eventsByDate}
          today={today}
          selectedDate={selectedDate}
          onSelectDay={setSelectedDate}
          onAddTask={addTask}
          onEditTask={editTask}
        />
      )}

      {drawerDate && (
        <CalendarDayDrawer
          date={drawerDate}
          events={eventsByDate.get(drawerDate) ?? []}
          today={today}
          onAddTask={addTask}
          onEditTask={editTask}
          onClose={() => setDrawerDate(null)}
        />
      )}
      {taskModal && <GeneralTaskModal state={taskModal} onClose={() => setTaskModal(null)} />}
    </div>
  )
}

function FilterPill({
  isSelected,
  onClick,
  dotClass,
  hasEmblem = false,
  children,
}: {
  isSelected: boolean
  onClick: () => void
  dotClass?: string
  /** Starts with a member emblem: a tighter start padding, as in the member picker. */
  hasEmblem?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border text-xs font-medium whitespace-nowrap transition-colors sm:min-h-9 ${
        hasEmblem ? 'ps-1 pe-3' : 'px-3'
      } ${
        isSelected
          ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
      }`}
    >
      {dotClass && (
        <span aria-hidden className={`size-2 rounded-full ${dotClass} ${isSelected ? 'ring-1 ring-white/80' : ''}`} />
      )}
      {children}
    </button>
  )
}
