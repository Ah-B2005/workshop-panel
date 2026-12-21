import type {
  ActivityAction,
  B2BStage,
  B2CStage,
  ContentPlatform,
  ContentTrack,
  CoverStatus,
  CustomerPaymentStatus,
  ExpenseCategory,
  LeadSource,
  LeadStage,
  LeadTrack,
  LostReason,
  PaymentStage,
  PhaseZeroGroup,
  PipelineStage,
  PrintCategory,
  ReelsStage,
  RejectionCategory,
  RevenueKind,
  SalesStage,
  SalesTab,
  SettlementStatus,
  SiteRequestSource,
  SiteRevisionSource,
  SiteTicketCategory,
  SiteTicketPriority,
  SiteTicketStage,
  TaskArea,
  TaskWeight,
  TextStage,
  WebsiteTab,
  WednesdaysTab,
  WikiCategory,
} from '../types'

/** Single source of truth for Persian wording. See the glossary in CLAUDE.md. */

export const APP_NAME = 'پنل عملیات'
export const APP_TAGLINE = 'کارگاه پرینت سه‌بعدی'
export const APP_VERSION_LABEL = 'نسخه ۱.۰'

export const GLOSSARY = {
  lead: 'سرنخ / مشتری',
  kanban: 'بورد تولید',
  reels: 'ریلز',
  shootingDay: 'روز آفیش کارگاه',
  teamReview: 'تایید بیک‌محمدلو',
  outOfContract: 'خارج از قرارداد',
  trash: 'سطل زباله',
  resetDemoData: 'ریست داده‌های آزمایشی',
} as const

/** Batch 4: the ready-to-publish column of both tracks (stored id `ready_to_upload`, kept from v6). */
export const READY_TO_PUBLISH_LABEL = 'آماده انتشار'

export const REELS_STAGE_LABELS: Record<ReelsStage, string> = {
  idea: 'ایده و سناریو',
  script_approval: 'نهایی‌سازی سناریو',
  ready_to_shoot: 'آماده آفیش',
  editing: 'در حال تدوین',
  team_review: GLOSSARY.teamReview,
  needs_revision: 'نیاز به اصلاح',
  ready_to_upload: READY_TO_PUBLISH_LABEL,
  published: 'منتشر شده',
}

export const TEXT_STAGE_LABELS: Record<TextStage, string> = {
  idea: 'ایده و متن',
  team_review: GLOSSARY.teamReview,
  ready_to_upload: READY_TO_PUBLISH_LABEL,
  published: 'منتشر شده',
}

export const COVER_STATUS_LABELS: Record<CoverStatus, string> = {
  not_needed: 'نیاز ندارد',
  ordered: 'سفارش به طراح',
  delivered: 'تحویل شد',
}

export const PLATFORM_LABELS: Record<ContentPlatform, string> = {
  instagram: 'اینستاگرام',
  bale: 'بله',
  telegram: 'تلگرام',
}

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  instagram: 'اینستاگرام',
  telegram: 'تلگرام',
  bale: 'بله',
  website: 'سایت',
  corporate_call: 'تماس شرکتی',
}

export const LOST_ARCHIVE_LABEL = 'بایگانی ناموفق'

/**
 * Every stored stage id. The legacy `catalog_sent` and `awaiting_3d_file` read as stage 1, where
 * `normalizeSalesStage()` files them.
 */
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  wednesday_review: 'منتظر بررسی چهارشنبه',
  call_queue: 'تماس و پیگیری',
  catalog_sent: 'تماس و پیگیری',
  awaiting_3d_file: 'تماس و پیگیری',
  awaiting_workshop: 'در انتظار کارگاه',
  pricing: 'اعلام قیمت و نهایی‌سازی',
  won: 'سفارش قطعی',
  lost: LOST_ARCHIVE_LABEL,
}

export const B2B_STAGE_LABELS: Record<B2BStage, string> = LEAD_STAGE_LABELS

