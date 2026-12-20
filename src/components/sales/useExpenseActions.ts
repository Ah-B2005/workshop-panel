import { useRef } from 'react'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { ExpenseEntry } from '../../types'

/**
 * Trash, restore and `حذف دائمی` of a side expense. Each one checks, with the member signed in at that moment,
 * that the stored expense is theirs (`isOwnExpense`; the project manager may act on any), and so does the undo.
 * A second click while one is saving does nothing.
 */
export function useExpenseActions() {
  const { softDelete, restore, purge } = useApp()
  const { ensureCanMutateExpense } = usePermissions()
  const toast = useToast()
  const busy = useRef(new Set<string>())

  const guard = async (entry: ExpenseEntry, run: () => Promise<void>) => {
    if (busy.current.has(entry.id) || !ensureCanMutateExpense(entry)) return
    busy.current.add(entry.id)
    try {
      await run()
    } finally {
      busy.current.delete(entry.id)
    }
  }

  const moveToTrash = (entry: ExpenseEntry) =>
    guard(entry, async () => {
      try {
        await softDelete('ledger', entry.id)
      } catch {
        toast.error('انتقال به سطل زباله انجام نشد.')
        return
      }
      toast.success(`«${entry.title}» به سطل زباله رفت.`, {
        label: 'بازگردانی',
        onClick: async () => {
          if (!ensureCanMutateExpense(entry)) return
          try {
            await restore('ledger', entry.id)
            toast.success(`«${entry.title}» بازیابی شد.`)
          } catch {
            toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
    })

  const restoreFromTrash = (entry: ExpenseEntry) =>
    guard(entry, async () => {
      try {
        await restore('ledger', entry.id)
        toast.success(`«${entry.title}» بازیابی شد.`)
      } catch {
        toast.error('بازیابی انجام نشد. دوباره تلاش کنید.')
      }
    })

  const deleteForever = (entry: ExpenseEntry) =>
    guard(entry, async () => {
      try {
        await purge('ledger', entry.id)
        toast.success(`«${entry.title}» برای همیشه حذف شد.`)
      } catch {
        toast.error('حذف دائمی انجام نشد. دوباره تلاش کنید.')
      }
    })

  return { moveToTrash, restoreFromTrash, deleteForever }
}
