import {
  CalendarPlus,
  Camera,
  Check,
  ChevronDown,
  ClipboardCopy,
  ClipboardList,
  Clapperboard,
  Flag,
  PencilLine,
  Scissors,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useId, useState } from 'react'
import { GLOSSARY, RESERVE_CONTENT_LABEL } from '../constants/labels'
import { EDITOR_IDS, findUser, TEAM_IDS } from '../constants/team'
import { useApp } from '../context/useApp'
import { usePermissions } from '../hooks/usePermissions'
import { useToast } from '../hooks/useToast'
import { useToday } from '../hooks/useToday'
import type {
  ChecklistItem,
  ContentItem,
  EditorId,
  EntityPatch,
  ISODate,
  ReelsContent,
  ShootingDay,
} from '../types'
import { copyText } from '../utils/clipboard'
import { toPersianDigits } from '../utils/format'
import { addDaysISO, formatJalali, formatRelativeDay } from '../utils/jalali'
import { buildPrepChecklistMessage } from '../utils/messages'
import { createId } from '../utils/id'
import { buildStandardChecklist, getNextShootingDay, getReadyToShoot } from '../utils/shootingDay'
import { ChecklistEditor } from './ChecklistEditor'
import { useStageMove } from './content/useStageMove'
import { DeadlinePill } from './DeadlinePill'
import { JalaliDatePicker } from './JalaliDatePicker'
import { MemberPicker } from './MemberPicker'
import { StatusPill } from './StatusPill'
import { AccordionSection, buttonClass, CARD, EmptyState } from './ui'
import { UserAvatar } from './UserAvatar'

/** A title the app wrote from the date; one the team typed is never replaced. */
const AUTO_TITLE = /^روز آفیش /

function shootingDayTitle(date: ISODate): string {
  return `روز آفیش ${formatJalali(date, 'short')}`
}

