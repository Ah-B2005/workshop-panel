import {
  Building2,
  CalendarDays,
  Check,
  ClipboardCopy,
  Hourglass,
  ListChecks,
  NotebookPen,
  Plus,
  X,
} from 'lucide-react'
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  APPROVE_COMPANY_LABEL,
  AWAITING_DECISION_LABEL,
  LOST_ARCHIVE_LABEL,
  PENDING_COMPANIES_TITLE,
  WEDNESDAY_MEETING_TITLE,
} from '../../constants/labels'
import { findUser, getUserName, TEAM_IDS } from '../../constants/team'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { B2BLead, ISODate, UserId, WednesdayMeeting, WeeklyTask } from '../../types'
import { copyText } from '../../utils/clipboard'
import { isActive } from '../../utils/entities'
import { toPersianDigits } from '../../utils/format'
import { addDaysISO, formatJalali, formatRelativeDay } from '../../utils/jalali'
import { buildMeetingPulse } from '../../utils/meetingPulse'
import {
  getCarriedOverTasks,
  getTargetWednesday,
  listPastMeetings,
  resolveMeetingTasks,
  withTask,
} from '../../utils/meetingSession'
import { buildMeetingMinutes } from '../../utils/meetingTemplates'
import { newTask } from '../../utils/tasks'
import { GeneralTaskModal } from '../calendar/GeneralTaskModal'
import { useCalendarActions } from '../calendar/useCalendarActions'
import { DeadlinePill } from '../DeadlinePill'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { MemberPicker } from '../MemberPicker'
import { StatusPill } from '../StatusPill'
import { TaskCheckbox } from '../TaskCheckbox'
import { TaskDescription } from '../TaskDescription'
import { LostReasonModal } from '../sales/LostReasonModal'
import { buttonClass, CARD, EmptyState, INPUT, TEXTAREA } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { ItemActions, MemberEmblem } from '../website/WebsiteParts'
import { ChannelGrowthCard } from './ChannelGrowthCard'
import { MeetingPulseCards } from './MeetingPulseCards'
import { useCompanyTriage } from './useCompanyTriage'
import { useMeetingSession, type ChangeSession } from './useMeetingSession'

/**
 * `جلسه چهارشنبه صبح`: this week's session (today when it is a Wednesday, otherwise the coming one), or a
 * saved earlier session to read back. Decisions save at once; nothing is written just by opening the tab.
 */
export function WednesdayMeetingTab() {
  const { data, pendingMeetingDate, clearPendingMeetingDate } = useApp()
  const today = useToday()
  const target = getTargetWednesday(today)
  const past = listPastMeetings(data.meetings, target)
  // A meeting clicked in the calendar opens on arrival. Links come from another page, so this tab always
  // mounts fresh for them and the first render is enough.
  const [selected, setSelected] = useState<ISODate | null>(() => pendingMeetingDate)
  const date = selected && past.some((meeting) => meeting.date === selected) ? selected : target
  // A Wednesday with no saved session (none was held, or it is still ahead) falls back to this week's.
  const missingDate = selected !== null && selected !== date && selected !== target ? selected : null

  // Consume and clear, so the request applies to this visit only.
  useEffect(() => {
    if (pendingMeetingDate) clearPendingMeetingDate()
  }, [pendingMeetingDate, clearPendingMeetingDate])

  return (
    <div className="space-y-3">
      {missingDate && (
        <p role="status" className="rounded-lg bg-white px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-200">
          {`برای ${formatJalali(missingDate, 'long')} جلسه‌ای ذخیره نشده است؛ جلسه این هفته باز شد.`}
        </p>
      )}
      <MeetingSession
        key={date}
        date={date}
        isCurrent={date === target}
        target={target}
        past={past}
        onSelect={setSelected}
      />
    </div>
  )
}

function SessionPicker({
  target,
  past,
  value,
  onChange,
}: {
  target: ISODate
  past: readonly WednesdayMeeting[]
  value: ISODate
  onChange: (date: ISODate) => void
}) {
  const id = useId()
  return (
    <div className="w-full sm:w-64">
      <label htmlFor={id} className="sr-only">
        انتخاب جلسه
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={INPUT}>
        <option value={target}>{`جلسه این هفته: ${formatJalali(target, 'long')}`}</option>
        {past.map((meeting) => (
          <option key={meeting.id} value={meeting.date}>
            {`جلسه ${formatJalali(meeting.date, 'long')}`}
          </option>
        ))}
      </select>
    </div>
  )
}

