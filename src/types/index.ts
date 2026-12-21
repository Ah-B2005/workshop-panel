/**
 * Domain models for every module in SPEC.md.
 * All dates are ISO 8601. Jalali conversion happens only in the UI (src/utils/jalali.ts).
 */

/** Local calendar day, `YYYY-MM-DD`. */
export type ISODate = string
/** Full ISO 8601 timestamp, e.g. `2026-01-31T08:30:00.000Z`. */
export type ISODateTime = string
/** Whole Iranian Toman. */
export type Toman = number
/**
 * Canonical, sortable Jalali month, `YYYY-MM` with Latin digits, e.g. `1405-09` for آذر ۱۴۰۵.
 * Stored in data and used as a key. Never a display label: format it with `formatJalaliMonthKey()`.
 */
export type JalaliMonthKey = string

// ---------------------------------------------------------------------------
// Team
// ---------------------------------------------------------------------------

export type UserId = 'beik' | 'davari' | 'jahangiri'
/** Internal only. Never rendered in the UI. */
export type UserRole = 'pm' | 'member'
/** Members who edit video. */
export type EditorId = Extract<UserId, 'davari' | 'jahangiri'>

export interface User {
  id: UserId
  name: string
  role: UserRole
  /** One-line summary of duties, shown the same way for every member. */
  focus: string
}

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

export type ActivityAction =
  | 'created'
  | 'updated'
  | 'stage_changed'
  | 'deleted'
  | 'restored'

export interface ActivityLog {
  id: string
  actorId: UserId
  action: ActivityAction
  timestamp: ISODateTime
  /** For `stage_changed`, the new stage key. Otherwise an optional short Persian description. */
  detail?: string
  /**
   * A short Persian description kept next to a stage change, e.g. `انتقال برگردانده شد` for an undo.
   * Optional and additive: older entries simply have none.
   */
  note?: string
}

/** A second activity entry written together with a new record, in the same save. */
export interface ExtraActivityLog {
  action: ActivityAction
  detail: string
}

export interface BaseEntity {
  id: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
  createdBy: UserId
  /** Soft delete marker. Empty means the record is live. */
  deletedAt?: ISODateTime | null
  activityLog: ActivityLog[]
}

/** Relative effort used to weigh workload: 1 light, 2 normal, 3 heavy. */
export type TaskWeight = 1 | 2 | 3

export interface ChecklistItem {
  id: string
  title: string
  isDone: boolean
}

