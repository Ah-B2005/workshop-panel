import { ListChecks, Plus, Rocket } from 'lucide-react'
import { useState } from 'react'
import { PHASE_ZERO_GROUP_LABELS, PHASE_ZERO_GROUPS } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { PhaseZeroGroup, PhaseZeroItem } from '../../types'
import { isActive } from '../../utils/entities'
import { toPersianDigits } from '../../utils/format'
import { nowISO } from '../../utils/jalali'
import { DeadlinePill } from '../DeadlinePill'
import { MeterBar } from '../KpiCard'
import { StatusPill } from '../StatusPill'
import { TaskCheckbox } from '../TaskCheckbox'
import { buttonClass, CARD, ChipToggle, EmptyState, SegmentedControl } from '../ui'
import {
  ItemActions,
  MemberEmblem,
  NoMatch,
  SCROLL_STRIP,
  TabToolbar,
  TrashList,
  TrashToggle,
} from '../website/WebsiteParts'
import { PhaseZeroItemModal, type PhaseZeroModalState } from './PhaseZeroItemModal'

type StatusFilter = 'all' | 'open' | 'done'
type GroupFilter = PhaseZeroGroup | 'all'

const STATUS_FILTERS = [
  { value: 'all', label: 'همه' },
  { value: 'open', label: 'باقی‌مانده' },
  { value: 'done', label: 'انجام‌شده' },
] as const

const GROUP_FILTERS = [
  { value: 'all', label: 'همه دسته‌ها' },
  ...PHASE_ZERO_GROUPS.map((group) => ({ value: group, label: PHASE_ZERO_GROUP_LABELS[group] })),
] as const

/** Open before done; then by due date (undated last), then in checklist order. */
function compareItems(a: PhaseZeroItem, b: PhaseZeroItem): number {
  return (
    Number(a.isDone) - Number(b.isDone) ||
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
    a.order - b.order
  )
}

/**
 * `چک‌لیست فاز صفر`: everything to set up in the first 40 days, by area. Anyone may add an item for anyone;
 * ticking, editing, deleting and restoring an item is for its assignee or the project manager.
 */
