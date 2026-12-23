import { Info, ListChecks, NotebookPen, Plus } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { MEETING_NOTES_PRIVACY_HINT } from '../../constants/labels'
import { getUserName, TEAM_IDS } from '../../constants/team'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { ISODate, UserId, WeeklyTask } from '../../types'
import { toPersianDigits } from '../../utils/format'
import { addDaysISO, formatJalali } from '../../utils/jalali'
import { withTask } from '../../utils/meetingSession'
import { newTask, taskDoneNote, taskDonePatch } from '../../utils/tasks'
import { formatMeetingDateBadge } from '../../utils/wednesdayMeeting'
import { GeneralTaskModal } from '../calendar/GeneralTaskModal'
import { useCalendarActions } from '../calendar/useCalendarActions'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { MemberPicker } from '../MemberPicker'
import { StatusPill } from '../StatusPill'
import { TaskCheckbox } from '../TaskCheckbox'
import { TaskDescription } from '../TaskDescription'
import { AccordionSection, buttonClass, CARD, INPUT, TEXTAREA } from '../ui'
import { ItemActions, MemberEmblem } from '../website/WebsiteParts'
import type { ChangeSession } from './useMeetingSession'

interface MeetingMinutesSectionProps {
  date: ISODate
  meetingDateISO: ISODate
  tasks: readonly WeeklyTask[]
  change: ChangeSession
  isCurrent: boolean
  savedNotes: string
  notesDraft: string
  isNotesDirty: boolean
  isSavingNotes: boolean
  defaultOpen?: boolean
  onNotesDraftChange: (value: string) => void
  onSaveNotes: () => void
}