/** روز آفیش کارگاه: what the workshop must prepare, the shot list, and hand-off to editing. */
export function ShootingDayTab({ onOpen }: { onOpen: (item: ContentItem) => void }) {
  const { data } = useApp()
  const shots = getReadyToShoot(data.content)
  const day = getNextShootingDay(data.shootingDays)

  return (
    <div className="space-y-5">
      <ShootingDayHeader day={day} shots={shots} />
      <PrepCard shots={shots} date={day?.date ?? null} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start">
        <ShotList shots={shots} day={day} onOpen={onOpen} />
        <div className="space-y-5">
          {day && (
            <>
              <DayChecklist
                day={day}
                field="adHocShots"
                icon={Camera}
                title="پلان‌های اضافه همان روز"
                emptyText="پلان اضافه‌ای ثبت نشده است."
              />
              <DayChecklist
                day={day}
                field="checklist"
                icon={Wrench}
                title="چک‌لیست تجهیزات و هماهنگی"
                emptyText="موردی ثبت نشده است."
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function ShootingDayHeader({ day, shots }: { day: ShootingDay | null; shots: readonly ReelsContent[] }) {
  const { create, update } = useApp()
  const toast = useToast()
  const today = useToday()
  const [newDate, setNewDate] = useState<ISODate | null>(() => addDaysISO(today, 7))

  if (!day) {
    const handleCreate = async () => {
      if (!newDate) return
      try {
        await create('shootingDays', {
          title: shootingDayTitle(newDate),
          date: newDate,
          attendeeIds: [...TEAM_IDS],
          contentIds: [],
          checklist: buildStandardChecklist(createId()),
          adHocShots: [],
          isCompleted: false,
          note: '',
        })
        toast.success('روز آفیش ثبت شد.')
      } catch {
        toast.error('ثبت روز آفیش انجام نشد.')
      }
    }

    return (
      <section className={`${CARD} p-4`}>
        <EmptyState
          icon={CalendarPlus}
          title="روز آفیش بعدی هنوز ثبت نشده"
          description="تاریخ را انتخاب کنید تا چک‌لیست آماده‌سازی و پلان‌های همان روز جمع شوند."
          action={
            <div className="flex flex-wrap items-end justify-center gap-2 text-start">
              <div className="w-56">
                <JalaliDatePicker label="تاریخ روز آفیش" value={newDate} onChange={setNewDate} min={today} />
              </div>
              <button type="button" disabled={!newDate} onClick={handleCreate} className={buttonClass('primary')}>
                ثبت روز آفیش
              </button>
            </div>
          }
        />
      </section>
    )
  }

  /** Picking a date sets it; clearing the picker removes it. A title the app wrote itself follows the date. */
  const changeDate = async (date: ISODate | null) => {
    if (date === day.date) return
    const isAutoTitle = !day.title.trim() || AUTO_TITLE.test(day.title.trim())
    const title = isAutoTitle ? (date ? shootingDayTitle(date) : '') : day.title
    try {
      await update(
        'shootingDays',
        day.id,
        { date, title },
        date ? `تاریخ به ${formatJalali(date, 'short')} تغییر کرد` : 'تاریخ روز آفیش برداشته شد',
      )
    } catch {
      toast.error('تغییر تاریخ انجام نشد.')
    }
  }

  /**
   * Closing the day keeps which scripts were filmed on it (already listed, or ticked `ضبط شد` and still
   * waiting here), so the calendar can still say so once the cards move on.
   */
  const finishDay = async () => {
    const previous = { isCompleted: day.isCompleted, contentIds: day.contentIds }
    const recorded = shots.filter((item) => item.shotRecorded).map((item) => item.id)
    const contentIds = [...new Set([...day.contentIds, ...recorded])]
    try {
      await update('shootingDays', day.id, { isCompleted: true, contentIds }, 'روز آفیش به پایان رسید')
      toast.success('روز آفیش بسته شد.', {
        label: 'بازگردانی',
        onClick: async () => {
          try {
            await update('shootingDays', day.id, previous, 'روز آفیش دوباره باز شد')
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
    } catch {
      toast.error('ذخیره انجام نشد.')
    }
  }

  return (
    <section className={`${CARD} flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:justify-between`}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text ring-1 ring-accent-border ring-inset">
          <Clapperboard aria-hidden className="size-5" />
        </span>
        <div>
          <h2 className="text-base font-bold text-ink">{day.title.trim() || GLOSSARY.shootingDay}</h2>
          <p className="mt-0.5 text-sm text-ink-muted">
            {day.date
              ? `${formatJalali(day.date, 'full')} · ${formatRelativeDay(day.date, today)}`
              : 'تاریخ آفیش ثبت نشده؛ از کادر تاریخ یک روز انتخاب کنید.'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-xs font-medium text-ink-secondary">تاریخ روز آفیش</span>
          <div className="min-w-[185px]">
            <JalaliDatePicker label="تاریخ روز آفیش" isLabelHidden value={day.date} onChange={changeDate} isClearable />
          </div>
        </div>
        {day.date && (
          <button type="button" onClick={finishDay} className={buttonClass('secondary')}>
            <Flag aria-hidden className="size-4" />
            پایان روز آفیش
          </button>
        )}
      </div>
    </section>
  )
}

function PrepCard({ shots, date }: { shots: readonly ReelsContent[]; date: ISODate | null }) {
  const toast = useToast()
  const prepItems = shots.filter((item) => item.prePrintNote.trim())

  const handleCopy = async () => {
    const isCopied = await copyText(buildPrepChecklistMessage(prepItems, date))
    if (isCopied) toast.success('چک‌لیست آماده‌سازی کپی شد؛ آماده ارسال برای کارفرما.')
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  return (
    <section className="relative overflow-hidden rounded-xl border border-edge bg-surface p-4 shadow-card">
      <span aria-hidden className="absolute inset-y-2.5 start-0 w-[3px] rounded-full bg-tone-amber-dot" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="studio-keycap flex size-9 shrink-0 items-center justify-center rounded-lg border border-tone-amber-border bg-tone-amber-bg text-tone-amber-dot">
            <ClipboardList aria-hidden className="size-4.5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink">لیست آماده‌سازی قبلی کارگاه (ارسال به کارفرما)</h2>
            <p className="mt-0.5 text-xs leading-5 text-ink-secondary">
              قطعه‌هایی که کارگاه باید پیش از روز آفیش پرینت یا آماده کند.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={prepItems.length === 0}
          onClick={handleCopy}
          className={buttonClass('secondary', 'sm')}
        >
          <ClipboardCopy aria-hidden className="size-3.5" />
          کپی چک‌لیست برای کارفرما
        </button>
      </div>
      {prepItems.length > 0 ? (
        <ol className="mt-3 space-y-2 ps-12 text-ink-secondary">
          {prepItems.map((item, index) => (
            <li key={item.id} className="flex gap-2 text-sm leading-6">
              <span className="font-semibold text-tone-amber-text tabular-nums">{toPersianDigits(index + 1)}.</span>
              <span>
                <span className="font-semibold text-ink">{item.title}:</span> {item.prePrintNote}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2.5 ps-12 text-xs text-ink-muted">
          هیچ‌کدام از سناریوهای آماده آفیش به آماده‌سازی کارگاه نیاز ندارند.
        </p>
      )}
    </section>
  )
}

function ShotList({
  shots,
  day,
  onOpen,
}: {
  shots: readonly ReelsContent[]
  day: ShootingDay | null
  onOpen: (item: ContentItem) => void
}) {
  const recorded = shots.filter((item) => item.shotRecorded).length

  return (
    <section aria-labelledby="shot-list-title" className={`${CARD} lg:col-span-2`}>
      <div className="flex items-center justify-between gap-3 border-b border-edge-subtle px-4 py-3">
        <div>
          <h2 id="shot-list-title" className="text-sm font-semibold text-ink">
            سناریوهای آماده آفیش
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {toPersianDigits(`${recorded} از ${shots.length} ضبط شده`)}
          </p>
        </div>
      </div>
      {shots.length > 0 ? (
        <ul className="divide-y divide-edge-subtle">
          {shots.map((item) => (
            <ShotRow key={item.id} item={item} day={day} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Camera}
          title="سناریویی در مرحله آماده آفیش نیست"
          description="کارت‌های ریلز بعد از «نهایی‌سازی سناریو» به این فهرست می‌آیند."
        />
      )}
    </section>
  )
}

function ShotRow({
  item,
  day,
  onOpen,
}: {
  item: ReelsContent
  day: ShootingDay | null
  onOpen: (item: ContentItem) => void
}) {
  const { update } = useApp()
  const { canMutate, ensureCanManageSchedule, canManageSchedule } = usePermissions()
  const { move, gateDialog } = useStageMove()
  const toast = useToast()
  const today = useToday()
  const id = useId()
  const [isExpanded, setIsExpanded] = useState(false)
  const assignee = findUser(item.assigneeId)
  // The `ضبط شد` tick belongs to the shared shooting day; the move to editing changes the card, so only its
  // owner (the filmer) or the project manager may make it. The editor is part of the plan: the project
  // manager's (`utils/permissions.ts`); a card still without one picks it in the move's gate.
  const canChangeCard = canMutate(item.assigneeId)

  const save = async (patch: EntityPatch<'content'>, note?: string) => {
    try {
      await update('content', item.id, patch, note)
      return true
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      return false
    }
  }

  const changeEditor = (editorId: EditorId | null) => {
    if (!ensureCanManageSchedule()) return
    void save({ editorId }, editorId ? `تدوینگر: ${findUser(editorId)?.name ?? ''}` : 'تدوینگر برداشته شد')
  }

  // Accidental-tap guard: footage must be ticked as recorded before it can move on.
  const canMoveToEditing = item.shotRecorded
  const moveHint = !item.shotRecorded ? 'ابتدا تیک «ضبط شد» را بزنید' : null

  /**
   * Through the one controller (`useStageMove`): the gate asks for the raw link or `تحویل دستی` (and an editor
   * for an older card without one), then one write moves the card to its editor with the edit deadline.
   */
  const moveToEditing = () => {
    if (!item.shotRecorded) return
    move(item, 'editing', {
      onDone: async () => {
        // Filmed on this day: kept on it, so closing the day still lists it after it left this list.
        if (day && !day.contentIds.includes(item.id)) {
          await update('shootingDays', day.id, { contentIds: [...day.contentIds, item.id] }).catch(() => undefined)
        }
      },
    })
  }

  return (
    <li className="px-4 py-3">
      {gateDialog}
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={item.shotRecorded}
          aria-label={`ضبط شد: ${item.title}`}
          onClick={() =>
            save({ shotRecorded: !item.shotRecorded }, item.shotRecorded ? 'تیک ضبط برداشته شد' : 'ضبط شد')
          }
          className="-m-2 flex size-11 shrink-0 items-center justify-center rounded-lg"
        >
          <span
            className={`flex size-5 items-center justify-center rounded-md border transition-[background-color,border-color,color,transform] duration-150 ${
              item.shotRecorded
                ? 'border-check-border bg-check-bg text-check-ink motion-safe:animate-check-pop'
                : 'border-edge-strong bg-surface hover:border-accent'
            }`}
          >
            {item.shotRecorded && <Check aria-hidden className="size-3.5" strokeWidth={2.75} />}
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-6 font-semibold text-ink">{item.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <StatusPill tone={item.shotRecorded ? 'emerald' : 'slate'}>
              {item.shotRecorded ? 'ضبط شد' : 'هنوز ضبط نشده'}
            </StatusPill>
            {assignee && (
              <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                <UserAvatar user={assignee} size="sm" isDecorative />
                {assignee.name}
              </span>
            )}
            <DeadlinePill date={item.shootDate ?? null} prefix="آفیش" today={today} />
            <DeadlinePill date={item.editDeadline ?? null} prefix="ددلاین تدوین" today={today} />
            {item.isReserveContent ? (
              <StatusPill tone="sky">{RESERVE_CONTENT_LABEL}</StatusPill>
            ) : (
              <DeadlinePill date={item.publishDate} prefix="انتشار" today={today} />
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpen(item)}
          aria-label={canChangeCard ? `ویرایش «${item.title}»` : `مشاهده «${item.title}»`}
          className="flex size-10 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-hover hover:text-ink"
        >
          <PencilLine aria-hidden className="size-4" />
        </button>
      </div>

      <div className="mt-2 ps-8">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={`${id}-script`}
          onClick={() => setIsExpanded((current) => !current)}
          className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-tone-cobalt-text hover:text-tone-cobalt-text"
        >
          مشاهده سناریو و پلان‌ها
          <ChevronDown aria-hidden className={`size-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
        </button>
        {isExpanded && (
          <div id={`${id}-script`} className="mt-1 space-y-2 rounded-lg bg-subtle p-3 text-sm leading-7 text-ink-secondary">
            <p className="whitespace-pre-wrap">{item.script.trim() || 'سناریویی نوشته نشده است.'}</p>
            {item.prePrintNote.trim() && (
              <p className="rounded-md bg-tone-amber-bg px-2 py-1 text-xs text-tone-amber-text">
                آماده‌سازی کارگاه: {item.prePrintNote}
              </p>
            )}
          </div>
        )}

        {/* Compact action right beside the editor choice, never a full-width bar. */}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <fieldset disabled={!canManageSchedule} className="m-0 min-w-0 border-0 p-0">
            <MemberPicker
              label="تدوینگر"
              options={EDITOR_IDS}
              value={item.editorId}
              onChange={changeEditor}
            />
          </fieldset>
          {canChangeCard && (
          <button
            type="button"
            disabled={!canMoveToEditing}
            aria-describedby={moveHint ? `${id}-move-hint` : undefined}
            onClick={moveToEditing}
            className={`${buttonClass(canMoveToEditing ? 'tonal' : 'secondary', 'sm')} shrink-0`}
          >
            <Scissors aria-hidden className="size-4" />
            انتقال به تدوین
          </button>
          )}
        </div>
        {canChangeCard && moveHint && (
          <p id={`${id}-move-hint`} className="mt-1.5 text-xs text-ink-muted">
            {moveHint}
          </p>
        )}
      </div>
    </li>
  )
}

function DayChecklist({
  day,
  field,
  icon: Icon,
  title,
  emptyText,
}: {
  day: ShootingDay
  field: 'adHocShots' | 'checklist'
  icon: LucideIcon
  title: string
  emptyText: string
}) {
  const { update } = useApp()
  const toast = useToast()
  const items = day[field]
  const done = items.filter((item) => item.isDone).length
  const isAllDone = items.length > 0 && done === items.length
  const [isOpen, setIsOpen] = useState(() => items.length > 0 && !isAllDone)

  const handleChange = async (next: ChecklistItem[], note: string) => {
    try {
      await update('shootingDays', day.id, field === 'adHocShots' ? { adHocShots: next } : { checklist: next }, note)
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
    }
  }

  return (
    <AccordionSection
      icon={Icon}
      title={title}
      isOpen={isOpen}
      onToggle={() => setIsOpen((current) => !current)}
      className="shadow-card"
      headerClassName="px-4"
      bodyClassName="px-4 py-3"
      summary={
        <StatusPill tone={isAllDone ? 'emerald' : 'slate'}>
          {toPersianDigits(`${done} از ${items.length}`)}
        </StatusPill>
      }
    >
      <ChecklistEditor label={title} items={items} onChange={handleChange} emptyText={emptyText} />
    </AccordionSection>
  )
}
