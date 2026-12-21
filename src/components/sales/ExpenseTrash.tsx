import { ArchiveRestore, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { GLOSSARY } from '../../constants/labels'
import { usePermissions } from '../../hooks/usePermissions'
import type { ExpenseEntry } from '../../types'
import { formatToman } from '../../utils/format'
import { formatJalaliDateTime } from '../../utils/jalali'
import { buttonClass, EmptyState } from '../ui'
import { useExpenseActions } from './useExpenseActions'

/**
 * Expenses in the trash. The caller passes only the ones the member may act on (their own; every one for the
 * project manager). `حذف دائمی` asks once inline, then removes the record for good; restore and remove both
 * check ownership again when they run.
 */
export function ExpenseTrash({ entries }: { entries: readonly ExpenseEntry[] }) {
  const { canMutateExpense } = usePermissions()
  const { restoreFromTrash, deleteForever } = useExpenseActions()
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const rows = [...entries].sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={Trash2}
        title={`${GLOSSARY.trash} خالی است`}
        description="هزینه‌هایی که به سطل زباله می‌روند اینجا می‌مانند تا بازیابی یا برای همیشه حذف شوند."
      />
    )
  }

  return (
    <ul className="divide-y divide-edge-subtle border-t border-edge-subtle">
      {rows.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium break-words text-ink">{entry.title}</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {formatToman(entry.amount)}
              {entry.deletedAt && ` · حذف در ${formatJalaliDateTime(entry.deletedAt, 'short')}`}
            </p>
          </div>
          {canMutateExpense(entry) &&
            (confirmingId === entry.id ? (
              <div role="alertdialog" aria-label="حذف دائمی" className="flex flex-wrap items-center gap-2">
                <p className="text-xs text-tone-crimson-text">برای همیشه حذف شود؟ بازگشت ندارد.</p>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteForever(entry)
                    setConfirmingId(null)
                  }}
                  className={buttonClass('danger', 'sm')}
                >
                  حذف دائمی
                </button>
                <button type="button" onClick={() => setConfirmingId(null)} className={buttonClass('ghost', 'sm')}>
                  انصراف
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => restoreFromTrash(entry)} className={buttonClass('secondary', 'sm')}>
                  <ArchiveRestore aria-hidden className="size-3.5" />
                  بازیابی
                </button>
                <button type="button" onClick={() => setConfirmingId(entry.id)} className={buttonClass('ghost', 'sm')}>
                  <X aria-hidden className="size-3.5" />
                  حذف دائمی
                </button>
              </div>
            ))}
        </li>
      ))}
    </ul>
  )
}
