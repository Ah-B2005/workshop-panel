import { DEFAULT_MONTHLY_RETAINER, MONTHLY_REELS_MAX, MONTHLY_REELS_MIN } from '../constants/contract'
import { CONTRACT_SUMMARY_BODY, CONTRACT_SUMMARY_TITLE } from '../constants/contractSummary'
import { TEAM_IDS } from '../constants/team'
import type {
  BaseEntity,
  B2BLead,
  B2CLead,
  ContentItem,
  Database,
  ExpenseEntry,
  FixedRetainer,
  ISODate,
  ISODateTime,
  JalaliMonthKey,
  LedgerEntry,
  MonthlyAnalytics,
  PhaseZeroItem,
  ReelsContent,
  ShootingDay,
  TextContent,
  UserId,
  WebsiteProject,
  WednesdayMeeting,
  WeeklyTask,
  WikiArticle,
} from '../types'
import {
  addDaysISO,
  endOfJalaliMonthISO,
  jalaliMonthKeyOf,
  nextWeekdayISO,
  startOfJalaliMonthISO,
  startOfPersianWeekISO,
  toISODate,
  WEDNESDAY_INDEX,
} from '../utils/jalali'
import { orderFieldDefaults } from '../utils/leadWorkflow'
import { buildSeedGrowthSettings } from './seedGrowth'
import { buildSeedSiteSettings, buildSeedWebsiteProjects } from './seedSiteSupport'

/**
 * Demo data. Every date is computed from the current moment, so overdue, stuck and "this week" items
 * exist no matter when the data is created. Companies, people, phone numbers and amounts are invented.
 */

const MS_PER_HOUR = 60 * 60 * 1000
const SAMPLE_PHONE = '02100000000'

function clampDate(iso: ISODate, min: ISODate, max: ISODate): ISODate {
  if (iso < min) return min
  if (iso > max) return max
  return iso
}