export interface ExternalLink {
  id: string
  label: string
  url: string
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export type TaskArea = 'content' | 'sales' | 'website' | 'general'

export interface WeeklyTask extends BaseEntity {
  title: string
  /**
   * Optional details, a short checklist or a note, shown under the title in the week view, the day drawer,
   * the dashboard and the Wednesday lists. Trimmed on save; never blank (an empty one is left out), never a
   * password (the password guard checks it).
   */
  description?: string
  area: TaskArea
  assigneeId: UserId
  dueDate: ISODate
  weight: TaskWeight
  isDone: boolean
  completedAt: ISODateTime | null
}

// ---------------------------------------------------------------------------
// Content Hub
// ---------------------------------------------------------------------------

export type ContentPlatform = 'instagram' | 'bale' | 'telegram'

export type ReelsStage =
  | 'idea'
  | 'script_approval'
  | 'ready_to_shoot'
  | 'editing'
  | 'team_review'
  | 'needs_revision'
  | 'ready_to_upload'
  | 'published'

/**
 * The light track. Batch 4 added `ready_to_upload` (`۳. آماده انتشار`), the same stage id the Reels track uses for
 * its ready-to-publish column, so both tracks share one id for "approved, waiting to go out".
 */
export type TextStage = 'idea' | 'team_review' | 'ready_to_upload' | 'published'

export type CoverStatus = 'not_needed' | 'ordered' | 'delivered'

/** Batch 5C: optional per-post social metrics logged directly on a published `ContentItem`. */
export interface PostMetrics {
  views: number
  likes: number
  saves: number
  shares: number
  updatedAt?: ISODateTime
  updatedBy?: UserId
}

interface ContentBase extends BaseEntity {
  title: string
  platforms: ContentPlatform[]
  assigneeId: UserId
  /** Deadline of the current stage. */
  stageDeadline: ISODate | null
  /** When the item entered its current stage. Maintained by the repository. */
  stageEnteredAt: ISODateTime
  /** Planned (or actual, once published) publish day. */
  publishDate: ISODate | null
  coverStatus: CoverStatus
  revisionCount: number
  weight: TaskWeight
  note: string
  // Batch 2, optional so every v6 record and backup stays valid as it is (DB_VERSION unchanged).
  /** A sample or inspiration link, from creation on. Absent when empty. */
  referenceLink?: string
  /**
   * The published post's link on each platform. Only the card's current platforms count
   * (`getContentPlatforms`); an unticked platform's link is dropped on save.
   */
  publishLinks?: Partial<Record<ContentPlatform, string>>
  /**
   * Local day (`YYYY-MM-DD`) the card entered `منتشر شده`; cleared when it leaves. Decides its archive month
   * (`getPublishedMonthKey`).
   */
  publishedAt?: ISODate
  // Batch 4, optional so every v6 record and backup stays valid as it is (DB_VERSION unchanged).
  /**
   * `محتوای ذخیره`: approved without a publish date. In `آماده انتشار` it parks in `ذخیره‌ها` (no owner's
   * deadline, no target day) until the project manager releases it with `ارسال به صف انتشار`.
   */
  isReserveContent?: boolean
  /** Batch 5C: optional per-post analytics metrics (views/likes/saves/shares) on published posts. */
  postMetrics?: PostMetrics
}

export interface ReelsContent extends ContentBase {
  track: 'reels'
  stage: ReelsStage
  script: string
  caption: string
  /** Links only. Videos are never uploaded to the app. */
  rawFileUrl: string
  finalFileUrl: string
  /** What the workshop must print before the shooting day. */
  prePrintNote: string
  shootingDayId: string | null
  /** Who edits the video. A card sent back for revision returns to this member. */
  editorId: EditorId | null
  /** What the team lead asked to change in the latest revision round. */
  revisionNotes: string
  /** Ticked on the shooting day once the footage is recorded. */
  shotRecorded: boolean
  // Batch 4 production schedule, set by the gate `۲. نهایی‌سازی سناریو → ۳. آماده آفیش` (all optional).
  /** `مسئول روز آفیش (فیلم‌بردار)`: owns the card in `آماده آفیش`. Any member. */
  shootAssigneeId?: UserId
  /** `تاریخ روز آفیش`, a local day: the card's deadline while it waits for the shoot. */
  shootDate?: ISODate
  /** `ددلاین تدوین`, a local day on or after `shootDate`: the deadline while it is being edited. */
  editDeadline?: ISODate
  /** `تحویل دستی`: the raw footage was handed over by hand, so `rawFileUrl` may stay empty. */
  rawFileHandedOffManually?: boolean
}

export interface TextContent extends ContentBase {
  track: 'text'
  stage: TextStage
  body: string
}

export type ContentItem = ReelsContent | TextContent
export type ContentTrack = ContentItem['track']
export type ContentStage = ReelsStage | TextStage

export interface ShootingDay extends BaseEntity {
  title: string
  /** `null` until a day is chosen, e.g. the empty shooting day a clean start leaves behind. */
  date: ISODate | null
  attendeeIds: UserId[]
  contentIds: string[]
  /** Equipment and coordination checklist. */
  checklist: ChecklistItem[]
  /** Extra B-roll and workshop shots decided on the day. */
  adHocShots: ChecklistItem[]
  isCompleted: boolean
  note: string
}

export interface MonthlyAnalytics extends BaseEntity {
  /** ISO date of the first day of the Jalali month being reported. */
  monthStart: ISODate
  platform: ContentPlatform
  views: number
  /** Followers or channel members at the end of the month. */
  followers: number
  reach: number
  interactions: number
  /** Conversations started from this platform. */
  inquiries: number
  topContentId: string | null
  note: string
}

// ---------------------------------------------------------------------------
// Sales & Finance
// ---------------------------------------------------------------------------

export type LeadSource =
  | 'instagram'
  | 'telegram'
  | 'bale'
  | 'website'
  | 'corporate_call'

/**
 * Every stage id a stored lead may hold. Batch 3 runs a 4-stage pipeline (`SalesStage`) and reads the rest
 * through `normalizeSalesStage()` (`utils/salesWorkflow.ts`), without rewriting what is stored:
 * - `call_queue`, and the legacy `catalog_sent` / `awaiting_3d_file`: `۱. تماس و پیگیری`
 * - `awaiting_workshop`: `۲. در انتظار کارگاه`
 * - `pricing`: `۳. اعلام قیمت و نهایی‌سازی`
 * - `won`: `۴. سفارش قطعی`
 * - `lost`: `بایگانی ناموفق`, apart from the trash (`deletedAt`)
 */
export type PipelineStage =
  | 'call_queue'
  | 'catalog_sent'
  | 'awaiting_3d_file'
  | 'awaiting_workshop'
  | 'pricing'
  | 'won'
  | 'lost'

/** The four columns of the sales board, in order. */
export type SalesStage = 'call_queue' | 'awaiting_workshop' | 'pricing' | 'won'

export type B2BStage = 'wednesday_review' | PipelineStage

/** Since v4 an urgent customer follows the same pipeline as a company, without the Wednesday review. */
export type B2CStage = PipelineStage

export type LeadStage = B2BStage

/** Why a lead or a proposed company went to `بایگانی ناموفق`. `other` needs a note. */
export type LostReason =
  | 'high_price'
  | 'no_current_need'
  | 'no_response'
  | 'beyond_capacity'
  | 'duplicate_or_irrelevant'
  | 'other'

/** Contract commission tier: non-metal printing (FDM, resin/SLA, SLS, ...) or metal printing. */
export type PrintCategory = 'standard' | 'metal'

/** What the customer has paid the workshop so far. `deposit` and `settled` are the Sprint 1 keys. */
export type CustomerPaymentStatus = 'pending' | 'deposit' | 'settled'

/** Members allowed to own sales follow-up (`مسئول تماس`). Strictly `'beik' | 'davari'`, never `'jahangiri'`. */
export type SalesContactOwnerId = 'beik' | 'davari'

/** Quick reasons for a lost lead, so the Wednesday report can count them. */
export type RejectionCategory = 'price' | 'lead_time' | 'no_material' | 'no_response' | 'other'

interface LeadBase extends BaseEntity {
  /** Mandatory: proves where the customer came from for commission. */
  source: LeadSource
  contactName: string
  /** Phone number, social handle or link. Rendered by `parseContact()`, never as a raw link. */
  phone: string
  request: string
  assigneeId: UserId
  stageEnteredAt: ISODateTime
  /** Next follow-up day. */
  followUpDate: ISODate | null
  /** Order amount: a quote while the lead is open, the final order amount once it is `won`. */
  estimatedValue: Toman | null
  /** Free-text detail of why the lead was lost. */
  rejectionReason: string | null
  rejectionCategory: RejectionCategory | null
  /** Set each time the referral card is copied for the client: the commission proof. */
  referredAt: ISODateTime | null
  /** Reorder reminder, usually 30 days after delivery. */
  reorderReminderDate: ISODate | null
  /** The reminder was acted on (follow-up created) or closed for a one-off customer. */
  reorderDismissed: boolean
  printCategory: PrintCategory
  /** Team commission, 0 to 100. Defaults to the contract rate of `printCategory`. */
  commissionPercent: number
  paymentStatus: CustomerPaymentStatus
  /** Paid by the customer so far. Kept in step with `paymentStatus`, never above `estimatedValue`. */
  paidAmount: Toman
  /** Jalali month in which the client settles this order's commission with the team. */
  settlementMonth: JalaliMonthKey | null
  /**
   * `تسویه کارفرما`: the client has paid the team its commission for this order. Only the project manager
   * changes it; once true, the order's amount, print type, date, stage and deletion are locked for the rest.
   */
  clientSettled: boolean
  deliveryDate: ISODate | null
  note: string
  // Batch 3, optional so every v6 record and backup stays valid as it is (DB_VERSION unchanged).
  /** Who introduced a customer from a page or a messenger (`معرفی مشتری`). Never the follow-up owner. */
  submittedBy?: UserId
  /** Set while the lead is in `بایگانی ناموفق`; cleared by `بازگردانی به جریان`. */
  lostReason?: LostReason
  /** Required when `lostReason` is `other`. */
  lostNote?: string
  /** Local day (`YYYY-MM-DD`) it went to `بایگانی ناموفق`. */
  lostAt?: ISODate
  /** The stage it left, e.g. `wednesday_review` for a company rejected in صندوق شرکت‌ها. */
  lostFromStage?: LeadStage
  /**
   * Local day (`YYYY-MM-DD`) the order was confirmed (`۴. سفارش قطعی`). Decides the order's ledger month
   * (`getOrderJalaliMonth`). Kept when the order moves back, and reused when it is confirmed again.
   */
  confirmedAt?: ISODate
  // Batch 5A: automated 4-stage sales relay (optional; DB_VERSION stays 6).
  /** Follow-up contact owner (`مسئول تماس`). Strictly `'beik' | 'davari'`; fallback `'davari'`. */
  contactOwnerId?: SalesContactOwnerId
  /** Required need/specs summary entered on `۱ → ۲`. */
  workshopSummary?: string
  /** Optional delivery timeline or workshop quote note entered on `۲ → ۳` or `۱ → ۳`. */
  quoteNote?: string
  /** Required missing-info note entered on `۲ → ۱` (stored apart from sales `note`). */
  missingInfoNote?: string
  /** Non-negative integer count of `۳ → ۲` re-quote rounds. */
  reQuoteCount?: number
  /** Required reason/changes entered on the latest `۳ → ۲` re-quote. */
  reQuoteReason?: string
  /** Becomes `true` on first entry into Stage 2; persists across archive/reopen to block hard-delete. */
  hasWorkshopHistory?: boolean
  /** Non-blocking reminder flag checked on `۱ → ۲` (`referredAt` stays the copy timestamp proof). */
  referralCardSent?: boolean
}

export interface B2BLead extends LeadBase {
  track: 'b2b'
  stage: B2BStage
  companyName: string
  industry: string
  suggestedBy: UserId
}

export interface B2CLead extends LeadBase {
  track: 'b2c'
  stage: B2CStage
  isUrgent: boolean
}

export type Lead = B2BLead | B2CLead
export type LeadTrack = Lead['track']

export type RevenueKind = 'fixed' | 'commission'
export type PaymentStage = 'deposit' | 'settled'
/** `equipment` and `subscription` are Sprint 1 keys, kept for old records but no longer offered. */
export type ExpenseCategory =
  | 'graphic_design'
  | 'advertising'
  | 'transport'
  | 'equipment'
  | 'subscription'
  | 'other'

/** A member, or the shared team fund. */
export type ExpensePayer = UserId | 'team_fund'

interface LedgerBase extends BaseEntity {
  title: string
  amount: Toman
  date: ISODate
  settlementId: string | null
  note: string
}

/**
 * Hand-entered revenue from before v4. Revenue is now derived from `fixedRetainers` and won leads, so no view
 * reads these records; they are kept so that no stored data is lost.
 */
export interface RevenueEntry extends LedgerBase {
  entryType: 'revenue'
  kind: RevenueKind
  paymentStage: PaymentStage
  /** The order that produced a commission. */
  leadId: string | null
  orderValue: Toman | null
  commissionPercent: number | null
}

/** Side expense of the team, e.g. a freelance cover designer. Filed under the Jalali month of `date`. */
export interface ExpenseEntry extends LedgerBase {
  entryType: 'expense'
  category: ExpenseCategory
  paidBy: ExpensePayer
}

export type LedgerEntry = RevenueEntry | ExpenseEntry

/** The contract's fixed monthly fee for one Jalali month. At most one live record per month. */
export interface FixedRetainer extends BaseEntity {
  month: JalaliMonthKey
  amount: Toman
  /** The client has paid this month's fee. */
  isSettled: boolean
  settledAt: ISODateTime | null
  note: string
}

export type SettlementStatus = 'open' | 'sent_to_client' | 'settled'

/**
 * Sprint 1 monthly cycle. Since v4 settlement is tracked per order (`clientSettled`) and per retainer
 * (`isSettled`); old records are kept but no view reads them.
 */
export interface SettlementCycle extends BaseEntity {
  /** First and last day of the Jalali month, as ISO dates. */
  periodStart: ISODate
  periodEnd: ISODate
  status: SettlementStatus
  settledAt: ISODateTime | null
  note: string
}

// ---------------------------------------------------------------------------
// Website Project
// ---------------------------------------------------------------------------

/**
 * Progress of a page, milestone or revision. v5 dropped `in_review`: older records moved to `in_progress`.
 * Pages read `شروع نشده / در حال انجام / تکمیل شده`, revisions `ثبت‌شده / در حال انجام / انجام شد`.
 */
export type WebsiteWorkStatus = 'todo' | 'in_progress' | 'done'

/** A page to build, or a milestone of the project. Both live in `pages` (v5 merged the old `milestones`). */
export type WebsitePageKind = 'page' | 'milestone'

/**
 * Items nested in the project share its activity log. Their own soft delete keeps them in the tab's
 * `سطل زباله` until restored.
 */
interface WebsiteItemBase {
  id: string
  title: string
  assigneeId: UserId
  deletedAt?: ISODateTime | null
}

export interface WebsitePage extends WebsiteItemBase {
  kind: WebsitePageKind
  description: string
  status: WebsiteWorkStatus
  /** Due date. */
  deadline: ISODate | null
  /** Optional link to a preview or a staging copy of the page. */
  previewUrl: string
}

export type DeliverableKind = 'domain' | 'host' | 'photos' | 'texts' | 'other'

/** `ناقص`: something arrived but not all of it. v5 replaced the old `isReceived` flag. */
export type DeliverableStatus = 'pending' | 'incomplete' | 'received'

/** Tracks whether the client delivered something. Never stores logins or passwords. */
export interface ClientDeliverable extends WebsiteItemBase {
  kind: DeliverableKind
  status: DeliverableStatus
  dueDate: ISODate | null
  receivedAt: ISODateTime | null
  /** Optional link to the shared folder with the files. Never a login. */
  driveUrl: string
  note: string
}

/**
 * Batch 4 `پشتیبانی سایت`: the four stages of a support ticket. `client_review` waits on the employer, so it
 * is never overdue (and neither is `done`).
 */
export type SiteTicketStage = 'requested' | 'in_progress' | 'client_review' | 'done'

export type SiteTicketCategory = 'content' | 'design' | 'bug' | 'feature' | 'technical'

export type SiteTicketPriority = 'urgent' | 'normal'

/** `درخواست کارفرما` (only بیک‌محمدلو records one) or `پیشنهاد تیم`. */
export type SiteRequestSource = 'client_request' | 'team_proposal'

/** Where a `نیاز به بازنگری` came from. */
export type SiteRevisionSource = 'client_feedback' | 'internal_review'

/** One round of `نیاز به بازنگری` (`بازنگری ۱`, `۲`, ...), appended and never rewritten. */
export interface SiteRevisionEntry {
  /** 1-based round number. */
  round: number
  source: SiteRevisionSource
  /** Trimmed, never empty. */
  note: string
  deadline?: ISODate
  at: ISODateTime
  by: UserId
}

/**
 * A support ticket of پشتیبانی سایت. Tickets live in the project's `revisions` list (DB v6, no new collection):
 * every Batch 4 field is OPTIONAL, and a legacy revision is read through `normalizeSiteTicket()`
 * (`utils/siteSupport.ts`), never rewritten by reading. `assigneeId` is the executor (stages 1–2).
 * `isOutOfContract` and `extraCost` stay in storage and backups for old data but are never shown.
 */
export interface PostLaunchRevision extends WebsiteItemBase {
  description: string
  requestedAt: ISODate
  dueDate: ISODate | null
  /** Legacy progress, kept in step with `stage` on every write. */
  status: WebsiteWorkStatus
  /** Legacy: no longer shown or edited. */
  isOutOfContract: boolean
  /** Legacy: no longer shown or edited. */
  extraCost: Toman | null
  stage?: SiteTicketStage
  category?: SiteTicketCategory
  priority?: SiteTicketPriority
  requestSource?: SiteRequestSource
  /** `لینک صفحه تغییریافته`: a safe http(s) link, set by the delivery gate. */
  changedPageUrl?: string
  /** `تغییر سراسری یا فنی`: delivered without one page to show. */
  isGlobalChange?: boolean
  /** `ارسال‌شده به کارفرما` (stage 3). */
  sentToClientAt?: ISODateTime | null
  /** When the employer approved it (stage 4); its local Jalali month decides `آرشیو سایت`. */
  completedAt?: ISODateTime | null
  revisionCount?: number
  revisionHistory?: SiteRevisionEntry[]
  /** `یادداشت اجرا`: written by whoever does the work. */
  executionNotes?: string
  createdBy?: UserId
  createdAt?: ISODateTime
}

export interface WebsiteProject extends BaseEntity {
  title: string
  /** Legacy (پروژه سایت): support never ends, so پشتیبانی سایت no longer reads it. */
  status: 'active' | 'archived'
  archivedAt: ISODateTime | null
  launchedAt: ISODate | null
  /** Legacy build-phase pages and milestones: kept in storage and backups, no longer shown. */
  pages: WebsitePage[]
  /** Legacy build-phase client deliverables: kept in storage and backups, no longer shown. */
  deliverables: ClientDeliverable[]
  /** The support tickets of پشتیبانی سایت. */
  revisions: PostLaunchRevision[]
}

/** Sub-tabs of پشتیبانی سایت. */
export type WebsiteTab = 'board' | 'archive' | 'trash'

// ---------------------------------------------------------------------------
// Wednesdays, Phase 0 & Wiki
// ---------------------------------------------------------------------------

/**
 * A company decided on in a session. The name is copied in, so the minutes still read correctly after the
 * lead is renamed or moved to the trash.
 */
export interface MeetingCompany {
  leadId: string
  companyName: string
}

export interface RejectedMeetingCompany extends MeetingCompany {
  reason?: string
}

export interface CustomAgendaItem {
  id: string
  text: string
  done: boolean
}

/**
 * One `جلسه چهارشنبه صبح` session.
 * - `date` is the canonical meeting day (`meetingDateISO`): a Wednesday, `YYYY-MM-DD`.
 * - `notes` holds the summary and decisions (`summaryNotes`).
 * - Action items are real general tasks since v6, linked by id in `createdTaskIds`, so they also show on the
 *   dashboard and in the calendar. Their details are always read live from `tasks`.
 * - Batch 5C optional fields (`DB_VERSION = 6` unchanged): schedule overrides, weekly PM checklist state.
 */
export interface WednesdayMeeting extends BaseEntity {
  date: ISODate
  isHeld: boolean
  attendeeIds: UserId[]
  notes: string
  approvedCompanies: MeetingCompany[]
  rejectedCompanies: RejectedMeetingCompany[]
  createdTaskIds: string[]
  /** Optional local ISO date override (`YYYY-MM-DD`) when rescheduled off Wednesday. */
  scheduledDate?: ISODate
  /** Optional `HH:MM` time override (defaults to `'08:00'`). */
  scheduledTime?: string
  /** Optional location override (defaults to `'دانشگاه'`). */
  location?: string
  /** Weekly checked state per fixed agenda step (`step-1`..`step-6`). */
  agendaChecks?: Record<string, boolean>
  /** Ad-hoc weekly topics managed by بیک‌محمدلو. */
  customAgendaItems?: CustomAgendaItem[]
}

/** v6 regrouped the launch checklist into four areas; `contract` became `workshop`, `access` became `content`. */
export type PhaseZeroGroup = 'workshop' | 'content' | 'sales' | 'website'

export interface PhaseZeroItem extends BaseEntity {
  title: string
  group: PhaseZeroGroup
  order: number
  assigneeId: UserId
  dueDate: ISODate | null
  note: string
  isDone: boolean
  completedAt: ISODateTime | null
}

export type WikiCategory = 'faq' | 'call_script' | 'links' | 'contract' | 'brand_guide' | 'site_docs'

export type WikiVisibility = 'all' | 'sales_team' | 'site_social_team' | 'beik_only'

/** Must never contain passwords or workshop credentials. */
export interface WikiArticle extends BaseEntity {
  category: WikiCategory
  title: string
  body: string
  links: ExternalLink[]
  isPinned: boolean
  /** Optional role-scoped visibility (Batch 5C); legacy missing values resolve safely by category. */
  visibility?: WikiVisibility
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

export interface CollectionMap {
  tasks: WeeklyTask
  content: ContentItem
  shootingDays: ShootingDay
  analytics: MonthlyAnalytics
  leads: Lead
  ledger: LedgerEntry
  fixedRetainers: FixedRetainer
  settlements: SettlementCycle
  websiteProjects: WebsiteProject
  meetings: WednesdayMeeting
  phaseZero: PhaseZeroItem
  wiki: WikiArticle
}

export type CollectionName = keyof CollectionMap

export type Collections = { [K in CollectionName]: CollectionMap[K][] }

/** One step of the contract's monthly fee: `amount` is owed from `effectiveFrom` until the next step. */
export interface RetainerScheduleEntry {
  effectiveFrom: JalaliMonthKey
  amount: Toman
  note?: string
}

// ---------------------------------------------------------------------------
// Channel growth (Batch 4, stored in `settings`)
// ---------------------------------------------------------------------------

/** Followers (Instagram) or channel members (Telegram, Bale) at one moment. `null`: not recorded. */
export type ChannelCounts = Record<ContentPlatform, number | null>

/** `تنظیم مبنا`: the starting point every delta is measured from. */
export interface ChannelGrowthBaseline {
  /** Local day the baseline describes. */
  date: ISODate
  counts: ChannelCounts
  note?: string
  setBy: UserId
  setAt: ISODateTime
}

/** One reading: a Wednesday session's (`sessionKey`) or an off-cycle one (`ثبت آمار خارج از نوبت`). */
export interface ChannelGrowthSnapshot {
  id: string
  /** Local day of the reading; snapshots are ordered by it. At most one per day. */
  date: ISODate
  /** The Wednesday session it was logged in (`YYYY-MM-DD`, the meeting day); absent for an off-cycle reading. */
  sessionKey?: ISODate
  counts: ChannelCounts
  /** `نکته و تحلیل جلسه`. */
  note: string
  recordedBy: UserId
  recordedAt: ISODateTime
}

// ---------------------------------------------------------------------------
// Site support health (Batch 4, stored in `settings`)
// ---------------------------------------------------------------------------

/** The one-line health bar of پشتیبانی سایت. Dates only: never a login or a password. */
export interface SiteHealth {
  siteUrl?: string
  domainRenewalDate?: ISODate
  hostRenewalDate?: ISODate
  /** Local day of the latest backup (`ثبت بکاپ امروز`). */
  lastBackupDate?: ISODate
  updatedAt?: ISODateTime
  updatedBy?: UserId
}

export interface AppSettings {
  /** Reels owed to the client per Jalali month. */
  monthlyReelsMin: number
  monthlyReelsMax: number
  /** Batch 4: `تنظیم مبنا` of the weekly channel growth. Absent until set. */
  channelGrowthBaseline?: ChannelGrowthBaseline
  /** Batch 4: weekly and off-cycle channel readings, any order (always sorted by `date` when read). */
  channelGrowthSnapshots?: ChannelGrowthSnapshot[]
  /** Batch 4: the health bar of پشتیبانی سایت. */
  siteHealth?: SiteHealth
  /**
   * The contract's monthly fee over time, sorted by month, never empty once set. Absent in v6 data, which
   * reads as `DEFAULT_RETAINER_SCHEDULE`. Every month's fee comes from here (`resolveRetainerAmount`), never
   * from a stored `FixedRetainer.amount`. Changed only through `تغییر نرخ قرارداد`.
   */
  retainerSchedule?: RetainerScheduleEntry[]
}

export interface Database extends Collections {
  version: number
  seededAt: ISODateTime
  settings: AppSettings
}

/** `Omit` that keeps each member of a union intact. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
type DistributivePartial<T> = T extends unknown ? Partial<T> : never

/** Fields the repository fills in by itself. */
type ManagedField = keyof BaseEntity | 'stageEnteredAt'

/** What a form supplies to create a record. */
export type NewEntity<K extends CollectionName> = DistributiveOmit<CollectionMap[K], ManagedField>

/** What a form supplies to change a record. */
export type EntityPatch<K extends CollectionName> = DistributivePartial<NewEntity<K>>

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

export type AppRoute =
  | 'dashboard'
  | 'calendar'
  | 'content'
  | 'sales'
  | 'website'
  | 'wednesdays'

/** Sub-tabs of مرکز محتوا. */
export type ContentHubTab = 'board' | 'shooting' | 'analytics'

/**
 * Sub-tabs of فروش و مالی. `inbox`, `pipeline` and `ledger` for full sales access; `inbox`, `referrals` and
 * `my_expenses` for the non-financial view (`salesTabsFor`).
 */
export type SalesTab = 'inbox' | 'pipeline' | 'ledger' | 'referrals' | 'my_expenses'

/** Sub-tabs of چهارشنبه‌ها و دانش (Phase 0 tab removed in Batch 5C; store kept for legacy backups). */
export type WednesdaysTab = 'meeting' | 'wiki'
