/**
 * The Batch 4 workbooks, on the same `.xlsx` engine as the ledger's (`xlsxExport.ts`) and loaded on demand with
 * it (dynamic import only, so none of this weighs on the first paint):
 * - `جدول انتشار`: one Jalali month of published content, day by day, colour-coded by channel (مرکز محتوا).
 * - `روند رشد`: the weekly channel growth over a range, deltas from the growth engine (آنالیز ماهانه).
 * - `پکیج جامع ماهانه کارفرما`: the client's monthly package, `صورتحساب مالی` (the ledger's own statement rows),
 *   `جدول انتشار ماه` and `روند رشد و آمار ماه` (دفتر کل مالی و تسویه, full sales access only).
 */
import {
  CHANNEL_COUNT_LABELS,
  GROWTH_BASELINE_LABEL,
  GROWTH_READING_KIND_LABELS,
  PLATFORM_LABELS,
  PUBLICATION_COLUMN_LABELS,
} from '../constants/labels'
import { getUserName } from '../constants/team'
import type {
  AppSettings,
  ChannelGrowthBaseline,
  ContentItem,
  ContentPlatform,
  ISODate,
  JalaliMonthKey,
  MonthlyAnalytics,
} from '../types'
import {
  buildGrowthTimelineOf,
  filterGrowthRows,
  getGrowthBaseline,
  GROWTH_PLATFORMS,
  growthRangeLabel,
  isChannelCount,
  monthGrowthRange,
  NO_GROWTH_VALUE,
  summarizeGrowthRange,
  type GrowthRange,
  type GrowthRow,
} from './channelGrowth'
import { getContentPlatforms, getPublishedContentOfMonth, getPublishedDay, getPublishLinks } from './contentWorkflow'
import type { MonthlyLedger } from './financeSelectors'
import { toPersianDigits } from './format'
import {
  formatJalali,
  formatJalaliMonthKey,
  isoToJalali,
  jalaliMonthStartISO,
  parseJalaliMonthKey,
  PERSIAN_WEEKDAYS,
  persianWeekdayIndex,
} from './jalali'
import { buildClientStatementSheet, CLIENT_STATEMENT_SHEET_NAME } from './ledgerWorkbooks'
import { columnName, downloadXlsx, type XlsxCell, type XlsxSheet, type XlsxStyle } from './xlsxExport'

const text = (value: string, style: XlsxStyle = 'text'): XlsxCell => ({ text: value, style })
const center = (value: string): XlsxCell => ({ text: value, style: 'centerText' })
const count = (value: number, style: XlsxStyle = 'count'): XlsxCell => ({ number: value, style })
const titleRow = (value: string): XlsxCell[] => [text(value, 'title')]
const mergeTitle = (columns: number) => `A1:${columnName(columns - 1)}1`
const mergeRow = (row: number, from: number, to: number) => `${columnName(from)}${row}:${columnName(to)}${row}`

const dayText = (day: ISODate) => formatJalali(day, 'numeric')
const weekdayText = (day: ISODate) => PERSIAN_WEEKDAYS[persianWeekdayIndex(day)]

/** `۱۴۰۵-۰۹-۲۶`: a Jalali day for a file name. */
function jalaliDayKey(day: ISODate): string {
  const jalali = isoToJalali(day)
  if (!jalali) return toPersianDigits(day)
  const pad = (value: number) => String(value).padStart(2, '0')
  return toPersianDigits(`${jalali.jy}-${pad(jalali.jm)}-${pad(jalali.jd)}`)
}

// ---------------------------------------------------------------------------
// جدول انتشار
// ---------------------------------------------------------------------------

export const PUBLICATION_SHEET_NAME = 'جدول انتشار'

/** The four channel columns: Instagram reels, Instagram stories (light track), Telegram and Bale. */
export type PublicationChannel = 'reels' | 'story' | 'telegram' | 'bale'

export const PUBLICATION_CHANNELS: readonly PublicationChannel[] = ['reels', 'story', 'telegram', 'bale']

