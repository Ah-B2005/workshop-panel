import { useId, useState } from 'react'
import { PUBLICATION_SCHEDULE_EXPORT_LABEL } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { JalaliMonthKey } from '../../types'
import { getPublishedContentOfMonth, getPublishedMonthKey } from '../../utils/contentWorkflow'
import { isActive } from '../../utils/entities'
import { formatJalaliMonthKey, jalaliMonthKeyOf, parseJalaliMonthKey } from '../../utils/jalali'
import { ExcelExportButton } from '../sales/ExcelExportButton'
import { SELECT_AUTO } from '../ui'

/**
 * `دانلود جدول انتشار` (Batch 4), for all three members: a Jalali month (the current one by default, or any month
 * with published content) and its publication schedule as a real `.xlsx`. Self-contained: it reads the live
 * content itself and loads the workbook code only on click.
 */
export function PublicationScheduleExport({ className = '' }: { className?: string }) {
  const { data } = useApp()
  const today = useToday()
  const toast = useToast()
  const id = useId()
  const currentMonth = jalaliMonthKeyOf(today) ?? ''
  const months = [
    ...new Set([
      currentMonth,
      ...data.content
        .filter((item) => isActive(item) && item.stage === 'published')
        .map(getPublishedMonthKey)
        .filter((month): month is JalaliMonthKey => month !== null),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a))
  // `null` follows the current month, so the default rolls over with the calendar.
  const [picked, setPicked] = useState<JalaliMonthKey | null>(null)
  const month = picked && months.includes(picked) ? picked : currentMonth

  const handleExport = async (): Promise<boolean> => {
    const parsed = parseJalaliMonthKey(month)
    if (!parsed || getPublishedContentOfMonth(data.content, parsed).length === 0) {
      toast.error(`در ${formatJalaliMonthKey(month)} محتوای منتشرشده‌ای ثبت نشده است.`)
      return false
    }
    const { downloadPublicationSchedule } = await import('../../utils/reportWorkbooks')
    downloadPublicationSchedule(data.content, month)
    return true
  }

  return (
    <div className={`flex shrink-0 flex-nowrap items-center gap-2 ${className}`}>
      <label htmlFor={id} className="sr-only">
        ماه جدول انتشار
      </label>
      <select
        id={id}
        value={month}
        onChange={(event) => setPicked(event.target.value)}
        className={`${SELECT_AUTO} w-[148px] shrink-0 sm:min-h-9 sm:text-xs`}
      >
        {months.map((option) => (
          <option key={option} value={option}>
            {formatJalaliMonthKey(option)}
            {option === currentMonth ? ' (ماه جاری)' : ''}
          </option>
        ))}
      </select>
      <ExcelExportButton label={PUBLICATION_SCHEDULE_EXPORT_LABEL} onExport={handleExport} size="sm" />
    </div>
  )
}
