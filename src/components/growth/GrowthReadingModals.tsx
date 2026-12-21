import { useId, useRef, useState, type FormEvent } from 'react'
import { OFF_CYCLE_READING_LABEL, SET_GROWTH_BASELINE_LABEL } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { useToday } from '../../hooks/useToday'
import type { ContentPlatform, ISODate } from '../../types'
import {
  countsToInputs,
  emptyCountInputs,
  findSnapshotOnDate,
  getGrowthBaseline,
  getGrowthSnapshots,
  growthReferenceText,
  hasAnyCount,
  parseCountInputs,
  previewGrowthDeltas,
  type ChannelCountInputs,
} from '../../utils/channelGrowth'
import { formatJalali } from '../../utils/jalali'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { buttonClass, Field, TEXTAREA } from '../ui'
import { ChannelCountFields } from './GrowthFields'
import { useChannelGrowthActions } from './useChannelGrowthActions'

type FormErrors = Partial<Record<ContentPlatform | 'date' | 'form', string>>

const isBlankInputs = (inputs: ChannelCountInputs) => Object.values(inputs).every((value) => !value.trim())

/**
 * `ثبت آمار خارج از نوبت`: a reading on any day up to today, between two Wednesdays or instead of a missed
 * one. A day that already has a reading is updated (the dialog says so first, and fills the boxes with it when
 * nothing has been typed yet).
 */
