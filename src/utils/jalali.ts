import { isValidJalaaliDate, jalaaliMonthLength, toGregorian, toJalaali } from 'jalaali-js'
import type { ISODate, ISODateTime, JalaliMonthKey } from '../types'
import { toPersianDigits } from './format'

/**
 * ISO <-> Jalali conversion and calendar helpers.
 * `YYYY-MM-DD` strings always mean a LOCAL calendar day, never a UTC one.
 */

export interface JalaliDate {
  jy: number
  /** 1 (فروردین) to 12 (اسفند). */
  jm: number
  jd: number
}

export interface JalaliMonth {
  jy: number
  jm: number
}

export const PERSIAN_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const

/** Saturday first, matching the Persian week. */
export const PERSIAN_WEEKDAYS = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
] as const

export const PERSIAN_WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const

/** Index of Wednesday (چهارشنبه) in the Saturday-first week. */
export const WEDNESDAY_INDEX = 4

const MS_PER_HOUR = 60 * 60 * 1000
const MS_PER_DAY = 24 * MS_PER_HOUR
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

const pad = (value: number, length = 2) => String(value).padStart(length, '0')

// ---------------------------------------------------------------------------
// ISO basics
// ---------------------------------------------------------------------------

/** Local calendar day of a `Date`, as `YYYY-MM-DD`. */
export function toISODate(date: Date): ISODate {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function todayISO(): ISODate {
  return toISODate(new Date())
}

export function nowISO(): ISODateTime {
  return new Date().toISOString()
}

/** True for a real calendar day written as `YYYY-MM-DD`. */
export function isISODate(value: string): boolean {
  return ISO_DATE_PATTERN.test(value) && parseISO(value) !== null
}

/** Parses a day (as local midnight) or a full timestamp. Returns `null` when invalid. */
export function parseISO(iso: ISODate | ISODateTime): Date | null {
  const match = ISO_DATE_PATTERN.exec(iso)
  if (match) {
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
    const date = new Date(year, month - 1, day)
    const isRealDay =
      date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    return isRealDay ? date : null
  }

  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------

export function isoToJalali(iso: ISODate | ISODateTime): JalaliDate | null {
  const date = parseISO(iso)
  if (!date) return null
  return toJalaali(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

export function jalaliToISO(jy: number, jm: number, jd: number): ISODate | null {
  if (!isValidJalaaliDate(jy, jm, jd)) return null
  const { gy, gm, gd } = toGregorian(jy, jm, jd)
  return `${pad(gy, 4)}-${pad(gm)}-${pad(gd)}`
}

export function jalaliMonthLength(jy: number, jm: number): number {
  return jalaaliMonthLength(jy, jm)
}

/** Moves a Jalali month forward or backward, rolling over years. */
export function addJalaliMonths({ jy, jm }: JalaliMonth, delta: number): JalaliMonth {
  const monthIndex = jy * 12 + (jm - 1) + delta
  return { jy: Math.floor(monthIndex / 12), jm: (((monthIndex % 12) + 12) % 12) + 1 }
}

// ---------------------------------------------------------------------------
// Relative helpers
// ---------------------------------------------------------------------------

export function addDaysISO(iso: ISODate | ISODateTime, days: number): ISODate {
  const date = parseISO(iso)
  if (!date) throw new RangeError(`Invalid ISO date: ${iso}`)
  // Plain calendar arithmetic on a UTC day: local midnights can be skipped or repeated by a daylight-saving
  // change, UTC days never are. `setUTCFullYear` also keeps years below 100 as written.
  const day = new Date(0)
  day.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate() + days)
  return `${pad(day.getUTCFullYear(), 4)}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`
}

/** Whole calendar days from `from` to `to`. Negative when `to` is earlier. */
export function diffDaysISO(from: ISODate | ISODateTime, to: ISODate | ISODateTime): number {
  const start = parseISO(from)
  const end = parseISO(to)
  if (!start || !end) throw new RangeError(`Invalid ISO date: ${start ? to : from}`)
  // UTC midnights, so a daylight-saving change never shifts the count.
  const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
  const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
  return Math.round((endDay - startDay) / MS_PER_DAY)
}

/**
 * A day is overdue once it has fully passed, so something due today is not overdue.
 * A full timestamp is overdue as soon as that moment passes.
 */
export function isOverdue(iso: ISODate | ISODateTime | null | undefined): boolean {
  if (!iso) return false
  const date = parseISO(iso)
  if (!date) return false
  if (ISO_DATE_PATTERN.test(iso)) return iso < todayISO()
  return date.getTime() < Date.now()
}

/** Hours elapsed since a moment. Future or invalid values return 0. */
export function hoursSince(iso: ISODate | ISODateTime | null | undefined): number {
  if (!iso) return 0
  const date = parseISO(iso)
  if (!date) return 0
  return Math.max(0, (Date.now() - date.getTime()) / MS_PER_HOUR)
}

/**
 * 0 for Saturday (شنبه) to 6 for Friday (جمعه) of a Gregorian calendar day. Read from a UTC midnight, so
 * neither the device time zone nor a daylight-saving change can move the day across midnight.
 */
export function gregorianWeekdayIndex(gy: number, gm: number, gd: number): number {
  return (new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay() + 1) % 7
}

/** Saturday-first weekday (0 to 6) of a Jalali day. */
export function jalaliWeekdayIndex(jy: number, jm: number, jd: number): number {
  const { gy, gm, gd } = toGregorian(jy, jm, jd)
  return gregorianWeekdayIndex(gy, gm, gd)
}

/** 0 for Saturday (شنبه) to 6 for Friday (جمعه). */
export function persianWeekdayIndex(iso: ISODate | ISODateTime): number {
  const date = parseISO(iso)
  if (!date) throw new RangeError(`Invalid ISO date: ${iso}`)
  return gregorianWeekdayIndex(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

/** Every day from `start` to `end`, both included. Empty when `end` is earlier. */
export function eachDayISO(start: ISODate, end: ISODate): ISODate[] {
  const days: ISODate[] = []
  for (let day = start; day <= end; day = addDaysISO(day, 1)) days.push(day)
  return days
}

/** Saturday of the week that contains `iso`. */
export function startOfPersianWeekISO(iso: ISODate | ISODateTime): ISODate {
  return addDaysISO(iso, -persianWeekdayIndex(iso))
}

/** Saturday (`شنبه`) of the current work week. */
export function currentWeekStartISO(today: ISODate = todayISO()): ISODate {
  return startOfPersianWeekISO(today)
}

/** Like the other `is*` checks, returns `false` for an invalid date instead of throwing. */
export function isInSamePersianWeek(a: ISODate | ISODateTime, b: ISODate | ISODateTime): boolean {
  if (!parseISO(a) || !parseISO(b)) return false
  return startOfPersianWeekISO(a) === startOfPersianWeekISO(b)
}

/** First day of the Jalali month that contains `iso`. */
export function startOfJalaliMonthISO(iso: ISODate | ISODateTime): ISODate {
  const jalali = isoToJalali(iso)
  if (!jalali) throw new RangeError(`Invalid ISO date: ${iso}`)
  return addDaysISO(iso, 1 - jalali.jd)
}

/** Last day of the Jalali month that contains `iso`. */
export function endOfJalaliMonthISO(iso: ISODate | ISODateTime): ISODate {
  const jalali = isoToJalali(iso)
  if (!jalali) throw new RangeError(`Invalid ISO date: ${iso}`)
  return addDaysISO(iso, jalaaliMonthLength(jalali.jy, jalali.jm) - jalali.jd)
}

/** Returns `false` for an invalid date instead of throwing. */
export function isInSameJalaliMonth(a: ISODate | ISODateTime, b: ISODate | ISODateTime): boolean {
  if (!parseISO(a) || !parseISO(b)) return false
  return startOfJalaliMonthISO(a) === startOfJalaliMonthISO(b)
}

/** The Jalali year and month that contain `iso`, or `null` for an invalid date. */
export function jalaliMonthOf(iso: ISODate | ISODateTime): JalaliMonth | null {
  const jalali = isoToJalali(iso)
  return jalali ? { jy: jalali.jy, jm: jalali.jm } : null
}

/** True when `iso` falls in the given Jalali year and month. `false` for an invalid date. */
export function isInJalaliMonth(iso: ISODate | ISODateTime, { jy, jm }: JalaliMonth): boolean {
  const month = jalaliMonthOf(iso)
  return month !== null && month.jy === jy && month.jm === jm
}

/** First day of a Jalali month, as an ISO date. */
export function jalaliMonthStartISO({ jy, jm }: JalaliMonth): ISODate {
  const iso = jalaliToISO(jy, jm, 1)
  if (!iso) throw new RangeError(`Invalid Jalali month: ${jy}/${jm}`)
  return iso
}

/** Negative when `a` is earlier than `b`. */
export function compareJalaliMonths(a: JalaliMonth, b: JalaliMonth): number {
  return a.jy * 12 + a.jm - (b.jy * 12 + b.jm)
}

// ---------------------------------------------------------------------------
// Canonical month keys
// ---------------------------------------------------------------------------

const MONTH_KEY_PATTERN = /^(\d{4})-(\d{2})$/

/**
 * `{ jy: 1405, jm: 9 }` -> `1405-09`. The stored form of a Jalali month (`JalaliMonthKey`): Latin digits,
 * zero-padded, so keys sort as plain strings. Monthly Analytics keeps `monthStart` (an ISO day) instead;
 * both come from the same `JalaliMonth`, so `jalaliMonthKeyOf(record.monthStart)` gives its key.
 */
export function toJalaliMonthKey({ jy, jm }: JalaliMonth): JalaliMonthKey {
  return `${pad(jy, 4)}-${pad(jm)}`
}

export function parseJalaliMonthKey(key: string | null | undefined): JalaliMonth | null {
  const match = key ? MONTH_KEY_PATTERN.exec(key) : null
  if (!match) return null
  const month = { jy: Number(match[1]), jm: Number(match[2]) }
  return month.jm >= 1 && month.jm <= 12 ? month : null
}

export function isJalaliMonthKey(value: unknown): value is JalaliMonthKey {
  return typeof value === 'string' && parseJalaliMonthKey(value) !== null
}

/** Key of the Jalali month that contains `iso`, or `null` for an invalid date. */
export function jalaliMonthKeyOf(iso: ISODate | ISODateTime | null | undefined): JalaliMonthKey | null {
  const month = iso ? jalaliMonthOf(iso) : null
  return month ? toJalaliMonthKey(month) : null
}

export function addMonthsToKey(key: JalaliMonthKey, delta: number): JalaliMonthKey {
  const month = parseJalaliMonthKey(key)
  if (!month) throw new RangeError(`Invalid Jalali month key: ${key}`)
  return toJalaliMonthKey(addJalaliMonths(month, delta))
}

/** `1405-09` -> `آذر ۱۴۰۵`. */
export function formatJalaliMonthKey(key: JalaliMonthKey | null | undefined): string {
  const month = parseJalaliMonthKey(key)
  return month ? formatJalaliMonth(month) : '—'
}

/** The next given weekday on or after `iso`. */
export function nextWeekdayISO(iso: ISODate | ISODateTime, weekdayIndex: number): ISODate {
  return addDaysISO(iso, (weekdayIndex - persianWeekdayIndex(iso) + 7) % 7)
}

// ---------------------------------------------------------------------------
// Calendar grid
// ---------------------------------------------------------------------------

export interface CalendarDay {
  iso: ISODate
  jd: number
}

/** Rows of 7, Saturday first. `null` marks cells outside the month. */
export function buildJalaliMonthGrid({ jy, jm }: JalaliMonth): (CalendarDay | null)[][] {
  const firstDay = jalaliToISO(jy, jm, 1)
  if (!firstDay) return []

  const cells: (CalendarDay | null)[] = Array.from(
    { length: jalaliWeekdayIndex(jy, jm, 1) },
    () => null,
  )
  for (let offset = 0; offset < jalaaliMonthLength(jy, jm); offset += 1) {
    cells.push({ iso: addDaysISO(firstDay, offset), jd: offset + 1 })
  }
  while (cells.length % 7 !== 0) cells.push(null)

  const weeks: (CalendarDay | null)[][] = []
  for (let start = 0; start < cells.length; start += 7) weeks.push(cells.slice(start, start + 7))
  return weeks
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

/**
 * - `numeric`: ۱۴۰۵/۰۹/۲۶
 * - `short`: ۲۶ آذر
 * - `long`: ۲۶ آذر ۱۴۰۵
 * - `full`: پنجشنبه ۲۶ آذر ۱۴۰۵
 */
export type JalaliFormat = 'numeric' | 'short' | 'long' | 'full'

export function formatJalali(
  iso: ISODate | ISODateTime | null | undefined,
  format: JalaliFormat = 'long',
): string {
  const jalali = iso ? isoToJalali(iso) : null
  if (!iso || !jalali) return '—'

  const { jy, jm, jd } = jalali
  const monthName = PERSIAN_MONTHS[jm - 1]
  switch (format) {
    case 'numeric':
      return toPersianDigits(`${jy}/${pad(jm)}/${pad(jd)}`)
    case 'short':
      return toPersianDigits(`${jd} ${monthName}`)
    case 'long':
      return toPersianDigits(`${jd} ${monthName} ${jy}`)
    case 'full':
      return toPersianDigits(
        `${PERSIAN_WEEKDAYS[persianWeekdayIndex(iso)]} ${jd} ${monthName} ${jy}`,
      )
  }
}

export function formatJalaliMonth({ jy, jm }: JalaliMonth): string {
  return toPersianDigits(`${PERSIAN_MONTHS[jm - 1]} ${jy}`)
}

/** `long`: `۲۶ آذر ۱۴۰۵، ساعت ۱۴:۳۰`. `short`: `۲۶ آذر، ۱۴:۳۰`. */
export function formatJalaliDateTime(
  iso: ISODateTime | null | undefined,
  format: 'short' | 'long' = 'long',
): string {
  const date = iso ? parseISO(iso) : null
  if (!iso || !date) return '—'
  const time = toPersianDigits(`${pad(date.getHours())}:${pad(date.getMinutes())}`)
  return format === 'long'
    ? `${formatJalali(iso, 'long')}، ساعت ${time}`
    : `${formatJalali(iso, 'short')}، ${time}`
}

/** `امروز`, `فردا`, `دیروز`, `۳ روز دیگر`, `۳ روز پیش` */
/** `today` is the caller's day (`useToday()`), so the label rolls over at midnight with the rest of the screen. */
export function formatRelativeDay(
  iso: ISODate | ISODateTime | null | undefined,
  today: ISODate = todayISO(),
): string {
  if (!iso || !parseISO(iso)) return '—'
  const days = diffDaysISO(today, iso)
  if (days === 0) return 'امروز'
  if (days === 1) return 'فردا'
  if (days === -1) return 'دیروز'
  return toPersianDigits(days > 0 ? `${days} روز دیگر` : `${-days} روز پیش`)
}
