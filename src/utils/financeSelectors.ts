import { COMMISSION_RATES, DEFAULT_MONTHLY_RETAINER } from '../constants/contract'
import type {
  AppSettings,
  Database,
  ExpenseCategory,
  ExpenseEntry,
  ExpensePayer,
  FixedRetainer,
  ISODate,
  JalaliMonthKey,
  Lead,
  LeadSource,
  LeadTrack,
  PrintCategory,
  RetainerScheduleEntry,
  Toman,
} from '../types'
import { isActive } from './entities'
import { getLeadName, toToman } from './finance'
import {
  addMonthsToKey,
  isISODate,
  isJalaliMonthKey,
  jalaliMonthKeyOf,
  jalaliMonthStartISO,
  parseISO,
  parseJalaliMonthKey,
  toISODate,
} from './jalali'

/**
 * The ledger's one source of truth (Batch 3). Pure. The monthly statement on screen, its copied text, the
 * arrears panel, the range report and both Excel files all read `buildLedgerContext()` and the selectors on
 * it, so no two of them can ever disagree.
 *
 * - A month's retainer is always `resolveRetainerAmount(month, schedule)`: a stored `FixedRetainer.amount`
 *   (once typed by hand, e.g. `500000`) is never read. Only its `isSettled` flag and note are.
 * - A month owes a retainer only while the contract is active: from the earliest month with any real record
 *   (a retainer record, a confirmed order, an expense) up to the current month. Never before, never ahead.
 * - Orders are live leads in stage 4 (`won`); the archive (`lost`) and the trash never count.
 * - Toman are whole numbers; a commission is `Math.round(amount * rate / 100)` with an integer rate.
 */

// ---------------------------------------------------------------------------
// Jalali month keys (`YYYY-MM`, zero-padded, so they sort as strings)
// ---------------------------------------------------------------------------

/** Negative when `a` is earlier than `b`. */
export function compareJalaliMonths(a: JalaliMonthKey, b: JalaliMonthKey): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** `1406-02` − 5 = `1405-09`; `1405-12` + 1 = `1406-01`. */
export function addJalaliMonths(ym: JalaliMonthKey, delta: number): JalaliMonthKey {
  return addMonthsToKey(ym, delta)
}

/** Every month from `from` to `to`, both included; empty when `from` is after `to`. */
export function enumerateJalaliMonths(from: JalaliMonthKey, to: JalaliMonthKey): JalaliMonthKey[] {
  const months: JalaliMonthKey[] = []
  for (let month = from; compareJalaliMonths(month, to) <= 0; month = addJalaliMonths(month, 1)) {
    months.push(month)
    if (months.length > 1200) break
  }
  return months
}

const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

export function isScheduleMonthKey(value: unknown): value is JalaliMonthKey {
  return typeof value === 'string' && MONTH_KEY_PATTERN.test(value)
}

// ---------------------------------------------------------------------------
// Commission
// ---------------------------------------------------------------------------

/** Metal 6%, everything else 10%, in whole Toman. The rate is an integer, so there is no float drift. */
export function calculateCommission(amount: number | null | undefined, printType: PrintCategory | string): Toman {
  const rate = printType === 'metal' ? COMMISSION_RATES.metal : COMMISSION_RATES.standard
  return Math.round((toToman(amount) * rate) / 100)
}

export function orderCommission(lead: Pick<Lead, 'estimatedValue' | 'printCategory'>): Toman {
  return calculateCommission(lead.estimatedValue, lead.printCategory)
}

// ---------------------------------------------------------------------------
// Which month a record belongs to (local days only)
// ---------------------------------------------------------------------------

function localDayOf(timestamp: string | null | undefined): ISODate | null {
  const date = timestamp ? parseISO(timestamp) : null
  return date ? toISODate(date) : null
}

/**
 * The day an order was confirmed: `confirmedAt`. A legacy order without one keeps the month it was filed
 * under (`settlementMonth`, on the day it was won if that falls inside it), then the day it was won, then its
 * last change. Freezing it into `confirmedAt` on the next save keeps it from ever moving.
 */
