import { useEffect, useRef } from 'react'
import { RETAINER_LABEL } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { FixedRetainer, JalaliMonthKey, Lead } from '../../types'
import { getLeadName } from '../../utils/finance'
import { findRetainer, resolveRetainerAmount } from '../../utils/financeSelectors'
import { formatJalaliMonthKey, nowISO } from '../../utils/jalali'

/**
 * Recording what the client has paid: a month's retainer and an order's commission. The project manager's
 * alone (`canManageEmployerSettlement`), checked when written and again when undone, with the member signed
 * in at that moment and the record as it is then. A retainer record always stores the schedule's amount for
 * its month (`resolveRetainerAmount`), never a typed one. A second click while one saves does nothing.
 */
export function useSettlement() {
  const { data, create, update, softDelete } = useApp()
  const { ensureCanSettle, ensureLeadPatch } = usePermissions()
  const toast = useToast()
  const busy = useRef(new Set<string>())
  // The latest data, for work that finishes after the render it started from (an undo).
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])

  const run = async (key: string, work: () => Promise<boolean>): Promise<boolean> => {
    if (busy.current.has(key)) return false
    busy.current.add(key)
    try {
      return await work()
    } finally {
      busy.current.delete(key)
    }
  }

  /** Writes one month's record, created if missing; the undo puts the record back as it was. */
  const writeRetainer = (
    month: JalaliMonthKey,
    change: (record: FixedRetainer | null) => Partial<Pick<FixedRetainer, 'isSettled' | 'settledAt' | 'note'>>,
    message: string,
  ): Promise<boolean> =>
    run(`retainer-${month}`, async () => {
      if (!ensureCanSettle()) return false
      const record = findRetainer(latest.current.fixedRetainers, month)
      const amount = resolveRetainerAmount(month, latest.current.settings.retainerSchedule)
      const fields = { amount, ...change(record) }
      let created: FixedRetainer | null = null
      try {
        if (record) await update('fixedRetainers', record.id, fields)
        else
          created = await create('fixedRetainers', {
            month,
            isSettled: false,
            settledAt: null,
            note: '',
            ...fields,
          })
      } catch {
        toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
        return false
      }
      toast.success(message, {
        label: 'بازگردانی',
        onClick: async () => {
          if (!ensureCanSettle()) return
          try {
            if (record) {
              await update(
                'fixedRetainers',
                record.id,
                { amount: record.amount, isSettled: record.isSettled, settledAt: record.settledAt, note: record.note },
                'بازگردانی',
              )
            } else if (created) {
              await softDelete('fixedRetainers', created.id)
            }
            toast.success('بازگردانده شد.')
          } catch {
            toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
          }
        },
      })
      return true
    })

  const setRetainerSettled = (month: JalaliMonthKey, isSettled: boolean) =>
    writeRetainer(
      month,
      (record) => ({
        isSettled,
        settledAt: isSettled ? (record?.isSettled && record.settledAt ? record.settledAt : nowISO()) : null,
      }),
      isSettled
        ? `${RETAINER_LABEL} ${formatJalaliMonthKey(month)} تسویه‌شده ثبت شد.`
        : `${RETAINER_LABEL} ${formatJalaliMonthKey(month)} به انتظار تسویه برگشت.`,
    )

  const saveRetainerNote = (month: JalaliMonthKey, note: string) =>
    writeRetainer(month, () => ({ note: note.trim() }), `یادداشت ${RETAINER_LABEL} ${formatJalaliMonthKey(month)} ذخیره شد.`)

  const setOrderSettled = (lead: Lead, isSettled: boolean) =>
    run(`order-${lead.id}`, async () => {
      const current = latest.current.leads.find((candidate) => candidate.id === lead.id) ?? lead
      if (current.clientSettled === isSettled) return false
      const before = current.clientSettled
      if (!ensureLeadPatch(current, { clientSettled: isSettled })) return false
      const name = getLeadName(current) || 'بدون نام'
      try {
        await update(
          'leads',
          current.id,
          { clientSettled: isSettled },
          isSettled ? 'تسویه کارفرما ثبت شد' : 'تسویه کارفرما برداشته شد',
        )
      } catch {
        toast.error('تغییر وضعیت تسویه انجام نشد.')
        return false
      }
      toast.success(
        isSettled ? `پورسانت «${name}» تسویه‌شده ثبت شد.` : `پورسانت «${name}» به انتظار تسویه برگشت.`,
        {
          label: 'بازگردانی',
          onClick: async () => {
            const now = latest.current.leads.find((candidate) => candidate.id === current.id) ?? current
            if (!ensureLeadPatch(now, { clientSettled: before })) return
            try {
              await update('leads', current.id, { clientSettled: before }, 'بازگردانی تسویه کارفرما')
              toast.success('بازگردانده شد.')
            } catch {
              toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
            }
          },
        },
      )
      return true
    })

  return { setRetainerSettled, saveRetainerNote, setOrderSettled }
}
