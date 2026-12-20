import {
  CLIENT_SETTLEMENT_LABELS,
  CUSTOMER_PAYMENT_STATUS_LABELS,
  LEAD_SOURCE_LABELS,
  PRINT_CATEGORY_RATE_LABELS,
  RETAINER_LABEL,
} from '../constants/labels'
import { getUserName } from '../constants/team'
import type { Lead } from '../types'
import type { Arrears, LedgerOrderLine, MonthlyLedger } from './financeSelectors'
import { formatToman, toPersianDigits } from './format'
import { formatJalaliDateTime, formatJalaliMonthKey } from './jalali'

/** Ready-to-paste Persian texts of the sales module. The only place they are worded. */

const GREETING = 'سلام و وقت بخیر'

/** Five-digit tracking number derived from the lead's id, the same every time it is copied. */
export function getReferralCode(leadId: string): string {
  let hash = 5381
  for (const character of leadId) hash = ((hash * 33) ^ character.charCodeAt(0)) >>> 0
  return toPersianDigits(String(hash % 100000).padStart(5, '0'))
}

/** What the card needs. A saved lead fits as is; an unsaved drawer draft passes its pre-issued id. */
export type ReferralCardLead = Pick<
  Lead,
  'id' | 'track' | 'contactName' | 'phone' | 'source' | 'request' | 'createdAt' | 'createdBy'
> & { companyName?: string }

/** `کارت ارجاع مشتری`: the commission proof sent to the client. One wording for every screen. */
export function formatReferralCard(lead: ReferralCardLead): string {
  const name = (lead.track === 'b2b' ? (lead.companyName ?? '') : lead.contactName).trim()
  const lines = [
    'کارت ارجاع مشتری',
    `کد پیگیری: ${getReferralCode(lead.id)}`,
    `مشتری: ${name || '—'}`,
  ]
  if (lead.track === 'b2b' && lead.contactName.trim()) lines.push(`رابط: ${lead.contactName.trim()}`)
  lines.push(
    `راه ارتباط: ${lead.phone.trim() ? toPersianDigits(lead.phone.trim()) : '—'}`,
    `منبع فروش: ${LEAD_SOURCE_LABELS[lead.source]}`,
    `تاریخ ثبت: ${formatJalaliDateTime(lead.createdAt)}`,
    `شرح اولیه سفارش: ${lead.request.trim() || '—'}`,
    `ثبت‌کننده: ${getUserName(lead.createdBy)}`,
  )
  return lines.join('\n')
}

export function settlementLabel(isSettled: boolean): string {
  return isSettled ? CLIENT_SETTLEMENT_LABELS.settled : CLIENT_SETTLEMENT_LABELS.pending
}

function orderLine(line: LedgerOrderLine, index: number): string {
  return [
    `   ${toPersianDigits(`${index + 1}. ${line.name}`)}`,
    `      منبع فروش: ${LEAD_SOURCE_LABELS[line.source]} | نوع پرینت: ${PRINT_CATEGORY_RATE_LABELS[line.printCategory]}`,
    `      مبلغ سفارش: ${formatToman(line.amount)} | سهم پورسانت تیم: ${formatToman(line.commission)}`,
    `      پرداخت مشتری: ${CUSTOMER_PAYMENT_STATUS_LABELS[line.lead.paymentStatus]} | ${settlementLabel(line.isSettled)}`,
  ].join('\n')
}

/**
 * `کپی صورتحساب ماهانه برای کارفرما`: the month's fee, itemised commission, and what is still owed. Reads the
 * same `MonthlyLedger` as the screen and the Excel file, so the three always agree.
 */
export function buildSettlementMessage(ledger: MonthlyLedger): string {
  const lines = [GREETING, `صورت‌حساب همکاری ماه ${formatJalaliMonthKey(ledger.month)} به شرح زیر خدمتتان ارسال می‌شود:`, '']

  lines.push(`۱. ${RETAINER_LABEL}`)
  lines.push(
    ledger.retainer.isBillable
      ? `   ${formatToman(ledger.retainerAmount)} (${settlementLabel(ledger.retainer.isSettled)})`
      : '   برای این ماه حق‌الزحمه‌ای ثبت نمی‌شود.',
  )

  lines.push('', '۲. پورسانت سفارش‌های قطعی')
  if (ledger.orders.length === 0) lines.push('   در این ماه سفارش قطعی ثبت نشده است.')
  ledger.orders.forEach((line, index) => lines.push(orderLine(line, index)))
  if (ledger.orders.length > 0) lines.push(`   جمع پورسانت: ${formatToman(ledger.commissionTotal)}`)

  lines.push(
    '',
    `جمع کل قابل پرداخت به تیم: ${formatToman(ledger.revenueTotal)}`,
    `تسویه‌شده تاکنون: ${formatToman(ledger.settledTotal)}`,
    `مانده قابل پرداخت: ${formatToman(ledger.remaining)}`,
    '',
    'سپاس از همکاری و اعتماد همیشگی شما.',
  )
  return lines.join('\n')
}

/** `کپی لیست معوقات برای پیگیری`: a polite reminder, grouped by month, with the grand total. */
export function buildArrearsMessage(arrears: Arrears): string {
  if (arrears.count === 0) return `${GREETING}\nهمه مطالبات ماه‌های قبل تسویه شده است. سپاس از همکاری شما.`
  const lines = [
    GREETING,
    'با سپاس از همکاری همیشگی شما، فهرست مطالبات تسویه‌نشده ماه‌های قبل برای پیگیری خدمتتان ارسال می‌شود:',
  ]
  for (const group of arrears.months) {
    lines.push('', `${formatJalaliMonthKey(group.month)}:`)
    for (const row of group.rows) lines.push(`   - ${row.label}: ${formatToman(row.amount)}`)
    lines.push(`   جمع ${formatJalaliMonthKey(group.month)}: ${formatToman(group.total)}`)
  }
  lines.push(
    '',
    toPersianDigits(`جمع کل معوقات (${arrears.count} مورد): `) + formatToman(arrears.total),
    '',
    'در صورت امکان، تسویه این موارد را در برنامه قرار دهید. سپاس از لطف شما.',
  )
  return lines.join('\n')
}
