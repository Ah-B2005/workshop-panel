import type { PrintCategory, Toman } from '../types'

/**
 * Financial terms of the agency's contract with the workshop. The single source of truth for every
 * calculation; SPEC.md (section 3.4) states the same terms in words.
 */

/** `حق‌الزحمه ثابت ماهانه`, due each Jalali month unless that month's record is amended. */
export const DEFAULT_MONTHLY_RETAINER: Toman = 10_500_000

/** `پورسانت فروش` as a percentage of the total order amount, by print type. */
export const COMMISSION_RATES = { standard: 10, metal: 6 } as const satisfies Record<PrintCategory, number>

/** Reels owed to the client per Jalali month: the default of `settings.monthlyReelsMin`/`Max`. */
export const MONTHLY_REELS_MIN = 4
export const MONTHLY_REELS_MAX = 6

/** A won order's reorder reminder is suggested this many days after delivery. */
export const REORDER_REMINDER_DAYS = 30

/** Reorder reminders show this many days ahead of their date, and stay while overdue. */
export const REORDER_LOOKAHEAD_DAYS = 7
