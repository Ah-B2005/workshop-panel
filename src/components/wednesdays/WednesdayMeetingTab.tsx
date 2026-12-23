import { useEffect, useState } from 'react'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { Database, ISODate, WednesdayMeeting } from '../../types'
import { copyText } from '../../utils/clipboard'
import { isActive } from '../../utils/entities'
import { formatJalali } from '../../utils/jalali'
import {
  getTargetWednesday,
  listPastMeetings,
  resolveMeetingTasks,
} from '../../utils/meetingSession'
import { findLiveSiteTicket } from '../../utils/siteSupport'
import {
  buildSafeWednesdayMinutes,
  buildStep1Review,
  buildStep2Scenarios,
  buildStep3SalesReport,
  buildStep4Social,
  buildStep5SiteCheck,
  FIXED_AGENDA_STEPS,
  getEffectiveMeetingSchedule,
  getMeetingWindow,
  resetSchedulePatch,
  scheduleOverridePatch,
} from '../../utils/wednesdayMeeting'
import { ContentDrawer } from '../ContentDrawer'
import { LeadDrawer } from '../sales/LeadDrawer'
import { SiteSupportDrawer } from '../siteSupport/SiteSupportDrawer'
import { buttonClass } from '../ui'
import { ChannelGrowthCard } from './ChannelGrowthCard'
import { MeetingChecklistCard } from './MeetingChecklistCard'
import { MeetingMinutesSection } from './MeetingMinutesSection'
import {
  Step1ReviewSection,
  Step2ScenariosSection,
  Step3SalesSection,
  Step4SocialSection,
  Step5SiteSection,
} from './MeetingRunbookSteps'
import { MeetingScheduleHeader } from './MeetingScheduleHeader'
import { useMeetingSession } from './useMeetingSession'

/** A record opened in-place over the Wednesday runbook, checked live on every render. */
type OpenRecord = { type: 'content' | 'lead' | 'site'; id: string }

function isOpenRecordLive(
  data: Database,
  record: OpenRecord,
  access: { hasSalesAccess: boolean; canAccessSite: boolean },
): boolean {
  if (record.type === 'content') return data.content.some((item) => item.id === record.id && isActive(item))
  if (record.type === 'site') return access.canAccessSite && findLiveSiteTicket(data, record.id) !== null
  return access.hasSalesAccess && data.leads.some((lead) => lead.id === record.id && isActive(lead))
}

/**
 * `جلسه چهارشنبه صبح` — Batch 5C live 2-hour role-scoped runbook with admin-only schedule override,
 * weekly PM checklist, in-place drawers, safe 3-person group minutes, and instant action-item sync.
 */