const CHANNEL_HEADER_STYLES: Record<PublicationChannel, XlsxStyle> = {
  reels: 'headerReels',
  story: 'headerStory',
  telegram: 'headerTelegram',
  bale: 'headerBale',
}

/** Where a published card shows: Instagram is a reel on the Reels track and a story on the light track. */
export function publicationChannelsOf(item: ContentItem): PublicationChannel[] {
  const platforms = getContentPlatforms(item)
  const channels: PublicationChannel[] = []
  if (platforms.includes('instagram')) channels.push(item.track === 'reels' ? 'reels' : 'story')
  if (platforms.includes('telegram')) channels.push('telegram')
  if (platforms.includes('bale')) channels.push('bale')
  return channels
}

/**
 * Cleanly separates Persian labels and URLs on their own lines so mixed bidi punctuation never collides
 * (`:بله | https://...` -> label on one line, URL on the next line). Keeps every URL intact.
 */
export function publicationLinkLine(item: ContentItem): string | null {
  const links = getPublishLinks(item)
  if (links.length === 0) return null
  const title = item.title.trim() || 'بدون عنوان'
  return links
    .map(({ platform, url }) => `${title} — ${PLATFORM_LABELS[platform]}\n${url}`)
    .join('\n')
}

export interface PublicationDay {
  day: ISODate
  items: ContentItem[]
  /** Titles per channel column, in title order. */
  channels: Record<PublicationChannel, string[]>
  links: string[]
}

export interface PublicationSchedule {
  month: JalaliMonthKey
  /** Only the days something was published, oldest first. */
  days: PublicationDay[]
  /** Placements per channel: a card on Instagram and Telegram counts once in each. */
  channelCounts: Record<PublicationChannel, number>
  /** Cards published in the month, each once however many channels it went out on. */
  uniqueCount: number
}

/**
 * The month's published cards (live, `منتشر شده`), anchored to `تاریخ نهایی بارگذاری` (`getPublishedDay`:
 * `publishedAt` first), grouped by day.
 */
export function buildPublicationSchedule(contents: readonly ContentItem[], month: JalaliMonthKey): PublicationSchedule {
  const parsed = parseJalaliMonthKey(month)
  const published = parsed ? getPublishedContentOfMonth(contents, parsed) : []
  const channelCounts: Record<PublicationChannel, number> = { reels: 0, story: 0, telegram: 0, bale: 0 }
  const byDay = new Map<ISODate, PublicationDay>()
  for (const item of published) {
    const day = getPublishedDay(item)
    if (!day) continue
    let entry = byDay.get(day)
    if (!entry) {
      entry = { day, items: [], channels: { reels: [], story: [], telegram: [], bale: [] }, links: [] }
      byDay.set(day, entry)
    }
    entry.items.push(item)
    const title = item.title.trim() || 'بدون عنوان'
    for (const channel of publicationChannelsOf(item)) {
      entry.channels[channel].push(title)
      channelCounts[channel] += 1
    }
    const line = publicationLinkLine(item)
    if (line) entry.links.push(line)
  }
  const days = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day))
  return { month, days, channelCounts, uniqueCount: days.reduce((total, day) => total + day.items.length, 0) }
}

const PUBLICATION_WIDTH = 7

const PUBLICATION_MIN_WIDTHS = [14, 14, 24, 24, 22, 22, 52] as const
const GROWTH_MIN_WIDTHS = [14, 14, 16, 18, 14, 18, 14, 18, 14, 26, 15] as const

