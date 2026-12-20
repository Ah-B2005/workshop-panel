/**
 * The ledger's two Excel workbooks, built from the same selectors as the screen and the copied texts
 * (`financeSelectors.ts`), so a figure can never differ between them. Loaded on demand together with the
 * `.xlsx` engine.
 */
import { COMMISSION_RATES } from '../constants/contract'
import {
  CLIENT_SETTLEMENT_LABELS,
  COMMISSION_LABEL,
  CUSTOMER_PAYMENT_STATUS_LABELS,
  EXPENSE_CATEGORY_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_TRACK_SHORT_LABELS,
  LEDGER_MODE_LABELS,
  PRINT_CATEGORY_OPTION_LABELS,
  RETAINER_LABEL,
  SIDE_EXPENSES_LABEL,
  TEAM_FUND_LABEL,
} from '../constants/labels'
import { getUserName } from '../constants/team'
import type { ExpensePayer, JalaliMonthKey } from '../types'
import type { MonthlyLedger, RangeReport, RetainerLine, ShareRow } from './financeSelectors'
import { toPersianDigits } from './format'
import { formatJalali, formatJalaliMonthKey } from './jalali'
import { columnName, downloadXlsx, sumCell, type XlsxCell, type XlsxSheet, type XlsxStyle } from './xlsxExport'

export const MONTHLY_SHEET_NAMES = ['خلاصه', 'درآمد و سفارش‌ها', SIDE_EXPENSES_LABEL] as const
export const RANGE_SHEET_NAMES = ['خلاصه و مقایسه ماهانه', 'تفکیک هزینه‌ها و فروش', 'ریز تراکنش‌های بازه'] as const

const OUTSIDE_CONTRACT = 'خارج از دوره فعال قرارداد'

const text = (value: string, style: XlsxStyle = 'text'): XlsxCell => ({ text: value, style })
const money = (value: number): XlsxCell => ({ number: value, style: 'money' })
const header = (labels: readonly string[]): XlsxCell[] => labels.map((label) => text(label, 'header'))
/** A title over the whole width, merged. */
const titleRow = (value: string): XlsxCell[] => [text(value, 'title')]
const mergeTitle = (columns: number) => `A1:${columnName(columns - 1)}1`

function payerName(payer: ExpensePayer): string {
  return payer === 'team_fund' ? TEAM_FUND_LABEL : getUserName(payer)
}

function settlementText(isSettled: boolean): string {
  return isSettled ? CLIENT_SETTLEMENT_LABELS.settled : CLIENT_SETTLEMENT_LABELS.pending
}

function retainerStatus(line: RetainerLine): string {
  return line.isBillable ? settlementText(line.isSettled) : OUTSIDE_CONTRACT
}

function dayText(day: string | null): string {
  return day ? formatJalali(day, 'numeric') : '—'
}

/** A total row: a label, then `SUM()` in the given columns and empty grey cells elsewhere. */
function totalRow(
  label: string,
  width: number,
  sums: readonly { column: number; cached: number }[],
  fromRow: number,
  toRow: number,
): XlsxCell[] {
  const row: XlsxCell[] = Array.from({ length: width }, () => text('', 'totalText'))
  row[0] = text(label, 'totalText')
  for (const entry of sums) row[entry.column] = sumCell(entry.column, fromRow, toRow, entry.cached)
  return row
}

// ---------------------------------------------------------------------------
// صورتحساب ماهانه
// ---------------------------------------------------------------------------