export function WednesdayMeetingTab() {
  const { data, pendingMeetingDate, clearPendingMeetingDate } = useApp()
  const today = useToday()
  const target = getTargetWednesday(today)
  const past = listPastMeetings(data.meetings, target)
  const [selected, setSelected] = useState<ISODate | null>(() => pendingMeetingDate)
  const date = selected && past.some((meeting) => meeting.date === selected) ? selected : target
  const missingDate = selected !== null && selected !== date && selected !== target ? selected : null

  useEffect(() => {
    if (pendingMeetingDate) clearPendingMeetingDate()
  }, [pendingMeetingDate, clearPendingMeetingDate])

  return (
    <div className="space-y-4">
      {missingDate && (
        <p role="status" className="rounded-lg border border-edge bg-surface px-4 py-3 text-sm text-ink-secondary">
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
  const currentUser = useCurrentUser()
  const toast = useToast()
  const today = useToday()
  const {
    hasSalesAccess,
    canAccessSite,
    canEditMeetingSchedule,
    ensureCanEditMeetingSchedule,
    canEditMeetingMinutes,
    ensureCanEditMeetingMinutes,
  } = usePermissions()
  const { meeting, change } = useMeetingSession(date)
  const savedNotes = meeting?.notes ?? ''
  const [notesDraft, setNotesDraft] = useState(savedNotes)
  const [notesBase, setNotesBase] = useState(savedNotes)
  const [isSavingNotes, setIsSavingNotes] = useState(false)
  const [pendingSwitch, setPendingSwitch] = useState<ISODate | null>(null)
  const [openRecord, setOpenRecord] = useState<OpenRecord | null>(null)

  // Notes saved elsewhere replace an untouched draft; active typing is preserved.
  if (savedNotes !== notesBase) {
    setNotesBase(savedNotes)
    if (notesDraft === notesBase) setNotesDraft(savedNotes)
  }

  // Auto-close any open drawer immediately on member switch or record removal (derived during render).
  if (openRecord && !isOpenRecordLive(data, openRecord, { hasSalesAccess, canAccessSite })) {
    setOpenRecord(null)
  }

  const isArchivedSession = !isCurrent
  const isNotesDirty = isCurrent && canEditMeetingMinutes && notesDraft !== savedNotes
  const schedule = getEffectiveMeetingSchedule(date, meeting)
  const window = getMeetingWindow(data.meetings, date, schedule.dateISO)
  const tasks = resolveMeetingTasks(meeting, data.tasks)
  const checks = meeting?.agendaChecks ?? {}
  const activeStepNumber = FIXED_AGENDA_STEPS.find((step) => !checks[step.id])?.number ?? 1
  const isMobile =
    typeof window !== 'undefined' && typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia('(max-width: 767px)').matches
      : false
  const stepDefaultOpen = (stepNumber: number): boolean => {
    if (isArchivedSession) return false
    if (isMobile) return stepNumber === activeStepNumber
    return !checks[`step-${stepNumber}`]
  }

  const step1 = buildStep1Review(data, currentUser, { window, isArchivedSession, meeting, today })
  const step2 = buildStep2Scenarios(data, currentUser, today, { window, isArchivedSession })
  const step3 = buildStep3SalesReport(data, currentUser, today)
  const step4 = buildStep4Social(data, currentUser, window)
  const step5 = buildStep5SiteCheck(data, currentUser, today)

  const saveNotes = async (): Promise<boolean> => {
    if (isSavingNotes) return false
    if (!ensureCanEditMeetingMinutes()) return false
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

  const saveSchedule = async (input: { dateISO: ISODate; time: string; location: string }): Promise<boolean> => {
    if (!ensureCanEditMeetingSchedule()) return false
    const previous = {
      scheduledDate: meeting?.scheduledDate,
      scheduledTime: meeting?.scheduledTime,
      location: meeting?.location,
    }
    try {
      await change(() => scheduleOverridePatch(date, input), 'زمان یا مکان جلسه تغییر کرد')
      toast.success('زمان و مکان جلسه به‌روزرسانی شد.', {
        label: 'بازگردانی',
        onClick: async () => {
          if (!ensureCanEditMeetingSchedule()) return
          try {
            await change(() => previous, 'زمان و مکان جلسه برگردانده شد')
            toast.success('زمان و مکان قبلی جلسه برگردانده شد.')
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
      return true
    } catch {
      toast.error('ذخیره زمان و مکان انجام نشد. دوباره تلاش کنید.')
      return false
    }
  }

  const resetSchedule = async (): Promise<boolean> => {
    if (!ensureCanEditMeetingSchedule()) return false
    const previous = {
      scheduledDate: meeting?.scheduledDate,
      scheduledTime: meeting?.scheduledTime,
      location: meeting?.location,
    }
    try {
      await change(() => resetSchedulePatch(), 'زمان و مکان جلسه به پیش‌فرض برگشت')
      toast.success('جلسه به پیش‌فرض (چهارشنبه ۰۸:۰۰ — دانشگاه) برگشت.', {
        label: 'بازگردانی',
        onClick: async () => {
          if (!ensureCanEditMeetingSchedule()) return
          try {
            await change(() => previous, 'تغییر زمان و مکان جلسه دوباره اعمال شد')
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
      return true
    } catch {
      toast.error('بازگشت به پیش‌فرض انجام نشد. دوباره تلاش کنید.')
      return false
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

  const copySafeMinutes = async () => {
    const text = buildSafeWednesdayMinutes({
      schedule,
      notes: isCurrent && canEditMeetingMinutes ? notesDraft : savedNotes,
      tasks,
    })
    if (await copyText(text)) toast.success('صورت‌جلسه امن کپی شد؛ آماده ارسال در گروه تیم.')
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  const openContent = (id: string) => setOpenRecord({ type: 'content', id })
  const openLead = (id: string) => setOpenRecord({ type: 'lead', id })
  const openSite = (id: string) => setOpenRecord({ type: 'site', id })
  const closeDrawer = () => setOpenRecord(null)

  return (
    <div className="panel-enter space-y-5">
      <MeetingScheduleHeader
        schedule={schedule}
        isCurrent={isCurrent}
        today={today}
        target={target}
        past={past}
        selectedDate={date}
        canEditSchedule={canEditMeetingSchedule}
        onSelectSession={requestSwitch}
        onCopyMinutes={() => void copySafeMinutes()}
        onSaveSchedule={saveSchedule}
        onResetSchedule={resetSchedule}
      />

      {pendingSwitch && isNotesDirty && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-tone-amber-border bg-tone-amber-bg px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm font-medium text-tone-amber-text">یادداشت جلسه ذخیره نشده است.</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={isSavingNotes}
              onClick={() => void saveAndSwitch()}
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

      {canEditMeetingMinutes && (
        <MeetingChecklistCard meeting={meeting} isCurrent={isCurrent} onChange={change} />
      )}

      <Step1ReviewSection
        reviews={step1}
        isArchivedSession={isArchivedSession}
        today={today}
        meetingDateISO={schedule.dateISO}
        defaultOpen={stepDefaultOpen(1)}
      />

      <Step2ScenariosSection scenarios={step2} onOpenContent={openContent} defaultOpen={stepDefaultOpen(2)} />

      {step3 && (
        <Step3SalesSection
          report={step3}
          meeting={meeting}
          change={change}
          isCurrent={isCurrent}
          today={today}
          meetingDateISO={schedule.dateISO}
          onOpenLead={openLead}
          defaultOpen={stepDefaultOpen(3)}
        />
      )}

      {step4 && (
        <Step4SocialSection
          social={step4}
          growthCard={<ChannelGrowthCard sessionKey={date} isCurrent={isCurrent} />}
          onOpenContent={openContent}
          defaultOpen={stepDefaultOpen(4)}
        />
      )}

      {step5 && (
        <Step5SiteSection
          siteCheck={step5}
          today={today}
          meetingDateISO={schedule.dateISO}
          isArchived={isArchivedSession}
          onOpenSite={openSite}
          defaultOpen={stepDefaultOpen(5)}
        />
      )}

      <MeetingMinutesSection
        date={date}
        meetingDateISO={schedule.dateISO}
        tasks={tasks}
        change={change}
        isCurrent={isCurrent}
        savedNotes={savedNotes}
        notesDraft={notesDraft}
        isNotesDirty={isNotesDirty}
        isSavingNotes={isSavingNotes}
        defaultOpen={stepDefaultOpen(6)}
        onNotesDraftChange={(value) => {
          setNotesDraft(value)
          setPendingSwitch(null)
        }}
        onSaveNotes={() => void saveNotes()}
      />

      {openRecord?.type === 'content' && (
        <ContentDrawer state={{ mode: 'edit', contentId: openRecord.id }} onClose={closeDrawer} />
      )}
      {openRecord?.type === 'lead' && hasSalesAccess && (
        <LeadDrawer state={{ mode: 'edit', leadId: openRecord.id }} onClose={closeDrawer} />
      )}
      {openRecord?.type === 'site' && canAccessSite && (
        <SiteSupportDrawer ticketId={openRecord.id} onClose={closeDrawer} />
      )}
    </div>
  )
}