export function buildPublicationScheduleSheet(contents: readonly ContentItem[], month: JalaliMonthKey): XlsxSheet {
  const schedule = buildPublicationSchedule(contents, month)
  const rows: XlsxCell[][] = [
    titleRow(`${PUBLICATION_SHEET_NAME} — ${formatJalaliMonthKey(month)}`),
    [
      text(PUBLICATION_COLUMN_LABELS.date, 'header'),
      text(PUBLICATION_COLUMN_LABELS.weekday, 'header'),
      ...PUBLICATION_CHANNELS.map((channel) => text(PUBLICATION_COLUMN_LABELS[channel], CHANNEL_HEADER_STYLES[channel])),
      text(PUBLICATION_COLUMN_LABELS.links, 'headerLinks'),
    ],
  ]
  const merges = [mergeTitle(PUBLICATION_WIDTH)]

  for (const entry of schedule.days) {
    rows.push([
      center(dayText(entry.day)),
      center(weekdayText(entry.day)),
      ...PUBLICATION_CHANNELS.map((channel) => text(entry.channels[channel].join('\n'), 'wrap')),
      text(entry.links.join('\n\n'), 'wrap'),
    ])
  }
  if (schedule.days.length === 0) {
    rows.push([center('در این ماه محتوایی منتشر نشده است.'), ...Array.from({ length: PUBLICATION_WIDTH - 1 }, () => text(''))])
    merges.push(mergeRow(rows.length, 0, PUBLICATION_WIDTH - 1))
  }

  // Totals: merge label A:B cleanly; exact numeric counts centered under C–F and unique count centered in C:F.
  rows.push([])
  const channelTotalRow = rows.length + 1
  rows.push([
    text('جمع انتشار هر کانال', 'totalText'),
    text('', 'totalText'),
    ...PUBLICATION_CHANNELS.map((channel) => count(schedule.channelCounts[channel], 'totalCount')),
    text('', 'totalText'),
  ])
  merges.push(mergeRow(channelTotalRow, 0, 1))

  const uniqueTotalRow = rows.length + 1
  rows.push([
    text('تعداد کل محتواهای منتشرشده ماه', 'totalText'),
    text('', 'totalText'),
    count(schedule.uniqueCount, 'totalCount'),
    text('', 'totalText'),
    text('', 'totalText'),
    text('', 'totalText'),
    text('', 'totalText'),
  ])
  merges.push(mergeRow(uniqueTotalRow, 0, 1))
  merges.push(mergeRow(uniqueTotalRow, 2, 5))

  return {
    name: PUBLICATION_SHEET_NAME,
    rows,
    frozenRows: 2,
    merges,
    minWidths: PUBLICATION_MIN_WIDTHS,
  }
}

export function publicationScheduleFileName(month: JalaliMonthKey): string {
  return `جدول-انتشار-${toPersianDigits(month)}.xlsx`
}

export function downloadPublicationSchedule(contents: readonly ContentItem[], month: JalaliMonthKey): void {
  downloadXlsx(publicationScheduleFileName(month), [buildPublicationScheduleSheet(contents, month)])
}

// ---------------------------------------------------------------------------
// روند رشد
// ---------------------------------------------------------------------------

export const GROWTH_SHEET_NAME = 'روند رشد'

type GrowthSettings = Pick<AppSettings, 'channelGrowthBaseline' | 'channelGrowthSnapshots'>

const PLATFORM_HEADER_STYLES: Record<ContentPlatform, XlsxStyle> = {
  instagram: 'headerReels',
  telegram: 'headerTelegram',
  bale: 'headerBale',
}

const GROWTH_HEADER: readonly XlsxCell[] = [
  text('تاریخ', 'header'),
  text('روز هفته', 'header'),
  text('نوع ثبت', 'header'),
  ...GROWTH_PLATFORMS.flatMap((platform) => [
    text(CHANNEL_COUNT_LABELS[platform], PLATFORM_HEADER_STYLES[platform]),
    text(`تغییر ${PLATFORM_LABELS[platform]}`, PLATFORM_HEADER_STYLES[platform]),
  ]),
  text('یادداشت', 'header'),
  text('ثبت‌کننده', 'header'),
]

const GROWTH_WIDTH = GROWTH_HEADER.length

function countCell(value: number | null | undefined, style: XlsxStyle = 'count'): XlsxCell {
  return isChannelCount(value) ? count(value, style) : text(NO_GROWTH_VALUE, style === 'count' ? 'text' : 'baselineText')
}

/** A delta: green when it grew, red when it fell, plain for no change, `—` when it cannot be measured. */
export function deltaCell(delta: number | null): XlsxCell {
  if (delta === null || !Number.isFinite(delta)) return text(NO_GROWTH_VALUE)
  return count(delta, delta > 0 ? 'deltaUp' : delta < 0 ? 'deltaDown' : 'deltaFlat')
}