export function buildMonthlyWorkbook(ledger: MonthlyLedger): XlsxSheet[] {
  const monthLabel = formatJalaliMonthKey(ledger.month)

  // 1. خلاصه
  const summaryRows: XlsxCell[][] = [
    titleRow(`دفتر کل مالی و تسویه — ${monthLabel}`),
    header(['شرح', 'مبلغ (تومان)', 'وضعیت و توضیح']),
    [text(RETAINER_LABEL), money(ledger.retainerAmount), text(retainerStatus(ledger.retainer))],
    [
      text(COMMISSION_LABEL),
      money(ledger.commissionTotal),
      text(toPersianDigits(`${ledger.orders.length} سفارش قطعی`)),
    ],
    [text('درآمد کل', 'totalText'), sumCell(1, 3, 4, ledger.revenueTotal), text('', 'totalText')],
    [text('تسویه‌شده'), money(ledger.settledTotal), text('')],
    [text('مانده تسویه‌نشده'), money(ledger.remaining), text('')],
    [text('مبلغ فروش قطعی'), money(ledger.orderValueTotal), text('پایه محاسبه پورسانت')],
    [
      text(SIDE_EXPENSES_LABEL),
      money(ledger.expenseTotal),
      text(toPersianDigits(`${ledger.expenses.length} مورد`)),
    ],
    [text('خالص دریافتی تیم', 'totalText'), { number: ledger.net, style: 'totalMoney' }, text('درآمد کل منهای هزینه‌های جانبی', 'totalText')],
  ]

  // 2. درآمد و سفارش‌ها
  const incomeRows: XlsxCell[][] = [
    titleRow(`درآمد و سفارش‌های قطعی — ${monthLabel}`),
    ...incomeSection(ledger, monthLabel, 2),
  ]

  // 3. هزینه‌های جانبی
  const expenseHeader = ['تاریخ', 'عنوان', 'دسته', 'پرداخت‌کننده', 'مبلغ', 'یادداشت']
  const expenseRows: XlsxCell[][] = [titleRow(`${SIDE_EXPENSES_LABEL} — ${monthLabel}`), header(expenseHeader)]
  for (const line of ledger.expenses) {
    expenseRows.push([
      text(dayText(line.day)),
      text(line.title),
      text(EXPENSE_CATEGORY_LABELS[line.category]),
      text(payerName(line.paidBy)),
      money(line.amount),
      text(line.note, 'wrap'),
    ])
  }
  const expenseLast = expenseRows.length
  expenseRows.push(totalRow('جمع کل', expenseHeader.length, [{ column: 4, cached: ledger.expenseTotal }], 3, expenseLast))

  return [
    { name: MONTHLY_SHEET_NAMES[0], rows: summaryRows, frozenRows: 2, merges: [mergeTitle(3)] },
    { name: MONTHLY_SHEET_NAMES[1], rows: incomeRows, frozenRows: 2, merges: [mergeTitle(INCOME_HEADER.length)] },
    { name: MONTHLY_SHEET_NAMES[2], rows: expenseRows, frozenRows: 2, merges: [mergeTitle(expenseHeader.length)] },
  ]
}

const INCOME_HEADER = [
  'تاریخ',
  'شرح',
  'نوع',
  'منبع',
  'نوع پرینت',
  'مبلغ سفارش',
  'نرخ پورسانت',
  'درآمد تیم',
  'پرداخت مشتری',
  'تسویه کارفرما',
] as const

/**
 * The income table (the retainer when billable, then each confirmed order) with its `جمع کل` row. `headerRow` is
 * the 1-based row of its header, so the totals' `SUM()` ranges point at the rows the table really occupies.
 * Shared by `درآمد و سفارش‌ها` and the client's `صورتحساب مالی`: the two can never differ.
 */
function incomeSection(ledger: MonthlyLedger, monthLabel: string, headerRow: number): XlsxCell[][] {
  const rows: XlsxCell[][] = [header(INCOME_HEADER)]
  if (ledger.retainer.isBillable) {
    rows.push([
      text(monthLabel),
      text(RETAINER_LABEL),
      text('قرارداد'),
      text(''),
      text(''),
      null,
      null,
      money(ledger.retainerAmount),
      text(''),
      text(settlementText(ledger.retainer.isSettled)),
    ])
  }
  for (const line of ledger.orders) {
    rows.push([
      text(dayText(line.day)),
      text(line.name),
      text(LEAD_TRACK_SHORT_LABELS[line.track]),
      text(LEAD_SOURCE_LABELS[line.source]),
      text(PRINT_CATEGORY_OPTION_LABELS[line.printCategory]),
      money(line.amount),
      { number: COMMISSION_RATES[line.printCategory], style: 'percent' },
      money(line.commission),
      text(CUSTOMER_PAYMENT_STATUS_LABELS[line.lead.paymentStatus]),
      text(settlementText(line.isSettled)),
    ])
  }
  const first = headerRow + 1
  const last = headerRow + rows.length - 1
  rows.push(
    totalRow(
      'جمع کل',
      INCOME_HEADER.length,
      [
        { column: 5, cached: ledger.orderValueTotal },
        { column: 7, cached: ledger.revenueTotal },
      ],
      first,
      last,
    ),
  )
  return rows
}

// ---------------------------------------------------------------------------
// صورتحساب مالی (Batch 4: sheet 1 of the client's monthly package)
// ---------------------------------------------------------------------------

export const CLIENT_STATEMENT_SHEET_NAME = 'صورتحساب مالی'

/**
 * The month's statement for the client, from the same `MonthlyLedger` as the screen, the copied statement and
 * `دفتر کل مالی و تسویه`: what the client owes the team (the retainer and each order's commission), what is
 * settled and what remains, then the income table itself (the very rows of `درآمد و سفارش‌ها`). Like the copied
 * statement, it carries no team expense and no team net: those stay inside the team's own workbooks.
 */
