import { Eye, TrendingUp } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import {
  CHANNEL_COUNT_LABELS,
  CHANNEL_GROWTH_TITLE,
  GROWTH_SESSION_NOTE_LABEL,
  GROWTH_SESSION_STATUS_LABELS,
} from '../../constants/labels'
import { getUserName } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToday } from '../../hooks/useToday'
import type { ChannelGrowthBaseline, ChannelGrowthSnapshot, ContentPlatform, ISODate } from '../../types'
import {
  buildGrowthTimeline,
  countsToInputs,
  findSessionSnapshot,
  findSnapshotOnDate,
  formatChannelCount,
  getGrowthBaseline,
  getGrowthSnapshots,
  GROWTH_PLATFORMS,
  growthReferenceText,
  hasAnyCount,
  parseCountInputs,
  planGrowthUpsert,
  previewGrowthDeltas,
  sameCountInputs,
  type ChannelCountInputs,
  type GrowthRow,
} from '../../utils/channelGrowth'
import { formatJalali, formatJalaliDateTime } from '../../utils/jalali'
import { channelGrowthReadOnlyText } from '../../utils/permissions'
import { ChannelCountFields, GrowthDeltaPill } from '../growth/GrowthFields'
import { useChannelGrowthActions } from '../growth/useChannelGrowthActions'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD, Field, TEXTAREA } from '../ui'

/**
 * `ثبت و بررسی آمار هفتگی کانال‌ها`: a fixed agenda card of every Wednesday session. This week's session takes
 * the reading (upserted by the session's canonical Wednesday key, dated on the meeting day) with live deltas
 * against the reading before it; an earlier session shows what was recorded. Logging is for the members
 * `canLogChannelGrowth` allows; the others read it with the `فقط مشاهده` note.
 */
