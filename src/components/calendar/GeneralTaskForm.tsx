import { useId, useState, type FormEvent } from 'react'
import { TASK_AREA_LABELS, TASK_WEIGHT_LABELS } from '../../constants/labels'
import { getUserName, SITE_SUPPORT_OWNER, TEAM_IDS } from '../../constants/team'
import { useApp, useCurrentUser } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { ISODate, TaskArea, TaskWeight, UserId, WeeklyTask } from '../../types'
import { formatJalali } from '../../utils/jalali'
import { containsPasswordLikeText, PASSWORD_GUARD_ERROR } from '../../utils/passwordGuard'
import { createdForMessage } from '../../utils/permissions'
import { SITE_EXECUTOR_IDS } from '../../utils/siteSupport'
import { editTaskPatch, newTask, type TaskDraftValues } from '../../utils/tasks'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { MemberPicker } from '../MemberPicker'
import { ReadOnlyBanner } from '../ReadOnlyBanner'
import { buttonClass, ChipToggle, Field, INPUT, SegmentedControl, TEXTAREA } from '../ui'

const AREAS: readonly TaskArea[] = ['general', 'content', 'sales', 'website']
const AREA_DOTS: Record<TaskArea, string> = {
  general: 'bg-tone-neutral-dot',
  content: 'bg-accent',
  sales: 'bg-tone-emerald-dot',
  website: 'bg-tone-amber-dot',
}
const WEIGHTS: readonly TaskWeight[] = [1, 2, 3]
const WEIGHT_OPTIONS = WEIGHTS.map((weight) => ({ value: String(weight), label: TASK_WEIGHT_LABELS[weight] }))

/** `guard`: the title or the description looks like a password or a login. */
type Errors = Partial<Record<'title' | 'dueDate' | 'guard', string>>

/**
 * The general task form (`کار عمومی`), shared by the calendar modal (new, edit, the day drawer's shortcut, the
 * Wednesday action items) and the `کار عمومی` tab of `+ ثبت سریع`.
 * `isReadOnly`: someone else's task, opened by a member who may only look. Every field is disabled and the
 * footer only closes; the save handler refuses on its own as well, against the stored task.
 */
