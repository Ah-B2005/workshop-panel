import { ExternalLink, Link } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { MANUAL_HANDOFF_LABEL, RESERVE_PLAN_LABEL, STORY_LINK_HINT } from '../../constants/labels'
import { EDITOR_IDS, TEAM_IDS } from '../../constants/team'
import type { ContentItem, ContentStage, EditorId, ISODate, ShootingDay, UserId } from '../../types'
import {
  getDefaultShootDate,
  getStageLabel,
  getTransitionGateSpec,
  isContentPlatform,
  missingPublishLinksMessage,
  PUBLISHED_AT_LABEL,
  RAW_LINK_LABEL,
  REVISION_NOTES_ERROR,
  safeHref,
  SCHEDULE_ERRORS,
  validateProductionSchedule,
  validatePublishedAt,
  validatePublishPlan,
  validateStageGate,
  type GateFieldKey,
  type GateLinks,
  type PlanChoice,
  type ScheduleErrors,
  type TransitionGateSpec,
  type TransitionInput,
} from '../../utils/contentWorkflow'
import { EXTERNAL_LINK_PROPS } from '../../utils/url'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { MemberPicker } from '../MemberPicker'
import { buttonClass, Field, INPUT, SegmentedControl, TEXTAREA_ATTENTION } from '../ui'

/** A move to a stage, or `ارسال به صف انتشار` of a parked reserve (a target day only). */
export type GateTarget = ContentStage | 'release'

interface StageGateModalProps {
  /** The card as it will be moved: the stored record plus any unsaved drawer edits. */
  item: ContentItem
  target: GateTarget
  shootingDays: readonly ShootingDay[]
  today: ISODate
  onCancel: () => void
  /**
   * Saves everything the gate collected with the stage in one write, after checking permission again.
   * Resolves `true` once saved; the caller then closes the dialog. Cancelling saves nothing.
   */
  onConfirm: (input: TransitionInput) => Promise<boolean>
}

const RELEASE_SPEC = (target: ContentStage): TransitionGateSpec => ({
  target,
  production: false,
  plan: 'date',
  links: [],
  manualHandoff: false,
  pickEditor: false,
  publishedAt: false,
  revision: false,
})

function gateTitle(item: ContentItem, target: GateTarget, spec: TransitionGateSpec): string {
  if (target === 'release') return 'ارسال به صف انتشار'
  if (spec.publishedAt) return 'ثبت انتشار'
  if (spec.revision) return 'برگشت اصلاح'
  if (spec.production) return 'تایید سناریو و تعیین تیم تولید'
  if (spec.plan === 'choose') return `تایید ← ${getStageLabel(item.track, 'ready_to_upload')}`
  return `انتقال به «${getStageLabel(item.track, target)}»`
}

function submitLabel(target: GateTarget, spec: TransitionGateSpec): string {
  if (target === 'release') return 'ارسال به صف انتشار'
  if (spec.publishedAt) return 'ثبت انتشار'
  if (spec.revision) return 'ثبت برگشت اصلاح'
  return 'ثبت و انتقال'
}

type GateErrors = ScheduleErrors &
  Partial<Record<GateFieldKey | 'notes' | 'pickedEditor' | 'publishedAt' | 'links', string>>

/**
 * The one gate of every content move (board, drawer, dashboard, shooting day): the revision note, the
 * production team and schedule, the publish plan (`تاریخ انتشار هدف` or `محتوای ذخیره`), the links with
 * `تحویل دستی`, a missing editor and `تاریخ نهایی بارگذاری`: only the sections the move needs
 * (`getTransitionGateSpec`). It opens over a board or a drawer; Escape and the backdrop close only this dialog
 * (`useOverlay` stack), and cancelling leaves the card and any drawer edits exactly as they were.
 */