export const B2C_STAGE_LABELS: Record<B2CStage, string> = {
  call_queue: LEAD_STAGE_LABELS.call_queue,
  catalog_sent: LEAD_STAGE_LABELS.catalog_sent,
  awaiting_3d_file: LEAD_STAGE_LABELS.awaiting_3d_file,
  awaiting_workshop: LEAD_STAGE_LABELS.awaiting_workshop,
  pricing: LEAD_STAGE_LABELS.pricing,
  won: LEAD_STAGE_LABELS.won,
  lost: LEAD_STAGE_LABELS.lost,
}

/** The sales board's four columns, in order. The Wednesday review and the lost archive live apart. */
export const SALES_STAGES: readonly SalesStage[] = ['call_queue', 'awaiting_workshop', 'pricing', 'won']

/** Column titles with their Persian step number. */
export const SALES_STAGE_STEP_LABELS: Record<SalesStage, string> = {
  call_queue: '۱. تماس و پیگیری',
  awaiting_workshop: '۲. در انتظار کارگاه',
  pricing: '۳. اعلام قیمت و نهایی‌سازی',
  won: '۴. سفارش قطعی',
}

/** Kept for code that still lists every pipeline id (the stage check of a backup). */
export const PIPELINE_STAGES: readonly PipelineStage[] = [
  'call_queue',
  'catalog_sent',
  'awaiting_3d_file',
  'awaiting_workshop',
  'pricing',
  'won',
  'lost',
]

export const LOST_REASON_LABELS: Record<LostReason, string> = {
  high_price: 'قیمت بالا',
  no_current_need: 'عدم نیاز فعلی',
  no_response: 'بی‌پاسخ / عدم دسترسی',
  beyond_capacity: 'خارج از توان کارگاه',
  duplicate_or_irrelevant: 'تکراری یا نامرتبط',
  other: 'سایر',
}

export const LOST_REASONS = Object.keys(LOST_REASON_LABELS) as LostReason[]

/** The approve button of a waiting company, in صندوق شرکت‌ها and the Wednesday session alike. */
export const APPROVE_COMPANY_LABEL = 'تایید ← میز فروش'
/** What a member who does not decide sees on a waiting company. */
export const AWAITING_DECISION_LABEL = 'در انتظار تصمیم جلسه'
/** The live inbox section of the Wednesday session. */
export const PENDING_COMPANIES_TITLE = 'شرکت‌های در انتظار تصمیم این هفته'

/** The pill an active `در انتظار کارگاه` lead wears in the workshop liaison's urgent list. */
export const WORKSHOP_FOLLOW_UP_LABEL = 'در انتظار پیگیری کارگاه'

/** The calm mark on an order the client has already settled. */
export const EMPLOYER_SETTLED_LABEL = 'تسویه‌شده با کارفرما'

// Batch 5A: automated 4-stage sales relay labels.
export const SALES_CONTACT_OWNER_LABEL = 'مسئول تماس'
export const SALES_FOLLOW_UP_DATE_LABEL = 'تاریخ پیگیری بعدی'
export const SALES_FIRST_FOLLOW_UP_LABEL = 'تاریخ پیگیری اول'
export const SALES_WORKSHOP_DEADLINE_LABEL = 'ددلاین پاسخ کارگاه'
export const SALES_WORKSHOP_SUMMARY_LABEL = 'خلاصه نیاز و مشخصات قطعه'
export const SALES_QUOTE_AMOUNT_LABEL = 'مبلغ اعلامی کارگاه (تومان)'
export const SALES_QUOTE_NOTE_LABEL = 'زمان تحویل / توضیحات'
export const SALES_MISSING_INFO_LABEL = 'اطلاعات مورد نیاز'
export const SALES_REQUOTE_REASON_LABEL = 'تغییرات / دلیل استعلام مجدد'
export const SALES_REQUOTE_BADGE_LABEL = 'استعلام مجدد'
export const SALES_REFERRAL_SENT_LABEL = 'کارت ارجاع به کارفرما ارسال شده است'
export const SALES_CANT_PRODUCE_LABEL = 'عدم امکان تولید در کارگاه'