function MeetingSession({
  date,
  isCurrent,
  target,
  past,
  onSelect,
}: {
  date: ISODate
  isCurrent: boolean
  target: ISODate
  past: readonly WednesdayMeeting[]
  onSelect: (date: ISODate) => void
}) {
  const { data } = useApp()
  const toast = useToast()
  const today = useToday()
  const { hasSalesAccess, canAccessSite } = usePermissions()
  const { meeting, change } = useMeetingSession(date)
  const savedNotes = meeting?.notes ?? ''
  const [notesDraft, setNotesDraft] = useState(savedNotes)
  const [notesBase, setNotesBase] = useState(savedNotes)
  const [isSavingNotes, setIsSavingNotes] = useState(false)
  /** The session asked for while this one's notes were unsaved. */
  const [pendingSwitch, setPendingSwitch] = useState<ISODate | null>(null)
  const tasks = resolveMeetingTasks(meeting, data.tasks)
  const isNotesDirty = isCurrent && notesDraft !== savedNotes

  // Notes saved elsewhere (another browser tab, a restored backup) replace a draft nobody has touched; a draft
  // with unsaved typing is kept.
  if (savedNotes !== notesBase) {
    setNotesBase(savedNotes)
    if (notesDraft === notesBase) setNotesDraft(savedNotes)
  }

  const saveNotes = async (): Promise<boolean> => {
    if (isSavingNotes) return false
    setIsSavingNotes(true)
    try {
      await change(() => ({ notes: notesDraft }), 'یادداشت جلسه ذخیره شد')
      toast.success('یادداشت جلسه ذخیره شد.')
      return true
    } catch {
      toast.error('ذخیره یادداشت انجام نشد. دوباره تلاش کنید.')
      return false
    } finally {
      setIsSavingNotes(false)
    }
  }

  const requestSwitch = (next: ISODate) => {
    if (next === date) return
    if (isNotesDirty) setPendingSwitch(next)
    else onSelect(next)
  }
  const saveAndSwitch = async () => {
    if (pendingSwitch && (await saveNotes())) onSelect(pendingSwitch)
  }

  const copyMinutes = async () => {
    const text = buildMeetingMinutes({
      date,
      approvedCompanies: meeting?.approvedCompanies ?? [],
      rejectedCompanies: meeting?.rejectedCompanies ?? [],
      notes: isCurrent ? notesDraft : (meeting?.notes ?? ''),
      tasks,
      pulse: isCurrent ? buildMeetingPulse(data, today, hasSalesAccess, canAccessSite) : null,
    })
    if (await copyText(text)) toast.success('صورت‌جلسه کپی شد؛ آماده ارسال در بله یا تلگرام.')
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  const when = isCurrent
    ? date === today
      ? 'جلسه امروز'
      : `جلسه این هفته، ${formatRelativeDay(date, today)}`
    : 'جلسه گذشته؛ تصمیم‌ها و یادداشت‌ها همان‌طور که ثبت شده‌اند.'

  return (
    <div className="space-y-5">
      <div className={`${CARD} flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 ring-inset">
            <CalendarDays aria-hidden className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">
              {`${WEDNESDAY_MEETING_TITLE}، ${formatJalali(date, 'full')}`}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">{when}</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SessionPicker target={target} past={past} value={date} onChange={requestSwitch} />
          <button type="button" onClick={copyMinutes} className={buttonClass('primary')}>
            <ClipboardCopy aria-hidden className="size-4" />
            کپی صورت‌جلسه چهارشنبه
          </button>
        </div>
      </div>

      {pendingSwitch && isNotesDirty && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm font-medium text-amber-900">یادداشت جلسه ذخیره نشده است.</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={isSavingNotes}
              onClick={saveAndSwitch}
              className={buttonClass('primary', 'sm')}
            >
              ذخیره و رفتن
            </button>
            <button
              type="button"
              disabled={isSavingNotes}
              onClick={() => onSelect(pendingSwitch)}
              className={buttonClass('secondary', 'sm')}
            >
              رفتن بدون ذخیره
            </button>
            <button type="button" onClick={() => setPendingSwitch(null)} className={buttonClass('ghost', 'sm')}>
              انصراف
            </button>
          </div>
        </div>
      )}

      <TriageSection meeting={meeting} change={change} isCurrent={isCurrent} />

      {isCurrent && <MeetingPulseCards pulse={buildMeetingPulse(data, today, hasSalesAccess, canAccessSite)} />}

      <ChannelGrowthCard sessionKey={date} isCurrent={isCurrent} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ActionItemsSection
          date={date}
          meeting={meeting}
          tasks={tasks}
          change={change}
          isCurrent={isCurrent}
        />
        <NotesSection
          saved={savedNotes}
          isCurrent={isCurrent}
          draft={notesDraft}
          isDirty={isNotesDirty}
          isSaving={isSavingNotes}
          onDraftChange={(value) => {
            setNotesDraft(value)
            setPendingSwitch(null)
          }}
          onSave={() => void saveNotes()}
        />
      </div>
    </div>
  )
}

function SectionTitle({ icon: Icon, children, aside }: { icon: typeof Building2; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Icon aria-hidden className="size-4 text-indigo-600" />
        {children}
      </h3>
      {aside}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Section 1: new companies
// ---------------------------------------------------------------------------

/**
 * `شرکت‌های در انتظار تصمیم این هفته`: the inbox itself, read live (a company proposed a minute ago shows here
 * at once). Approving or rejecting is for full sales access, exactly as in صندوق شرکت‌ها and through the same
 * hook, so the lead and the session save together; a rejection asks for its reason in the same modal.
 */
function TriageSection({
  meeting,
  change,
  isCurrent,
}: {
  meeting: WednesdayMeeting | null
  change: ChangeSession
  isCurrent: boolean
}) {
  const { data } = useApp()
  const { canTriage } = usePermissions()
  const [rejecting, setRejecting] = useState<B2BLead | null>(null)
  const waiting = data.leads
    .filter(
      (lead): lead is B2BLead => isActive(lead) && lead.track === 'b2b' && lead.stage === 'wednesday_review',
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const approved = meeting?.approvedCompanies ?? []
  const rejected = meeting?.rejectedCompanies ?? []
  /** Saves the lead and the session together; the undo puts both back. Shared with صندوق شرکت‌ها. */
  const decide = useCompanyTriage(change)

  return (
    <section aria-label={PENDING_COMPANIES_TITLE} className={CARD}>
      <SectionTitle
        icon={Building2}
        aside={
          isCurrent && (
            <StatusPill tone={waiting.length > 0 ? 'amber' : 'slate'}>
              {toPersianDigits(`${waiting.length} شرکت`)}
            </StatusPill>
          )
        }
      >
        {PENDING_COMPANIES_TITLE}
      </SectionTitle>

      {isCurrent &&
        (waiting.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {waiting.map((lead) => (
              <TriageRow
                key={lead.id}
                lead={lead}
                canDecide={canTriage}
                onApprove={(target) => decide(target, 'approve')}
                onReject={setRejecting}
              />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={Building2}
            title="شرکتی در انتظار تصمیم نیست"
            description="شرکت‌هایی که تیم در صندوق شرکت‌ها معرفی کند، تا تصمیم جلسه اینجا می‌مانند."
          />
        ))}

      <DecisionSummary approved={approved} rejected={rejected} isCurrent={isCurrent} />

      {rejecting && (
        <LostReasonModal
          title="رد کردن شرکت"
          subject={rejecting.companyName.trim() || 'بدون نام'}
          confirmLabel={`رد و انتقال به «${LOST_ARCHIVE_LABEL}»`}
          onCancel={() => setRejecting(null)}
          onConfirm={async (reason, note) => {
            const isDone = await decide(rejecting, 'reject', { reason, note })
            if (isDone) setRejecting(null)
            return isDone
          }}
        />
      )}
    </section>
  )
}

function TriageRow({
  lead,
  canDecide,
  onApprove,
  onReject,
}: {
  lead: B2BLead
  canDecide: boolean
  onApprove: (lead: B2BLead) => Promise<boolean>
  onReject: (lead: B2BLead) => void
}) {
  const [isBusy, setIsBusy] = useState(false)
  const suggester = findUser(lead.suggestedBy)
  const name = lead.companyName.trim() || 'بدون نام'
  const summary = lead.request.trim()
  const note = lead.note.trim()

  const approve = async () => {
    if (isBusy) return
    setIsBusy(true)
    const isDone = await onApprove(lead)
    // A decided lead leaves the list; only a failure keeps the row, ready to retry.
    if (!isDone) setIsBusy(false)
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold break-words text-slate-900">{name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          {lead.industry.trim() && <StatusPill tone="slate">{lead.industry.trim()}</StatusPill>}
          {suggester && (
            <span className="inline-flex items-center gap-1.5">
              <UserAvatar user={suggester} size="sm" isDecorative />
              معرفی‌شده توسط: {suggester.name}
            </span>
          )}
        </div>
        {summary && <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-slate-600">{summary}</p>}
        {note && note !== summary && (
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
            <span className="font-medium text-slate-600">یادداشت: </span>
            {note}
          </p>
        )}
      </div>

      {canDecide ? (
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <button type="button" disabled={isBusy} onClick={approve} className={buttonClass('primary', 'sm')}>
            <Check aria-hidden className="size-3.5" />
            {APPROVE_COMPANY_LABEL}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onReject(lead)}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium whitespace-nowrap text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50 sm:min-h-8"
          >
            <X aria-hidden className="size-3.5" />
            رد کردن
          </button>
        </div>
      ) : (
        <StatusPill tone="slate">
          <Hourglass aria-hidden className="size-3" />
          {AWAITING_DECISION_LABEL}
        </StatusPill>
      )}
    </li>
  )
}

function DecisionSummary({
  approved,
  rejected,
  isCurrent,
}: {
  approved: WednesdayMeeting['approvedCompanies']
  rejected: WednesdayMeeting['rejectedCompanies']
  isCurrent: boolean
}) {
  if (approved.length === 0 && rejected.length === 0) {
    return isCurrent ? null : (
      <p className="px-4 py-5 text-sm text-slate-500">شرکتی در این جلسه بررسی نشد.</p>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-3 border-t border-slate-100 bg-slate-50/60 px-4 py-3 md:grid-cols-2">
      <div>
        <p className="text-xs font-semibold text-emerald-800">
          {toPersianDigits(`تایید شده در این جلسه (${approved.length})`)}
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {approved.length === 0 && <li className="text-xs text-slate-500">—</li>}
          {approved.map((company) => (
            <li key={company.leadId}>
              <StatusPill tone="emerald">
                <Check aria-hidden className="size-3" />
                {company.companyName}
              </StatusPill>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-xs font-semibold text-rose-800">
          {toPersianDigits(`رد شده در این جلسه (${rejected.length})`)}
        </p>
        <ul className="mt-1.5 space-y-1">
          {rejected.length === 0 && <li className="text-xs text-slate-500">—</li>}
          {rejected.map((company) => (
            <li key={company.leadId} className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <StatusPill tone="rose">
                <X aria-hidden className="size-3" />
                {company.companyName}
              </StatusPill>
              {company.reason && <span>{company.reason}</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Section 5: action items and notes
// ---------------------------------------------------------------------------

function ActionItemsSection({
  date,
  meeting,
  tasks,
  change,
  isCurrent,
}: {
  date: ISODate
  meeting: WednesdayMeeting | null
  tasks: readonly WeeklyTask[]
  change: ChangeSession
  isCurrent: boolean
}) {
  const { data } = useApp()
  const [editing, setEditing] = useState<WeeklyTask | null>(null)
  const carried = isCurrent ? getCarriedOverTasks(data.meetings, data.tasks, date) : []
  const ownIds = new Set(meeting?.createdTaskIds ?? [])
  const earlier = carried.filter((task) => !ownIds.has(task.id))

  return (
    <section aria-label="مصوبات و کارهای جلسه" className={CARD}>
      <SectionTitle
        icon={ListChecks}
        aside={
          tasks.length > 0 && (
            <StatusPill tone="slate">
              {toPersianDigits(`${tasks.filter((task) => task.isDone).length} از ${tasks.length} انجام شده`)}
            </StatusPill>
          )
        }
      >
        مصوبات و کارهای جلسه
      </SectionTitle>

      {isCurrent && <NewActionItemForm date={date} change={change} />}

      {tasks.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {tasks.map((task) => (
            <ActionItemRow
              key={task.id}
              task={task}
              isEditable={isCurrent}
              onEdit={() => setEditing(task)}
            />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-5 text-sm text-slate-500">
          {isCurrent ? 'هنوز کاری برای این جلسه ثبت نشده است.' : 'کاری در این جلسه ثبت نشده است.'}
        </p>
      )}

      {earlier.length > 0 && (
        <div className="border-t border-slate-100">
          <p className="px-4 pt-3 text-xs font-semibold text-slate-500">کارهای باز جلسه‌های قبل</p>
          <ul className="divide-y divide-slate-100">
            {earlier.map((task) => (
              <ActionItemRow key={task.id} task={task} isEditable onEdit={() => setEditing(task)} />
            ))}
          </ul>
        </div>
      )}

      {editing && <GeneralTaskModal state={{ task: editing }} onClose={() => setEditing(null)} />}
    </section>
  )
}

function NewActionItemForm({ date, change }: { date: ISODate; change: ChangeSession }) {
  const { create, softDelete } = useApp()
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
    const trimmed = title.trim()
    if (!trimmed) return setError('عنوان کار را وارد کنید.')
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
      toast.error('ثبت کار انجام نشد. دوباره تلاش کنید.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:grid-cols-2"
    >
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-title`} className="mb-1.5 block text-sm font-medium text-slate-700">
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
      <MemberPicker
        label="مسئول"
        options={TEAM_IDS}
        value={assigneeId}
        onChange={(value) => value && setAssigneeId(value)}
      />
      <JalaliDatePicker
        label="مهلت انجام"
        value={dueDate}
        onChange={(value) => {
          setDueDate(value)
          setError(null)
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
        {error ? (
          <p role="alert" className="text-xs text-rose-700">
            {error}
          </p>
        ) : (
          <p className="text-xs text-slate-500">در داشبورد و تقویم هم دیده می‌شود.</p>
        )}
        <button type="submit" disabled={isSaving} className={buttonClass('primary', 'sm')}>
          <Plus aria-hidden className="size-3.5" />
          ثبت کار
        </button>
      </div>
    </form>
  )
}

/**
 * A task of a past session can still be ticked off (the work itself is live), but it is edited or deleted
 * from this week's session, the calendar or the dashboard, never from the record of an earlier meeting.
 * Only its assignee or the project manager may tick, edit or delete it; anyone else sees it read-only.
 */
function ActionItemRow({
  task,
  isEditable,
  onEdit,
}: {
  task: WeeklyTask
  isEditable: boolean
  onEdit: () => void
}) {
  const { canMutateTask, toggleTask, deleteTask } = useCalendarActions()
  const today = useToday()
  const canChange = canMutateTask(task)
  return (
    <li className="flex items-start gap-2 px-4 py-2.5">
      <TaskCheckbox
        shape="circle"
        isChecked={task.isDone}
        label={task.isDone ? `برگرداندن «${task.title}» به انجام نشده` : `علامت انجام برای «${task.title}»`}
        isLocked={!canChange}
        ownerId={task.assigneeId}
        onToggle={() => toggleTask(task)}
        className="-ms-1.5 size-9"
      />
      <div className="min-w-0 flex-1 pt-1.5">
        <p
          className={`text-sm break-words ${task.isDone ? 'text-slate-400 line-through' : 'font-medium text-slate-800'}`}
        >
          {task.title}
        </p>
        {task.description && <TaskDescription text={task.description} />}
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <DeadlinePill date={task.dueDate} isSettled={task.isDone} today={today} />
        </div>
      </div>
      <span className="flex shrink-0 items-center gap-2">
        <MemberEmblem userId={task.assigneeId} />
        {isEditable && canChange && (
          <ItemActions title={task.title} onEdit={onEdit} onDelete={() => deleteTask(task)} />
        )}
      </span>
    </li>
  )
}

function NotesSection({
  saved,
  isCurrent,
  draft,
  isDirty,
  isSaving,
  onDraftChange,
  onSave,
}: {
  saved: string
  isCurrent: boolean
  draft: string
  isDirty: boolean
  isSaving: boolean
  onDraftChange: (value: string) => void
  onSave: () => void
}) {
  const id = useId()

  return (
    <section aria-label="یادداشت و تصمیمات جلسه" className={`${CARD} flex flex-col`}>
      <SectionTitle
        icon={NotebookPen}
        aside={isCurrent && isDirty && <StatusPill tone="amber">تغییرات ذخیره نشده</StatusPill>}
      >
        یادداشت و تصمیمات جلسه
      </SectionTitle>
      {isCurrent ? (
        <div className="flex flex-1 flex-col gap-3 p-4">
          <label htmlFor={id} className="sr-only">
            یادداشت و تصمیمات جلسه
          </label>
          <textarea
            id={id}
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            rows={8}
            placeholder="جمع‌بندی گفتگوها، تصمیم‌ها و نکته‌هایی که باید در صورت‌جلسه بماند."
            className={`${TEXTAREA} flex-1`}
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!isDirty || isSaving}
              onClick={onSave}
              className={buttonClass('primary', 'sm')}
            >
              ذخیره یادداشت جلسه
            </button>
          </div>
        </div>
      ) : (
        <p className="px-4 py-4 text-sm leading-7 whitespace-pre-line text-slate-700">
          {saved.trim() || 'یادداشتی برای این جلسه ثبت نشده است.'}
        </p>
      )}
    </section>
  )
}