export function MeetingMinutesSection({
  date,
  meetingDateISO,
  tasks,
  change,
  isCurrent,
  savedNotes,
  notesDraft,
  isNotesDirty,
  isSavingNotes,
  defaultOpen = true,
  onNotesDraftChange,
  onSaveNotes,
}: MeetingMinutesSectionProps) {
  const { data, update } = useApp()
  const { canEditMeetingMinutes, canToggleMeetingTask, ensureCanToggleMeetingTask, canAccessSite } = usePermissions()
  const { deleteTask } = useCalendarActions()
  const toast = useToast()
  const today = useToday()
  const notesId = useId()
  const [editing, setEditing] = useState<WeeklyTask | null>(null)
  const [manualOpen, setManualOpen] = useState<boolean | null>(null)

  const visibleTasks = tasks.filter((task) => canAccessSite || task.area !== 'website')
  const canManage = isCurrent && canEditMeetingMinutes
  const isOpen = isNotesDirty || (manualOpen ?? defaultOpen)

  const toggleTaskWithUndo = async (task: WeeklyTask) => {
    const live = data.tasks.find((candidate) => candidate.id === task.id) ?? task
    if (!ensureCanToggleMeetingTask(live)) return
    const patch = taskDonePatch(live)
    try {
      await update('tasks', live.id, patch, taskDoneNote(live))
      toast.success(!live.isDone ? `«${live.title}» انجام شد.` : `«${live.title}» به حالت باز برگشت.`, {
        label: 'بازگردانی',
        onClick: async () => {
          const latest = data.tasks.find((candidate) => candidate.id === live.id) ?? live
          if (!ensureCanToggleMeetingTask(latest)) return
          try {
            await update(
              'tasks',
              live.id,
              { isDone: live.isDone, completedAt: live.completedAt },
              taskDoneNote({ ...live, isDone: !live.isDone }),
            )
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
    }
  }

  return (
    <AccordionSection
      ariaLabel="صورت‌جلسه و مصوبات جلسه"
      isOpen={isOpen}
      onToggle={() => {
        if (!isNotesDirty) setManualOpen(!isOpen)
      }}
      className="shadow-card"
      headerClassName="px-4"
      bodyClassName="p-4"
      leading={
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-tone-cobalt-border bg-tone-cobalt-bg text-xs font-semibold text-tone-cobalt-text tabular-nums">
          ۶
        </span>
      }
      title="صورت‌جلسه و مصوبات جلسه"
      summary={
        <>
          {canManage && isNotesDirty && <StatusPill tone="amber">ذخیره‌نشده</StatusPill>}
          <StatusPill tone="slate">{toPersianDigits(`${visibleTasks.length} مصوبه`)}</StatusPill>
          <span className="hidden rounded-md border border-edge bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary tabular-nums sm:inline-block">
            ۲۵ دقیقه
          </span>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className={`${CARD} flex flex-col overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge px-4 py-3 sm:px-5">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <NotebookPen aria-hidden className="size-4 text-accent-text" />
              یادداشت و تصمیمات جلسه
            </h4>
            {canManage && isNotesDirty && <StatusPill tone="amber">تغییرات ذخیره نشده</StatusPill>}
          </div>

          {canManage ? (
            <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
              <p className="relative overflow-hidden rounded-lg border border-edge bg-subtle/60 px-3 py-2 ps-4 text-xs leading-5 text-ink-secondary">
                <span aria-hidden className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-tone-amber-dot" />
                <Info aria-hidden className="me-1.5 inline-block size-3.5 align-[-3px] text-tone-amber-dot" />
                {MEETING_NOTES_PRIVACY_HINT}
              </p>
              <label htmlFor={notesId} className="sr-only">
                یادداشت و تصمیمات جلسه
              </label>
              <textarea
                id={notesId}
                value={notesDraft}
                onChange={(event) => onNotesDraftChange(event.target.value)}
                rows={8}
                placeholder="جمع‌بندی گفتگوها، تصمیم‌ها و نکته‌هایی که باید در صورت‌جلسه بماند."
                className={`${TEXTAREA} flex-1`}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!isNotesDirty || isSavingNotes}
                  onClick={onSaveNotes}
                  className={`${buttonClass('tonal', 'sm')} min-h-11 sm:min-h-8`}
                >
                  ذخیره یادداشت جلسه
                </button>
              </div>
            </div>
          ) : (
            <p className="px-4 py-4 text-sm leading-7 whitespace-pre-line text-ink-secondary sm:px-5">
              {savedNotes.trim() || 'یادداشتی برای این جلسه ثبت نشده است.'}
            </p>
          )}
        </div>

        <div className={`${CARD} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge px-4 py-3 sm:px-5">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ListChecks aria-hidden className="size-4 text-accent-text" />
              مصوبات و کارهای جلسه
            </h4>
            {visibleTasks.length > 0 && (
              <StatusPill tone="slate">
                {toPersianDigits(`${visibleTasks.filter((task) => task.isDone).length} از ${visibleTasks.length} انجام شده`)}
              </StatusPill>
            )}
          </div>

          {canManage && <NewMeetingTaskForm date={date} change={change} />}

          {visibleTasks.length > 0 ? (
            <ul className="divide-y divide-edge-subtle">
              {visibleTasks.map((task) => {
                const canToggle = canToggleMeetingTask(task)
                const badge = task.isDone
                  ? { label: `انجام: ${formatJalali(task.completedAt ?? task.updatedAt ?? task.dueDate, 'short')}`, tone: 'emerald' as const }
                  : formatMeetingDateBadge(task.dueDate, today, meetingDateISO, !isCurrent)
                return (
                  <li key={task.id} className="studio-row-hover flex items-start gap-2 px-4 py-2.5 sm:px-5">
                    <TaskCheckbox
                      shape="circle"
                      isChecked={task.isDone}
                      label={task.isDone ? `برگرداندن «${task.title}» به انجام نشده` : `علامت انجام برای «${task.title}»`}
                      isLocked={!canToggle}
                      ownerId={task.assigneeId}
                      onToggle={() => void toggleTaskWithUndo(task)}
                      className="-ms-1.5 size-11 sm:size-9"
                    />
                    <div className="min-w-0 flex-1 pt-1.5">
                      <p
                        className={`text-sm break-words ${task.isDone ? 'text-ink-muted line-through' : 'font-medium text-ink'}`}
                      >
                        {task.title}
                      </p>
                      {task.description && <TaskDescription text={task.description} />}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {task.area === 'website' && (
                          <StatusPill tone="sky">تگ سایت</StatusPill>
                        )}
                        {badge && <StatusPill tone={badge.tone}>{badge.label}</StatusPill>}
                      </div>
                    </div>
                    <span className="flex shrink-0 items-center gap-2">
                      <MemberEmblem userId={task.assigneeId} />
                      {canManage && (
                        <ItemActions title={task.title} onEdit={() => setEditing(task)} onDelete={() => void deleteTask(task)} />
                      )}
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-4 py-5 text-sm text-ink-muted sm:px-5">
              {isCurrent ? 'هنوز مصوبه‌ای برای این جلسه ثبت نشده است.' : 'مصوبه‌ای در این جلسه ثبت نشده است.'}
            </p>
          )}
        </div>
      </div>

      {editing && canManage && (
        <GeneralTaskModal state={{ task: editing }} hideAreaPicker onClose={() => setEditing(null)} />
      )}
    </AccordionSection>
  )
}

function NewMeetingTaskForm({ date, change }: { date: ISODate; change: ChangeSession }) {
  const { create, softDelete } = useApp()
  const { ensureCanEditMeetingMinutes } = usePermissions()
  const currentUser = useCurrentUser()
  const toast = useToast()
  const id = useId()
  const [title, setTitle] = useState('')
  const [assigneeId, setAssigneeId] = useState<UserId>(currentUser.id)
  const [dueDate, setDueDate] = useState<ISODate | null>(addDaysISO(date, 7))
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    if (!ensureCanEditMeetingMinutes()) return
    const trimmed = title.trim()
    if (!trimmed) return setError('عنوان مصوبه را وارد کنید.')
    if (!dueDate) return setError('مهلت انجام را انتخاب کنید.')
    setError(null)
    setIsSaving(true)
    try {
      const task = await create(
        'tasks',
        newTask({ title: trimmed, area: 'general', assigneeId, dueDate, weight: 1 }),
      )
      try {
        await change((current) => withTask(current, task.id), `کار «${trimmed}» به مصوبات اضافه شد`)
      } catch {
        await softDelete('tasks', task.id).catch(() => undefined)
        throw new Error('session')
      }
      toast.success(`«${trimmed}» برای ${getUserName(assigneeId)} تا ${formatJalali(dueDate, 'short')} ثبت شد.`)
      setTitle('')
    } catch {
      toast.error('ثبت مصوبه انجام نشد. دوباره تلاش کنید.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="grid grid-cols-1 gap-3 border-b border-edge-subtle bg-subtle/60 px-4 py-3.5 sm:grid-cols-2 sm:px-5"
    >
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-title`} className="mb-1.5 block text-xs font-medium text-ink-secondary">
          عنوان کار
        </label>
        <input
          id={`${id}-title`}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value)
            setError(null)
          }}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          className={INPUT}
        />
      </div>

      <div className="sm:col-span-2">
        <MemberPicker
          label="مسئول"
          options={TEAM_IDS}
          value={assigneeId}
          onChange={(value) => value && setAssigneeId(value)}
        />
      </div>
      <div className="sm:col-span-2">
        <JalaliDatePicker
          label="مهلت انجام"
          value={dueDate}
          onChange={(value) => {
            setDueDate(value)
            setError(null)
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
        {error ? (
          <p role="alert" className="text-xs text-tone-crimson-text">
            {error}
          </p>
        ) : (
          <p className="text-xs text-ink-muted">فوری در داشبورد مسئول و تقویم ددلاین‌ها دیده می‌شود.</p>
        )}
        <button type="submit" disabled={isSaving} className={`${buttonClass('primary', 'sm')} min-h-11 sm:min-h-8`}>
          <Plus aria-hidden className="size-3.5" />
          ثبت مصوبه
        </button>
      </div>
    </form>
  )
}