export function getOrderDay(lead: Lead): ISODate | null {
  if (lead.confirmedAt && isISODate(lead.confirmedAt)) return lead.confirmedAt
  const entered = localDayOf(lead.stageEnteredAt)
  const filed = isJalaliMonthKey(lead.settlementMonth) ? parseJalaliMonthKey(lead.settlementMonth) : null
  if (filed && lead.settlementMonth) {
    return entered && jalaliMonthKeyOf(entered) === lead.settlementMonth ? entered : jalaliMonthStartISO(filed)
  }
  return entered ?? localDayOf(lead.updatedAt)
}

export function getOrderJalaliMonth(lead: Lead): JalaliMonthKey | null {
  return jalaliMonthKeyOf(getOrderDay(lead))
}

/** An expense's month: its `date`, otherwise the local day of its last change. */
export function getExpenseDay(expense: ExpenseEntry): ISODate | null {
  return typeof expense.date === 'string' && isISODate(expense.date) ? expense.date : localDayOf(expense.updatedAt)
}

export function getExpenseJalaliMonth(expense: ExpenseEntry): JalaliMonthKey | null {
  return jalaliMonthKeyOf(getExpenseDay(expense))
}

/** A live confirmed order (stage 4). */
export function isLedgerOrder(lead: Lead): boolean {
  return isActive(lead) && lead.stage === 'won'
}

export function isLedgerExpense(entry: Database['ledger'][number]): entry is ExpenseEntry {
  return isActive(entry) && entry.entryType === 'expense'
}

// ---------------------------------------------------------------------------
// Retainer schedule (`تغییر نرخ قرارداد`)
// ---------------------------------------------------------------------------

export const MAX_RETAINER_AMOUNT = 10_000_000_000

export const DEFAULT_RETAINER_SCHEDULE: readonly RetainerScheduleEntry[] = [
  { effectiveFrom: '1400-01', amount: DEFAULT_MONTHLY_RETAINER },
]

export function isRetainerAmount(value: unknown): value is Toman {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_RETAINER_AMOUNT
}

export function isRetainerScheduleEntry(value: unknown): value is RetainerScheduleEntry {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const entry = value as Record<string, unknown>
  return (
    isScheduleMonthKey(entry.effectiveFrom) &&
    isRetainerAmount(entry.amount) &&
    (entry.note === undefined || typeof entry.note === 'string')
  )
}

/** Valid steps only, one per month (the later one wins), sorted ascending; never empty. */
export function normalizeRetainerSchedule(entries: readonly unknown[] | null | undefined): RetainerScheduleEntry[] {
  const byMonth = new Map<JalaliMonthKey, RetainerScheduleEntry>()
  for (const entry of entries ?? []) {
    if (!isRetainerScheduleEntry(entry)) continue
    const note = entry.note?.trim()
    byMonth.set(entry.effectiveFrom, { effectiveFrom: entry.effectiveFrom, amount: entry.amount, ...(note ? { note } : {}) })
  }
  const sorted = [...byMonth.values()].sort((a, b) => compareJalaliMonths(a.effectiveFrom, b.effectiveFrom))
  return sorted.length > 0 ? sorted : DEFAULT_RETAINER_SCHEDULE.map((entry) => ({ ...entry }))
}

export function getRetainerSchedule(settings: Pick<AppSettings, 'retainerSchedule'>): RetainerScheduleEntry[] {
  return normalizeRetainerSchedule(settings.retainerSchedule)
}

/** The fee of `ym`: the latest step that starts on or before it; 10,500,000 before the first step. */
export function resolveRetainerAmount(ym: JalaliMonthKey, schedule: readonly unknown[] | null | undefined): Toman {
  let amount: Toman = DEFAULT_MONTHLY_RETAINER
  for (const entry of normalizeRetainerSchedule(schedule)) {
    if (compareJalaliMonths(entry.effectiveFrom, ym) > 0) break
    amount = entry.amount
  }
  return amount
}

/** Adds a step, or replaces the step of the same month: never two steps for one month. */
export function upsertRetainerStep(
  schedule: readonly RetainerScheduleEntry[],
  step: RetainerScheduleEntry,
): RetainerScheduleEntry[] {
  return normalizeRetainerSchedule([...schedule.filter((entry) => entry.effectiveFrom !== step.effectiveFrom), step])
}

