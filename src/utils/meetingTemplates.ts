import {
  GLOSSARY,
  REELS_STAGE_LABELS,
  SITE_SUPPORT_TITLE,
  SITE_TICKET_STAGE_LABELS,
  WEDNESDAY_MEETING_TITLE,
} from '../constants/labels'
import { getUserName } from '../constants/team'
import type { ISODate, MeetingCompany, RejectedMeetingCompany, WeeklyTask } from '../types'
import { formatToman, toPersianDigits } from './format'
import { formatJalali } from './jalali'
import type { ContentPulse, MeetingPulse, SalesPulse, WebsitePulse } from './meetingPulse'

/** `کپی صورت‌جلسه چهارشنبه`: the ready-to-paste minutes. The only place they are worded. */

export interface MeetingMinutesInput {
  date: ISODate
  approvedCompanies: readonly MeetingCompany[]
  rejectedCompanies: readonly RejectedMeetingCompany[]
  notes: string
  /** Live, non-deleted action items of the session (`resolveMeetingTasks`). */
  tasks: readonly WeeklyTask[]
  /** Live figures: only for this week's session. Past minutes leave them out, since they describe today. */
  pulse: MeetingPulse | null
}

const digits = (value: string | number) => toPersianDigits(value)

/** Unique by lead, first entry kept, so a company is never listed twice. */
function uniqueCompanies<T extends MeetingCompany>(companies: readonly T[]): T[] {
  const seen = new Set<string>()
  return companies.filter((company) => !seen.has(company.leadId) && Boolean(seen.add(company.leadId)))
}

function companyName(company: MeetingCompany): string {
  return company.companyName.trim() || 'بدون نام'
}

function companyLines(input: MeetingMinutesInput): string[] {
  const approved = uniqueCompanies(input.approvedCompanies)
  const approvedIds = new Set(approved.map((company) => company.leadId))
  const rejected = uniqueCompanies(input.rejectedCompanies).filter((company) => !approvedIds.has(company.leadId))
  const lines = ['۱. بررسی شرکت‌های جدید (B2B)']
  if (approved.length === 0 && rejected.length === 0) {
    lines.push('   شرکتی در این جلسه بررسی نشد.')
    return lines
  }
  lines.push(`   تایید شده (${digits(approved.length)}):`)
  if (approved.length === 0) lines.push('      —')
  for (const company of approved) lines.push(`      - ${companyName(company)}`)
  lines.push(`   رد شده (${digits(rejected.length)}):`)
  if (rejected.length === 0) lines.push('      —')
  for (const company of rejected) {
    const reason = company.reason?.trim()
    lines.push(`      - ${companyName(company)}${reason ? `؛ دلیل: ${reason}` : ''}`)
  }
  return lines
}

function salesLines(sales: SalesPulse): string[] {
  return [
    'نبض فروش:',
    `   - سرنخ‌های فعال: ${digits(sales.activeTotal)} (${digits(sales.activeB2B)} شرکتی، ${digits(sales.activeB2C)} مشتری)`,
    `   - پیگیری‌های عقب‌افتاده: ${digits(sales.overdueFollowUps)}`,
    `   - یادآوری‌های سفارش مجدد: ${digits(sales.dueReorders)}`,
    ...(sales.finance
      ? [
          `   - سفارش قطعی این ماه: ${digits(sales.finance.monthOrders)} | پورسانت تیم: ${formatToman(sales.finance.monthCommission)}`,
        ]
      : []),
  ]
}

function contentLines(content: ContentPulse): string[] {
  return [
    'نبض تولید محتوا:',
    `   - ریلز این ماه: ${digits(content.published)} منتشر شده و ${digits(content.inProgress)} در جریان، از سهمیه ${digits(content.quotaMin)} تا ${digits(content.quotaMax)}`,
    `   - ${GLOSSARY.teamReview}: ${digits(content.inReview)} | ${REELS_STAGE_LABELS.needs_revision}: ${digits(content.needsRevision)}`,
    `   - آفیش بعدی: ${content.nextShootDate ? formatJalali(content.nextShootDate, 'long') : 'تاریخ آفیش ثبت نشده'} | سناریو آماده آفیش: ${digits(content.readyScripts)}`,
  ]
}

/**
 * پشتیبانی سایت in the minutes: counts per stage only, never a figure in Toman. `null` (a member who does not see
 * the module) leaves the section out entirely.
 */
function websiteLines(website: WebsitePulse | null): string[] {
  if (!website) return []
  if (website.state === 'none') return [`${SITE_SUPPORT_TITLE}:`, '   - سایتی ثبت نشده است.']
  const { summary } = website
  return [
    `${SITE_SUPPORT_TITLE}:`,
    `   - ${SITE_TICKET_STAGE_LABELS.requested}: ${digits(summary.requested)} | ${SITE_TICKET_STAGE_LABELS.in_progress}: ${digits(summary.inProgress)}${summary.urgent ? ` (${digits(summary.urgent)} فوری)` : ''}`,
    `   - ${SITE_TICKET_STAGE_LABELS.client_review}: ${digits(summary.awaitingClient)} (${digits(summary.sentToClient)} ارسال‌شده به کارفرما)`,
    `   - انجام‌شده این ماه: ${digits(summary.doneThisMonth)} | گذشته از مهلت: ${digits(summary.overdue)}`,
  ]
}

function taskLine(task: WeeklyTask, index: number): string {
  const due = formatJalali(task.dueDate, 'long')
  const status = task.isDone ? ' (انجام شد)' : ''
  return `   ${digits(index + 1)}. ${task.title.trim() || 'بدون عنوان'}${status}\n      مسئول: ${getUserName(task.assigneeId)} | مهلت: ${due}`
}

export function buildMeetingMinutes(input: MeetingMinutesInput): string {
  const lines = [`صورت‌جلسه ${WEDNESDAY_MEETING_TITLE}`, `تاریخ: ${formatJalali(input.date, 'full')}`, '']

  lines.push(...companyLines(input), '')

  if (input.pulse) {
    lines.push('۲. گزارش وضعیت تیم', ...salesLines(input.pulse.sales))
    lines.push(...contentLines(input.pulse.content), ...websiteLines(input.pulse.website), '')
  }

  const section = input.pulse ? 3 : 2
  lines.push(`${digits(section)}. یادداشت و تصمیمات جلسه`, input.notes.trim() || '—', '')

  lines.push(`${digits(section + 1)}. مصوبات و کارهای جلسه`)
  if (input.tasks.length === 0) lines.push('   کاری ثبت نشده است.')
  input.tasks.forEach((task, index) => lines.push(taskLine(task, index)))

  return lines.join('\n')
}