export function OffCycleReadingModal({ onClose }: { onClose: () => void }) {
  const { data } = useApp()
  const today = useToday()
  const { saveReading } = useChannelGrowthActions()
  const id = useId()
  const titleId = `${id}-title`
  const baseline = getGrowthBaseline(data.settings)
  const snapshots = getGrowthSnapshots(data.settings)

  const [date, setDate] = useState<ISODate | null>(today)
  const [inputs, setInputs] = useState<ChannelCountInputs>(() =>
    countsToInputs(findSnapshotOnDate(snapshots, today)?.counts),
  )
  const [note, setNote] = useState(() => findSnapshotOnDate(snapshots, today)?.note ?? '')
  const [errors, setErrors] = useState<FormErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  const isBusy = useRef(false)

  const existing = date ? findSnapshotOnDate(snapshots, date) : null
  const preview = date ? previewGrowthDeltas(baseline, snapshots, date, parseCountInputs(inputs).counts) : null

  const changeDate = (next: ISODate | null) => {
    setDate(next)
    setErrors((current) => ({ ...current, date: undefined }))
    const found = next ? findSnapshotOnDate(snapshots, next) : null
    if (found && isBlankInputs(inputs) && !note.trim()) {
      setInputs(countsToInputs(found.counts))
      setNote(found.note)
    }
  }

  const setCount = (platform: ContentPlatform, value: string) => {
    setInputs((current) => ({ ...current, [platform]: value }))
    setErrors((current) => ({ ...current, [platform]: undefined, form: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isBusy.current) return
    const parsed = parseCountInputs(inputs)
    const nextErrors: FormErrors = { ...parsed.errors }
    if (!date) nextErrors.date = 'تاریخ ثبت آمار را انتخاب کنید.'
    else if (date > today) nextErrors.date = 'آمار خارج از نوبت برای امروز یا روزهای گذشته ثبت می‌شود.'
    if (Object.keys(parsed.errors).length === 0 && !hasAnyCount(parsed.counts)) {
      nextErrors.form = 'دست‌کم آمار یک کانال را وارد کنید.'
    }
    setErrors(nextErrors)
    if (!date || Object.values(nextErrors).some(Boolean)) return
    isBusy.current = true
    setIsSaving(true)
    try {
      const isSaved = await saveReading({ date, counts: parsed.counts, note }, `آمار ${formatJalali(date, 'long')} ثبت شد.`)
      if (isSaved) onClose()
    } finally {
      isBusy.current = false
      setIsSaving(false)
    }
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title={OFF_CYCLE_READING_LABEL}
        subtitle="برای روزی غیر از جلسه چهارشنبه؛ تغییرها نسبت به آمار پیش از همان روز محاسبه می‌شوند."
        onClose={onClose}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <JalaliDatePicker label="تاریخ آمار" value={date} onChange={changeDate} max={today} error={errors.date} />
          {existing && (
            <p role="status" className="rounded-lg bg-tone-amber-bg px-3 py-2 text-sm leading-6 text-tone-amber-text ring-1 ring-tone-amber-border ring-inset">
              {`برای ${formatJalali(existing.date, 'long')} آمار ثبت شده است؛ ذخیره، همان را به‌روز می‌کند.`}
            </p>
          )}
          <ChannelCountFields inputs={inputs} errors={errors} deltas={preview?.deltas} onChange={setCount} />
          {preview && <p className="text-xs text-ink-muted">{growthReferenceText(preview.reference)}</p>}
          <Field label="یادداشت" htmlFor={`${id}-note`}>
            <textarea
              id={`${id}-note`}
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={TEXTAREA}
            />
          </Field>
          {errors.form && (
            <p role="alert" className="text-xs text-tone-crimson-text">
              {errors.form}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onClose} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            ثبت آمار
          </button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * `تنظیم مبنا`: the starting point every delta is measured from. Changing it re-measures the first reading after
 * it; a zero or an empty box is no starting point (its deltas read `—`).
 */
export function GrowthBaselineModal({ onClose }: { onClose: () => void }) {
  const { data } = useApp()
  const today = useToday()
  const { setBaseline } = useChannelGrowthActions()
  const id = useId()
  const titleId = `${id}-title`
  const current = getGrowthBaseline(data.settings)

  const [date, setDate] = useState<ISODate | null>(current?.date ?? today)
  const [inputs, setInputs] = useState<ChannelCountInputs>(() =>
    current ? countsToInputs(current.counts) : emptyCountInputs(),
  )
  const [note, setNote] = useState(current?.note ?? '')
  const [errors, setErrors] = useState<FormErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  const isBusy = useRef(false)

  const setCount = (platform: ContentPlatform, value: string) => {
    setInputs((previous) => ({ ...previous, [platform]: value }))
    setErrors((previous) => ({ ...previous, [platform]: undefined, form: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (isBusy.current) return
    const parsed = parseCountInputs(inputs)
    const nextErrors: FormErrors = { ...parsed.errors }
    if (!date) nextErrors.date = 'تاریخ مبنا را انتخاب کنید.'
    else if (date > today) nextErrors.date = 'مبنا برای امروز یا روزهای گذشته تنظیم می‌شود.'
    if (Object.keys(parsed.errors).length === 0 && !hasAnyCount(parsed.counts)) {
      nextErrors.form = 'دست‌کم آمار یک کانال را وارد کنید.'
    }
    setErrors(nextErrors)
    if (!date || Object.values(nextErrors).some(Boolean)) return
    isBusy.current = true
    setIsSaving(true)
    try {
      if (await setBaseline({ date, counts: parsed.counts, note })) onClose()
    } finally {
      isBusy.current = false
      setIsSaving(false)
    }
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title={SET_GROWTH_BASELINE_LABEL}
        subtitle="همه رشدها از این نقطه سنجیده می‌شوند؛ عدد صفر یا خانه خالی مبنا حساب نمی‌شود."
        onClose={onClose}
      />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <JalaliDatePicker
            label="تاریخ مبنا"
            value={date}
            onChange={(value) => {
              setDate(value)
              setErrors((previous) => ({ ...previous, date: undefined }))
            }}
            max={today}
            error={errors.date}
          />
          <ChannelCountFields inputs={inputs} errors={errors} onChange={setCount} />
          <Field label="یادداشت" htmlFor={`${id}-note`}>
            <textarea
              id={`${id}-note`}
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={TEXTAREA}
            />
          </Field>
          {errors.form && (
            <p role="alert" className="text-xs text-tone-crimson-text">
              {errors.form}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onClose} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            ثبت مبنا
          </button>
        </div>
      </form>
    </Modal>
  )
}