export function buildClientStatementSheet(ledger: MonthlyLedger): XlsxSheet {
  const monthLabel = formatJalaliMonthKey(ledger.month)
  const rows: XlsxCell[][] = [
    titleRow(`صورتحساب همکاری — ${monthLabel}`),
    header(['شرح', 'مبلغ (تومان)', 'وضعیت و توضیح']),
    [text(RETAINER_LABEL), money(ledger.retainerAmount), text(retainerStatus(ledger.retainer))],
    [
      text(COMMISSION_LABEL),
      money(ledger.commissionTotal),
      text(toPersianDigits(`${ledger.orders.length} سفارش قطعی`)),
    ],
    [text('جمع کل قابل پرداخت به تیم', 'totalText'), sumCell(1, 3, 4, ledger.revenueTotal), text('', 'totalText')],
    [text('تسویه‌شده تاکنون'), money(ledger.settledTotal), text('')],
    [text('مانده قابل پرداخت', 'totalText'), { number: ledger.remaining, style: 'totalMoney' }, text('', 'totalText')],
    [],
  ]
  rows.push(...incomeSection(ledger, monthLabel, rows.length + 1))
  return { name: CLIENT_STATEMENT_SHEET_NAME, rows, frozenRows: 2, merges: [mergeTitle(INCOME_HEADER.length)] }
}

export function monthlyWorkbookFileName(month: JalaliMonthKey): string {
  return `دفتر-مالی-${toPersianDigits(month)}.xlsx`
}

// ---------------------------------------------------------------------------
// گزارش بازه‌ای (داخلی تیم)
// ---------------------------------------------------------------------------

export function rangeLabel(report: Pick<RangeReport, 'from' | 'to'>): string {
  return report.from === report.to
    ? formatJalaliMonthKey(report.from)
    : `از ${formatJalaliMonthKey(report.from)} تا ${formatJalaliMonthKey(report.to)}`
}