export const SALES_RELAY_ACTION_LABELS = {
  toWorkshop: 'ارسال به کارگاه',
  directQuote: 'اعلام قیمت مستقیم',
  submitQuote: 'ثبت قیمت کارگاه',
  needMoreInfo: 'نیاز به اطلاعات بیشتر',
  cantProduce: 'عدم امکان تولید',
  reQuote: 'استعلام مجدد از کارگاه',
  confirmOrder: 'ثبت سفارش قطعی',
  archive: 'ناموفق / بایگانی',
  reopen: 'بازگشایی به مرحله ۱',
} as const

export const SALES_DEADLINE_SHORTCUTS = [
  { label: 'فردا', days: 1 },
  { label: '۲ روز دیگر', days: 2 },
  { label: '۳ روز دیگر', days: 3 },
] as const

export const LEAD_TRACK_LABELS: Record<LeadTrack, string> = {
  b2b: 'شرکتی (B2B)',
  b2c: 'فوری (پیج و سایت)',
}

/** For pills on cards and table rows. */
export const LEAD_TRACK_SHORT_LABELS: Record<LeadTrack, string> = {
  b2b: 'شرکتی',
  b2c: 'فوری',
}

export const PRINT_CATEGORY_LABELS: Record<PrintCategory, string> = {
  standard: 'غیرفلزی',
  metal: 'فلز',
}

/** Print type with its contract commission, e.g. `غیرفلزی ۱۰٪`. */
export const PRINT_CATEGORY_RATE_LABELS: Record<PrintCategory, string> = {
  standard: 'غیرفلزی ۱۰٪',
  metal: 'فلز ۶٪',
}

/** Options of the drawer's print-type toggle. */
export const PRINT_CATEGORY_OPTION_LABELS: Record<PrintCategory, string> = {
  standard: 'غیرفلزی (۱۰٪)',
  metal: 'پرینت فلز (۶٪)',
}

export const CUSTOMER_PAYMENT_STATUS_LABELS: Record<CustomerPaymentStatus, string> = {
  pending: 'در انتظار پرداخت',
  deposit: 'پیش‌پرداخت',
  settled: 'تسویه کامل',
}

/** Whether the client has paid the team: per order and per monthly retainer. */
export const CLIENT_SETTLEMENT_LABELS = {
  settled: 'تسویه‌شده',
  pending: 'در انتظار تسویه',
} as const

export const REJECTION_CATEGORY_LABELS: Record<RejectionCategory, string> = {
  price: 'قیمت بالا',
  lead_time: 'زمان تحویل زیاد',
  no_material: 'نداشتن متریال/دستگاه',
  no_response: 'پاسخ نداد',
  other: 'سایر',
}

export const SALES_TAB_LABELS: Record<SalesTab, string> = {
  inbox: 'صندوق شرکت‌ها (B2B)',
  pipeline: 'میز پیگیری و فروش',
  ledger: 'دفتر کل مالی و تسویه',
  referrals: 'معرفی مشتری (پیج و پیام‌رسان)',
  my_expenses: 'هزینه‌های من',
}

/** The sales module's sidebar label and subtitle in the non-financial view. */
export const REFERRAL_DESK_NAV = {
  label: 'معرفی مشتری و هزینه‌ها',
  mobileLabel: 'معرفی',
  subtitle: 'معرفی شرکت و مشتری، و هزینه‌هایی که پرداخت کرده‌اید',
} as const

/** Where a customer introduced from a page or a messenger stands, without any figure. */
export type ReferralStatus = 'following' | 'workshop' | 'quoted' | 'ordered' | 'archived'

