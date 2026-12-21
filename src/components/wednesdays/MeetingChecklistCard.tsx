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
import { buttonClass, CARD, INPUT } from '../ui'

interface MeetingChecklistCardProps {
  meeting: WednesdayMeeting | null
  isCurrent: boolean
  onChange: (patchOf: (current: WednesdayMeeting) => EntityPatch<'meetings'>, note?: string) => Promise<WednesdayMeeting>
}

/**
 * Weekly checklist for بیک‌محمدلو only (steps 1..6 summing to 2 hours + ad-hoc weekly topics).
 * Stored on the session's `WednesdayMeeting` record so each new week starts cleanly unchecked.
 */
export function MeetingChecklistCard({ meeting, isCurrent, onChange }: MeetingChecklistCardProps) {
  const inputId = useId()
  const { ensureCanEditMeetingMinutes } = usePermissions()
  const toast = useToast()
  const [newTopic, setNewTopic] = useState('')
  const checks = meeting?.agendaChecks ?? {}
  const customItems = meeting?.customAgendaItems ?? []
  const totalCount = FIXED_AGENDA_STEPS.length + customItems.length
  const doneCount =
    FIXED_AGENDA_STEPS.filter((step) => checks[step.id]).length + customItems.filter((item) => item.done).length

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

  return (
    <section aria-label="چک‌لیست اجرای جلسه دو ساعته" className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ListChecks aria-hidden className="size-4 text-indigo-600" />
          چک‌لیست اجرای جلسه (۲ ساعت)
        </h3>
        <StatusPill tone={doneCount === totalCount && totalCount > 0 ? 'emerald' : 'slate'}>
          {toPersianDigits(`${doneCount} از ${totalCount}`)}
        </StatusPill>
      </div>

      <div className="grid grid-cols-1 gap-1 p-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIXED_AGENDA_STEPS.map((step) => {
          const isChecked = Boolean(checks[step.id])
          return (
            <div
              key={step.id}
              className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/50 px-2.5 py-1.5"
            >
              <TaskCheckbox
                shape="circle"
                isChecked={isChecked}
                label={step.title}
                ownerId={EMPLOYER_LIAISON}
                isLocked={!isCurrent}
                onToggle={() => toggleFixed(step.id)}
                className="size-8"
              />
              <span
                className={`min-w-0 flex-1 text-xs leading-5 ${isChecked ? 'text-slate-400 line-through' : 'font-medium text-slate-800'}`}
              >
                {toPersianDigits(`${step.number}. ${step.title}`)}
              </span>
              <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                {toPersianDigits(`${step.durationMinutes} دقیقه`)}
              </span>
            </div>
          )
        })}
      </div>

      {(customItems.length > 0 || isCurrent) && (
        <div className="space-y-2 border-t border-slate-100 px-4 py-3">
          {customItems.length > 0 && (
            <ul className="space-y-1.5">
              {customItems.map((item) => (
                <li key={item.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1">
                  <TaskCheckbox
                    shape="circle"
                    isChecked={item.done}
                    label={item.text}
                    ownerId={EMPLOYER_LIAISON}
                    isLocked={!isCurrent}
                    onToggle={() => toggleCustom(item.id)}
                    className="size-8"
                  />
                  <span
                    className={`min-w-0 flex-1 text-xs break-words ${item.done ? 'text-slate-400 line-through' : 'text-slate-800'}`}
                  >
                    {item.text}
                  </span>
                  {isCurrent && (
                    <button
                      type="button"
                      onClick={() => removeCustom(item.id)}
                      aria-label={`حذف «${item.text}»`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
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
              <button type="submit" disabled={!newTopic.trim()} className={buttonClass('secondary', 'sm')}>
                <Plus aria-hidden className="size-3.5" />
                افزودن موضوع
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  )
}
