import { Check, Download, Eraser, RotateCcw, Upload, type LucideIcon } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import type { BackupCounts, BackupParseResult } from '../utils/backup'
import { toPersianDigits } from '../utils/format'
import { formatJalaliDateTime } from '../utils/jalali'
import { DialogHeader, Modal } from './Dialog'
import { buttonClass } from './ui'

/**
 * The data tools' confirmation dialogs and menu rows. The actions and the state live in `useDataTools`,
 * whose dialogs are mounted at the layout root.
 */

export interface DataToolActions {
  /**
   * The full JSON backup, its restore and the clean start carry or erase every figure and site record:
   * `بیک‌محمدلو` only (`canUseFullBackup`).
   */
  canUseFullBackup: boolean
  /** Resetting the entire workspace back to demo seed data: `بیک‌محمدلو` only (`canResetDemoData`). */
  canResetDemoData: boolean
  exportBackup: () => void
  chooseBackupFile: () => void
  openDemoReset: () => void
  openCleanStart: () => void
}

const COUNT_LABELS: Partial<Record<keyof BackupCounts, string>> = {
  content: 'محتوا',
  leads: 'سرنخ و مشتری',
  tasks: 'کار',
  meetings: 'جلسه چهارشنبه',
  wiki: 'یادداشت پایگاه دانش',
  expenses: 'هزینه',
}

function DialogFooter({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      {children}
    </div>
  )
}

/** A confirm button that stays disabled while its action runs, so a double click never runs it twice. */
function ConfirmButton({
  onConfirm,
  className,
  children,
}: {
  onConfirm: () => Promise<void>
  className: string
  children: ReactNode
}) {
  const [isBusy, setIsBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={isBusy}
      onClick={async () => {
        if (isBusy) return
        setIsBusy(true)
        try {
          await onConfirm()
        } finally {
          setIsBusy(false)
        }
      }}
      className={className}
    >
      {children}
    </button>
  )
}

export function RestoreDialog({
  result,
  onClose,
  onConfirm,
}: {
  result: Extract<BackupParseResult, { ok: true }>
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const titleId = useId()
  const counts = (Object.entries(result.counts) as [keyof BackupCounts, number][]).filter(
    ([key]) => key !== 'phaseZero',
  )

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader titleId={titleId} title="بازیابی از پشتیبان" onClose={onClose} />
      <div className="space-y-3 overflow-y-auto px-5 py-5 text-sm leading-7 text-slate-700">
        <p>
          {result.exportedAt
            ? `پشتیبان تاریخ ${formatJalaliDateTime(result.exportedAt)}`
            : 'تاریخ ساخت این پشتیبان مشخص نیست.'}
        </p>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {counts.map(([key, count]) => (
            <li key={key} className="rounded-lg bg-slate-50 px-3 py-2">
              <span className="block text-xs text-slate-500">{COUNT_LABELS[key]}</span>
              <span className="font-semibold text-slate-900 tabular-nums">{toPersianDigits(count)}</span>
            </li>
          ))}
        </ul>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ring-1 ring-amber-600/20 ring-inset">
          همه داده‌های فعلی پنل با این پشتیبان جایگزین می‌شود. اگر لازم است، اول از وضعیت فعلی پشتیبان بگیرید.
        </p>
      </div>
      <DialogFooter>
        <button type="button" onClick={onClose} className={buttonClass('ghost')} data-autofocus>
          انصراف
        </button>
        <ConfirmButton onConfirm={onConfirm} className={buttonClass('primary')}>
          <Upload aria-hidden className="size-4" />
          جایگزینی با پشتیبان
        </ConfirmButton>
      </DialogFooter>
    </Modal>
  )
}

/**
 * Confirms replacing every record (demo data reset, clean start). Offers `اول پشتیبان بگیر` first, and says
 * plainly that only a backup brings the current data back.
 */
export function ReplaceDialog({
  title,
  confirmLabel,
  confirmIcon: ConfirmIcon,
  onBackup,
  onClose,
  onConfirm,
  children,
}: {
  title: string
  confirmLabel: string
  confirmIcon: LucideIcon
  /** `اول پشتیبان بگیر`; left out for a member who has no full backup. */
  onBackup?: () => boolean
  onClose: () => void
  onConfirm: () => Promise<void>
  children: ReactNode
}) {
  const titleId = useId()
  const [hasBackup, setHasBackup] = useState(false)

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader titleId={titleId} title={title} onClose={onClose} />
      <div className="space-y-3 overflow-y-auto px-5 py-5 text-sm leading-7 text-slate-700">
        {children}
        {onBackup && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <button
            type="button"
            onClick={() => setHasBackup(onBackup() || hasBackup)}
            className={buttonClass('secondary', 'sm')}
            data-autofocus
          >
            <Download aria-hidden className="size-3.5" />
            اول پشتیبان بگیر
          </button>
          {hasBackup && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check aria-hidden className="size-3.5" />
              پشتیبان ذخیره شد
            </span>
          )}
        </div>
        )}
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800 ring-1 ring-rose-600/20 ring-inset">
          {onBackup ? 'این کار برگشت‌پذیر نیست، مگر با بازیابی از یک فایل پشتیبان.' : 'این کار برگشت‌پذیر نیست.'}
        </p>
      </div>
      <DialogFooter>
        <button type="button" onClick={onClose} className={buttonClass('ghost')}>
          انصراف
        </button>
        <ConfirmButton onConfirm={onConfirm} className={buttonClass('danger')}>
          <ConfirmIcon aria-hidden className="size-4" />
          {confirmLabel}
        </ConfirmButton>
      </DialogFooter>
    </Modal>
  )
}

/** The four actions as menu rows, for the dark profile popover and the dark `بیشتر` drawer. */
export function DataToolsMenu({
  actions,
  onPicked,
  size,
}: {
  actions: DataToolActions
  /** Closes the menu first; the action then runs from the layout root. */
  onPicked: () => void
  size: 'popover' | 'drawer'
}) {
  const base =
    size === 'drawer'
      ? 'flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-sm text-slate-300'
      : 'flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-sm text-slate-300'
  const row = `${base} ${size === 'drawer' ? 'hover:bg-slate-800/80' : 'hover:bg-slate-700/60'} hover:text-white`
  const danger = `${base} hover:bg-rose-500/15 hover:text-rose-200`
  const icon = size === 'drawer' ? 'size-5 text-slate-500' : 'size-4 text-slate-400'
  const pick = (action: () => void) => () => {
    onPicked()
    action()
  }

  if (!actions.canUseFullBackup && !actions.canResetDemoData) return null

  return (
    <div role="group" aria-label="داده‌ها">
      <p className="px-2 pb-1 text-xs text-slate-500">داده‌ها</p>
      {actions.canUseFullBackup && (
        <>
          <button type="button" onClick={pick(actions.exportBackup)} className={row}>
            <Download aria-hidden className={icon} />
            پشتیبان‌گیری (JSON)
          </button>
          <button type="button" onClick={pick(actions.chooseBackupFile)} className={row}>
            <Upload aria-hidden className={icon} />
            بازیابی از پشتیبان
          </button>
        </>
      )}
      {actions.canResetDemoData && (
        <button type="button" onClick={pick(actions.openDemoReset)} className={danger}>
          <RotateCcw aria-hidden className={icon} />
          ریست داده‌های آزمایشی
        </button>
      )}
      {actions.canUseFullBackup && (
        <button type="button" onClick={pick(actions.openCleanStart)} className={danger}>
          <Eraser aria-hidden className={icon} />
          پاکسازی برای شروع واقعی
        </button>
      )}
    </div>
  )
}