export const REFERRAL_STATUS_LABELS: Record<ReferralStatus, string> = {
  following: 'در حال پیگیری',
  workshop: 'در حال بررسی کارگاه',
  quoted: 'اعلام قیمت',
  ordered: 'سفارش ثبت شد',
  archived: 'بایگانی‌شده',
}

export const LEDGER_MODE_LABELS = {
  monthly: 'صورتحساب ماهانه',
  range: 'گزارش بازه‌ای (داخلی تیم)',
} as const

export const ARREARS_TITLE = 'معوقات و طلب‌های تسویه‌نشده کارفرما'

export const RETAINER_LABEL = 'حق‌الزحمه ثابت ماهانه'
export const COMMISSION_LABEL = 'پورسانت فروش'
export const SIDE_EXPENSES_LABEL = 'هزینه‌های جانبی'

/** Activity-log note written every time a referral card is copied for the client. */
export const REFERRAL_COPIED_NOTE = 'کارت ارجاع برای کارفرما کپی شد'

/** Note on a follow-up created from a reorder reminder. */
export const REORDER_LEAD_NOTE = 'سفارش مجدد از مشتری قبلی'

export const REVENUE_KIND_LABELS: Record<RevenueKind, string> = {
  fixed: 'مبلغ ثابت',
  commission: 'پورسانت',
}

export const PAYMENT_STAGE_LABELS: Record<PaymentStage, string> = {
  deposit: CUSTOMER_PAYMENT_STATUS_LABELS.deposit,
  settled: CUSTOMER_PAYMENT_STATUS_LABELS.settled,
}

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  graphic_design: 'طراحی کاور و گرافیک',
  advertising: 'تبلیغات',
  transport: 'ایاب‌وذهاب و کارگاه',
  equipment: 'تجهیزات',
  subscription: 'اشتراک و ابزار',
  other: 'سایر',
}

/** Categories offered for new expenses. Older records may still carry the other keys. */
export const EXPENSE_CATEGORY_OPTIONS: readonly ExpenseCategory[] = [
  'graphic_design',
  'advertising',
  'transport',
  'other',
]

export const TEAM_FUND_LABEL = 'صندوق تیم'

export const SETTLEMENT_STATUS_LABELS: Record<SettlementStatus, string> = {
  open: 'باز',
  sent_to_client: 'ارسال‌شده برای کارفرما',
  settled: 'تسویه‌شده',
}

// پشتیبانی سایت (Batch 4) ---------------------------------------------------------------------------

export const SITE_SUPPORT_TITLE = 'پشتیبانی سایت'

export const WEBSITE_TAB_LABELS: Record<WebsiteTab, string> = {
  board: 'بورد پشتیبانی',
  archive: 'آرشیو سایت',
  trash: GLOSSARY.trash,
}

export const SITE_TICKET_STAGE_LABELS: Record<SiteTicketStage, string> = {
  requested: 'ثبت درخواست',
  in_progress: 'در حال انجام',
  client_review: 'بررسی و تایید کارفرما',
  done: 'انجام‌شده',
}

/** Column titles of the support board. */
export const SITE_TICKET_STAGE_STEP_LABELS: Record<SiteTicketStage, string> = {
  requested: '۱. ثبت درخواست',
  in_progress: '۲. در حال انجام',
  client_review: '۳. بررسی و تایید کارفرما',
  done: '۴. انجام‌شده',
}

export const SITE_TICKET_CATEGORY_LABELS: Record<SiteTicketCategory, string> = {
  content: 'محتوا و متن',
  design: 'ظاهر و طراحی',
  bug: 'رفع خطا',
  feature: 'امکان جدید',
  technical: 'فنی، سرعت و سئو',
}

export const SITE_TICKET_PRIORITY_LABELS: Record<SiteTicketPriority, string> = {
  urgent: 'فوری',
  normal: 'عادی',
}