export function GeneralTaskForm({
  task,
  defaultDate,
  isReadOnly = false,
  hideAreaPicker = false,
  onDone,
}: {
  task: WeeklyTask | null
  defaultDate: ISODate | null
  isReadOnly?: boolean
  /** When true (meeting action-item edit), omits the category picker; legacy `سایت` tasks show a read-only lock badge. */
  hideAreaPicker?: boolean
  onDone: () => void
}) {
  const { data, create, update } = useApp()
  const currentUser = useCurrentUser()
  const { ensureCanMutate, canAccessSite, ensureTaskAssignment } = usePermissions()
  const toast = useToast()
  const id = useId()

  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [area, setArea] = useState<TaskArea>(task?.area ?? 'general')
  const [assigneeId, setAssigneeId] = useState<UserId>(task?.assigneeId ?? currentUser.id)
  // Hard cross-guard: `سایت` is hidden when داوری is selected, and داوری is hidden when `سایت` is selected.
  const areas = AREAS.filter((option) => option !== 'website' || canAccessSite || task?.area === 'website').filter(
    (option) => option !== 'website' || assigneeId !== 'davari',
  )
  const [dueDate, setDueDate] = useState<ISODate | null>(task ? task.dueDate : defaultDate)
  const [weight, setWeight] = useState<TaskWeight>(task?.weight ?? 2)
  const [errors, setErrors] = useState<Errors>({})
  const [isSaving, setIsSaving] = useState(false)
  const assigneeOptions = area === 'website' ? SITE_EXECUTOR_IDS : TEAM_IDS
  const effectiveAssigneeId = assigneeOptions.includes(assigneeId) ? assigneeId : SITE_SUPPORT_OWNER

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving || isReadOnly) return
    // The stored task, not the form: a member may hand their own task on, never take someone else's.
    const stored = task ? (data.tasks.find((candidate) => candidate.id === task.id) ?? task) : null
    if (stored && !ensureCanMutate(stored.assigneeId)) return

    const nextErrors: Errors = {
      title: title.trim() ? undefined : 'عنوان کار را وارد کنید.',
      dueDate: dueDate ? undefined : 'تاریخ انجام را انتخاب کنید.',
      guard: containsPasswordLikeText(title, description) ? PASSWORD_GUARD_ERROR : undefined,
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean) || !dueDate) return
    if (!ensureTaskAssignment(area, effectiveAssigneeId)) return

    const values: TaskDraftValues = { title, description, area, assigneeId: effectiveAssigneeId, dueDate, weight }
    const trimmedTitle = title.trim()
    setIsSaving(true)
    try {
      if (stored) {
        await update('tasks', stored.id, editTaskPatch(values), 'جزئیات کار ویرایش شد')
        toast.success(
          effectiveAssigneeId === stored.assigneeId
            ? 'کار ویرایش شد.'
            : `«${trimmedTitle}» به ${getUserName(effectiveAssigneeId)} سپرده شد.`,
        )
      } else {
        await create('tasks', newTask(values))
        toast.success(
          createdForMessage(`«${trimmedTitle}»`, effectiveAssigneeId, currentUser.id) ??
            `«${trimmedTitle}» برای ${formatJalali(dueDate, 'short')} ثبت شد.`,
        )
      }
      onDone()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {isReadOnly && task && <ReadOnlyBanner assigneeId={task.assigneeId} />}

        <fieldset disabled={isReadOnly} className="m-0 min-w-0 space-y-4 border-0 p-0">
          <Field label="عنوان کار" htmlFor={`${id}-name`} isRequired error={errors.title}>
            <input
              id={`${id}-name`}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                setErrors((current) => ({ ...current, title: undefined, guard: undefined }))
              }}
              aria-invalid={Boolean(errors.title)}
              autoComplete="off"
              className={INPUT}
              data-autofocus={isReadOnly ? undefined : true}
            />
          </Field>

          <Field label="توضیحات (اختیاری)" htmlFor={`${id}-description`}>
            <textarea
              id={`${id}-description`}
              rows={3}
              value={description}
              placeholder="جزئیات، نکات تکمیلی یا چک‌لیست کوتاه..."
              onChange={(event) => {
                setDescription(event.target.value)
                setErrors((current) => ({ ...current, guard: undefined }))
              }}
              aria-invalid={Boolean(errors.guard)}
              className={TEXTAREA}
            />
          </Field>
          {errors.guard && (
            <p
              role="alert"
              className="rounded-lg bg-tone-crimson-bg px-3 py-2 text-sm text-tone-crimson-text ring-1 ring-tone-crimson-border ring-inset"
            >
              {errors.guard}
            </p>
          )}

          {hideAreaPicker ? (
            task?.area === 'website' ? (
              <div className="flex items-center gap-2 rounded-lg bg-tone-sky-bg px-3 py-2 text-xs text-tone-sky-text ring-1 ring-tone-sky-border ring-inset">
                <span className="font-semibold">تگ سایت</span>
                <span>این کار قدیمی در حوزه سایت ثبت شده و به داوری قابل واگذاری نیست.</span>
              </div>
            ) : null
          ) : (
            <div role="group" aria-label="حوزه کار">
              <p className="mb-1.5 text-sm font-medium text-ink-secondary">حوزه کار</p>
              <div className="flex flex-wrap gap-1.5">
                {areas.map((option) => (
                  <ChipToggle key={option} isSelected={area === option} onClick={() => setArea(option)}>
                    <span aria-hidden className={`size-2 shrink-0 rounded-full ${AREA_DOTS[option]}`} />
                    {TASK_AREA_LABELS[option]}
                  </ChipToggle>
                ))}
              </div>
            </div>
          )}

          <MemberPicker
            label="مسئول"
            options={assigneeOptions}
            value={effectiveAssigneeId}
            onChange={(value) => value && setAssigneeId(value)}
          />

          {/* Someone else's task: `حجم کار` is left out entirely (not just disabled), so the date takes the row. */}
          <div className={`grid grid-cols-1 gap-4 ${isReadOnly ? '' : 'sm:grid-cols-2'}`}>
            <JalaliDatePicker
              label="تاریخ انجام"
              value={dueDate}
              onChange={(value) => {
                setDueDate(value)
                setErrors((current) => ({ ...current, dueDate: undefined }))
              }}
              error={errors.dueDate}
            />
            {!isReadOnly && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-ink-secondary">حجم کار</p>
                <SegmentedControl
                  label="حجم کار"
                  options={WEIGHT_OPTIONS}
                  value={String(weight)}
                  onChange={(value) => setWeight(WEIGHTS.find((option) => String(option) === value) ?? 2)}
                  isFullWidth
                />
              </div>
            )}
          </div>
        </fieldset>
      </div>

      <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
        {isReadOnly ? (
          <button type="button" onClick={onDone} className={buttonClass('secondary')} data-autofocus>
            بستن
          </button>
        ) : (
          <>
            <button type="button" onClick={onDone} className={buttonClass('ghost')}>
              انصراف
            </button>
            <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
              {task ? 'ذخیره تغییرات' : 'ثبت کار'}
            </button>
          </>
        )}
      </div>
    </form>
  )
}
