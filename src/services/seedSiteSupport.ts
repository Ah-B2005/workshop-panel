import type { AppSettings, BaseEntity, ISODate, ISODateTime, PostLaunchRevision, UserId, WebsiteProject } from '../types'
import { addDaysISO } from '../utils/jalali'

/** What the demo data's site builders need from the seed: today, relative days and the record base. */
export interface SeedSiteContext {
  today: ISODate
  day: (offset: number) => ISODate
  hoursAgo: (hours: number) => ISODateTime
  /** Whole hours since local noon of a day (at least 1). */
  hoursSinceDay: (iso: ISODate) => number
  /** First local day of the previous Jalali month: the demo's `آرشیو سایت` month. */
  previousMonthStart: ISODate
  base: (id: string, createdBy: UserId, createdHoursAgo: number, updatedHoursAgo?: number) => BaseEntity
}

/** The fields every stored ticket carries, legacy ones included (never shown: no Toman in پشتیبانی سایت). */
function ticket(fields: Omit<PostLaunchRevision, 'isOutOfContract' | 'extraCost' | 'status'> & Partial<PostLaunchRevision>) {
  const stage = fields.stage ?? 'requested'
  const status = stage === 'requested' ? 'todo' : stage === 'done' ? 'done' : 'in_progress'
  return { status, isOutOfContract: false, extraCost: null, ...fields } satisfies PostLaunchRevision
}

/**
 * The live workshop site in پشتیبانی سایت: tickets in all four stages (one `فوری`, one `پیشنهاد تیم` of
 * جهانگیری, one overdue, one back from `بازنگری ۱`, one waiting for a first look and one already sent to the
 * employer, one approved this month and one in last month's `آرشیو سایت`), one legacy revision still assigned
 * to داوری (it reads as جهانگیری's), and one proposal in the trash. Every date is relative to today.
 */
