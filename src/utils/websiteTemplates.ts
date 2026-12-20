import {
  SITE_GLOBAL_CHANGE_LABEL,
  SITE_REQUEST_SOURCE_LABELS,
  SITE_REVISION_ROUND_LABEL,
  SITE_SUPPORT_TITLE,
  SITE_TICKET_CATEGORY_LABELS,
  SITE_TICKET_STAGE_LABELS,
} from '../constants/labels'
import type { ISODate, SiteTicketStage } from '../types'
import { toPersianDigits } from './format'
import { formatJalali, formatJalaliMonthKey, jalaliMonthKeyOf } from './jalali'
import { siteTicketCompletedOn, type SiteTicket } from './siteSupport'
import { isItemLive } from './websiteProject'

/**
 * Ready-to-paste Persian texts of پشتیبانی سایت, for the client on Bale or Telegram. The only place they are
 * worded. Never a figure in Toman: support work is reported by what was done, not by what it cost.
 */

/** Done tickets approved in the Jalali month of `today` (local days), in approval order. */
export function siteTicketsDoneInMonth(tickets: readonly SiteTicket[], today: ISODate): SiteTicket[] {
  const month = jalaliMonthKeyOf(today)
  return tickets
    .filter((ticket) => isItemLive(ticket) && month !== null && jalaliMonthKeyOf(siteTicketCompletedOn(ticket)) === month)
    .sort((a, b) => (siteTicketCompletedOn(a) ?? '').localeCompare(siteTicketCompletedOn(b) ?? ''))
}

/** `کپی گزارش پشتیبانی این ماه`: what was approved this month, with its link, and what is still in flight. */
export function buildSiteMonthlyReport(tickets: readonly SiteTicket[], today: ISODate): string {
  const monthLabel = formatJalaliMonthKey(jalaliMonthKeyOf(today))
  const done = siteTicketsDoneInMonth(tickets, today)
  const open = tickets.filter((ticket) => isItemLive(ticket) && ticket.stage !== 'done')
  const count = (stage: SiteTicketStage) => open.filter((ticket) => ticket.stage === stage).length

  const lines = [`گزارش ${SITE_SUPPORT_TITLE} — ${monthLabel}`, '', `کارهای انجام‌شده این ماه: ${done.length} مورد`]
  done.forEach((ticket, index) => {
    const details = [
      SITE_TICKET_CATEGORY_LABELS[ticket.category],
      SITE_REQUEST_SOURCE_LABELS[ticket.requestSource],
      `تایید: ${formatJalali(siteTicketCompletedOn(ticket), 'short')}`,
      ...(ticket.revisionCount > 0 ? [`${ticket.revisionCount} ${SITE_REVISION_ROUND_LABEL}`] : []),
    ]
    lines.push(`${index + 1}. ${ticket.title.trim()} (${details.join('، ')})`)
    if (ticket.changedPageUrl) lines.push(`   لینک: ${ticket.changedPageUrl}`)
    else if (ticket.isGlobalChange) lines.push(`   ${SITE_GLOBAL_CHANGE_LABEL}`)
  })
  if (done.length === 0) lines.push('— هنوز موردی در این ماه تایید نشده است.')
  lines.push(
    '',
    'در جریان:',
    `- ${SITE_TICKET_STAGE_LABELS.requested}: ${count('requested')} مورد`,
    `- ${SITE_TICKET_STAGE_LABELS.in_progress}: ${count('in_progress')} مورد`,
    `- ${SITE_TICKET_STAGE_LABELS.client_review}: ${count('client_review')} مورد`,
  )
  // Digits only: a link keeps its own Latin digits.
  return lines.map((line) => (line.trimStart().startsWith('لینک:') ? line : toPersianDigits(line))).join('\n')
}