export function createSeedDatabase(version: number): Database {
  const now = new Date()
  const today = toISODate(now)
  const weekStart = startOfPersianWeekISO(today)
  const weekEnd = addDaysISO(weekStart, 6)
  const monthStart = startOfJalaliMonthISO(today)
  const monthEnd = endOfJalaliMonthISO(today)
  const previousMonthEnd = addDaysISO(monthStart, -1)
  const previousMonthStart = startOfJalaliMonthISO(previousMonthEnd)
  const twoMonthsAgoStart = startOfJalaliMonthISO(addDaysISO(previousMonthStart, -1))
  // The Wednesday before this week's session (today, when today is a Wednesday).
  const previousWednesday = addDaysISO(nextWeekdayISO(today, WEDNESDAY_INDEX), -7)

  const day = (offset: number): ISODate => addDaysISO(today, offset)
  const dayThisWeek = (offset: number): ISODate => clampDate(day(offset), weekStart, weekEnd)
  const dayThisMonth = (offset: number): ISODate => clampDate(day(offset), monthStart, monthEnd)
  const hoursAgo = (hours: number): ISODateTime =>
    new Date(now.getTime() - hours * MS_PER_HOUR).toISOString()
  /** Whole hours since local noon of `iso` (at least 1): for records last touched on that day. */
  const hoursSinceDay = (iso: ISODate): number => {
    const [year, month, date] = iso.split('-').map(Number)
    return Math.max(1, Math.round((now.getTime() - new Date(year, month - 1, date, 12).getTime()) / MS_PER_HOUR))
  }
  // Two publish days in the previous Jalali month: they open the content archive (`آرشیو`).
  const previousMonthReelDay = addDaysISO(previousMonthStart, 9)
  const previousMonthStoryDay = addDaysISO(previousMonthStart, 4)

  const base = (
    id: string,
    createdBy: UserId,
    createdHoursAgo: number,
    updatedHoursAgo = createdHoursAgo,
  ): BaseEntity => ({
    id,
    createdAt: hoursAgo(createdHoursAgo),
    updatedAt: hoursAgo(updatedHoursAgo),
    createdBy,
    deletedAt: null,
    activityLog: [
      {
        id: `${id}-log-1`,
        actorId: createdBy,
        action: 'created',
        timestamp: hoursAgo(createdHoursAgo),
      },
    ],
  })

  // --- Dashboard -----------------------------------------------------------

  // Local midnight that starts this Persian week. A task of this week ticked "6 hours ago" early on a Saturday
  // would otherwise be stamped last Friday and drop out of this week's done count.
  const [weekYear, weekMonth, weekDay] = weekStart.split('-').map(Number)
  const weekStartAt = new Date(weekYear, weekMonth - 1, weekDay).toISOString()
  const doneAt = (dueDate: ISODate): ISODateTime => {
    const stamp = hoursAgo(6)
    return dueDate >= weekStart && stamp < weekStartAt ? weekStartAt : stamp
  }

  const task = (
    id: string,
    createdHoursAgo: number,
    fields: Omit<WeeklyTask, keyof BaseEntity | 'completedAt'>,
  ): WeeklyTask => ({
    ...base(id, 'beik', createdHoursAgo),
    ...fields,
    completedAt: fields.isDone ? doneAt(fields.dueDate) : null,
  })

  // Simple one-step tasks. Multi-stage work (content, sales) is tracked on its own records instead.
  const tasks: WeeklyTask[] = [
    task('task-1', 90, {
      title: 'جمع‌بندی ترندهای هفته و انتخاب ۳ ایده',
      area: 'general',
      assigneeId: 'beik',
      dueDate: dayThisWeek(-1),
      weight: 1,
      isDone: true,
    }),
    task('task-2', 80, {
      title: 'هماهنگی ساعت جلسه ماهانه با کارفرما',
      description: 'دو زمان پیشنهادی: یکشنبه یا دوشنبه بعدازظهر.\nبعد از تایید، لینک تماس تصویری را در گروه تیم بفرستید.',
      area: 'general',
      assigneeId: 'beik',
      dueDate: today,
      weight: 1,
      isDone: false,
    }),
    task('task-3', 80, {
      title: 'بازبینی متن صفحه اصلی سایت',
      area: 'website',
      assigneeId: 'beik',
      dueDate: dayThisWeek(2),
      weight: 2,
      isDone: false,
    }),
    task('task-4', 90, {
      title: 'به‌روزرسانی فایل قیمت متریال‌ها',
      area: 'general',
      assigneeId: 'davari',
      dueDate: dayThisWeek(-1),
      weight: 1,
      isDone: true,
    }),
    task('task-5', 80, {
      title: 'آماده کردن گزارش فروش برای جلسه چهارشنبه',
      description: [
        'سفارش‌های هفته به تفکیک فلزی و غیرفلزی',
        'سرنخ‌هایی که منتظر تماس یا پیگیری هستند',
        'پورسانت ماه جاری تا امروز',
        'یک پیشنهاد برای بیشتر شدن سفارش‌های تکراری',
      ].join('\n'),
      area: 'general',
      assigneeId: 'davari',
      dueDate: today,
      weight: 2,
      isDone: false,
    }),
    task('task-6', 80, {
      title: 'اتصال فرم سفارش سایت به ایمیل کارگاه',
      area: 'website',
      assigneeId: 'jahangiri',
      dueDate: dayThisWeek(2),
      weight: 3,
      isDone: false,
    }),
    task('task-7', 90, {
      title: 'مرتب کردن هایلایت‌های اینستاگرام',
      area: 'general',
      assigneeId: 'jahangiri',
      dueDate: dayThisWeek(-1),
      weight: 1,
      isDone: true,
    }),
    task('task-8', 80, {
      title: 'بایگانی فایل‌های خام هفته در درایو',
      area: 'general',
      assigneeId: 'jahangiri',
      dueDate: today,
      weight: 1,
      isDone: false,
    }),
    task('task-9', 80, {
      title: 'چیدمان صفحه نمونه‌کارهای سایت',
      area: 'website',
      assigneeId: 'jahangiri',
      dueDate: dayThisWeek(2),
      weight: 3,
      isDone: false,
    }),
    // Decided in last Wednesday's session (meeting-1, `createdTaskIds`).
    task('task-10', 150, {
      title: 'پیگیری عکس نمونه‌کارها از کارگاه',
      area: 'general',
      assigneeId: 'beik',
      dueDate: day(1),
      weight: 1,
      isDone: false,
    }),
    task('task-11', 150, {
      title: 'به‌روزرسانی فایل کاتالوگ',
      area: 'general',
      assigneeId: 'davari',
      dueDate: day(-2),
      weight: 1,
      isDone: true,
    }),
    task('task-12', 150, {
      title: 'ثبت آمار ماه گذشته',
      area: 'general',
      assigneeId: 'jahangiri',
      dueDate: day(-2),
      weight: 1,
      isDone: true,
    }),
  ]

  // --- Content Hub ---------------------------------------------------------

  type ReelsSeed = Pick<
    ReelsContent,
    'title' | 'stage' | 'assigneeId' | 'stageDeadline' | 'publishDate'
  > &
    Partial<Omit<ReelsContent, keyof BaseEntity | 'track'> & { createdBy: UserId }>

  const reels = (id: string, stuckHours: number, fields: ReelsSeed): ReelsContent => ({
    ...base(id, fields.createdBy ?? 'beik', stuckHours + 72, stuckHours),
    track: 'reels',
    platforms: ['instagram'],
    stageEnteredAt: hoursAgo(stuckHours),
    coverStatus: 'not_needed',
    revisionCount: 0,
    weight: 3,
    note: '',
    script: '',
    caption: '',
    rawFileUrl: '',
    finalFileUrl: '',
    prePrintNote: '',
    shootingDayId: null,
    editorId: null,
    revisionNotes: '',
    shotRecorded: false,
    ...fields,
  })

  type TextSeed = Pick<
    TextContent,
    'title' | 'stage' | 'assigneeId' | 'stageDeadline' | 'publishDate' | 'body'
  > &
    Partial<Omit<TextContent, keyof BaseEntity | 'track'>>

  const text = (id: string, stuckHours: number, fields: TextSeed): TextContent => ({
    ...base(id, 'jahangiri', stuckHours + 24, stuckHours),
    track: 'text',
    platforms: ['bale', 'telegram'],
    stageEnteredAt: hoursAgo(stuckHours),
    coverStatus: 'not_needed',
    revisionCount: 0,
    weight: 1,
    note: '',
    ...fields,
  })

  const content: ContentItem[] = [
    reels('reels-1', 20, {
      createdBy: 'davari',
      title: 'تایم‌لپس پرینت گلدان پارامتریک',
      stage: 'idea',
      assigneeId: 'davari',
      stageDeadline: null,
      publishDate: null,
      note: 'ترند صدای آرامش‌بخش، بدون گفتار',
      referenceLink: 'https://example.com/trends/parametric-vase',
    }),
    reels('reels-2', 74, {
      createdBy: 'davari',
      title: 'قبل و بعد: بازسازی چرخ‌دنده شکسته',
      stage: 'script_approval',
      assigneeId: 'beik',
      stageDeadline: day(-1),
      publishDate: day(9),
      script:
        'شروع با نمای نزدیک چرخ‌دنده شکسته. سؤال: «قطعه‌ای که دیگر تولید نمی‌شود را چه کنیم؟» سپس اسکن، طراحی، پرینت و نصب روی دستگاه. پایان با دعوت به ارسال عکس قطعه.',
    }),
    reels('reels-3', 30, {
      title: '۳ اشتباه رایج در انتخاب فیلامنت',
      stage: 'ready_to_shoot',
      assigneeId: 'davari',
      stageDeadline: day(2),
      publishDate: day(7),
      script: 'معرفی سه نمونه پرینت‌شده با سه متریال مختلف و مقایسه مقاومت، دما و ظاهر هر کدام.',
      prePrintNote: 'سه مکعب نمونه با سه متریال مختلف، یک روز قبل از آفیش پرینت و پرداخت شوند.',
      shootingDayId: 'shooting-1',
      editorId: 'davari',
      shootAssigneeId: 'davari',
      shootDate: day(2),
      editDeadline: day(5),
    }),
    reels('reels-10', 40, {
      title: 'قطعه یدکی قدیمی، دوباره ساخته شد',
      stage: 'ready_to_shoot',
      assigneeId: 'jahangiri',
      stageDeadline: day(2),
      publishDate: day(10),
      script:
        'پلان ۱: قطعه شکسته روی میز کار. پلان ۲: اندازه‌گیری با کولیس. پلان ۳: تایم‌لپس پرینت. پلان ۴: نصب قطعه نو و لبخند صاحب دستگاه.',
      prePrintNote: 'نسخه پرینت‌شده قطعه، تمیز و بدون پایه ساپورت، کنار قطعه اصلی آماده باشد.',
      shootingDayId: 'shooting-1',
      shootAssigneeId: 'jahangiri',
      shootDate: day(2),
      shotRecorded: true,
    }),
    reels('reels-4', 26, {
      title: 'پشت صحنه ساخت ماکت معماری',
      stage: 'editing',
      assigneeId: 'jahangiri',
      stageDeadline: day(1),
      publishDate: day(5),
      rawFileHandedOffManually: true,
      coverStatus: 'ordered',
      editorId: 'jahangiri',
      shootAssigneeId: 'davari',
      shootDate: day(-2),
      editDeadline: day(1),
      shotRecorded: true,
    }),
    reels('reels-5', 60, {
      title: 'جاکلیدی سفارشی در ۴۰ دقیقه',
      stage: 'team_review',
      assigneeId: 'beik',
      stageDeadline: today,
      publishDate: day(3),
      rawFileUrl: 'https://example.com/raw/keychain',
      finalFileUrl: 'https://example.com/final/keychain',
      coverStatus: 'delivered',
      editorId: 'jahangiri',
      shotRecorded: true,
    }),
    reels('reels-6', 52, {
      title: 'مقایسه کیفیت لایه‌ها از نزدیک',
      stage: 'needs_revision',
      assigneeId: 'davari',
      stageDeadline: day(-1),
      publishDate: day(4),
      rawFileUrl: 'https://example.com/raw/layers',
      finalFileUrl: 'https://example.com/final/layers-v2',
      revisionCount: 2,
      editorId: 'davari',
      shotRecorded: true,
      revisionNotes: 'موسیقی بلندتر از صدای گوینده است. زیرنویس ثانیه ۱۲ اصلاح شود.',
    }),
    reels('reels-7', 10, {
      title: 'باز کردن بسته سفارش یک مشتری',
      stage: 'ready_to_upload',
      assigneeId: 'jahangiri',
      stageDeadline: day(1),
      publishDate: day(1),
      caption: 'از فایل تا تحویل، فقط در سه روز.',
      rawFileUrl: 'https://example.com/raw/unboxing',
      finalFileUrl: 'https://example.com/final/unboxing',
      coverStatus: 'delivered',
      editorId: 'davari',
      shotRecorded: true,
    }),
    reels('reels-12', 96, {
      title: 'پنج قطعه کاربردی برای میز کار',
      stage: 'ready_to_upload',
      assigneeId: 'beik',
      stageDeadline: null,
      publishDate: null,
      isReserveContent: true,
      caption: 'پنج پرینت کوچک که میز کار را مرتب می‌کند.',
      rawFileUrl: 'https://example.com/raw/desk-parts',
      finalFileUrl: 'https://example.com/final/desk-parts',
      coverStatus: 'delivered',
      editorId: 'davari',
      shootAssigneeId: 'jahangiri',
      shootDate: day(-9),
      editDeadline: day(-5),
      shotRecorded: true,
    }),
    reels('reels-8', 72, {
      title: 'پرینتر رزینی چطور کار می‌کند؟',
      stage: 'published',
      assigneeId: 'davari',
      stageDeadline: null,
      publishDate: dayThisMonth(-3),
      publishedAt: dayThisMonth(-3),
      rawFileUrl: 'https://example.com/raw/resin',
      finalFileUrl: 'https://example.com/final/resin',
      publishLinks: { instagram: 'https://example.com/instagram/resin-printer' },
      postMetrics: {
        views: 12_400,
        likes: 680,
        saves: 245,
        shares: 92,
        updatedAt: hoursAgo(24),
        updatedBy: 'jahangiri',
      },
      coverStatus: 'delivered',
      revisionCount: 1,
      editorId: 'davari',
      shotRecorded: true,
    }),
    reels('reels-9', 168, {
      title: 'تور یک‌دقیقه‌ای کارگاه',
      stage: 'published',
      assigneeId: 'jahangiri',
      stageDeadline: null,
      publishDate: dayThisMonth(-7),
      publishedAt: dayThisMonth(-7),
      rawFileUrl: 'https://example.com/raw/tour',
      finalFileUrl: 'https://example.com/final/tour',
      publishLinks: { instagram: 'https://example.com/instagram/workshop-tour' },
      coverStatus: 'delivered',
      editorId: 'jahangiri',
      shotRecorded: true,
    }),
    text('text-1', 16, {
      title: 'راهنمای ارسال فایل برای پرینت',
      stage: 'idea',
      assigneeId: 'jahangiri',
      stageDeadline: null,
      publishDate: null,
      body: 'فرمت‌های قابل قبول، حداقل ضخامت دیواره و نکته‌های مهم پیش از ارسال فایل.',
    }),
    text('text-2', 50, {
      title: 'زمان تحویل سفارش‌های عمده',
      stage: 'team_review',
      assigneeId: 'beik',
      stageDeadline: day(-1),
      publishDate: day(1),
      body: 'سفارش‌های بالای ۵۰ قطعه چطور زمان‌بندی می‌شوند؟',
    }),
    text('text-6', 20, {
      title: 'ساعت کاری کارگاه در تعطیلات',
      stage: 'ready_to_upload',
      assigneeId: 'jahangiri',
      stageDeadline: today,
      publishDate: today,
      body: 'برنامه پذیرش سفارش و تحویل در روزهای تعطیل پیش رو.',
    }),
    text('text-3', 48, {
      title: 'معرفی متریال‌های پرکاربرد کارگاه',
      stage: 'published',
      assigneeId: 'jahangiri',
      stageDeadline: null,
      publishDate: today,
      publishedAt: today,
      body: 'سه متریال اصلی کارگاه و کاربرد هر کدام در یک نگاه.',
      publishLinks: {
        telegram: 'https://example.com/telegram/materials',
        bale: 'https://example.com/bale/materials',
      },
    }),
    // Planned Instagram stories live on the lightweight track too.
    text('text-4', 6, {
      title: 'استوری پشت صحنه: پرینت ماکت معماری',
      platforms: ['instagram'],
      stage: 'idea',
      assigneeId: 'jahangiri',
      stageDeadline: day(1),
      publishDate: day(1),
      body: 'سه فریم کوتاه از لایه‌های اول ماکت، همراه با نظرسنجی «حدس بزنید چند ساعت طول می‌کشد؟»',
    }),
    // Published last Jalali month, so they sit in the archive: a reel out on all three platforms...
    reels('reels-11', hoursSinceDay(previousMonthReelDay), {
      title: 'سه کاربرد پرینت سه‌بعدی در تعمیرات',
      platforms: ['instagram', 'telegram', 'bale'],
      stage: 'published',
      assigneeId: 'davari',
      stageDeadline: null,
      publishDate: previousMonthReelDay,
      publishedAt: previousMonthReelDay,
      referenceLink: 'https://example.com/trends/repair-uses',
      rawFileUrl: 'https://example.com/raw/repair-uses',
      finalFileUrl: 'https://example.com/final/repair-uses',
      publishLinks: {
        instagram: 'https://example.com/instagram/repair-uses',
        telegram: 'https://example.com/telegram/repair-uses',
        bale: 'https://example.com/bale/repair-uses',
      },
      coverStatus: 'delivered',
      editorId: 'davari',
      shotRecorded: true,
    }),
    // ...and a story, which needs no link.
    text('text-5', hoursSinceDay(previousMonthStoryDay), {
      title: 'استوری نظرسنجی: رنگ بعدی فیلامنت',
      platforms: ['instagram'],
      stage: 'published',
      assigneeId: 'jahangiri',
      stageDeadline: null,
      publishDate: previousMonthStoryDay,
      publishedAt: previousMonthStoryDay,
      body: 'نظرسنجی دوگزینه‌ای برای انتخاب رنگ فیلامنت نمونه‌های هفته بعد.',
    }),
  ]

  const shootingDays: ShootingDay[] = [
    {
      ...base('shooting-1', 'beik', 48),
      title: 'آفیش ریلزهای آموزشی',
      date: day(2),
      attendeeIds: ['davari', 'jahangiri'],
      contentIds: ['reels-3', 'reels-10'],
      checklist: [
        { id: 'shooting-1-a', title: 'هماهنگی ساعت حضور با کارگاه', isDone: true },
        { id: 'shooting-1-b', title: 'شارژ باتری و خالی کردن حافظه دوربین', isDone: false },
        { id: 'shooting-1-c', title: 'نور، سه‌پایه و میکروفون یقه‌ای', isDone: false },
      ],
      adHocShots: [
        { id: 'shooting-1-shot-a', title: 'نمای نزدیک نازل هنگام پرینت لایه اول', isDone: false },
        { id: 'shooting-1-shot-b', title: 'تایم‌لپس کل سالن کارگاه', isDone: true },
      ],
      isCompleted: false,
      note: '',
    },
  ]

  const analyticsRecord = (
    id: string,
    monthStartISO: ISODate,
    fields: Omit<MonthlyAnalytics, keyof BaseEntity | 'monthStart'>,
  ): MonthlyAnalytics => ({ ...base(id, 'jahangiri', 60), monthStart: monthStartISO, ...fields })

  const analytics: MonthlyAnalytics[] = [
    analyticsRecord('analytics-1', previousMonthStart, {
      platform: 'instagram',
      views: 148_500,
      followers: 4820,
      reach: 61_200,
      interactions: 3940,
      inquiries: 37,
      // No pick: every published reel of the seed falls in this month, never in the month this record covers.
      topContentId: null,
      note: 'ریلزهای آموزشی بهترین بازدید را داشتند.',
    }),
    analyticsRecord('analytics-2', previousMonthStart, {
      platform: 'telegram',
      views: 11_300,
      followers: 1260,
      reach: 8400,
      interactions: 410,
      inquiries: 9,
      topContentId: null,
      note: 'پست راهنمای ارسال فایل بیشترین بازنشر را داشت.',
    }),
    analyticsRecord('analytics-3', previousMonthStart, {
      platform: 'bale',
      views: 5200,
      followers: 690,
      reach: 3900,
      interactions: 180,
      inquiries: 6,
      topContentId: null,
      note: '',
    }),
    analyticsRecord('analytics-4', twoMonthsAgoStart, {
      platform: 'instagram',
      views: 121_000,
      followers: 4610,
      reach: 52_800,
      interactions: 3310,
      inquiries: 29,
      topContentId: null,
      note: '',
    }),
    analyticsRecord('analytics-5', twoMonthsAgoStart, {
      platform: 'telegram',
      views: 10_100,
      followers: 1210,
      reach: 7900,
      interactions: 380,
      inquiries: 7,
      topContentId: null,
      note: '',
    }),
    analyticsRecord('analytics-6', twoMonthsAgoStart, {
      platform: 'bale',
      views: 4300,
      followers: 640,
      reach: 3500,
      interactions: 150,
      inquiries: 4,
      topContentId: null,
      note: '',
    }),
  ]

  // --- Sales & Finance -----------------------------------------------------

  const monthKey = (iso: ISODate): JalaliMonthKey => {
    const key = jalaliMonthKeyOf(iso)
    if (!key) throw new RangeError(`Invalid ISO date: ${iso}`)
    return key
  }
  const currentMonthKey = monthKey(today)
  const previousMonthKey = monthKey(previousMonthStart)
  const twoMonthsAgoKey = monthKey(twoMonthsAgoStart)
  // Order days inside the two earlier months: they open the arrears panel and the range report.
  const previousMonthOrderDay = addDaysISO(previousMonthStart, 12)
  const twoMonthsAgoOrderDay = addDaysISO(twoMonthsAgoStart, 15)

  type B2BSeed = Pick<
    B2BLead,
    'companyName' | 'industry' | 'stage' | 'suggestedBy' | 'request' | 'contactName'
  > &
    Partial<Omit<B2BLead, keyof BaseEntity | 'track'>>

  const b2b = (
    id: string,
    createdHoursAgo: number,
    stuckHours: number,
    fields: B2BSeed,
  ): B2BLead => ({
    ...base(id, fields.suggestedBy, createdHoursAgo, stuckHours),
    track: 'b2b',
    source: 'corporate_call',
    phone: SAMPLE_PHONE,
    assigneeId: 'davari',
    stageEnteredAt: hoursAgo(stuckHours),
    followUpDate: null,
    estimatedValue: null,
    rejectionReason: null,
    referredAt: null,
    reorderReminderDate: null,
    note: '',
    ...orderFieldDefaults(fields.printCategory),
    ...fields,
  })

  type B2CSeed = Pick<B2CLead, 'contactName' | 'stage' | 'source' | 'request' | 'assigneeId'> &
    Partial<Omit<B2CLead, keyof BaseEntity | 'track'>>

  const b2c = (id: string, stuckHours: number, fields: B2CSeed): B2CLead => ({
    ...base(id, fields.assigneeId, stuckHours),
    track: 'b2c',
    phone: '',
    isUrgent: false,
    stageEnteredAt: hoursAgo(stuckHours),
    followUpDate: null,
    estimatedValue: null,
    rejectionReason: null,
    referredAt: null,
    reorderReminderDate: null,
    note: '',
    ...orderFieldDefaults(fields.printCategory),
    ...fields,
  })

  /** A customer introduced from the referral desk: recorded by the introducer, followed up by the assignee. */
  const referral = (id: string, stuckHours: number, fields: B2CSeed): B2CLead => ({
    ...b2c(id, stuckHours, fields),
    ...base(id, 'jahangiri', stuckHours),
  })

  const leads: (B2BLead | B2CLead)[] = [
    // صندوق شرکت‌ها: suggested by the team, waiting for Wednesday.
    b2b('b2b-1', 20, 20, {
      companyName: 'قطعه‌سازی نمونه البرز',
      industry: 'قطعه‌سازی',
      stage: 'wednesday_review',
      suggestedBy: 'beik',
      contactName: 'واحد تدارکات',
      request: 'نمونه‌سازی سریع قطعات پلاستیکی خط مونتاژ',
    }),
    b2b('b2b-2', 8, 8, {
      companyName: 'استودیو معماری نمونه طرح',
      industry: 'معماری',
      stage: 'wednesday_review',
      suggestedBy: 'jahangiri',
      contactName: 'مسئول ماکت‌سازی',
      phone: '@sample.architects',
      request: 'ماکت‌های ارائه به کارفرما، ماهی دو تا سه ماکت',
    }),
    b2b('b2b-11', 30, 30, {
      companyName: 'لابراتوار دندانی نمونه لبخند',
      industry: 'پزشکی',
      stage: 'wednesday_review',
      suggestedBy: 'davari',
      contactName: 'مسئول فنی',
      phone: 'example.com',
      request: 'مدل‌های رزینی قالب دندان با دقت بالا',
    }),

    // Active pipeline (Batch 5A: clean Stage 1, Stage 2 workshop, Stage 3 quoted & re-quoted).
    b2b('b2b-3', 100, 70, {
      companyName: 'تجهیزات پزشکی نمونه سلامت',
      industry: 'پزشکی',
      stage: 'call_queue',
      suggestedBy: 'davari',
      contactOwnerId: 'davari',
      assigneeId: 'davari',
      contactName: 'واحد تحقیق و توسعه',
      request: 'بدنه نمونه اولیه دستگاه',
      followUpDate: today,
    }),
    // Waiting on the workshop: surfaces in the employer liaison's urgent list.
    b2b('b2b-5', 200, 96, {
      companyName: 'رباتیک نمونه پویا',
      industry: 'رباتیک',
      stage: 'awaiting_workshop',
      suggestedBy: 'beik',
      contactOwnerId: 'davari',
      assigneeId: 'beik',
      contactName: 'سرپرست فنی',
      request: 'پایه فلزی موتور و قاب محافظ',
      workshopSummary: 'پایه فلزی موتور با ضخامت ۴ میلی‌متر و قاب محافظ PLA؛ تیراژ اولیه ۱۰ سری.',
      hasWorkshopHistory: true,
      referralCardSent: true,
      followUpDate: day(-1),
      estimatedValue: 24_000_000,
      ...orderFieldDefaults('metal'),
    }),
    b2b('b2b-6', 240, 30, {
      companyName: 'غرفه‌سازی نمونه آریا',
      industry: 'نمایشگاهی',
      stage: 'pricing',
      suggestedBy: 'davari',
      contactOwnerId: 'davari',
      assigneeId: 'davari',
      contactName: 'مسئول اجرا',
      request: 'حروف برجسته و قطعات دکور غرفه',
      workshopSummary: 'حروف برجسته نمایشگاهی به ارتفاع ۴۰ سانتی‌متر و اتصالات پلیمری دکور غرفه.',
      quoteNote: 'تحویل ۷ روز کاری پس از تایید نهایی کارفرما.',
      hasWorkshopHistory: true,
      followUpDate: day(1),
      estimatedValue: 42_000_000,
      referredAt: hoursAgo(28),
    }),
    b2c('b2c-1', 3, {
      contactName: 'مشتری دایرکت اینستاگرام',
      stage: 'call_queue',
      source: 'instagram',
      contactOwnerId: 'beik',
      assigneeId: 'beik',
      phone: '@sample.customer',
      request: 'فیگور سفارشی برای هدیه تولد',
      isUrgent: true,
      followUpDate: today,
    }),
    b2c('b2c-2', 28, {
      contactName: 'پیام کانال بله',
      stage: 'call_queue',
      source: 'bale',
      contactOwnerId: 'beik',
      assigneeId: 'beik',
      phone: '09120000000',
      request: 'قطعه یدکی جاروبرقی',
      followUpDate: day(1),
    }),
    // Customers introduced from the referral desk: handed to the follow-up owner, the introducer kept apart.
    referral('b2c-6', 5, {
      contactName: 'پیج نمونه دکور خانه',
      stage: 'call_queue',
      source: 'instagram',
      contactOwnerId: 'davari',
      assigneeId: 'davari',
      submittedBy: 'jahangiri',
      phone: '@sample.decor',
      request: 'گلدان‌های هندسی سفارشی، ۲۰ عدد',
      note: 'گفت تا آخر هفته جواب می‌خواهد.',
      isUrgent: true,
      followUpDate: today,
    }),
    referral('b2c-7', 60, {
      contactName: 'پیام بله درباره قاب عینک',
      stage: 'pricing',
      source: 'bale',
      contactOwnerId: 'davari',
      assigneeId: 'davari',
      submittedBy: 'jahangiri',
      phone: '09120000001',
      request: 'نمونه قاب عینک با طرح اختصاصی',
      workshopSummary: 'نمونه اولیه قاب عینک رزینی با دو رنگ مات و شفاف.',
      quoteNote: 'زمان تحویل ۵ روز کاری.',
      hasWorkshopHistory: true,
      reQuoteCount: 1,
      reQuoteReason: 'مشتری درخواست بررسی تیراژ ۲۰ عددی با متریال سبک‌تر داد.',
      isUrgent: true,
      followUpDate: day(2),
      estimatedValue: 3_200_000,
    }),

    // Confirmed orders: both commission tiers, one deposit, one reorder reminder due this week.
    b2b('b2b-7', 900, 640, {
      companyName: 'اسباب‌بازی نمونه شادی',
      industry: 'اسباب‌بازی',
      stage: 'won',
      suggestedBy: 'davari',
      contactName: 'مدیر محصول',
      request: 'نمونه اولیه ۱۲ قطعه بازی فکری',
      estimatedValue: 35_000_000,
      referredAt: hoursAgo(700),
      paymentStatus: 'settled',
      paidAmount: 35_000_000,
      confirmedAt: dayThisMonth(-28),
      settlementMonth: currentMonthKey,
      clientSettled: true,
      deliveryDate: day(-27),
      reorderReminderDate: day(3),
    }),
    b2b('b2b-9', 300, 50, {
      companyName: 'قطعات صنعتی نمونه فولاد',
      industry: 'صنعتی',
      stage: 'won',
      suggestedBy: 'beik',
      contactName: 'مدیر تولید',
      request: 'پرینت فلزی پروانه پمپ، ۴ عدد',
      estimatedValue: 120_000_000,
      referredAt: hoursAgo(260),
      ...orderFieldDefaults('metal'),
      paymentStatus: 'deposit',
      paidAmount: 50_000_000,
      confirmedAt: dayThisMonth(-1),
      settlementMonth: currentMonthKey,
      deliveryDate: day(6),
    }),
    b2c('b2c-3', 70, {
      contactName: 'فرم تماس سایت',
      stage: 'won',
      source: 'website',
      assigneeId: 'davari',
      request: 'ده عدد پایه نگهدارنده گوشی',
      estimatedValue: 2_800_000,
      referredAt: hoursAgo(60),
      paymentStatus: 'settled',
      paidAmount: 2_800_000,
      confirmedAt: dayThisMonth(-3),
      settlementMonth: currentMonthKey,
      deliveryDate: day(-3),
      reorderReminderDate: day(27),
    }),
    b2b('b2b-10', 1300, 1000, {
      companyName: 'مبلمان نمونه چوب‌آرا',
      industry: 'دکوراسیون',
      stage: 'won',
      suggestedBy: 'jahangiri',
      contactName: 'طراح ارشد',
      request: 'اتصالات سفارشی نمونه میز',
      estimatedValue: 18_000_000,
      referredAt: hoursAgo(1250),
      paymentStatus: 'settled',
      paidAmount: 18_000_000,
      confirmedAt: previousMonthOrderDay,
      settlementMonth: previousMonthKey,
      clientSettled: true,
      deliveryDate: previousMonthEnd,
      reorderDismissed: true,
    }),
    // Last month: an order whose commission the client has not paid yet (it shows in the arrears).
    b2c('b2c-5', 1300, {
      contactName: 'پیام دایرکت درباره تندیس',
      stage: 'won',
      source: 'instagram',
      assigneeId: 'davari',
      request: 'تندیس رزینی لوگوی شرکت، ۶ عدد',
      estimatedValue: 4_500_000,
      paymentStatus: 'settled',
      paidAmount: 4_500_000,
      confirmedAt: previousMonthOrderDay,
      settlementMonth: previousMonthKey,
      deliveryDate: previousMonthEnd,
      reorderDismissed: true,
    }),
    // Two months ago: a settled order, the first month of the contract on record.
    b2b('b2b-12', 2300, 1500, {
      companyName: 'تجهیزات آزمایشگاهی نمونه دانش',
      industry: 'آزمایشگاهی',
      stage: 'won',
      suggestedBy: 'davari',
      contactName: 'مدیر آزمایشگاه',
      request: 'نگهدارنده‌های سفارشی لوله آزمایش',
      estimatedValue: 22_000_000,
      referredAt: hoursAgo(1650),
      paymentStatus: 'settled',
      paidAmount: 22_000_000,
      confirmedAt: twoMonthsAgoOrderDay,
      settlementMonth: twoMonthsAgoKey,
      clientSettled: true,
      reorderDismissed: true,
    }),

    // بایگانی ناموفق: a company rejected at last week's session, and a customer lost on the desk.
    b2b('b2b-8', 360, 140, {
      companyName: 'لوازم خانگی نمونه مهر',
      industry: 'لوازم خانگی',
      stage: 'lost',
      suggestedBy: 'beik',
      contactName: 'واحد خرید',
      request: 'تولید انبوه دستگیره',
      rejectionCategory: 'price',
      rejectionReason: 'تیراژ بالا؛ برای آن‌ها تزریق پلاستیک به‌صرفه‌تر است.',
      lostReason: 'high_price',
      lostNote: 'تیراژ بالا؛ برای آن‌ها تزریق پلاستیک به‌صرفه‌تر است.',
      lostAt: previousWednesday,
      lostFromStage: 'wednesday_review',
    }),
    b2c('b2c-4', 90, {
      contactName: 'پیام تلگرام',
      stage: 'lost',
      source: 'telegram',
      assigneeId: 'beik',
      request: 'ماکت خودرو در ابعاد بزرگ',
      rejectionCategory: 'lead_time',
      rejectionReason: 'زمان تحویل مناسب مشتری نبود.',
      lostReason: 'beyond_capacity',
      lostNote: 'زمان تحویل مناسب مشتری نبود.',
      lostAt: day(-4),
      lostFromStage: 'call_queue',
    }),
  ]

  const retainer = (id: string, month: JalaliMonthKey, createdHoursAgo: number, settledHoursAgo: number | null): FixedRetainer => ({
    ...base(id, 'davari', createdHoursAgo),
    month,
    amount: DEFAULT_MONTHLY_RETAINER,
    isSettled: settledHoursAgo !== null,
    settledAt: settledHoursAgo === null ? null : hoursAgo(settledHoursAgo),
    note: '',
  })

  // Two months ago settled; last month still owed (it shows in the arrears); this month open.
  const fixedRetainers: FixedRetainer[] = [
    retainer('retainer-2', currentMonthKey, 72, null),
    retainer('retainer-1', previousMonthKey, 800, null),
    retainer('retainer-0', twoMonthsAgoKey, 1600, 1100),
  ]

  const expense = (
    id: string,
    createdHoursAgo: number,
    fields: Pick<ExpenseEntry, 'title' | 'category' | 'amount' | 'date' | 'paidBy'> & { note?: string },
  ): ExpenseEntry => ({
    ...base(id, fields.paidBy === 'team_fund' ? 'davari' : fields.paidBy, createdHoursAgo),
    entryType: 'expense',
    settlementId: null,
    note: '',
    ...fields,
  })

  const ledger: LedgerEntry[] = [
    expense('ledger-1', 40, {
      title: 'طراحی کاور دو ریلز',
      category: 'graphic_design',
      amount: 1_200_000,
      date: dayThisMonth(-1),
      paidBy: 'davari',
      note: 'طراح گرافیک آزاد',
    }),
    expense('ledger-2', 90, {
      title: 'تبلیغ استوری پیج کارگاه',
      category: 'advertising',
      amount: 2_500_000,
      date: dayThisMonth(-4),
      paidBy: 'team_fund',
    }),
    expense('ledger-3', 130, {
      title: 'کرایه رفت‌وآمد روز آفیش',
      category: 'transport',
      amount: 450_000,
      date: dayThisMonth(-6),
      paidBy: 'jahangiri',
    }),
    expense('ledger-4', 820, {
      title: 'چاپ کاتالوگ برای جلسه‌های حضوری',
      category: 'other',
      amount: 900_000,
      date: previousMonthEnd,
      paidBy: 'beik',
    }),
    expense('ledger-5', 1500, {
      title: 'فیلامنت نمونه برای کارهای آزمایشی',
      category: 'other',
      amount: 1_100_000,
      date: addDaysISO(twoMonthsAgoStart, 20),
      paidBy: 'team_fund',
    }),
  ]

  // --- Website Project (Batch 4: services/seedSiteSupport.ts) -----------------

  const siteContext = { today, day, hoursAgo, hoursSinceDay, previousMonthStart, base }
  const websiteProjects: WebsiteProject[] = buildSeedWebsiteProjects(siteContext)

  // --- Wednesdays, Phase 0 & Wiki ------------------------------------------

  // Last week's session. Today's (or the coming) Wednesday is created the first time the team uses it.
  const meetings: WednesdayMeeting[] = [
    {
      ...base('meeting-1', 'beik', 240, 150),
      date: previousWednesday,
      isHeld: true,
      attendeeIds: [...TEAM_IDS],
      notes:
        'تمرکز این ماه روی ریلزهای آموزشی و شرکت‌های نمایشگاهی است.\nعکس‌های نمونه‌کار سایت تا آخر هفته از کارگاه پیگیری شود.',
      approvedCompanies: [{ leadId: 'b2b-6', companyName: 'غرفه‌سازی نمونه آریا' }],
      rejectedCompanies: [
        {
          leadId: 'b2b-8',
          companyName: 'لوازم خانگی نمونه مهر',
          reason: 'تیراژ بالا؛ برای آن‌ها تزریق پلاستیک به‌صرفه‌تر است.',
        },
      ],
      createdTaskIds: ['task-10', 'task-11', 'task-12'],
    },
  ]

  // The 40-day launch checklist: started about four weeks ago, with work left for the next two weeks.
  const phaseZeroItem = (
    order: number,
    group: PhaseZeroItem['group'],
    title: string,
    assigneeId: UserId,
    dueOffset: number,
    isDone: boolean,
    note = '',
  ): PhaseZeroItem => ({
    ...base(`phase-zero-${order}`, 'beik', 640),
    title,
    group,
    order,
    assigneeId,
    dueDate: day(dueOffset),
    note,
    isDone,
    completedAt: isDone ? hoursAgo(Math.max(6, -dueOffset * 24)) : null,
  })

  const phaseZero: PhaseZeroItem[] = [
    phaseZeroItem(1, 'workshop', 'امضای قرارداد و تعیین محدوده کار', 'beik', -24, true),
    phaseZeroItem(2, 'workshop', 'هماهنگی روز و ساعت ثابت آفیش در کارگاه', 'davari', -18, true),
    phaseZeroItem(3, 'workshop', 'آماده کردن گوشه عکاسی و نور در کارگاه', 'jahangiri', -2, false,
      'یک میز سفید، پس‌زمینه ساده و دو نور ثابت کافی است.'),
    phaseZeroItem(4, 'content', 'گرفتن دسترسی مدیر در شبکه‌های اجتماعی', 'jahangiri', -22, true),
    phaseZeroItem(5, 'content', 'یکدست کردن بیوگرافی، هایلایت‌ها و لینک‌ها', 'jahangiri', -12, true),
    phaseZeroItem(6, 'content', 'طراحی قالب کاور ریلز و پست‌ها', 'beik', 4, false),
    phaseZeroItem(7, 'sales', 'توافق درباره روش ثبت پورسانت و کارت ارجاع', 'davari', -20, true),
    phaseZeroItem(8, 'sales', 'فهرست اولیه ۲۰ شرکت هدف', 'davari', -15, true),
    phaseZeroItem(9, 'sales', 'آماده‌سازی نسخه نهایی کاتالوگ', 'davari', 6, false,
      'یک نسخه سبک هم برای ارسال در بله و تلگرام آماده شود.'),
    phaseZeroItem(10, 'website', 'تایید ساختار صفحه‌های سایت با کارفرما', 'beik', -10, true),
    phaseZeroItem(11, 'website', 'دریافت عکس‌ها و متن‌های سایت از کارفرما', 'jahangiri', 9, false),
    phaseZeroItem(12, 'workshop', 'جمع‌بندی فاز صفر و گزارش به کارفرما', 'beik', 14, false),
  ]

  // Practical, password-free references. Links are placeholders to replace with the real shared folders.
  const article = (
    id: string,
    createdBy: UserId,
    createdHoursAgo: number,
    fields: Pick<WikiArticle, 'category' | 'title' | 'body'> &
      Partial<Pick<WikiArticle, 'links' | 'isPinned' | 'visibility'>>,
  ): WikiArticle => ({ ...base(id, createdBy, createdHoursAgo), links: [], isPinned: false, ...fields })

  const wiki: WikiArticle[] = [
    article('wiki-1', 'beik', 520, {
      category: 'faq',
      visibility: 'all',
      title: 'FDM، رزین یا فلز؛ کدام روش پرینت؟',
      isPinned: true,
      body: [
        'خلاصه‌ای برای جواب سریع به مشتری‌ها؛ تصمیم نهایی همیشه با کارشناس کارگاه است.',
        '',
        '- FDM (فیلامنتی): مقرون‌به‌صرفه‌ترین روش برای نمونه اولیه، قطعه‌های بزرگ و قطعه‌های کاربردی با PLA، PETG یا ABS. خط لایه‌ها روی سطح دیده می‌شود.',
        '- رزین (SLA/DLP): سطح بسیار صاف و جزئیات ریز؛ مناسب مینیاتور، جواهرسازی، دندان‌پزشکی و ماکت‌های دقیق. قطعه شکننده‌تر است.',
        '- فلز (SLM/DMLS): قطعه‌های صنعتی مقاوم از فولاد ضدزنگ یا آلومینیوم؛ گران‌تر و با زمان تحویل طولانی‌تر.',
        '',
        'قاعده سرانگشتی: اگر ظاهر مهم است رزین، اگر قیمت و استحکام مهم است FDM، و اگر قطعه زیر بار یا حرارت کار می‌کند فلز.',
      ].join('\n'),
    }),
    article('wiki-2', 'beik', 500, {
      category: 'faq',
      visibility: 'all',
      title: 'فایل، دقت ابعاد و پاسخ آماده مشتریان',
      body: [
        '- فرمت فایل: STL یا OBJ برای پرینت، و STEP برای قطعه‌های صنعتی که باید اصلاح یا اندازه‌گیری شوند. عکس یا نقشه دستی هم قبول است، اما مدل‌سازی هزینه جدا دارد.',
        '- دقت ابعاد (تلرانس): در FDM حدود ۰٫۲ تا ۰٫۳ میلی‌متر و در رزین حدود ۰٫۱ میلی‌متر. برای قطعه‌های جفت‌شونده لقی را در طراحی در نظر بگیرید.',
        '- کمترین ضخامت دیواره: حدود ۱ میلی‌متر در FDM و ۰٫۶ میلی‌متر در رزین.',
        '- رنگ‌های پرکاربرد: فیلامنت PLA سفید، مشکی، خاکستری و قرمز در انبار موجود است.',
        '- پاسخ آماده دایرکت: «برای برآورد دقیق، لطفاً فایل STL یا عکس قطعه با خط‌کش کنارش را بفرستید.»',
      ].join('\n'),
    }),
    article('wiki-3', 'beik', 480, {
      category: 'call_script',
      visibility: 'sales_team',
      title: 'اسکریپت تماس اول با شرکت‌ها',
      isPinned: true,
      body: [
        'سلام، وقت بخیر. [نام شما] هستم از کارگاه پرینت سه‌بعدی [نام کارگاه].',
        'ما برای واحدهای طراحی و تولید، نمونه اولیه و قطعه‌های تیراژ کم را سریع و بدون قالب‌سازی می‌سازیم.',
        'ممکن است با مسئول طراحی یا تامین قطعه صحبت کنم؟',
        '',
        '- معرفی کوتاه: «از فایل سه‌بعدی یا حتی یک نمونه فیزیکی، در چند روز قطعه تحویل می‌دهیم؛ از پلاستیک مهندسی تا فلز.»',
        '- سؤال کلیدی: «الان برای نمونه‌سازی یا قطعه یدکی کم‌تیراژ از چه روشی استفاده می‌کنید؟»',
        '- پیشنهاد: «اجازه بدهید کاتالوگ و چند نمونه‌کار مرتبط را در بله، تلگرام یا ایمیل بفرستم.»',
        '- قدم بعد: تاریخ تماس پیگیری را همان لحظه هماهنگ کنید و در «فروش و مالی» ثبت کنید.',
      ].join('\n'),
    }),
    article('wiki-4', 'beik', 470, {
      category: 'call_script',
      visibility: 'sales_team',
      title: 'پیگیری بعد از ارسال کاتالوگ',
      body: [
        'سلام دوباره، [نام شما] هستم از کارگاه پرینت سه‌بعدی. کاتالوگ را [روز ارسال] خدمتتان فرستادم؛ فرصت شد نگاهی بیندازید؟',
        '',
        '- اگر علاقه دارد: «اگر فایل سه‌بعدی یا نقشه قطعه را بفرستید، همان روز برآورد قیمت و زمان تحویل می‌دهیم.»',
        '- اگر فایل ندارد: «عکس قطعه با یک خط‌کش کنارش هم کافی است تا امکان ساخت را بررسی کنیم.»',
        '- اگر فعلاً نیازی ندارد: «حتماً. اجازه می‌دهید ماه بعد دوباره تماس بگیرم؟» و تاریخ پیگیری را ثبت کنید.',
        '- بعد از هر تماس، مرحله سرنخ را در «فروش و مالی» به‌روز کنید.',
      ].join('\n'),
    }),
    article('wiki-5', 'beik', 460, {
      category: 'links',
      visibility: 'all',
      title: 'کاتالوگ، درایو و آرشیو محتوا',
      body: 'لینک‌ها نمونه‌اند و باید با نشانی واقعی پوشه‌های مشترک جایگزین شوند. فقط لینک ثبت شود و از درج اطلاعات ورود خودداری کنید.',
      links: [
        { id: 'wiki-5-link-1', label: 'کاتالوگ محصولات', url: 'https://example.com/catalog' },
        { id: 'wiki-5-link-2', label: 'پوشه ویدیوهای خام', url: 'https://example.com/drive/raw-videos' },
        { id: 'wiki-5-link-3', label: 'آرشیو کاورها و قالب‌های گرافیکی', url: 'https://example.com/drive/covers' },
        { id: 'wiki-5-link-4', label: 'نمونه‌کارهای منتخب برای شرکت‌ها', url: 'https://example.com/drive/portfolio' },
      ],
    }),
    article('wiki-6', 'beik', 450, {
      category: 'contract',
      visibility: 'beik_only',
      title: CONTRACT_SUMMARY_TITLE,
      body: CONTRACT_SUMMARY_BODY,
      isPinned: true,
    }),
    article('wiki-7', 'beik', 430, {
      category: 'brand_guide',
      visibility: 'all',
      title: 'راهنمای برند، لحن و فرمت محتوا',
      body: [
        '- نسبت تصویر ریلز و استوری: ۹:۱۶ (۱۰۸۰×۱۹۲۰) با حاشیه امن بالا و پایین برای کپشن.',
        '- لحن پیام‌ها: تخصصی، ساده و صمیمی؛ بدون بزرگ‌نمایی فنی.',
        '- رنگ‌های اصلی برند: سرمه‌ای تیره، سفید و نارنجی صنعتی برای تاکید روی CTA.',
        '- پایان هر ریلز: دعوت کوتاه به ارسال عکس یا فایل قطعه برای بررسی.',
      ].join('\n'),
    }),
    article('wiki-8', 'beik', 410, {
      category: 'site_docs',
      visibility: 'site_social_team',
      title: 'مستندات فنی و لینک‌های پشتیبانی سایت',
      body: [
        '- این بخش فقط برای مستندات، مسیرهای بررسی و لینک‌های مفید تیم فنی است.',
        '- پیش از تحویل هر تغییر، نسخه موبایل و دسکتاپ بررسی شود.',
        '- یادآوری: از ثبت اطلاعات ورود یا کلید دسترسی در این بخش خودداری کنید.',
      ].join('\n'),
      links: [
        { id: 'wiki-8-link-1', label: 'پیش‌نمایش صفحه اصلی سایت', url: 'https://example.com/site-preview' },
      ],
    }),
  ]

  return {
    version,
    seededAt: now.toISOString(),
    settings: {
      monthlyReelsMin: MONTHLY_REELS_MIN,
      monthlyReelsMax: MONTHLY_REELS_MAX,
      ...buildSeedGrowthSettings({ today, day, hoursAgo }),
      ...buildSeedSiteSettings(siteContext),
    },
    tasks,
    content,
    shootingDays,
    analytics,
    leads,
    ledger,
    fixedRetainers,
    // Superseded by per-order and per-retainer settlement (v4); kept as a collection for older data.
    settlements: [],
    websiteProjects,
    meetings,
    phaseZero,
    wiki,
  }
}