/** Only a step that has not started yet can be removed, and never the last one. `null` when refused. */
export function removeRetainerStep(
  schedule: readonly RetainerScheduleEntry[],
  effectiveFrom: JalaliMonthKey,
  currentMonth: JalaliMonthKey,
): RetainerScheduleEntry[] | null {
  if (compareJalaliMonths(effectiveFrom, currentMonth) <= 0) return null
  const next = schedule.filter((entry) => entry.effectiveFrom !== effectiveFrom)
  return next.length > 0 && next.length < schedule.length ? normalizeRetainerSchedule(next) : null
}

export function isFutureStep(entry: RetainerScheduleEntry, currentMonth: JalaliMonthKey): boolean {
  return compareJalaliMonths(entry.effectiveFrom, currentMonth) > 0
}

// ---------------------------------------------------------------------------
// The ledger
// ---------------------------------------------------------------------------

export interface LedgerOrderLine {
  lead: Lead
  name: string
  day: ISODate | null
  month: JalaliMonthKey | null
  track: LeadTrack
  source: LeadSource
  printCategory: PrintCategory
  amount: Toman
  commission: Toman
  /** `تسویه کارفرما`. */
  isSettled: boolean
}

export interface LedgerExpenseLine {
  entry: ExpenseEntry
  day: ISODate | null
  month: JalaliMonthKey | null
  title: string
  category: ExpenseCategory
  paidBy: ExpensePayer
  amount: Toman
  note: string
}

export interface RetainerLine {
  month: JalaliMonthKey
  /** Always the schedule's amount for the month. */
  amount: Toman
  /** The contract is active this month (`earliestActive ≤ month ≤ current`): the fee is owed. */
  isBillable: boolean
  isSettled: boolean
  settledAt: string | null
  note: string
  record: FixedRetainer | null
}

export interface LedgerContext {
  currentMonth: JalaliMonthKey
  earliestActive: JalaliMonthKey
  schedule: RetainerScheduleEntry[]
  orders: LedgerOrderLine[]
  expenses: LedgerExpenseLine[]
  retainers: ReadonlyMap<JalaliMonthKey, FixedRetainer>
}

/** The live retainer record of a month, if one was saved (the latest wins). */
export function findRetainer(records: readonly FixedRetainer[], month: JalaliMonthKey): FixedRetainer | null {
  return (
    records
      .filter((record) => isActive(record) && record.month === month)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
  )
}

function compareLines(a: { day: ISODate | null }, b: { day: ISODate | null }): number {
  return (b.day ?? '').localeCompare(a.day ?? '')
}

/**
 * The earliest month, no later than the current one, with a real record: a live retainer record, a confirmed
 * order or an expense (never the archive or the trash). The current month when there is none, so a new
 * workspace never shows arrears it does not have.
 */
export function earliestActiveJalaliMonth(data: Database, currentMonth: JalaliMonthKey): JalaliMonthKey {
  return buildLedgerContext(data, currentMonth).earliestActive
}

export function buildLedgerContext(data: Database, currentMonth: JalaliMonthKey): LedgerContext {
  const orders: LedgerOrderLine[] = data.leads.filter(isLedgerOrder).map((lead) => {
    const day = getOrderDay(lead)
    return {
      lead,
      name: getLeadName(lead) || 'بدون نام',
      day,
      month: jalaliMonthKeyOf(day),
      track: lead.track,
      source: lead.source,
      printCategory: lead.printCategory === 'metal' ? 'metal' : 'standard',
      amount: toToman(lead.estimatedValue),
      commission: orderCommission(lead),
      isSettled: lead.clientSettled === true,
    }
  })
  const expenses: LedgerExpenseLine[] = data.ledger.filter(isLedgerExpense).map((entry) => {
    const day = getExpenseDay(entry)
    return {
      entry,
      day,
      month: jalaliMonthKeyOf(day),
      title: entry.title,
      category: entry.category,
      paidBy: entry.paidBy,
      amount: toToman(entry.amount),
      note: entry.note,
    }
  })
  const retainers = new Map<JalaliMonthKey, FixedRetainer>()
  for (const record of data.fixedRetainers) {
    if (!isActive(record) || !isJalaliMonthKey(record.month)) continue
    const known = retainers.get(record.month)
    if (!known || record.updatedAt > known.updatedAt) retainers.set(record.month, record)
  }

  let earliestActive = currentMonth
  const consider = (month: JalaliMonthKey | null) => {
    if (month && compareJalaliMonths(month, earliestActive) < 0) earliestActive = month
  }
  for (const month of retainers.keys()) consider(month)
  for (const line of orders) consider(line.month)
  for (const line of expenses) consider(line.month)

  return {
    currentMonth,
    earliestActive,
    schedule: getRetainerSchedule(data.settings),
    orders,
    expenses,
    retainers,
  }
}