export const SITE_REQUEST_SOURCE_LABELS: Record<SiteRequestSource, string> = {
  client_request: 'درخواست کارفرما',
  team_proposal: 'پیشنهاد تیم',
}

export const SITE_REVISION_SOURCE_LABELS: Record<SiteRevisionSource, string> = {
  client_feedback: 'بازخورد کارفرما',
  internal_review: 'بررسی داخلی تیم',
}

/** Buttons and pills of a ticket's stage actions. */
export const SITE_TICKET_ACTION_LABELS = {
  start: 'شروع انجام',
  deliver: 'تحویل کار',
  deliverConfirm: 'انجام شد ← ارسال برای تایید',
  review: 'بررسی و تایید',
  sentToClient: 'ارسال‌شده به کارفرما',
  awaitingFirstReview: 'در انتظار بررسی اولیه',
  approve: 'تایید کارفرما ← انجام شد',
  needsRevision: 'نیاز به بازنگری',
  reopen: 'بازگشایی و ادامه کار',
} as const

export const SITE_CHANGED_PAGE_LABEL = 'لینک صفحه تغییریافته'
export const SITE_GLOBAL_CHANGE_LABEL = 'تغییر سراسری یا فنی'
export const SITE_EXECUTION_NOTES_LABEL = 'یادداشت اجرا'

/** `بازنگری ۲`: the round badge of a ticket sent back for another pass. */
export const SITE_REVISION_ROUND_LABEL = 'بازنگری'

export const SITE_HEALTH_LABELS = {
  siteUrl: 'لینک سایت',
  domainRenewal: 'تمدید دامنه',
  hostRenewal: 'تمدید هاست',
  lastBackup: 'آخرین بکاپ',
  logBackup: 'ثبت بکاپ امروز',
  edit: 'ویرایش وضعیت سایت',
} as const

/** Shown wherever the site's health or a ticket is recorded. */
export const WEBSITE_SECURITY_NOTICE =
  'یادآوری امنیتی: هیچ رمز عبور یا اطلاعات ورود هاست، دامنه و پنل سایت را اینجا ثبت نکنید؛ فقط تاریخ‌ها و لینک‌ها ثبت شود.'

export const TASK_WEIGHT_LABELS: Record<TaskWeight, string> = {
  1: 'سبک',
  2: 'معمولی',
  3: 'سنگین',
}

/** Category filter of تقویم ددلاین‌ها. General tasks and the weekly meeting share one category. */
export const CALENDAR_CATEGORY_LABELS: Record<TaskArea, string> = {
  content: 'محتوا',
  sales: 'فروش',
  website: 'سایت',
  general: 'جلسات و عمومی',
}

/** The weekly team meeting, shown on its effective scheduled day in the calendar. */
export const WEDNESDAY_MEETING_TITLE = 'جلسه چهارشنبه صبح'
export const DEFAULT_MEETING_TIME = '08:00'
export const DEFAULT_MEETING_LOCATION = 'دانشگاه'
export const MEETING_RESCHEDULED_BADGE = 'تغییر زمان/مکان'
export const MEETING_ARCHIVED_BADGE = 'آرشیو جلسه گذشته'
export const MEETING_EDIT_SCHEDULE_LABEL = 'تغییر زمان یا مکان جلسه'
export const MEETING_RESET_SCHEDULE_LABEL = 'بازگشت به پیش‌فرض (چهارشنبه ۰۸:۰۰ — دانشگاه)'
export const MEETING_COPY_SAFE_MINUTES_LABEL = 'کپی صورت‌جلسه امن برای گروه'
export const MEETING_NOTES_PRIVACY_HINT =
  'این یادداشت برای کل تیم قابل مشاهده و کپی است — از نوشتن مبالغ تومانی و جزئیات پشتیبانی سایت خودداری کنید.'
export const UPCOMING_MEETING_TASKS_TITLE = 'مصوبات باز جلسه'

