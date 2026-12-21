import { CalendarClock, CalendarX } from 'lucide-react'
import type { ISODate } from '../types'
import { diffDaysISO, formatJalali, todayISO } from '../utils/jalali'
import { StatusPill } from './StatusPill'

/**
 * Due date as a pill: rose once the day has passed, amber for today and tomorrow, neutral otherwise.
 * `isSettled` (done or published) keeps it neutral, since a finished item cannot be late.
 */
export function DeadlinePill({
  date,
  prefix,
  isSettled = false,
  today = todayISO(),
}: {
  date: ISODate | null
  /** e.g. `انتشار`, so a card can show two different dates. */
  prefix?: string
  isSettled?: boolean
  today?: ISODate
}) {
  if (!date) return null
  const days = diffDaysISO(today, date)
  const isLate = !isSettled && days < 0
  const isSoon = !isSettled && (days === 0 || days === 1)
  const when = days === 0 ? 'امروز' : days === 1 ? 'فردا' : formatJalali(date, 'short')
  const Icon = isLate ? CalendarX : CalendarClock

  return (
    <StatusPill tone={isLate ? 'rose' : isSoon ? 'amber' : 'slate'} isPulsing={isLate}>
      <Icon aria-hidden className="size-3" />
      {prefix && `${prefix}: `}
      {when}
      {isLate && ' (گذشته)'}
    </StatusPill>
  )
}