export function isActiveMonth(context: LedgerContext, month: JalaliMonthKey): boolean {
  return compareJalaliMonths(context.earliestActive, month) <= 0 && compareJalaliMonths(month, context.currentMonth) <= 0
}

export function retainerLineOf(context: LedgerContext, month: JalaliMonthKey): RetainerLine {
  const record = context.retainers.get(month) ?? null
  return {
    month,
    amount: resolveRetainerAmount(month, context.schedule),
    isBillable: isActiveMonth(context, month),
    isSettled: record?.isSettled === true,
    settledAt: record?.settledAt ?? null,
    note: record?.note ?? '',
    record,
  }
}

export interface MonthlyLedger {
  month: JalaliMonthKey
  retainer: RetainerLine
  orders: LedgerOrderLine[]
  expenses: LedgerExpenseLine[]
  /** The billable fee, `0` for a month outside the contract's active months. */
  retainerAmount: Toman
  retainerSettled: Toman
  orderValueTotal: Toman
  commissionTotal: Toman
  commissionSettled: Toman
  /** `درآمد کل`: fee plus commission. */
  revenueTotal: Toman
  settledTotal: Toman
  /** `مانده تسویه‌نشده`. */
  remaining: Toman
  expenseTotal: Toman
  /** `خالص تیم`: revenue minus side expenses. Can be negative. */
  net: number
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

export function monthlyLedgerOf(context: LedgerContext, month: JalaliMonthKey): MonthlyLedger {
  const retainer = retainerLineOf(context, month)
  const orders = context.orders.filter((line) => line.month === month).sort(compareLines)
  const expenses = context.expenses.filter((line) => line.month === month).sort(compareLines)
  const retainerAmount = retainer.isBillable ? retainer.amount : 0
  const retainerSettled = retainer.isBillable && retainer.isSettled ? retainer.amount : 0
  const commissionTotal = sum(orders.map((line) => line.commission))
  const commissionSettled = sum(orders.filter((line) => line.isSettled).map((line) => line.commission))
  const expenseTotal = sum(expenses.map((line) => line.amount))
  const revenueTotal = retainerAmount + commissionTotal
  const settledTotal = retainerSettled + commissionSettled
  return {
    month,
    retainer,
    orders,
    expenses,
    retainerAmount,
    retainerSettled,
    orderValueTotal: sum(orders.map((line) => line.amount)),
    commissionTotal,
    commissionSettled,
    revenueTotal,
    settledTotal,
    remaining: revenueTotal - settledTotal,
    expenseTotal,
    net: revenueTotal - expenseTotal,
  }
}

/**
 * Eligible orders for one-click batch settlement of a month's commissions:
 * live Stage-4 confirmed orders where customer payment to the workshop is complete (`settled`)
 * AND employer commission settlement to the team is still pending (`!isSettled`).
 * Strictly excludes `pending`, `deposit`, already-settled, and soft-deleted orders.
 */
export function getBatchSettleEligibleOrders(lines: readonly LedgerOrderLine[]): LedgerOrderLine[] {
  return lines.filter(
    (line) =>
      isLedgerOrder(line.lead) &&
      line.lead.paymentStatus === 'settled' &&
      !line.isSettled &&
      line.lead.clientSettled !== true,
  )
}

/** One month's statement: the KPI cards, the copied text and the single-month Excel file. */
export function buildMonthlyLedger(data: Database, month: JalaliMonthKey, currentMonth: JalaliMonthKey): MonthlyLedger {
  return monthlyLedgerOf(buildLedgerContext(data, currentMonth), month)
}

/** Months the statement can show: the contract's active months, plus any later month with records. Newest first. */
export function listLedgerMonths(context: LedgerContext): JalaliMonthKey[] {
  let last = context.currentMonth
  for (const line of [...context.orders, ...context.expenses]) {
    if (line.month && compareJalaliMonths(line.month, last) > 0) last = line.month
  }
  for (const month of context.retainers.keys()) if (compareJalaliMonths(month, last) > 0) last = month
  return enumerateJalaliMonths(context.earliestActive, last).reverse()
}

// ---------------------------------------------------------------------------
// معوقات (independent of the month on screen)
// ---------------------------------------------------------------------------

export interface ArrearsRow {
  key: string
  month: JalaliMonthKey
  kind: 'retainer' | 'commission'
  /** `حق‌الزحمه ثابت` or `پورسانت سفارش — [نام مشتری]`. */
  label: string
  amount: Toman
  lead: Lead | null
  record: FixedRetainer | null
}

export interface ArrearsMonth {
  month: JalaliMonthKey
  rows: ArrearsRow[]
  total: Toman
}

export interface Arrears {
  rows: ArrearsRow[]
  months: ArrearsMonth[]
  total: Toman
  count: number
}

/**
 * Everything the client still owes from months before the current one: each active earlier month whose fee
 * is not settled (an intermediate month nobody opened included), and each confirmed order of an earlier month
 * whose commission is not settled. Empty when the contract started this month.
 */
export function buildArrearsFromContext(context: LedgerContext): Arrears {
  const rows: ArrearsRow[] = []
  const lastPast = addJalaliMonths(context.currentMonth, -1)
  for (const month of enumerateJalaliMonths(context.earliestActive, lastPast)) {
    const retainer = retainerLineOf(context, month)
    if (retainer.isBillable && !retainer.isSettled && retainer.amount > 0) {
      rows.push({
        key: `retainer-${month}`,
        month,
        kind: 'retainer',
        label: 'حق‌الزحمه ثابت',
        amount: retainer.amount,
        lead: null,
        record: retainer.record,
      })
    }
    const orders = context.orders
      .filter((line) => line.month === month && !line.isSettled && line.commission > 0)
      .sort((a, b) => (a.day ?? '').localeCompare(b.day ?? ''))
    for (const line of orders) {
      rows.push({
        key: `order-${line.lead.id}`,
        month,
        kind: 'commission',
        label: `پورسانت سفارش — ${line.name}`,
        amount: line.commission,
        lead: line.lead,
        record: null,
      })
    }
  }
  const months: ArrearsMonth[] = []
  for (const row of rows) {
    const group = months.at(-1)
    if (group && group.month === row.month) {
      group.rows.push(row)
      group.total += row.amount
    } else {
      months.push({ month: row.month, rows: [row], total: row.amount })
    }
  }
  return { rows, months, total: sum(rows.map((row) => row.amount)), count: rows.length }
}

export function buildArrears(data: Database, currentMonth: JalaliMonthKey): Arrears {
  return buildArrearsFromContext(buildLedgerContext(data, currentMonth))
}

// ---------------------------------------------------------------------------
// گزارش بازه‌ای (داخلی تیم)
// ---------------------------------------------------------------------------

export type RangePreset = 'last3' | 'last6' | 'all'

export const RANGE_PRESET_LABELS: Record<RangePreset, string> = {
  last3: '۳ ماه اخیر',
  last6: '۶ ماه اخیر',
  all: 'کل دوره',
}

export interface MonthRange {
  from: JalaliMonthKey
  to: JalaliMonthKey
}

/** `۳ ماه اخیر` = current−2..current, `۶ ماه اخیر` = current−5..current, `کل دوره` = earliest active..current. */
export function resolveRangePreset(preset: RangePreset, context: Pick<LedgerContext, 'currentMonth' | 'earliestActive'>): MonthRange {
  const to = context.currentMonth
  if (preset === 'last3') return { from: addJalaliMonths(to, -2), to }
  if (preset === 'last6') return { from: addJalaliMonths(to, -5), to }
  return { from: context.earliestActive, to }
}

export interface RangeMonthRow {
  month: JalaliMonthKey
  isActiveMonth: boolean
  orderCount: number
  orderValue: Toman
  retainer: Toman
  commission: Toman
  income: Toman
  incomeSettled: Toman
  expenses: Toman
  net: number
  unsettled: Toman
}

export interface ShareRow<K extends string> {
  key: K
  count: number
  value: Toman
  commission: Toman
  /** Percent of the group's total value, `0..100`; `0` when the total is `0`. */
  share: number
}

export interface RangeReport extends MonthRange {
  months: RangeMonthRow[]
  activeMonthCount: number
  totals: Omit<RangeMonthRow, 'month' | 'isActiveMonth'>
  averages: { expenses: number; net: number; income: number }
  expenseCategories: ShareRow<ExpenseCategory>[]
  sources: ShareRow<LeadSource>[]
  printTypes: ShareRow<PrintCategory>[]
  monthly: MonthlyLedger[]
}

function shareRows<K extends string>(entries: readonly { key: K; value: Toman; commission: Toman }[]): ShareRow<K>[] {
  const groups = new Map<K, ShareRow<K>>()
  for (const entry of entries) {
    const group = groups.get(entry.key) ?? { key: entry.key, count: 0, value: 0, commission: 0, share: 0 }
    group.count += 1
    group.value += entry.value
    group.commission += entry.commission
    groups.set(entry.key, group)
  }
  const total = sum([...groups.values()].map((group) => group.value))
  return [...groups.values()]
    .map((group) => ({ ...group, share: total > 0 ? Math.round((group.value / total) * 1000) / 10 : 0 }))
    .sort((a, b) => b.value - a.value || b.count - a.count || a.key.localeCompare(b.key))
}

/**
 * Several months at once, for the team only. Retainers count only in active months, and the averages divide
 * by the active months in the range (at least 1). `from` after `to` is read the other way round.
 */
export function buildRangeReportFromContext(context: LedgerContext, from: JalaliMonthKey, to: JalaliMonthKey): RangeReport {
  const [start, end] = compareJalaliMonths(from, to) <= 0 ? [from, to] : [to, from]
  const monthly = enumerateJalaliMonths(start, end).map((month) => monthlyLedgerOf(context, month))
  const months: RangeMonthRow[] = monthly.map((ledger) => ({
    month: ledger.month,
    isActiveMonth: ledger.retainer.isBillable,
    orderCount: ledger.orders.length,
    orderValue: ledger.orderValueTotal,
    retainer: ledger.retainerAmount,
    commission: ledger.commissionTotal,
    income: ledger.revenueTotal,
    incomeSettled: ledger.settledTotal,
    expenses: ledger.expenseTotal,
    net: ledger.net,
    unsettled: ledger.remaining,
  }))
  const total = (pick: (row: RangeMonthRow) => number) => sum(months.map(pick))
  const totals = {
    orderCount: total((row) => row.orderCount),
    orderValue: total((row) => row.orderValue),
    retainer: total((row) => row.retainer),
    commission: total((row) => row.commission),
    income: total((row) => row.income),
    incomeSettled: total((row) => row.incomeSettled),
    expenses: total((row) => row.expenses),
    net: total((row) => row.net),
    unsettled: total((row) => row.unsettled),
  }
  const activeMonthCount = months.filter((row) => row.isActiveMonth).length
  const divisor = Math.max(1, activeMonthCount)
  const orders = monthly.flatMap((ledger) => ledger.orders)
  const expenses = monthly.flatMap((ledger) => ledger.expenses)

  return {
    from: start,
    to: end,
    months,
    activeMonthCount,
    totals,
    averages: {
      expenses: Math.round(totals.expenses / divisor),
      net: Math.round(totals.net / divisor),
      income: Math.round(totals.income / divisor),
    },
    expenseCategories: shareRows(expenses.map((line) => ({ key: line.category, value: line.amount, commission: 0 }))),
    sources: shareRows(orders.map((line) => ({ key: line.source, value: line.amount, commission: line.commission }))),
    printTypes: shareRows(orders.map((line) => ({ key: line.printCategory, value: line.amount, commission: line.commission }))),
    monthly,
  }
}

export function buildRangeReport(
  data: Database,
  from: JalaliMonthKey,
  to: JalaliMonthKey,
  currentMonth: JalaliMonthKey,
): RangeReport {
  return buildRangeReportFromContext(buildLedgerContext(data, currentMonth), from, to)
}