export const WEDNESDAYS_TAB_LABELS: Record<WednesdaysTab, string> = {
  meeting: WEDNESDAY_MEETING_TITLE,
  wiki: 'پایگاه دانش',
}

// Channel growth and the Batch 4 Excel exports (all Persian: the English analytics allowlist does not cover them).

/** The fixed agenda card of the Wednesday session. */
export const CHANNEL_GROWTH_TITLE = 'ثبت و بررسی آمار هفتگی کانال‌ها'
/** The growth trend of `آنالیز ماهانه`. */
export const GROWTH_TREND_TITLE = 'روند رشد هفتگی کانال‌ها'

export const CHANNEL_COUNT_LABELS: Record<ContentPlatform, string> = {
  instagram: 'تعداد دنبال‌کنندگان اینستاگرام',
  telegram: 'اعضای کانال تلگرام',
  bale: 'اعضای کانال بله',
}

export const GROWTH_SESSION_NOTE_LABEL = 'نکته و تحلیل جلسه'

export const GROWTH_SESSION_STATUS_LABELS = {
  pending: 'در انتظار ثبت آمار این هفته',
  done: 'آمار این هفته ثبت شد',
  pastDone: 'آمار این جلسه ثبت شده است',
  pastMissing: 'آماری در این جلسه ثبت نشد',
} as const

export const GROWTH_BASELINE_LABEL = 'مبنا'
export const SET_GROWTH_BASELINE_LABEL = 'تنظیم مبنا'
export const OFF_CYCLE_READING_LABEL = 'ثبت آمار خارج از نوبت'

/** How a reading was logged. */
export const GROWTH_READING_KIND_LABELS = { session: 'جلسه چهارشنبه', offCycle: 'خارج از نوبت' } as const

export const GROWTH_RANGE_LABELS = {
  last3: '۳ ماه اخیر',
  last6: '۶ ماه اخیر',
  all: 'کل دوره',
  custom: 'بازه دلخواه',
} as const

export const GROWTH_EXPORT_LABEL = 'خروجی اکسل روند رشد'
export const PUBLICATION_SCHEDULE_EXPORT_LABEL = 'دانلود جدول انتشار'
export const CLIENT_PACKAGE_EXPORT_LABEL = 'خروجی پکیج جامع ماهانه کارفرما'

/** The columns of `جدول انتشار`, in order. */
export const PUBLICATION_COLUMN_LABELS = {
  date: 'تاریخ',
  weekday: 'روز هفته',
  reels: 'ریلز اینستاگرام',
  story: 'استوری اینستاگرام',
  telegram: 'تلگرام',
  bale: 'بله',
  links: 'لینک‌های انتشار',
} as const

/** Areas of the 40-day launch checklist, in display order. */
export const PHASE_ZERO_GROUP_LABELS: Record<PhaseZeroGroup, string> = {
  workshop: 'آماده‌سازی کارگاه',
  content: 'محتوا و هویت بصری',
  sales: 'فروش و کاتالوگ',
  website: 'سایت و زیرساخت',
}

export const PHASE_ZERO_GROUPS = Object.keys(PHASE_ZERO_GROUP_LABELS) as PhaseZeroGroup[]

export const WIKI_CATEGORY_LABELS: Record<WikiCategory, string> = {
  faq: 'پرسش‌های فنی پرینت سه‌بعدی',
  call_script: 'اسکریپت تماس با شرکت‌ها',
  brand_guide: 'راهنمای برند و فرمت محتوا',
  links: 'لینک‌های مهم و آرشیو',
  site_docs: 'مستندات و لینک‌های سایت',
  contract: 'خلاصه تعهدات قرارداد',
}

export const WIKI_CATEGORIES = Object.keys(WIKI_CATEGORY_LABELS) as WikiCategory[]

export const WIKI_VISIBILITY_LABELS = {
  all: 'همه تیم',
  sales_team: 'فروش',
  site_social_team: 'سوشال و سایت',
  beik_only: 'فقط بیک‌محمدلو',
} as const

