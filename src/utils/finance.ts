import type { CustomerPaymentStatus, ISODate, JalaliMonthKey, Lead, LedgerEntry, ExpenseEntry, Toman } from '../types'
import { formatToman } from './format'
import { jalaliMonthKeyOf } from './jalali'

/**
 * Money primitives. Toman are whole numbers: every amount is clamped to `>= 0` and rounded. The ledger itself
 * (months, retainers, commissions, arrears, the range report) lives in `financeSelectors.ts`.
 */

/**
 * The largest amount any Toman field accepts (one thousand billion). Far above any real order, and small
 * enough that a number is never printed in scientific notation (`1e+22`).
 */
export const MAX_TOMAN = 1_000_000_000_000

export const TOMAN_INPUT_ERRORS = {
  invalid: 'مبلغ معتبر نیست.',
  negative: 'مبلغ نمی‌تواند منفی باشد.',
  fraction: 'مبلغ باید عدد صحیح به تومان باشد؛ اعشار پذیرفته نیست.',
  tooLarge: `مبلغ نمی‌تواند بیشتر از ${formatToman(MAX_TOMAN)} باشد.`,
  zero: 'مبلغ باید بیشتر از صفر باشد.',
} as const

/**
 * The Persian error for a typed amount (already parsed, `null` if it could not be), or `null` when it is a
 * valid whole Toman amount. `0.4` is refused, never saved as `0` Toman.
 */
export function tomanInputError(value: number | null, { allowZero = true }: { allowZero?: boolean } = {}): string | null {
  if (value === null || !Number.isFinite(value)) return TOMAN_INPUT_ERRORS.invalid
  if (value < 0) return TOMAN_INPUT_ERRORS.negative
  if (!Number.isInteger(value)) return TOMAN_INPUT_ERRORS.fraction
  if (value > MAX_TOMAN) return TOMAN_INPUT_ERRORS.tooLarge
  if (!allowZero && value === 0) return TOMAN_INPUT_ERRORS.zero
  return null
}

/** Whole, non-negative Toman. Negative, fractional or missing values become a safe whole number. */
export function toToman(value: number | null | undefined): Toman {
  if (value === null || value === undefined || !Number.isFinite(value)) return 0
  return Math.max(0, Math.round(value))
}

/** A commission percentage within `0..100` (used by the v3 → v4 migration). */
export function clampPercent(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

/**
 * What the customer has paid, kept in step with the payment status: nothing while pending, the whole order
 * once settled, and the entered deposit (never above the order amount) in between.
 */
export function syncPaidAmount(
  status: CustomerPaymentStatus,
  orderAmount: number | null | undefined,
  deposit: number | null | undefined,
): Toman {
  const total = toToman(orderAmount)
  switch (status) {
    case 'pending':
      return 0
    case 'settled':
      return total
    case 'deposit':
      return Math.min(toToman(deposit), total)
  }
}

export function getLeadName(lead: Lead): string {
  return (lead.track === 'b2b' ? lead.companyName : lead.contactName).trim()
}

/** The month key of a calendar day, e.g. today's. */
export function monthKeyOf(day: ISODate): JalaliMonthKey {
  const key = jalaliMonthKeyOf(day)
  if (!key) throw new RangeError(`Invalid ISO date: ${day}`)
  return key
}

export function isExpense(entry: LedgerEntry): entry is ExpenseEntry {
  return entry.entryType === 'expense'
}