export function buildSeedWebsiteProjects({
  day,
  hoursAgo,
  hoursSinceDay,
  previousMonthStart,
  base,
}: SeedSiteContext): WebsiteProject[] {
  const archivedDay = addDaysISO(previousMonthStart, 10)
  const archivedAt = hoursAgo(hoursSinceDay(archivedDay))
  return [
    {
      ...base('website-1', 'beik', 2400, 20),
      title: 'سایت کارگاه پرینت سه‌بعدی',
      status: 'active',
      archivedAt: null,
      launchedAt: day(-75),
      pages: [],
      deliverables: [],
      revisions: [
        ticket({
          id: 'site-1',
          title: 'خطای ارسال فرم تماس در موبایل',
          description: 'کارفرما گزارش داده فرم تماس در گوشی پیام موفقیت نشان می‌دهد ولی پیام به ایمیل نمی‌رسد.',
          stage: 'requested',
          category: 'bug',
          priority: 'urgent',
          requestSource: 'client_request',
          assigneeId: 'jahangiri',
          requestedAt: day(0),
          dueDate: day(1),
          createdBy: 'beik',
          createdAt: hoursAgo(3),
          deletedAt: null,
        }),
        ticket({
          id: 'site-2',
          title: 'دکمه شناور تماس در بله برای موبایل',
          description: 'پیشنهاد: یک دکمه کوچک گوشه صفحه که مستقیم گفت‌وگوی بله کارگاه را باز کند.',
          stage: 'requested',
          category: 'feature',
          priority: 'normal',
          requestSource: 'team_proposal',
          assigneeId: 'jahangiri',
          requestedAt: day(-2),
          dueDate: null,
          createdBy: 'jahangiri',
          createdAt: hoursAgo(50),
          deletedAt: null,
        }),
        // A revision saved before Batch 4: no stage, still assigned to داوری. Reads as جهانگیری's, stage 1.
        {
          id: 'site-3',
          title: 'فشرده‌سازی تصاویر گالری نمونه‌کارها',
          description: 'عکس‌های گالری حجیم‌اند و صفحه در اینترنت موبایل دیر باز می‌شود.',
          requestedAt: day(-6),
          dueDate: day(4),
          status: 'todo',
          assigneeId: 'davari',
          isOutOfContract: false,
          extraCost: null,
          deletedAt: null,
        },
        ticket({
          id: 'site-4',
          title: 'به‌روزرسانی متن صفحه خدمات',
          description: 'متن تازه خدمات پرینت فلزی و رزینی که کارفرما در بله فرستاده جایگزین شود.',
          stage: 'in_progress',
          category: 'content',
          priority: 'normal',
          requestSource: 'client_request',
          assigneeId: 'jahangiri',
          requestedAt: day(-5),
          dueDate: day(-1),
          executionNotes: 'بخش پرینت رزینی جایگزین شد؛ پاراگراف فلزی مانده است.',
          createdBy: 'beik',
          createdAt: hoursAgo(120),
          deletedAt: null,
        }),
        ticket({
          id: 'site-5',
          title: 'یکدست کردن رنگ دکمه‌های صفحه اصلی',
          description: 'رنگ دکمه‌ها با رنگ برند کارگاه هماهنگ شود.',
          stage: 'in_progress',
          category: 'design',
          priority: 'normal',
          requestSource: 'client_request',
          assigneeId: 'jahangiri',
          requestedAt: day(-9),
          dueDate: day(2),
          changedPageUrl: 'https://example.com/',
          revisionCount: 1,
          revisionHistory: [
            {
              round: 1,
              source: 'client_feedback',
              note: 'کارفرما رنگ دکمه «ثبت سفارش» را کم‌رنگ می‌داند؛ همان سرمه‌ای لوگو باشد.',
              deadline: day(2),
              at: hoursAgo(30),
              by: 'beik',
            },
          ],
          executionNotes: 'رنگ‌ها از فایل برند برداشته شد.',
          createdBy: 'beik',
          createdAt: hoursAgo(215),
          deletedAt: null,
        }),
        ticket({
          id: 'site-6',
          title: 'افزودن ۶ نمونه‌کار جدید به گالری',
          description: 'عکس‌های روز آفیش هفته گذشته با توضیح متریال هر قطعه.',
          stage: 'client_review',
          category: 'content',
          priority: 'normal',
          requestSource: 'client_request',
          assigneeId: 'jahangiri',
          requestedAt: day(-7),
          dueDate: day(-2),
          changedPageUrl: 'https://example.com/portfolio',
          sentToClientAt: null,
          createdBy: 'beik',
          createdAt: hoursAgo(165),
          deletedAt: null,
        }),
        ticket({
          id: 'site-7',
          title: 'بهینه‌سازی سرعت بارگذاری سایت',
          description: 'کش مرورگر و فشرده‌سازی فایل‌ها روی هاست فعال شود.',
          stage: 'client_review',
          category: 'technical',
          priority: 'normal',
          requestSource: 'team_proposal',
          assigneeId: 'jahangiri',
          requestedAt: day(-12),
          dueDate: null,
          isGlobalChange: true,
          sentToClientAt: hoursAgo(20),
          createdBy: 'jahangiri',
          createdAt: hoursAgo(285),
          deletedAt: null,
        }),
        ticket({
          id: 'site-8',
          title: 'اصلاح شماره تماس در فوتر',
          description: 'شماره دوم کارگاه به فوتر همه صفحه‌ها اضافه شود.',
          stage: 'done',
          category: 'content',
          priority: 'urgent',
          requestSource: 'client_request',
          assigneeId: 'jahangiri',
          requestedAt: day(-3),
          dueDate: null,
          changedPageUrl: 'https://example.com/contact',
          sentToClientAt: hoursAgo(26),
          // Approved this month: on the board's last column until the month ends.
          completedAt: hoursAgo(0),
          createdBy: 'beik',
          createdAt: hoursAgo(70),
          deletedAt: null,
        }),
        ticket({
          id: 'site-9',
          title: 'افزودن نقشه کارگاه به صفحه تماس',
          description: 'نقشه با نشانگر محل کارگاه و مسیر دسترسی.',
          stage: 'done',
          category: 'feature',
          priority: 'normal',
          requestSource: 'client_request',
          assigneeId: 'beik',
          requestedAt: addDaysISO(archivedDay, -6),
          dueDate: null,
          changedPageUrl: 'https://example.com/contact',
          sentToClientAt: archivedAt,
          // Approved last month: it lives in `آرشیو سایت`.
          completedAt: archivedAt,
          revisionCount: 1,
          revisionHistory: [
            {
              round: 1,
              source: 'internal_review',
              note: 'نشانگر روی ورودی اشتباه بود؛ به در اصلی کارگاه منتقل شود.',
              at: hoursAgo(hoursSinceDay(addDaysISO(archivedDay, -2))),
              by: 'beik',
            },
          ],
          createdBy: 'beik',
          createdAt: hoursAgo(hoursSinceDay(addDaysISO(archivedDay, -6))),
          deletedAt: null,
        }),
        ticket({
          id: 'site-10',
          title: 'صفحه آزمایشی کمپین فروش',
          description: 'پیشنهادی که فعلاً کنار گذاشته شد.',
          stage: 'requested',
          category: 'design',
          priority: 'normal',
          requestSource: 'team_proposal',
          assigneeId: 'jahangiri',
          requestedAt: day(-4),
          dueDate: null,
          createdBy: 'jahangiri',
          createdAt: hoursAgo(96),
          deletedAt: hoursAgo(30),
        }),
      ],
    },
  ]
}

/** The health bar: the domain renews within 30 days (amber), the host later, the last backup over a week ago. */
export function buildSeedSiteSettings({ day, hoursAgo }: SeedSiteContext): Partial<AppSettings> {
  return {
    siteHealth: {
      siteUrl: 'https://example.com',
      domainRenewalDate: day(24),
      hostRenewalDate: day(140),
      lastBackupDate: day(-9),
      updatedAt: hoursAgo(215),
      updatedBy: 'beik',
    },
  }
}
