import { PLATFORM_LABELS } from '../constants/labels'
import type { ContentItem, ContentPlatform, ContentTrack, ISODate, MonthlyAnalytics } from '../types'
import { getPublishLinks, hasStoryPlatform, PLATFORM_ORDER } from './contentWorkflow'
import { formatNumber, formatSignedNumber, toPersianDigits } from './format'
import { formatJalali, formatJalaliMonth, type JalaliMonth } from './jalali'

/** Ready-to-paste Persian messages for the client (Bale/Telegram). Plain text only. */

const GREETING = 'سلام و وقت بخیر'

function listPlatforms(platforms: readonly ContentPlatform[]): string {
  return PLATFORM_ORDER.filter((platform) => platforms.includes(platform))
    .map((platform) => PLATFORM_LABELS[platform])
    .join('، ')
}

interface ScriptMessageInput {
  title: string
  track: ContentTrack
  platforms: readonly ContentPlatform[]
  /** Reels script, or the body of a text post. */
  text: string
  publishDate: ISODate | null
}

export function buildScriptMessage({
  title,
  track,
  platforms,
  text,
  publishDate,
}: ScriptMessageInput): string {
  const kind = track === 'reels' ? 'سناریوی ریلز' : 'متن پست'
  const lines = [
    GREETING,
    `${kind} «${title.trim()}» برای بررسی و تایید خدمتتان ارسال می‌شود.`,
    '',
    `پلتفرم: ${platforms.length ? listPlatforms(platforms) : '—'}`,
  ]
  if (publishDate) lines.push(`تاریخ انتشار پیشنهادی: ${formatJalali(publishDate, 'full')}`)
  lines.push(
    '',
    text.trim() || '(متن هنوز نوشته نشده است)',
    '',
    'اگر نکته یا اصلاحی مد نظرتان هست، خوشحال می‌شویم بفرمایید. سپاس از همراهی شما.',
  )
  return lines.join('\n')
}

interface PrepItem {
  title: string
  prePrintNote: string
}

export function buildPrepChecklistMessage(items: readonly PrepItem[], shootingDate: ISODate | null): string {
  const when = shootingDate ? `روز آفیش ${formatJalali(shootingDate, 'full')}` : 'روز آفیش پیش رو'
  return [
    GREETING,
    `لطفاً برای ${when} این موارد از قبل در کارگاه آماده باشد:`,
    '',
    ...items.map((item, index) =>
      toPersianDigits(`${index + 1}. ${item.title.trim()}: ${item.prePrintNote.trim()}`),
    ),
    '',
    'پیشاپیش از همکاری شما و همکاران کارگاه سپاسگزاریم.',
  ].join('\n')
}

// The referral card lives in `salesTemplates.ts` with the other sales texts.

/**
 * One line of the client report's published list: the title, then each platform's link in platform order
 * (`اینستاگرام: url | تلگرام: url | بله: url`). A story with no link reads `title (استوری)`.
 */
export function publishedContentLine(item: ContentItem): string {
  const links = getPublishLinks(item)
  const title = item.title.trim()
  if (links.length === 0) return hasStoryPlatform(item) ? `• ${title} (استوری)` : `• ${title}`
  return `• ${title} — ${links.map(({ platform, url }) => `${PLATFORM_LABELS[platform]}: ${url}`).join(' | ')}`
}

/**
 * The monthly report for the client, in Persian. `published`: every card published in the month (board and
 * archive, `getPublishedContentOfMonth`); its section is left out when the month has none.
 */
export function buildAnalyticsSummary(
  month: JalaliMonth,
  records: readonly MonthlyAnalytics[],
  previousRecords: readonly MonthlyAnalytics[],
  getContentTitle: (contentId: string) => string | null,
  published: readonly ContentItem[] = [],
): string {
  const lines = [GREETING, `خلاصه عملکرد شبکه‌های اجتماعی در ${formatJalaliMonth(month)}:`]

  for (const platform of PLATFORM_ORDER) {
    const record = records.find((candidate) => candidate.platform === platform)
    if (!record) continue
    const previous = previousRecords.find((candidate) => candidate.platform === platform)
    const audienceLabel = platform === 'instagram' ? 'دنبال‌کننده' : 'عضو'
    const growth = previous ? ` (${formatSignedNumber(record.followers - previous.followers)} نسبت به ماه قبل)` : ''
    const topTitle = record.topContentId ? getContentTitle(record.topContentId) : null

    lines.push(
      '',
      PLATFORM_LABELS[platform],
      `• بازدید: ${formatNumber(record.views)}`,
      `• دسترسی: ${formatNumber(record.reach)}`,
      `• تعامل: ${formatNumber(record.interactions)}`,
      `• ${audienceLabel}: ${formatNumber(record.followers)}${growth}`,
      `• پیام و درخواست سفارش: ${formatNumber(record.inquiries)}`,
    )
    if (topTitle) lines.push(`• بهترین محتوا: ${topTitle}`)
    if (record.note.trim()) lines.push(`• نکته کلیدی: ${record.note.trim()}`)
  }

  if (published.length > 0) {
    lines.push('', 'محتواهای منتشرشده این ماه:', ...published.map(publishedContentLine))
  }

  lines.push('', 'با سپاس از همراهی شما.')
  return lines.join('\n')
}
