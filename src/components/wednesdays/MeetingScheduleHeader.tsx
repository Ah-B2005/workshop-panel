import { CalendarDays, ClipboardCopy, Clock, MapPin, Pencil, RotateCcw } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import {
  DEFAULT_MEETING_LOCATION,
  MEETING_ARCHIVED_BADGE,
  MEETING_COPY_SAFE_MINUTES_LABEL,
  MEETING_EDIT_SCHEDULE_LABEL,
  MEETING_RESCHEDULED_BADGE,
  MEETING_RESET_SCHEDULE_LABEL,
  WEDNESDAY_MEETING_TITLE,
} from '../../constants/labels'
import type { ISODate, WednesdayMeeting } from '../../types'
import { toEnglishDigits, toPersianDigits } from '../../utils/format'
import { formatJalali, formatRelativeDay } from '../../utils/jalali'
import {
  getEffectiveMeetingSchedule,
  validateMeetingScheduleInput,
  type EffectiveMeetingSchedule,
  type MeetingScheduleErrors,
} from '../../utils/wednesdayMeeting'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD, Field, INPUT } from '../ui'

interface MeetingScheduleHeaderProps {
  schedule: EffectiveMeetingSchedule
  isCurrent: boolean
  today: ISODate
  target: ISODate
  past: readonly WednesdayMeeting[]
  selectedDate: ISODate
  canEditSchedule: boolean
  onSelectSession: (date: ISODate) => void
  onCopyMinutes: () => void
  onSaveSchedule: (input: { dateISO: ISODate; time: string; location: string }) => Promise<boolean>
  onResetSchedule: () => Promise<boolean>
}