export function PhaseZeroTab() {
  const { data, update, softDelete, restore } = useApp()
  const { canMutate, ensureCanMutate } = usePermissions()
  const toast = useToast()
  const today = useToday()
  const [status, setStatus] = useState<StatusFilter>('all')
  const [group, setGroup] = useState<GroupFilter>('all')
  const [isTrashOpen, setIsTrashOpen] = useState(false)
  const [modal, setModal] = useState<PhaseZeroModalState | null>(null)

  const live = data.phaseZero.filter(isActive)
  const trashed = data.phaseZero
    .filter((item) => !isActive(item))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
  const doneCount = live.filter((item) => item.isDone).length
  const overdueCount = live.filter((item) => !item.isDone && item.dueDate !== null && item.dueDate < today).length
  const shown = live
    .filter(
      (item) =>
        (status === 'all' || (status === 'done') === item.isDone) && (group === 'all' || item.group === group),
    )
    .sort(compareItems)

  const toggle = async (item: PhaseZeroItem) => {
    if (!ensureCanMutate(item.assigneeId)) return
    try {
      await update(
        'phaseZero',
        item.id,
        item.isDone ? { isDone: false, completedAt: null } : { isDone: true, completedAt: nowISO() },
        item.isDone ? 'به باقی‌مانده‌ها برگشت' : 'انجام شد',
      )
      if (!item.isDone) toast.success(`«${item.title}» انجام شد.`)
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
    }
  }

  const restoreItem = async (item: PhaseZeroItem) => {
    // Also the undo of a delete: checked again with whoever is signed in by then.
    if (!ensureCanMutate(item.assigneeId)) return
    try {
      await restore('phaseZero', item.id)
      toast.success(`«${item.title}» بازیابی شد.`)
    } catch {
      toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
    }
  }

  const remove = async (item: PhaseZeroItem) => {
    if (!ensureCanMutate(item.assigneeId)) return
    try {
      await softDelete('phaseZero', item.id)
      toast.success(`«${item.title}» به سطل زباله رفت.`, { label: 'بازگردانی', onClick: () => restoreItem(item) })
    } catch {
      toast.error('انتقال به سطل زباله انجام نشد.')
    }
  }

  const addButton = (
    <button
      type="button"
      onClick={() => setModal({ item: null, group: group === 'all' ? 'workshop' : group })}
      className={buttonClass('primary', 'sm')}
    >
      <Plus aria-hidden className="size-3.5" />
      مورد جدید
    </button>
  )

  return (
    <div className="space-y-4">
      <ProgressCard done={doneCount} total={live.length} overdue={overdueCount} items={live} />

      <TabToolbar
        filters={
          <>
            <div className={SCROLL_STRIP}>
              <SegmentedControl label="فیلتر وضعیت" options={STATUS_FILTERS} value={status} onChange={setStatus} />
            </div>
            {/* Five long area names: wrapping pills, so none hides off screen on a phone. */}
            <div role="group" aria-label="فیلتر دسته" className="flex flex-wrap gap-1.5">
              {GROUP_FILTERS.map((option) => (
                <ChipToggle
                  key={option.value}
                  isSelected={group === option.value}
                  onClick={() => setGroup(option.value)}
                >
                  {option.label}
                </ChipToggle>
              ))}
            </div>
          </>
        }
        actions={
          <>
            <TrashToggle count={trashed.length} isOpen={isTrashOpen} onToggle={() => setIsTrashOpen((open) => !open)} />
            {addButton}
          </>
        }
      />

      {isTrashOpen ? (
        <TrashList
          items={trashed}
          isReadOnly={false}
          canRestore={(item) => canMutate(item.assigneeId)}
          onRestore={restoreItem}
        />
      ) : live.length === 0 ? (
        <div className={CARD}>
          <EmptyState
            icon={Rocket}
            title="چک‌لیست فاز صفر خالی است"
            description="کارهای راه‌اندازی ۴۰ روز اول را در چهار دسته اینجا ثبت کنید تا پیشرفت تیم دیده شود."
            action={addButton}
          />
        </div>
      ) : shown.length === 0 ? (
        <NoMatch />
      ) : (
        <ul className={`${CARD} divide-y divide-slate-100`}>
          {shown.map((item) => {
            const canChange = canMutate(item.assigneeId)
            return (
              <li key={item.id} className="flex items-start gap-2 px-4 py-3">
                <TaskCheckbox
                  shape="circle"
                  isChecked={item.isDone}
                  label={
                    item.isDone ? `برگرداندن «${item.title}» به باقی‌مانده‌ها` : `علامت انجام برای «${item.title}»`
                  }
                  isLocked={!canChange}
                  ownerId={item.assigneeId}
                  onToggle={() => toggle(item)}
                  className="-ms-1.5 size-9"
                />
                <div className="min-w-0 flex-1 pt-1.5">
                  <p
                    className={`text-sm break-words ${item.isDone ? 'text-slate-400 line-through' : 'font-medium text-slate-800'}`}
                  >
                    {item.title}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <StatusPill tone="slate">{PHASE_ZERO_GROUP_LABELS[item.group]}</StatusPill>
                    <DeadlinePill date={item.dueDate} isSettled={item.isDone} today={today} />
                  </div>
                  {item.note.trim() && (
                    <p className="mt-1.5 text-xs leading-6 break-words whitespace-pre-line text-slate-500">
                      {item.note.trim()}
                    </p>
                  )}
                </div>
                <span className="flex shrink-0 items-center gap-2">
                  <MemberEmblem userId={item.assigneeId} />
                  {canChange && (
                    <ItemActions title={item.title} onEdit={() => setModal({ item })} onDelete={() => remove(item)} />
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {modal && <PhaseZeroItemModal state={modal} onClose={() => setModal(null)} />}
    </div>
  )
}

function ProgressCard({
  done,
  total,
  overdue,
  items,
}: {
  done: number
  total: number
  overdue: number
  items: readonly PhaseZeroItem[]
}) {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0
  return (
    <section aria-label="پیشرفت فاز صفر" className={`${CARD} p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100 ring-inset">
            <ListChecks aria-hidden className="size-4.5" />
          </span>
          <div>
            <p className="text-base font-bold text-slate-900">
              {toPersianDigits(`${done} از ${total} مورد انجام شده`)}
            </p>
            <p className="text-xs text-slate-500">{toPersianDigits(`${percent}٪ از چک‌لیست راه‌اندازی`)}</p>
          </div>
        </div>
        {overdue > 0 && <StatusPill tone="rose">{toPersianDigits(`${overdue} مورد عقب‌افتاده`)}</StatusPill>}
      </div>
      <div className="mt-3">
        <MeterBar
          max={total}
          label={toPersianDigits(`${done} از ${total} مورد انجام شده`)}
          segments={[{ value: done, className: 'bg-emerald-500' }]}
        />
      </div>
      {total > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          {PHASE_ZERO_GROUPS.map((group) => {
            const inGroup = items.filter((item) => item.group === group)
            return (
              <div key={group} className="rounded-lg bg-slate-50 px-2.5 py-2">
                <dt className="text-slate-500">{PHASE_ZERO_GROUP_LABELS[group]}</dt>
                <dd className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                  {toPersianDigits(`${inGroup.filter((item) => item.isDone).length} از ${inGroup.length}`)}
                </dd>
              </div>
            )
          })}
        </dl>
      )}
    </section>
  )
}
