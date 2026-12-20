import { Pencil, Plus, ReceiptText, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { EXPENSE_CATEGORY_LABELS, GLOSSARY, SIDE_EXPENSES_LABEL, TEAM_FUND_LABEL } from '../../constants/labels'
import { getUserName } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import type { ExpenseCategory, ExpenseEntry, ExpensePayer } from '../../types'
import { isActive } from '../../utils/entities'
import { isExpense, toToman } from '../../utils/finance'
import { formatToman, toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { StatusPill, type PillTone } from '../StatusPill'
import { buttonClass, CARD, EmptyState } from '../ui'
import { ExpenseModal } from './ExpenseModal'
import { ExpenseTrash } from './ExpenseTrash'
import { useExpenseActions } from './useExpenseActions'

const CATEGORY_TONES: Record<ExpenseCategory, PillTone> = {
  graphic_design: 'indigo',
  advertising: 'rose',
  transport: 'sky',
  equipment: 'slate',
  subscription: 'slate',
  other: 'slate',
}

function payerName(payer: ExpensePayer): string {
  return payer === 'team_fund' ? TEAM_FUND_LABEL : getUserName(payer)
}

type ModalState = { entry: ExpenseEntry | null } | null

/**
 * Section B of the ledger: side expenses of the month, every member's included. Each one is edited or deleted
 * only by whoever recorded it (the project manager may change any); the trash shows only the ones the member may
 * restore or remove for good.
 */
export function ExpensesSection({ expenses }: { expenses: readonly ExpenseEntry[] }) {
  const { data } = useApp()
  const { canMutateExpense } = usePermissions()
  const { moveToTrash } = useExpenseActions()
  const [modal, setModal] = useState<ModalState>(null)
  const [isTrashOpen, setIsTrashOpen] = useState(false)

  const deleted = data.ledger
    .filter((entry): entry is ExpenseEntry => isExpense(entry) && !isActive(entry) && canMutateExpense(entry))
  const total = expenses.reduce((sum, entry) => sum + toToman(entry.amount), 0)

  return (
    <section aria-labelledby="expenses-title" className={CARD}>
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div>
          <h2 id="expenses-title" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ReceiptText aria-hidden className="size-4.5 text-amber-600" />
            {SIDE_EXPENSES_LABEL} (طراح، تبلیغات و...)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">هزینه‌هایی که تیم برای کار کارگاه پرداخت کرده است.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={isTrashOpen}
            onClick={() => setIsTrashOpen((current) => !current)}
            className={buttonClass(isTrashOpen ? 'primary' : 'secondary', 'sm')}
          >
            <Trash2 aria-hidden className="size-3.5" />
            {toPersianDigits(`${GLOSSARY.trash} (${deleted.length})`)}
          </button>
          <button type="button" onClick={() => setModal({ entry: null })} className={buttonClass('primary', 'sm')}>
            <Plus aria-hidden className="size-3.5" />
            ثبت هزینه جدید
          </button>
        </div>
      </header>

      {isTrashOpen ? (
        <ExpenseTrash entries={deleted} />
      ) : expenses.length > 0 ? (
        <table className="w-full table-fixed text-sm">
          <thead className="border-y border-slate-100 bg-slate-50/60 text-xs text-slate-500">
            <tr>
              <th scope="col" className="w-auto px-3 py-2 text-start font-medium">
                عنوان
              </th>
              <th scope="col" className="hidden w-40 px-3 py-2 text-start font-medium md:table-cell">
                دسته‌بندی
              </th>
              <th scope="col" className="hidden w-28 px-3 py-2 text-start font-medium sm:table-cell">
                تاریخ
              </th>
              <th scope="col" className="hidden w-28 px-3 py-2 text-start font-medium lg:table-cell">
                پرداخت‌کننده
              </th>
              <th scope="col" className="w-32 px-3 py-2 text-start font-medium">
                مبلغ
              </th>
              <th scope="col" className="w-24 px-3 py-2 text-start font-medium">
                <span className="sr-only">کارها</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {expenses.map((entry) => (
              <tr key={entry.id} className="hover:bg-slate-50">
                <td className="px-3 py-2.5">
                  <p className="font-medium break-words text-slate-900">{entry.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 md:hidden">
                    {EXPENSE_CATEGORY_LABELS[entry.category]} · {formatJalali(entry.date, 'short')}
                  </p>
                  {entry.note.trim() && (
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">{entry.note.trim()}</p>
                  )}
                </td>
                <td className="hidden px-3 py-2.5 md:table-cell">
                  <StatusPill tone={CATEGORY_TONES[entry.category]}>{EXPENSE_CATEGORY_LABELS[entry.category]}</StatusPill>
                </td>
                <td className="hidden px-3 py-2.5 text-xs text-slate-600 sm:table-cell">
                  {formatJalali(entry.date, 'short')}
                </td>
                <td className="hidden px-3 py-2.5 text-xs text-slate-600 lg:table-cell">{payerName(entry.paidBy)}</td>
                <td className="px-3 py-2.5 text-xs font-semibold text-slate-800 tabular-nums">
                  {formatToman(entry.amount)}
                </td>
                <td className="px-2 py-1.5">
                  {canMutateExpense(entry) && (
                  <div className="flex justify-end gap-0.5">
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
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50/60 text-xs">
            <tr>
              <th scope="row" className="px-3 py-2.5 text-start font-semibold text-slate-700">
                {toPersianDigits(`جمع ${expenses.length} هزینه`)}
              </th>
              <td className="hidden md:table-cell" />
              <td className="hidden sm:table-cell" />
              <td className="hidden lg:table-cell" />
              <td className="px-3 py-2.5 font-semibold text-slate-800 tabular-nums">{formatToman(total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      ) : (
        <EmptyState
          icon={ReceiptText}
          title="در این دوره هزینه‌ای ثبت نشده است"
          action={
            <button type="button" onClick={() => setModal({ entry: null })} className={buttonClass('secondary', 'sm')}>
              <Plus aria-hidden className="size-3.5" />
              ثبت هزینه جدید
            </button>
          }
        />
      )}

      {modal && <ExpenseModal entry={modal.entry} onClose={() => setModal(null)} />}
    </section>
  )
}