export function buildRangeWorkbook(report: RangeReport): XlsxSheet[] {
  const label = rangeLabel(report)

  // 1. خلاصه و مقایسه ماهانه
  const monthHeader = [
    'ماه',
    'تعداد سفارش',
    'فروش قطعی',
    'حق‌الزحمه ثابت',
    'پورسانت',
    'درآمد کل',
    'هزینه‌های جانبی',
    'خالص تیم',
    'تسویه‌نشده',
  ]
  const summaryRows: XlsxCell[][] = [titleRow(`${LEDGER_MODE_LABELS.range} — ${label}`), header(monthHeader)]
  for (const row of report.months) {
    summaryRows.push([
      text(formatJalaliMonthKey(row.month) + (row.isActiveMonth ? '' : ` (${OUTSIDE_CONTRACT})`)),
      money(row.orderCount),
      money(row.orderValue),
      money(row.retainer),
      money(row.commission),
      money(row.income),
      money(row.expenses),
      money(row.net),
      money(row.unsettled),
    ])
  }
  const monthLast = summaryRows.length
  const { totals, averages } = report
  summaryRows.push(
    totalRow(
      'جمع کل بازه',
      monthHeader.length,
      [
        { column: 1, cached: totals.orderCount },
        { column: 2, cached: totals.orderValue },
        { column: 3, cached: totals.retainer },
        { column: 4, cached: totals.commission },
        { column: 5, cached: totals.income },
        { column: 6, cached: totals.expenses },
        { column: 7, cached: totals.net },
        { column: 8, cached: totals.unsettled },
      ],
      3,
      monthLast,
    ),
  )
  summaryRows.push([])
  summaryRows.push([text('شاخص‌های بازه', 'label'), text('مقدار', 'label')])
  summaryRows.push([text('ماه‌های فعال قرارداد'), money(report.activeMonthCount)])
  summaryRows.push([text('میانگین درآمد ماهانه'), money(averages.income)])
  summaryRows.push([text('میانگین هزینه ماهانه'), money(averages.expenses)])
  summaryRows.push([text('میانگین خالص ماهانه'), money(averages.net)])
  summaryRows.push([text('درآمد تسویه‌شده'), money(totals.incomeSettled)])

  // 2. تفکیک هزینه‌ها و فروش
  const shareHeader = ['بخش', 'عنوان', 'تعداد', 'مبلغ', 'سهم پورسانت', 'سهم از کل']
  const shareRows: XlsxCell[][] = [titleRow(`تفکیک هزینه‌ها و فروش — ${label}`), header(shareHeader)]
  const section = <K extends string>(
    title: string,
    rows: readonly ShareRow<K>[],
    labelOf: (key: K) => string,
    withCommission: boolean,
  ) => {
    const first = shareRows.length + 1
    if (rows.length === 0) {
      shareRows.push([text(title), text('موردی ثبت نشده است'), null, null, null, null])
    }
    for (const row of rows) {
      shareRows.push([
        text(title),
        text(labelOf(row.key)),
        money(row.count),
        money(row.value),
        withCommission ? money(row.commission) : null,
        { number: row.share, style: 'percent' },
      ])
    }
    const last = rows.length > 0 ? shareRows.length : first - 1
    const value = rows.reduce((total, row) => total + row.value, 0)
    const commission = rows.reduce((total, row) => total + row.commission, 0)
    shareRows.push(
      totalRow(
        `جمع ${title}`,
        shareHeader.length,
        [{ column: 3, cached: value }, ...(withCommission ? [{ column: 4, cached: commission }] : [])],
        first,
        last,
      ),
    )
  }
  section('هزینه‌ها بر اساس دسته', report.expenseCategories, (key) => EXPENSE_CATEGORY_LABELS[key], false)
  section('فروش بر اساس منبع', report.sources, (key) => LEAD_SOURCE_LABELS[key], true)
  section('فروش بر اساس نوع پرینت', report.printTypes, (key) => PRINT_CATEGORY_OPTION_LABELS[key], true)

  // 3. ریز تراکنش‌های بازه
  const detailHeader = [
    'ماه',
    'تاریخ',
    'نوع تراکنش',
    'شرح',
    'جزئیات',
    'مبلغ سفارش',
    'درآمد تیم',
    'هزینه',
    'وضعیت تسویه',
    'یادداشت',
  ]
  const detailRows: XlsxCell[][] = [titleRow(`ریز تراکنش‌ها — ${label}`), header(detailHeader)]
  for (const ledger of report.monthly) {
    const monthLabel = formatJalaliMonthKey(ledger.month)
    if (ledger.retainer.isBillable) {
      detailRows.push([
        text(monthLabel),
        text('—'),
        text(RETAINER_LABEL),
        text('طبق نرخ قرارداد'),
        text(''),
        null,
        money(ledger.retainerAmount),
        null,
        text(settlementText(ledger.retainer.isSettled)),
        text(ledger.retainer.note, 'wrap'),
      ])
    }
    for (const line of ledger.orders) {
      detailRows.push([
        text(monthLabel),
        text(dayText(line.day)),
        text(COMMISSION_LABEL),
        text(line.name),
        text(`${LEAD_SOURCE_LABELS[line.source]}، ${PRINT_CATEGORY_OPTION_LABELS[line.printCategory]}`),
        money(line.amount),
        money(line.commission),
        null,
        text(settlementText(line.isSettled)),
        text(''),
      ])
    }
    for (const line of ledger.expenses) {
      detailRows.push([
        text(monthLabel),
        text(dayText(line.day)),
        text(SIDE_EXPENSES_LABEL),
        text(line.title),
        text(`${EXPENSE_CATEGORY_LABELS[line.category]}، ${payerName(line.paidBy)}`),
        null,
        null,
        money(line.amount),
        text(''),
        text(line.note, 'wrap'),
      ])
    }
  }
  const detailLast = detailRows.length
  detailRows.push(
    totalRow(
      'جمع کل بازه',
      detailHeader.length,
      [
        { column: 5, cached: totals.orderValue },
        { column: 6, cached: totals.income },
        { column: 7, cached: totals.expenses },
      ],
      3,
      detailLast,
    ),
  )

  return [
    { name: RANGE_SHEET_NAMES[0], rows: summaryRows, frozenRows: 2, merges: [mergeTitle(monthHeader.length)] },
    { name: RANGE_SHEET_NAMES[1], rows: shareRows, frozenRows: 2, merges: [mergeTitle(shareHeader.length)] },
    { name: RANGE_SHEET_NAMES[2], rows: detailRows, frozenRows: 2, merges: [mergeTitle(detailHeader.length)] },
  ]
}

export function rangeWorkbookFileName(report: Pick<RangeReport, 'from' | 'to'>): string {
  return `گزارش-بازه‌ای-${toPersianDigits(report.from)}-تا-${toPersianDigits(report.to)}.xlsx`
}

export function downloadMonthlyWorkbook(ledger: MonthlyLedger): void {
  downloadXlsx(monthlyWorkbookFileName(ledger.month), buildMonthlyWorkbook(ledger))
}

export function downloadRangeWorkbook(report: RangeReport): void {
  downloadXlsx(rangeWorkbookFileName(report), buildRangeWorkbook(report))
}