export function StageGateModal({ item, target, shootingDays, today, onCancel, onConfirm }: StageGateModalProps) {
  const id = useId()
  const titleId = `${id}-title`
  const [spec] = useState(() =>
    target === 'release' ? RELEASE_SPEC(item.stage) : getTransitionGateSpec(item, target),
  )
  const reels = item.track === 'reels' ? item : null

  const [notes, setNotes] = useState('')
  const [revisionDeadline, setRevisionDeadline] = useState<ISODate | null>(null)
  const [shootAssigneeId, setShootAssigneeId] = useState<UserId | null>(reels?.shootAssigneeId ?? null)
  const [editorId, setEditorId] = useState<EditorId | null>(reels?.editorId ?? null)
  const [shootDate, setShootDate] = useState<ISODate | null>(
    () => reels?.shootDate ?? getDefaultShootDate(shootingDays, today),
  )
  const [editDeadline, setEditDeadline] = useState<ISODate | null>(reels?.editDeadline ?? null)
  const [isReserve, setIsReserve] = useState(spec.plan !== 'date' && item.isReserveContent === true)
  const [publishDate, setPublishDate] = useState<ISODate | null>(item.publishDate)
  const [links, setLinks] = useState<GateLinks>(() =>
    Object.fromEntries(spec.links.map((field) => [field.key, field.stored])),
  )
  const [isManual, setIsManual] = useState(reels?.rawFileHandedOffManually === true)
  const [publishedAt, setPublishedAt] = useState<ISODate | null>(today)
  const [errors, setErrors] = useState<GateErrors>({})
  const [isSaving, setIsSaving] = useState(false)

  const clear = (...keys: (keyof GateErrors)[]) =>
    setErrors((current) => ({ ...current, ...Object.fromEntries(keys.map((key) => [key, undefined])) }))

  // Focus lands on the first input still to fill in.
  const focusLink = spec.links.findIndex((field) => field.isRequired && !safeHref(field.stored))
  const hasOptionalStory = spec.links.some((field) => !field.isRequired && isContentPlatform(field.key))
  const isPublishing = spec.publishedAt
  const planChoice: PlanChoice = spec.production ? 'choose' : spec.plan

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // React events bubble through portals: never let this submit reach a drawer's form behind the dialog.
    event.stopPropagation()
    if (isSaving) return

    const next: GateErrors = {}
    const input: TransitionInput = {}

    if (spec.revision) {
      if (!notes.trim()) next.notes = REVISION_NOTES_ERROR
      else input.revision = { notes: notes.trim(), deadline: revisionDeadline }
    }
    if (spec.production) {
      const check = validateProductionSchedule({ shootAssigneeId, editorId, shootDate, editDeadline, isReserve, publishDate })
      Object.assign(next, check.errors)
      if (check.schedule && check.plan) {
        input.schedule = check.schedule
        input.plan = check.plan
      }
    } else if (spec.plan !== 'none') {
      const check = validatePublishPlan(item, { isReserve, publishDate }, spec.plan)
      if (check.error) next.publishDate = check.error
      if (check.plan) input.plan = check.plan
    }
    if (spec.pickEditor) {
      if (!editorId || !EDITOR_IDS.includes(editorId)) next.pickedEditor = SCHEDULE_ERRORS.editor
      else input.editorId = editorId
    }
    if (spec.links.length > 0) {
      const check = validateStageGate(spec.links, links, { manualHandoff: spec.manualHandoff ? isManual : undefined })
      Object.assign(next, check.errors)
      if (check.missingPlatforms.length > 0) next.links = missingPublishLinksMessage(check.missingPlatforms)
      input.links = check.links
      if (spec.manualHandoff) input.manualHandoff = isManual
    }
    if (spec.publishedAt) {
      const error = validatePublishedAt(publishedAt, today)
      if (error) next.publishedAt = error
      else if (publishedAt) input.publishedAt = publishedAt
    }

    setErrors(next)
    if (Object.values(next).some(Boolean)) return
    setIsSaving(true)
    const isSaved = await onConfirm(input)
    // On success the dialog closes and unmounts; only a refusal or a failure keeps it open.
    if (!isSaved) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onCancel}>
      <DialogHeader titleId={titleId} title={gateTitle(item, target, spec)} subtitle={`«${item.title}»`} onClose={onCancel} />
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {spec.revision && (
            <>
              <Field
                label="یادداشت اصلاحات"
                htmlFor={`${id}-notes`}
                isRequired
                error={errors.notes}
                hint="دقیق بنویسید چه چیزی باید تغییر کند؛ کارت به تدوینگر برمی‌گردد."
              >
                <textarea
                  id={`${id}-notes`}
                  rows={4}
                  value={notes}
                  onChange={(event) => {
                    setNotes(event.target.value)
                    clear('notes')
                  }}
                  aria-invalid={Boolean(errors.notes)}
                  className={TEXTAREA_ATTENTION}
                  data-autofocus
                />
              </Field>
              <JalaliDatePicker
                label="ددلاین اصلاح"
                value={revisionDeadline}
                onChange={setRevisionDeadline}
                isClearable
                placeholder="اختیاری"
              />
            </>
          )}

          {spec.production && (
            <GateSection title="تیم و زمان‌بندی تولید">
              <MemberPicker
                label="مسئول روز آفیش (فیلم‌بردار)"
                options={TEAM_IDS}
                value={shootAssigneeId}
                onChange={(value) => {
                  setShootAssigneeId(value)
                  clear('shootAssigneeId')
                }}
              />
              <FieldError message={errors.shootAssigneeId} />
              <MemberPicker
                label="تدوینگر"
                options={EDITOR_IDS}
                value={editorId}
                onChange={(value) => {
                  setEditorId(value)
                  clear('editorId')
                }}
              />
              <FieldError message={errors.editorId} />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <JalaliDatePicker
                  label="تاریخ روز آفیش"
                  value={shootDate}
                  onChange={(value) => {
                    setShootDate(value)
                    clear('shootDate', 'editDeadline', 'publishDate')
                  }}
                  error={errors.shootDate}
                />
                <JalaliDatePicker
                  label="ددلاین تدوین"
                  value={editDeadline}
                  min={shootDate ?? undefined}
                  onChange={(value) => {
                    setEditDeadline(value)
                    clear('editDeadline', 'publishDate')
                  }}
                  error={errors.editDeadline}
                />
              </div>
            </GateSection>
          )}

          {planChoice !== 'none' && (
            <GateSection title="تاریخ انتشار هدف">
              {planChoice === 'choose' && (
                <SegmentedControl
                  label="تاریخ انتشار هدف"
                  isFullWidth
                  value={isReserve ? 'reserve' : 'date'}
                  onChange={(value) => {
                    setIsReserve(value === 'reserve')
                    clear('publishDate')
                  }}
                  options={[
                    { value: 'date', label: 'تعیین تاریخ انتشار' },
                    { value: 'reserve', label: RESERVE_PLAN_LABEL },
                  ]}
                />
              )}
              {isReserve && planChoice === 'choose' ? (
                <p className="rounded-lg bg-subtle px-3 py-2.5 text-xs leading-6 text-ink-secondary">
                  بعد از تایید در «ذخیره‌ها» می‌ماند و تا «ارسال به صف انتشار» تاریخ و مسئول انتشار ندارد.
                </p>
              ) : (
                <JalaliDatePicker
                  label="تاریخ انتشار"
                  value={publishDate}
                  min={(spec.production ? editDeadline : reels?.editDeadline) ?? undefined}
                  onChange={(value) => {
                    setPublishDate(value)
                    clear('publishDate')
                  }}
                  error={errors.publishDate}
                />
              )}
            </GateSection>
          )}

          {spec.pickEditor && (
            <>
              <MemberPicker
                label="تدوینگر"
                options={EDITOR_IDS}
                value={editorId}
                onChange={(value) => {
                  setEditorId(value)
                  clear('pickedEditor')
                }}
              />
              <FieldError message={errors.pickedEditor} />
            </>
          )}

          {spec.links.length > 0 && (
            <div className="space-y-4">
              <p className="flex items-start gap-2 rounded-lg bg-subtle px-3 py-2.5 text-sm leading-6 text-ink-secondary">
                <Link aria-hidden className="mt-1 size-4 shrink-0 text-ink-muted" />
                {isPublishing
                  ? `برای ثبت انتشار، لینک پست هر پلتفرم را وارد کنید.${hasOptionalStory ? ' لینک استوری اختیاری است.' : ''}`
                  : `برای رفتن به «${getStageLabel(item.track, spec.target)}»، این لینک‌ها لازم است.`}
              </p>
              {errors.links && (
                <p role="alert" className="text-xs text-tone-crimson-text">
                  {errors.links}
                </p>
              )}
              {spec.links.map((field, index) => {
                const isRaw = field.key === 'rawFileUrl'
                const isRequired = isRaw && spec.manualHandoff ? !isManual : field.isRequired
                return (
                  <div key={field.key} className="space-y-2">
                    <GateLinkInput
                      id={`${id}-${field.key}`}
                      label={isRaw ? RAW_LINK_LABEL : field.label}
                      value={links[field.key] ?? ''}
                      isRequired={isRequired}
                      hint={!field.isRequired && isContentPlatform(field.key) ? STORY_LINK_HINT : undefined}
                      error={errors[field.key]}
                      isAutofocus={!spec.revision && !spec.production && index === Math.max(0, focusLink)}
                      onChange={(value) => {
                        setLinks((current) => ({ ...current, [field.key]: value }))
                        clear(field.key, 'links')
                      }}
                    />
                    {isRaw && spec.manualHandoff && (
                      <ManualHandoffCheckbox
                        isChecked={isManual}
                        onChange={(value) => {
                          setIsManual(value)
                          clear('rawFileUrl')
                        }}
                      />
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {spec.publishedAt && (
            <JalaliDatePicker
              label={PUBLISHED_AT_LABEL}
              value={publishedAt}
              max={today}
              onChange={(value) => {
                setPublishedAt(value)
                clear('publishedAt')
              }}
              error={errors.publishedAt}
            />
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass(spec.revision ? 'danger' : 'primary')}>
            {submitLabel(target, spec)}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function GateSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 rounded-xl border border-edge bg-subtle/40 p-3.5">
      <h3 className="border-b border-edge-subtle pb-2 text-sm font-semibold text-ink">{title}</h3>
      {children}
    </section>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="-mt-1 text-xs text-tone-crimson-text">
      {message}
    </p>
  )
}

/** `تحویل دستی`: ticked, the raw link may stay empty and the card shows `تحویل دستی`. */
export function ManualHandoffCheckbox({
  isChecked,
  onChange,
  disabled = false,
}: {
  isChecked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-ink-secondary has-[:disabled]:cursor-default">
      <input
        type="checkbox"
        checked={isChecked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 shrink-0 rounded border-edge-strong accent-accent outline-none focus:ring-2 focus:ring-accent-ring focus:outline-none"
      />
      {MANUAL_HANDOFF_LABEL}
    </label>
  )
}

function GateLinkInput({
  id,
  label,
  value,
  isRequired,
  hint,
  error,
  isAutofocus,
  onChange,
}: {
  id: string
  label: string
  value: string
  isRequired: boolean
  hint?: string
  error?: string
  isAutofocus: boolean
  onChange: (value: string) => void
}) {
  const href = safeHref(value)
  return (
    <Field label={label} htmlFor={id} isRequired={isRequired} hint={hint} error={error}>
      <div className="flex gap-2">
        <input
          id={id}
          dir="ltr"
          type="url"
          inputMode="url"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          autoComplete="off"
          className={`${INPUT} text-start`}
          data-autofocus={isAutofocus || undefined}
        />
        {href && (
          <a href={href} {...EXTERNAL_LINK_PROPS} className={`${buttonClass('secondary')} shrink-0`}>
            <ExternalLink aria-hidden className="size-4" />
            باز کردن
          </a>
        )}
      </div>
    </Field>
  )
}
