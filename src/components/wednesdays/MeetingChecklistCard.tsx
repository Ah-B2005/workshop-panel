import { ListChecks, Plus, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { EMPLOYER_LIAISON } from '../../constants/team'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { CustomAgendaItem, EntityPatch, WednesdayMeeting } from '../../types'
import { toPersianDigits } from '../../utils/format'
import { createId } from '../../utils/id'
import { FIXED_AGENDA_STEPS } from '../../utils/wednesdayMeeting'
import { StatusPill } from '../StatusPill'
import { TaskCheckbox } from '../TaskCheckbox'
import { AccordionSection, buttonClass, INPUT } from '../ui'

interface MeetingChecklistCardProps {
  meeting: WednesdayMeeting | null
  isCurrent: boolean
  onChange: (patchOf: (current: WednesdayMeeting) => EntityPatch<'meetings'>, note?: string) => Promise<WednesdayMeeting>
}

export function MeetingChecklistCard({ meeting, isCurrent, onChange }: MeetingChecklistCardProps) {
  const inputId = useId()
  const { ensureCanEditMeetingMinutes } = usePermissions()
  const toast = useToast()
  const [newTopic, setNewTopic] = useState('')
  const [isOpen, setIsOpen] = useState(isCurrent)
  const checks = meeting?.agendaChecks ?? {}
  const customItems = meeting?.customAgendaItems ?? []
  const totalCount = FIXED_AGENDA_STEPS.length + customItems.length
  const doneCount =
    FIXED_AGENDA_STEPS.filter((step) => checks[step.id]).length + customItems.filter((item) => item.done).length
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0

  const runChange = (
    patchOf: (current: WednesdayMeeting) => EntityPatch<'meetings'>,
    note: string,
  ) => {
    if (!ensureCanEditMeetingMinutes()) return
    void onChange(patchOf, note).catch(() => {
      toast.error('ذخیره چک‌لیست جلسه انجام نشد. دوباره تلاش کنید.')
    })
  }

  const toggleFixed = (stepId: string) => {
    runChange(
      (current) => ({
        agendaChecks: { ...(current.agendaChecks ?? {}), [stepId]: !current.agendaChecks?.[stepId] },
      }),
      'چک‌لیست جلسه به‌روز شد',
    )
  }

  const toggleCustom = (itemId: string) => {
    runChange(
      (current) => ({
        customAgendaItems: (current.customAgendaItems ?? []).map((item) =>
          item.id === itemId ? { ...item, done: !item.done } : item,
        ),
      }),
      'موضوع جلسه به‌روز شد',
    )
  }

  const removeCustom = (itemId: string) => {
    runChange(
      (current) => ({
        customAgendaItems: (current.customAgendaItems ?? []).filter((item) => item.id !== itemId),
      }),
      'موضوع از دستور جلسه حذف شد',
    )
  }

  const addCustom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!ensureCanEditMeetingMinutes()) return
    const trimmed = newTopic.trim()
    if (!trimmed) return
    const item: CustomAgendaItem = { id: createId(), text: trimmed, done: false }
    setNewTopic('')
    runChange(
      (current) => ({
        customAgendaItems: [...(current.customAgendaItems ?? []), item],
      }),
      'موضوع جدید به دستور جلسه اضافه شد',
    )
  }

  // Highlight the first unchecked step so the host sees the active agenda block immediately on screen-share.
  const activeStep = FIXED_AGENDA_STEPS.find((step) => !checks[step.id]) ?? null
  const activeStepId = activeStep?.id ?? null

  return (
    <AccordionSection
      icon={ListChecks}
      title="چک‌لیست اجرای جلسه (۲ ساعت)"
      ariaLabel="چک‌لیست اجرای جلسه دو ساعته"
      isOpen={isOpen}
      onToggle={() => setIsOpen((current) => !current)}
      className="shadow-card"
      headerClassName="px-4 sm:px-5"
      bodyClassName="p-0"
      summary={
        <>
          {!isOpen && activeStep && (
            <span className="hidden max-w-44 truncate text-[11px] font-medium text-ink-muted sm:inline">
              {toPersianDigits(`${activeStep.number}. ${activeStep.title}`)}
            </span>
          )}
          <StatusPill tone={doneCount === totalCount && totalCount > 0 ? 'emerald' : 'indigo'}>
            {toPersianDigits(`${doneCount} از ${totalCount}`)}
          </StatusPill>
        </>
      }
      subHeader={
        <div className="border-b border-edge-subtle px-4 py-2 sm:px-5">
          <div className="meter-track-layered h-2.5 overflow-hidden rounded-full">
            <div
              className="relative h-full overflow-hidden rounded-full bg-accent transition-[width] duration-300 meter-fill-reveal meter-shimmer-sweep"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-2 p-3.5 sm:grid-cols-2 lg:grid-cols-3 sm:p-4">
        {FIXED_AGENDA_STEPS.map((step) => {
          const isChecked = Boolean(checks[step.id])
          const isActiveStep = !isChecked && step.id === activeStepId
          return (
            <div
              key={step.id}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-[background-color,border-color] duration-150 ${
                isActiveStep
                  ? 'border-accent-border bg-accent-soft'
                  : isChecked
                    ? 'border-edge-subtle bg-subtle/50'
                    : 'border-edge bg-surface'
              }`}
            >
              <TaskCheckbox
                shape="circle"
                isChecked={isChecked}
                label={step.title}
                ownerId={EMPLOYER_LIAISON}
                isLocked={!isCurrent}
                onToggle={() => toggleFixed(step.id)}
                className="size-11 sm:size-8"
              />
              <span
                className={`flex min-w-0 flex-1 items-center gap-1.5 text-xs leading-5 ${
                  isChecked
                    ? 'text-ink-muted line-through'
                    : isActiveStep
                      ? 'font-semibold text-ink'
                      : 'font-medium text-ink-secondary'
                }`}
              >
                {isActiveStep && (
                  <span aria-hidden className="relative flex size-1.5 shrink-0 items-center justify-center">
                    <span className="absolute inset-0 rounded-full bg-accent motion-safe:animate-pulse-calm" />
                    <span className="relative size-1.5 rounded-full bg-accent" />
                  </span>
                )}
                <span className="truncate">{toPersianDigits(`${step.number}. ${step.title}`)}</span>
              </span>
              <span className="shrink-0 rounded-md border border-edge bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary tabular-nums">
                {toPersianDigits(`${step.durationMinutes} دقیقه`)}
              </span>
            </div>
          )
        })}
      </div>

      {(customItems.length > 0 || isCurrent) && (
        <div className="space-y-2.5 border-t border-edge-subtle px-4 py-3 sm:px-5">
          {customItems.length > 0 && (
            <ul className="space-y-1.5">
              {customItems.map((item) => (
                <li key={item.id} className="flex items-center gap-2 rounded-lg border border-edge-subtle bg-subtle px-2.5 py-1">
                  <TaskCheckbox
                    shape="circle"
                    isChecked={item.done}
                    label={item.text}
                    ownerId={EMPLOYER_LIAISON}
                    isLocked={!isCurrent}
                    onToggle={() => toggleCustom(item.id)}
                    className="size-11 sm:size-8"
                  />
                  <span
                    className={`min-w-0 flex-1 text-xs break-words ${item.done ? 'text-ink-muted line-through' : 'text-ink'}`}
                  >
                    {item.text}
                  </span>
                  {isCurrent && (
                    <button
                      type="button"
                      onClick={() => removeCustom(item.id)}
                      aria-label={`حذف «${item.text}»`}
                      className="flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-[background-color,color] duration-150 hover:bg-tone-crimson-bg hover:text-tone-crimson-text sm:size-8"
                    >
                      <Trash2 aria-hidden className="size-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {isCurrent && (
            <form onSubmit={addCustom} className="flex flex-col gap-2 sm:flex-row">
              <label htmlFor={inputId} className="sr-only">
                افزودن موضوع دلخواه به جلسه
              </label>
              <input
                id={inputId}
                value={newTopic}
                onChange={(event) => setNewTopic(event.target.value)}
                placeholder="افزودن موضوع ویژه این هفته..."
                autoComplete="off"
                className={INPUT}
              />
              <button
                type="submit"
                disabled={!newTopic.trim()}
                className={`${buttonClass('secondary', 'sm')} min-h-11 border-edge-strong disabled:opacity-65 sm:min-h-8`}
              >
                <Plus aria-hidden className="size-3.5" />
                افزودن موضوع
              </button>
            </form>
          )}
        </div>
      )}
    </AccordionSection>
  )
}