export function ChannelGrowthCard({ sessionKey, isCurrent }: { sessionKey: ISODate; isCurrent: boolean }) {
  const { data } = useApp()
  const { canLogGrowth } = usePermissions()
  const titleId = useId()
  const baseline = getGrowthBaseline(data.settings)
  const snapshots = getGrowthSnapshots(data.settings)
  const saved = findSessionSnapshot(snapshots, sessionKey)
  const row = saved ? (buildGrowthTimeline(baseline, snapshots).find((entry) => entry.snapshot.id === saved.id) ?? null) : null

  const status = isCurrent
    ? saved
      ? { tone: 'emerald' as const, label: GROWTH_SESSION_STATUS_LABELS.done }
      : { tone: 'amber' as const, label: GROWTH_SESSION_STATUS_LABELS.pending }
    : saved
      ? { tone: 'emerald' as const, label: GROWTH_SESSION_STATUS_LABELS.pastDone }
      : { tone: 'slate' as const, label: GROWTH_SESSION_STATUS_LABELS.pastMissing }

  return (
    <section aria-labelledby={titleId} className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge-subtle px-4 py-3">
        <h3 id={titleId} className="flex items-center gap-2 text-sm font-semibold text-ink">
          <TrendingUp aria-hidden className="size-4 text-accent-text" />
          {CHANNEL_GROWTH_TITLE}
        </h3>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
      </div>

      {isCurrent && canLogGrowth ? (
        <SessionGrowthForm
          key={sessionKey}
          sessionKey={sessionKey}
          saved={saved}
          baseline={baseline}
          snapshots={snapshots}
        />
      ) : (
        <div className="space-y-3 p-4">
          {isCurrent && (
            <p
              role="note"
              className="flex items-start gap-2 rounded-lg bg-tone-sky-bg px-3 py-2 text-sm leading-6 text-tone-sky-text ring-1 ring-tone-sky-border ring-inset"
            >
              <Eye aria-hidden className="mt-1 size-4 shrink-0 text-tone-sky-dot" />
              {channelGrowthReadOnlyText()}
            </p>
          )}
          {row ? (
            <GrowthReadout row={row} />
          ) : (
            <p className="text-sm text-ink-muted">
              {isCurrent ? 'آمار این هفته هنوز ثبت نشده است.' : 'آماری برای این جلسه ثبت نشده است.'}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

/** A recorded reading, read-only: each channel's count and delta, the note and who logged it. */
function GrowthReadout({ row }: { row: GrowthRow }) {
  const { snapshot } = row
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {GROWTH_PLATFORMS.map((platform) => (
          <div key={platform} className="rounded-lg bg-subtle px-3 py-2.5 ring-1 ring-edge ring-inset">
            <dt className="text-xs text-ink-muted">{CHANNEL_COUNT_LABELS[platform]}</dt>
            <dd className="mt-1 flex items-center gap-2">
              <span className="text-lg font-bold text-ink tabular-nums">
                {formatChannelCount(snapshot.counts[platform])}
              </span>
              <GrowthDeltaPill delta={row.deltas[platform]} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-ink-muted">{growthReferenceText(row.reference)}</p>
      {snapshot.note.trim() && (
        <p className="text-sm leading-7 whitespace-pre-line text-ink-secondary">
          <span className="font-medium text-ink">{`${GROWTH_SESSION_NOTE_LABEL}: `}</span>
          {snapshot.note.trim()}
        </p>
      )}
      <p className="text-xs text-ink-muted">
        {`ثبت: ${getUserName(snapshot.recordedBy)}، ${formatJalaliDateTime(snapshot.recordedAt, 'short')}`}
      </p>
    </div>
  )
}

type FormErrors = Partial<Record<ContentPlatform | 'form', string>>

/**
 * This week's reading. The draft follows the stored reading while it is untouched (another tab, an undo), and
 * keeps the member's typing otherwise.
 */
function SessionGrowthForm({
  sessionKey,
  saved,
  baseline,
  snapshots,
}: {
  sessionKey: ISODate
  saved: ChannelGrowthSnapshot | null
  baseline: ChannelGrowthBaseline | null
  snapshots: readonly ChannelGrowthSnapshot[]
}) {
  const today = useToday()
  const { saveReading } = useChannelGrowthActions()
  const id = useId()
  // The session's own reading, or an off-cycle one already logged on the meeting day (saving merges into it).
  const existing = saved ?? findSnapshotOnDate(snapshots, sessionKey)
  const storedKey = existing ? `${existing.id}:${existing.recordedAt}` : ''
  const storedInputs = countsToInputs(existing?.counts)
  const storedNote = existing?.note ?? ''

  const [base, setBase] = useState({ key: storedKey, inputs: storedInputs, note: storedNote })
  const [inputs, setInputs] = useState<ChannelCountInputs>(storedInputs)
  const [note, setNote] = useState(storedNote)
  const [errors, setErrors] = useState<FormErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  const isBusy = useRef(false)
  const isDirty = !sameCountInputs(inputs, base.inputs) || note.trim() !== base.note.trim()

  if (storedKey !== base.key) {
    setBase({ key: storedKey, inputs: storedInputs, note: storedNote })
    if (!isDirty) {
      setInputs(storedInputs)
      setNote(storedNote)
    }
  }

  const preview = previewGrowthDeltas(baseline, snapshots, sessionKey, parseCountInputs(inputs).counts)
  const plan = planGrowthUpsert(snapshots, { date: sessionKey, sessionKey })
  const isMerge = plan.kind === 'update' && plan.isCollision

  const setCount = (platform: ContentPlatform, value: string) => {
    setInputs((current) => ({ ...current, [platform]: value }))
    setErrors((current) => ({ ...current, [platform]: undefined, form: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isBusy.current) return
    const parsed = parseCountInputs(inputs)
    if (Object.keys(parsed.errors).length > 0) {
      setErrors(parsed.errors)
      return
    }
    if (!hasAnyCount(parsed.counts)) {
      setErrors({ form: 'دست‌کم آمار یک کانال را وارد کنید.' })
      return
    }
    isBusy.current = true
    setIsSaving(true)
    try {
      const isSaved = await saveReading(
        { date: sessionKey, sessionKey, counts: parsed.counts, note },
        `آمار هفتگی کانال‌ها برای جلسه ${formatJalali(sessionKey, 'long')} ثبت شد.`,
      )
      if (isSaved) {
        setInputs(countsToInputs(parsed.counts))
        setErrors({})
      }
    } finally {
      isBusy.current = false
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4 p-4">
      {isMerge && (
        <p role="status" className="rounded-lg bg-tone-amber-bg px-3 py-2 text-sm leading-6 text-tone-amber-text ring-1 ring-tone-amber-border ring-inset">
          {`برای ${formatJalali(sessionKey, 'long')} یک آمار خارج از نوبت ثبت شده است؛ ذخیره، همان را به‌روز و به آمار این جلسه تبدیل می‌کند.`}
        </p>
      )}
      <ChannelCountFields inputs={inputs} errors={errors} deltas={preview.deltas} onChange={setCount} />
      <p className="text-xs text-ink-muted">
        {growthReferenceText(preview.reference)}
        {sessionKey > today && `؛ آمار به تاریخ روز جلسه (${formatJalali(sessionKey, 'long')}) ثبت می‌شود.`}
      </p>
      <Field label={GROWTH_SESSION_NOTE_LABEL} htmlFor={`${id}-note`}>
        <textarea
          id={`${id}-note`}
          rows={2}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className={TEXTAREA}
        />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {errors.form ? (
          <p role="alert" className="text-xs text-tone-crimson-text">
            {errors.form}
          </p>
        ) : (
          <p className="text-xs text-ink-muted">
            {isDirty && saved ? 'تغییرات ذخیره نشده' : 'عددها را با کیبورد فارسی یا انگلیسی وارد کنید.'}
          </p>
        )}
        <button type="submit" disabled={isSaving} className={buttonClass('tonal', 'sm')}>
          {saved ? 'به‌روزرسانی آمار این هفته' : 'ثبت آمار این هفته'}
        </button>
      </div>
    </form>
  )
}
