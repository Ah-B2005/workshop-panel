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
import { AccordionSection, buttonClass, CARD, EmptyState } from '../ui'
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
function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(max-width: 767px)').matches
    : false
}

export function ExpensesSection({ expenses }: { expenses: readonly ExpenseEntry[] }) {
  const { data } = useApp()
  const { canMutateExpense } = usePermissions()
  const { moveToTrash } = useExpenseActions()
  const [modal, setModal] = useState<ModalState>(null)
  const [isTrashOpen, setIsTrashOpen] = useState(false)
  const [isOpen, setIsOpen] = useState(() => (isMobileViewport() ? expenses.length > 0 : true))

  const deleted = data.ledger
    .filter((entry): entry is ExpenseEntry => isExpense(entry) && !isActive(entry) && canMutateExpense(entry))
  const total = expenses.reduce((sum, entry) => sum + toToman(entry.amount), 0)

  return (
    <section aria-labelledby="expenses-title" className={CARD}>
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div>
          <h2 id="expenses-title" className="flex items-center gap-2 text-base font-semibold text-ink">
            <ReceiptText aria-hidden className="size-4.5 text-tone-amber-dot" />
            {SIDE_EXPENSES_LABEL} (طراح، تبلیغات و...)
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">هزینه‌هایی که تیم برای کار کارگاه پرداخت کرده است.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={isTrashOpen}
            onClick={() => {
              setIsTrashOpen((current) => !current)
              setIsOpen(true)
            }}
            className={
              isTrashOpen
                ? 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-edge-strong bg-elevated px-3 text-xs font-semibold whitespace-nowrap text-ink shadow-card transition-[background-color,border-color,color] duration-150 sm:min-h-8'
                : `${buttonClass('secondary', 'sm')} min-h-11 sm:min-h-8`
            }
          >
            <Trash2 aria-hidden className="size-3.5" />
            {toPersianDigits(`${GLOSSARY.trash} (${deleted.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setModal({ entry: null })}
            className={`${buttonClass('primary', 'sm')} min-h-11 sm:min-h-8`}
          >
            <Plus aria-hidden className="size-3.5" />
            ثبت هزینه جدید
          </button>
        </div>
      </header>

      <div className="px-4 pb-4">
        <AccordionSection
          icon={ReceiptText}
          title={isTrashOpen ? `${GLOSSARY.trash} هزینه‌ها` : `فهرست ${SIDE_EXPENSES_LABEL}`}
          isOpen={isOpen}
          onToggle={() => setIsOpen((current) => !current)}
          headerClassName="px-3.5"
          bodyClassName="p-0"
          summary={
            isTrashOpen ? (
              <StatusPill tone="slate">{toPersianDigits(`${deleted.length} مورد`)}</StatusPill>
            ) : (
              <>
                <span className="hidden text-xs font-semibold text-ink tabular-nums sm:inline">
                  {formatToman(total)}
                </span>
                <StatusPill tone="slate">{toPersianDigits(`${expenses.length} مورد`)}</StatusPill>
              </>
            )
          }
        >
          {isTrashOpen ? (
            <ExpenseTrash entries={deleted} />
          ) : expenses.length > 0 ? (
            <table className="w-full table-fixed text-sm">
          <thead className="border-y border-edge-subtle bg-subtle/70 text-xs text-ink-muted">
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
          <tbody className="divide-y divide-edge-subtle">
            {expenses.map((entry) => (
              <tr key={entry.id} className="hover:bg-subtle">
                <td className="px-3 py-2.5">
                  <p className="font-medium break-words text-ink">{entry.title}</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted md:hidden">
                    {EXPENSE_CATEGORY_LABELS[entry.category]} · {formatJalali(entry.date, 'short')}
                  </p>
                  {entry.note.trim() && (
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-muted">{entry.note.trim()}</p>
                  )}
                </td>
                <td className="hidden px-3 py-2.5 md:table-cell">
                  <StatusPill tone={CATEGORY_TONES[entry.category]}>{EXPENSE_CATEGORY_LABELS[entry.category]}</StatusPill>
                </td>
                <td className="hidden px-3 py-2.5 text-xs text-ink-secondary sm:table-cell">
                  {formatJalali(entry.date, 'short')}
                </td>
                <td className="hidden px-3 py-2.5 text-xs text-ink-secondary lg:table-cell">{payerName(entry.paidBy)}</td>
                <td className="px-3 py-2.5 text-xs font-semibold text-ink tabular-nums">
                  {formatToman(entry.amount)}
                </td>
                <td className="px-2 py-1.5">
                  {canMutateExpense(entry) && (
                  <div className="flex justify-end gap-0.5">
                    <button
                      type="button"
                      onClick={() => setModal({ entry })}
                      aria-label={`ویرایش ${entry.title}`}
                      className="flex size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-hover hover:text-ink sm:size-9"
                    >
                      <Pencil aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveToTrash(entry)}
                      aria-label={`انتقال ${entry.title} به سطل زباله`}
                      className="flex size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-tone-crimson-bg hover:text-tone-crimson-text sm:size-9"
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-edge bg-subtle/70 text-xs">
            <tr>
              <th scope="row" className="px-3 py-2.5 text-start font-semibold text-ink-secondary">
                {toPersianDigits(`جمع ${expenses.length} هزینه`)}
              </th>
              <td className="hidden md:table-cell" />
              <td className="hidden sm:table-cell" />
              <td className="hidden lg:table-cell" />
              <td className="px-3 py-2.5 font-semibold text-ink tabular-nums">{formatToman(total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      ) : (
        <EmptyState
          icon={ReceiptText}
          title="در این دوره هزینه‌ای ثبت نشده است"
          action={
            <button
              type="button"
              onClick={() => setModal({ entry: null })}
              className={`${buttonClass('secondary', 'sm')} min-h-11 sm:min-h-8`}
            >
              <Plus aria-hidden className="size-3.5" />
              ثبت هزینه جدید
            </button>
          }
        />
      )}
        </AccordionSection>
      </div>

      {modal && <ExpenseModal entry={modal.entry} onClose={() => setModal(null)} />}
    </section>
  )
}