function baselineRow(baseline: ChannelGrowthBaseline): XlsxCell[] {
  return [
    text(dayText(baseline.date), 'baselineText'),
    text(weekdayText(baseline.date), 'baselineText'),
    text(GROWTH_BASELINE_LABEL, 'baselineText'),
    ...GROWTH_PLATFORMS.flatMap((platform) => [
      countCell(baseline.counts[platform], 'baselineCount'),
      text(NO_GROWTH_VALUE, 'baselineText'),
    ]),
    text(baseline.note ?? '', 'baselineText'),
    text(getUserName(baseline.setBy), 'baselineText'),
  ]
}

function snapshotRow(row: GrowthRow): XlsxCell[] {
  const { snapshot, deltas } = row
  return [
    center(dayText(snapshot.date)),
    center(weekdayText(snapshot.date)),
    center(snapshot.sessionKey ? GROWTH_READING_KIND_LABELS.session : GROWTH_READING_KIND_LABELS.offCycle),
    ...GROWTH_PLATFORMS.flatMap((platform) => [countCell(snapshot.counts[platform]), deltaCell(deltas[platform])]),
    text(snapshot.note, 'wrap'),
    center(getUserName(snapshot.recordedBy)),
  ]
}

/**
 * The growth block of a sheet: the shaded baseline row, the readings of the range (each delta measured against
 * the point just before it on the whole timeline, so a month's first row is never measured against zero), and a
 * per-channel summary of the range.
 */
function growthBlock(
  settings: GrowthSettings,
  range: GrowthRange,
  title: string,
): { rows: XlsxCell[][]; merges: string[] } {
  const baseline = getGrowthBaseline(settings)
  const inRange = filterGrowthRows(buildGrowthTimelineOf(settings), range)
  const rows: XlsxCell[][] = [titleRow(title), [...GROWTH_HEADER]]
  const merges = [mergeTitle(GROWTH_WIDTH)]
  if (baseline) rows.push(baselineRow(baseline))
  for (const row of inRange) rows.push(snapshotRow(row))
  if (inRange.length === 0) {
    rows.push([center('در این بازه آماری ثبت نشده است.'), ...Array.from({ length: GROWTH_WIDTH - 1 }, () => text(''))])
    merges.push(mergeRow(rows.length, 0, GROWTH_WIDTH - 1))
  }

  const summary = summarizeGrowthRange(inRange)
  rows.push([])
  rows.push([
    text('کانال', 'subHeader'),
    text('آخرین آمار بازه', 'subHeader'),
    text('تاریخ آخرین ثبت', 'subHeader'),
    text('خالص رشد در بازه', 'subHeader'),
  ])
  for (const platform of GROWTH_PLATFORMS) {
    const entry = summary[platform]
    rows.push([
      center(PLATFORM_LABELS[platform]),
      countCell(entry.latest),
      center(entry.latestDate ? dayText(entry.latestDate) : NO_GROWTH_VALUE),
      deltaCell(entry.net),
    ])
  }
  return { rows, merges }
}

export function buildGrowthTrendSheet(settings: GrowthSettings, range: GrowthRange): XlsxSheet {
  const { rows, merges } = growthBlock(settings, range, `روند رشد کانال‌ها — ${growthRangeLabel(range)}`)
  return { name: GROWTH_SHEET_NAME, rows, frozenRows: 2, merges, minWidths: GROWTH_MIN_WIDTHS }
}

export function growthTrendFileName(range: GrowthRange, today: ISODate): string {
  if (!range.from && !range.to) return 'روند-رشد-کانال‌ها-کل-دوره.xlsx'
  const from = range.from ? jalaliDayKey(range.from) : 'ابتدا'
  return `روند-رشد-کانال‌ها-${from}-تا-${jalaliDayKey(range.to ?? today)}.xlsx`
}

