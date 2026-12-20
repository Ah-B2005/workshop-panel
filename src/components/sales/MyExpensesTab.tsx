import { Pencil, Plus, ReceiptText, Trash2, Wallet } from 'lucide-react'
import { useState } from 'react'
import { EXPENSE_CATEGORY_LABELS, GLOSSARY } from '../../constants/labels'
import { useApp, useCurrentUser } from '../../context/useApp'
import type { ExpenseEntry } from '../../types'
import { isActive } from '../../utils/entities'
import { isExpense, toToman } from '../../utils/finance'
import { formatToman, toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { isOwnExpense } from '../../utils/permissions'
import { buttonClass, CARD, EmptyState } from '../ui'
import { ExpenseModal } from './ExpenseModal'
import { ExpenseTrash } from './ExpenseTrash'
import { useExpenseActions } from './useExpenseActions'

/**
 * `هزینه‌های من`: the side expenses the member recorded and paid themselves, with their personal total only.
 * The payer is always the member. Edit, delete, restore and `حذف دائمی` act only on their own records, and the
 * same expenses flow into the team's ledger for whoever keeps it.
 */
export function MyExpensesTab() {
  const { data } = useApp()
  const currentUser = useCurrentUser()
  const { moveToTrash } = useExpenseActions()
  const [modal, setModal] = useState<{ entry: ExpenseEntry | null } | null>(null)
  const [isTrashOpen, setIsTrashOpen] = useState(false)

  const own = data.ledger.filter(
    (entry): entry is ExpenseEntry => isExpense(entry) && isOwnExpense(entry, currentUser.id),
  )
  const live = own.filter(isActive).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt))
  const trashed = own.filter((entry) => !isActive(entry))
  const total = live.reduce((sum, entry) => sum + toToman(entry.amount), 0)

  return (
    <div className="space-y-4">
      <section className={`${CARD} flex flex-wrap items-center gap-4 p-4`}>
        <span className="flex size-10 items-center justify-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-amber-100 ring-inset">
          <Wallet aria-hidden className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-500">جمع هزینه‌هایی که پرداخت کرده‌اید</p>
          <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">{formatToman(total)}</p>
        </div>
        <p className="text-xs text-slate-500">{toPersianDigits(`${live.length} هزینه`)}</p>
      </section>

      <section aria-labelledby="my-expenses-title" className={CARD}>
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h2 id="my-expenses-title" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ReceiptText aria-hidden className="size-4.5 text-amber-600" />
            هزینه‌های من
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={isTrashOpen}
              onClick={() => setIsTrashOpen((current) => !current)}
              className={buttonClass(isTrashOpen ? 'primary' : 'secondary', 'sm')}
            >
              <Trash2 aria-hidden className="size-3.5" />
              {toPersianDigits(`${GLOSSARY.trash} (${trashed.length})`)}
            </button>
            <button type="button" onClick={() => setModal({ entry: null })} className={buttonClass('primary', 'sm')}>
              <Plus aria-hidden className="size-3.5" />
              ثبت هزینه جدید
            </button>
          </div>
        </header>

        {isTrashOpen ? (
          <ExpenseTrash entries={trashed} />
        ) : live.length > 0 ? (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {live.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium break-words text-slate-900">{entry.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {EXPENSE_CATEGORY_LABELS[entry.category]} · {formatJalali(entry.date, 'long')}
                  </p>
                  {entry.note.trim() && (
                    <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-slate-500">{entry.note.trim()}</p>
                  )}
                </div>
                <span className="shrink-0 pt-0.5 text-sm font-semibold text-slate-800 tabular-nums">
                  {formatToman(entry.amount)}
                </span>
                <div className="flex shrink-0 gap-0.5">
                  <button
                    type="button"
                    onClick={() => setModal({ entry })}
                    aria-label={`ویرایش ${entry.title}`}
                    className="flex size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <Pencil aria-hidden className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveToTrash(entry)}
                    aria-label={`انتقال ${entry.title} به سطل زباله`}
                    className="flex size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={ReceiptText}
            title="هنوز هزینه‌ای ثبت نکرده‌اید"
            description="هزینه‌هایی که برای کار کارگاه پرداخت می‌کنید (طراح، تبلیغات، ایاب‌وذهاب) را اینجا ثبت کنید."
            action={
              <button type="button" onClick={() => setModal({ entry: null })} className={buttonClass('secondary', 'sm')}>
                <Plus aria-hidden className="size-3.5" />
                ثبت هزینه جدید
              </button>
            }
          />
        )}
      </section>

      {modal && <ExpenseModal entry={modal.entry} onClose={() => setModal(null)} />}
    </div>
  )
}