export function MeetingScheduleHeader({
  schedule,
  isCurrent,
  today,
  target,
  past,
  selectedDate,
  canEditSchedule,
  onSelectSession,
  onCopyMinutes,
  onSaveSchedule,
  onResetSchedule,
}: MeetingScheduleHeaderProps) {
  const pickerId = useId()
  const [isEditing, setIsEditing] = useState(false)
  const when = isCurrent
    ? schedule.dateISO === today
      ? 'جلسه امروز'
      : `جلسه این هفته، ${formatRelativeDay(schedule.dateISO, today)}`
    : 'تصمیم‌ها و یادداشت‌های ثبت‌شده در این جلسه'

  const sessionOptionLabel = (date: ISODate, meeting: WednesdayMeeting | undefined, prefix: string) => {
    const effective = getEffectiveMeetingSchedule(date, meeting)
    return `${prefix}: ${formatJalali(effective.dateISO, 'long')}`
  }

  return (
    <>
      <div className={`${CARD} flex flex-col gap-3.5 p-4 sm:p-5`}>
        <div className="flex flex-col gap-3.5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="studio-keycap flex size-10 shrink-0 items-center justify-center rounded-lg border border-tone-cobalt-border bg-tone-cobalt-bg text-tone-cobalt-text">
              <CalendarDays aria-hidden className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-ink tabular-nums">
                  {`${WEDNESDAY_MEETING_TITLE}، ${formatJalali(schedule.dateISO, 'full')}`}
                </h2>
                {schedule.isRescheduled && (
                  <StatusPill tone="amber">{MEETING_RESCHEDULED_BADGE}</StatusPill>
                )}
                {!isCurrent && (
                  <StatusPill tone="slate">{MEETING_ARCHIVED_BADGE}</StatusPill>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary tabular-nums sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <Clock aria-hidden className="size-3.5 text-ink-muted" />
                  {`ساعت ${toPersianDigits(schedule.time)}`}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin aria-hidden className="size-3.5 text-ink-muted" />
                  {schedule.location}
                </span>
                <span className="text-ink-muted">{when}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="w-full sm:w-48">
              <label htmlFor={pickerId} className="sr-only">
                انتخاب جلسه
              </label>
              <select
                id={pickerId}
                value={selectedDate}
                onChange={(event) => onSelectSession(event.target.value)}
                className={INPUT}
              >
                <option value={target}>{`جلسه این هفته (${formatJalali(isCurrent ? schedule.dateISO : target, 'long')})`}</option>
                {past.map((meeting) => (
                  <option key={meeting.id} value={meeting.date}>
                    {sessionOptionLabel(meeting.date, meeting, 'جلسه')}
                  </option>
                ))}
              </select>
            </div>
            {canEditSchedule && (
              <button type="button" onClick={() => setIsEditing(true)} className={buttonClass('secondary')}>
                <Pencil aria-hidden className="size-4" />
                {MEETING_EDIT_SCHEDULE_LABEL}
              </button>
            )}
            <button type="button" onClick={onCopyMinutes} className={buttonClass('primary')}>
              <ClipboardCopy aria-hidden className="size-4" />
              {MEETING_COPY_SAFE_MINUTES_LABEL}
            </button>
          </div>
        </div>
      </div>

      {isEditing && canEditSchedule && (
        <ScheduleOverrideModal
          schedule={schedule}
          onClose={() => setIsEditing(false)}
          onSave={async (input) => {
            const ok = await onSaveSchedule(input)
            if (ok) setIsEditing(false)
            return ok
          }}
          onReset={async () => {
            const ok = await onResetSchedule()
            if (ok) setIsEditing(false)
            return ok
          }}
        />
      )}
    </>
  )
}

function ScheduleOverrideModal({
  schedule,
  onClose,
  onSave,
  onReset,
}: {
  schedule: EffectiveMeetingSchedule
  onClose: () => void
  onSave: (input: { dateISO: ISODate; time: string; location: string }) => Promise<boolean>
  onReset: () => Promise<boolean>
}) {
  const id = useId()
  const titleId = `${id}-title`
  const [dateISO, setDateISO] = useState<ISODate | null>(schedule.dateISO)
  const [time, setTime] = useState(schedule.time)
  const [location, setLocation] = useState(schedule.location)
  const [errors, setErrors] = useState<MeetingScheduleErrors>({})
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    const normalizedTime = toEnglishDigits(time).trim()
    const nextErrors = validateMeetingScheduleInput({ dateISO, time: normalizedTime, location })
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0 || !dateISO) return
    setIsSaving(true)
    const ok = await onSave({ dateISO, time: normalizedTime, location: location.trim() })
    if (!ok) setIsSaving(false)
  }

  const handleReset = async () => {
    if (isSaving) return
    setIsSaving(true)
    const ok = await onReset()
    if (!ok) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title={MEETING_EDIT_SCHEDULE_LABEL}
        subtitle="این تغییر برای هر سه عضو تیم در هدر جلسه، تقویم و صورت‌جلسه اعمال می‌شود."
        onClose={onClose}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <JalaliDatePicker
            label="تاریخ جلسه"
            value={dateISO}
            onChange={(value) => {
              setDateISO(value)
              setErrors((current) => ({ ...current, dateISO: undefined }))
            }}
            error={errors.dateISO}
          />
          <Field label="ساعت جلسه" htmlFor={`${id}-time`} isRequired error={errors.time}>
            <input
              id={`${id}-time`}
              type="time"
              value={time}
              onChange={(event) => {
                setTime(event.target.value)
                setErrors((current) => ({ ...current, time: undefined }))
              }}
              dir="ltr"
              className={`${INPUT} text-start tabular-nums`}
            />
          </Field>
          <Field label="مکان جلسه" htmlFor={`${id}-location`} isRequired error={errors.location}>
            <input
              id={`${id}-location`}
              value={location}
              placeholder={DEFAULT_MEETING_LOCATION}
              onChange={(event) => {
                setLocation(event.target.value)
                setErrors((current) => ({ ...current, location: undefined }))
              }}
              autoComplete="off"
              className={INPUT}
            />
          </Field>

          {schedule.isRescheduled && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleReset()}
              className={buttonClass('secondary', 'sm')}
            >
              <RotateCcw aria-hidden className="size-3.5" />
              {MEETING_RESET_SCHEDULE_LABEL}
            </button>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onClose} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            ذخیره زمان و مکان
          </button>
        </div>
      </form>
    </Modal>
  )
}