export function downloadGrowthTrendWorkbook(settings: GrowthSettings, range: GrowthRange, today: ISODate): void {
  downloadXlsx(growthTrendFileName(range, today), [buildGrowthTrendSheet(settings, range)])
}

// ---------------------------------------------------------------------------
// پکیج جامع ماهانه کارفرما
// ---------------------------------------------------------------------------

export const CLIENT_PACKAGE_SHEET_NAMES = [CLIENT_STATEMENT_SHEET_NAME, 'جدول انتشار ماه', 'روند رشد و آمار ماه'] as const

/** The month's figures from `آنالیز ماهانه`, in the client report's own Persian words (never the English names). */
const ANALYTICS_COLUMNS: readonly { key: 'views' | 'reach' | 'interactions' | 'followers' | 'inquiries'; label: string }[] = [
  { key: 'views', label: 'بازدید' },
  { key: 'reach', label: 'دسترسی' },
  { key: 'interactions', label: 'تعامل' },
  { key: 'followers', label: 'دنبال‌کننده / عضو' },
  { key: 'inquiries', label: 'پیام و درخواست سفارش' },
]

function monthAnalyticsRows(analytics: readonly MonthlyAnalytics[], month: JalaliMonthKey): XlsxCell[][] {
  const parsed = parseJalaliMonthKey(month)
  const monthStart = parsed ? jalaliMonthStartISO(parsed) : null
  const records = analytics.filter((record) => !record.deletedAt && record.monthStart === monthStart)
  const rows: XlsxCell[][] = [
    [],
    [
      text(`آمار ماهانه کانال‌ها — ${formatJalaliMonthKey(month)}`, 'label'),
      ...ANALYTICS_COLUMNS.map(() => text('', 'label')),
    ],
    [text('کانال', 'subHeader'), ...ANALYTICS_COLUMNS.map((column) => text(column.label, 'subHeader'))],
  ]
  let isEmpty = true
  for (const platform of GROWTH_PLATFORMS) {
    const record = records.find((candidate) => candidate.platform === platform)
    if (!record) continue
    isEmpty = false
    rows.push([center(PLATFORM_LABELS[platform]), ...ANALYTICS_COLUMNS.map((column) => count(record[column.key]))])
  }
  if (isEmpty) rows.push([center('آمار ماهانه این ماه هنوز ثبت نشده است.')])
  return rows
}

export interface ClientPackageInput {
  /** The month's ledger, from `financeSelectors.ts` (the screen's own). Its month is the package's month. */
  ledger: MonthlyLedger
  contents: readonly ContentItem[]
  settings: GrowthSettings
  analytics: readonly MonthlyAnalytics[]
}

export function buildClientPackageWorkbook(input: ClientPackageInput): XlsxSheet[] {
  const month = input.ledger.month
  const schedule = buildPublicationScheduleSheet(input.contents, month)
  const growth = growthBlock(
    input.settings,
    monthGrowthRange(month),
    `${CLIENT_PACKAGE_SHEET_NAMES[2]} — ${formatJalaliMonthKey(month)}`,
  )
  return [
    { ...buildClientStatementSheet(input.ledger), name: CLIENT_PACKAGE_SHEET_NAMES[0] },
    {
      ...schedule,
      name: CLIENT_PACKAGE_SHEET_NAMES[1],
      rows: [titleRow(`${CLIENT_PACKAGE_SHEET_NAMES[1]} — ${formatJalaliMonthKey(month)}`), ...schedule.rows.slice(1)],
    },
    {
      name: CLIENT_PACKAGE_SHEET_NAMES[2],
      rows: [...growth.rows, ...monthAnalyticsRows(input.analytics, month)],
      frozenRows: 2,
      merges: growth.merges,
      minWidths: GROWTH_MIN_WIDTHS,
    },
  ]
}

export function clientPackageFileName(month: JalaliMonthKey): string {
  return `پکیج-جامع-ماهانه-کارفرما-${toPersianDigits(month)}.xlsx`
}

export function downloadClientPackage(input: ClientPackageInput): void {
  downloadXlsx(clientPackageFileName(input.ledger.month), buildClientPackageWorkbook(input))
}