/** Shown above every list and form of پایگاه دانش (role-safe variants live in `wikiSecurityNoticeFor`). */
export const WIKI_SECURITY_NOTICE =
  'پایگاه دانش بدون رمز: هیچ رمز عبور پیج، هاست یا دامنه‌ای را اینجا ذخیره نکنید.'
export const WIKI_SECURITY_NOTICE_DAVARI =
  'پایگاه دانش بدون رمز: هیچ رمز عبور یا اطلاعات ورود پیج و کانال‌ها را اینجا ذخیره نکنید.'

export const TASK_AREA_LABELS: Record<TaskArea, string> = {
  content: 'محتوا',
  sales: 'فروش',
  website: 'سایت',
  general: 'عمومی',
}

export const ACTIVITY_ACTION_LABELS: Record<ActivityAction, string> = {
  created: 'ایجاد شد',
  updated: 'ویرایش شد',
  stage_changed: 'مرحله تغییر کرد',
  deleted: 'به سطل زباله منتقل شد',
  restored: 'بازیابی شد',
}

/**
 * Past-tense verbs for activity timelines: `<member> «<record>» را <verb>`.
 * `stage_changed` reads `<member> «<record>» را به «<stage>» منتقل کرد`.
 */
export const ACTIVITY_VERBS: Record<ActivityAction, string> = {
  created: 'ثبت کرد',
  updated: 'ویرایش کرد',
  stage_changed: 'منتقل کرد',
  deleted: 'به سطل زباله برد',
  restored: 'بازیابی کرد',
}

export const CONTENT_TRACK_LABELS: Record<ContentTrack, string> = {
  reels: 'مسیر ریلز (کامل)',
  text: 'مسیر سبک (بله، تلگرام و استوری)',
}

/** Shorter track names for chips and table cells. */
export const CONTENT_TRACK_SHORT_LABELS: Record<ContentTrack, string> = {
  reels: GLOSSARY.reels,
  text: 'سبک (بله، تلگرام و استوری)',
}

/** Earlier months' published content (Batch 2): beside `نمای بورد` and `نمای فهرستی`. */
export const CONTENT_ARCHIVE_LABEL = 'آرشیو'

/** The archive's track filter: both tracks in one list. */
export const ARCHIVE_TRACK_FILTER_LABELS = { all: 'همه مسیرها', reels: GLOSSARY.reels, text: 'سبک' } as const

/** Under the Instagram publish link of a light-track card: a story's link is optional. */
export const STORY_LINK_HINT = 'استوری است؛ لینک اختیاری است.'

/** Shown under the platform chips of a lightweight item. */
export const STORY_PLATFORM_HINT = 'برای استوری برنامه‌ریزی‌شده، «اینستاگرام» را هم انتخاب کنید.'

// Content relay (Batch 4)
/** The reserve bank: approved content with no publish date, beside `آرشیو`. */
export const RESERVE_BANK_LABEL = 'ذخیره‌ها'
/** A card planned or parked without a target day. */
export const RESERVE_CONTENT_LABEL = 'محتوای ذخیره'
export const RESERVE_PLAN_LABEL = 'محتوای ذخیره (بدون تاریخ انتشار)'
/** `تحویل دستی`: the raw footage was handed over by hand, so its link may stay empty. */
export const MANUAL_HANDOFF_LABEL = 'فایل‌ها به‌صورت دستی تحویل داده شده (بدون نیاز به لینک)'
export const MANUAL_HANDOFF_PILL = 'تحویل دستی'
/** The reserve bank's track filter. */
export const RESERVE_TRACK_FILTER_LABELS = { all: 'همه', reels: GLOSSARY.reels, text: 'سبک' } as const

export const B2B_INDUSTRY_SUGGESTIONS = ['معماری', 'صنعتی', 'قطعه‌سازی', 'پزشکی', 'ماکت‌سازی'] as const
