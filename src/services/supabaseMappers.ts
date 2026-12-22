import { DEFAULT_MONTHLY_RETAINER, MONTHLY_REELS_MAX, MONTHLY_REELS_MIN } from '../constants/contract'
import type {
  ActivityLog,
  AppSettings,
  B2BLead,
  B2CLead,
  ChannelGrowthBaseline,
  ChannelGrowthSnapshot,
  ChecklistItem,
  ClientDeliverable,
  ContentItem,
  ContentPlatform,
  CustomAgendaItem,
  Database,
  ExpenseEntry,
  ExternalLink,
  FixedRetainer,
  Lead,
  LedgerEntry,
  MeetingCompany,
  MonthlyAnalytics,
  PhaseZeroItem,
  PostLaunchRevision,
  PostMetrics,
  ReelsContent,
  RejectedMeetingCompany,
  RetainerScheduleEntry,
  RevenueEntry,
  SalesContactOwnerId,
  SettlementCycle,
  ShootingDay,
  SiteHealth,
  SiteRevisionEntry,
  TextContent,
  UserId,
  WebsitePage,
  WebsiteProject,
  WednesdayMeeting,
  WeeklyTask,
  WikiArticle,
  WikiVisibility,
} from '../types'
import { nowISO } from '../utils/jalali'
import { DB_VERSION } from './schema'

/**
 * Pure bidirectional mappers between Postgres snake_case tables (`supabase/schema.sql`)
 * and the app's TypeScript `Database` models (`src/types/index.ts`).
 */

export type Row = Record<string, unknown>

const asString = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const asOptString = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const asNullString = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const asNumber = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : fallback
}
const asNullNumber = (v: unknown): number | null => {
  if (v === null || v === undefined) return null
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
const asBool = (v: unknown, fallback = false): boolean => (typeof v === 'boolean' ? v : fallback)
const asArray = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
const asRecord = <T,>(v: unknown): T | undefined =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as T) : undefined

/** Empty, schema-valid placeholder database used before sign-in or as an initial shell. */
export function createEmptyDatabase(): Database {
  return {
    version: DB_VERSION,
    seededAt: nowISO(),
    settings: {
      monthlyReelsMin: MONTHLY_REELS_MIN,
      monthlyReelsMax: MONTHLY_REELS_MAX,
      retainerSchedule: [{ effectiveFrom: '1400-01', amount: DEFAULT_MONTHLY_RETAINER }],
    },
    tasks: [],
    content: [],
    shootingDays: [],
    analytics: [],
    leads: [],
    ledger: [],
    fixedRetainers: [],
    settlements: [],
    websiteProjects: [],
    meetings: [],
    phaseZero: [],
    wiki: [],
  }
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export function taskFromRow(r: Row): WeeklyTask {
  const description = asOptString(r.description)
  return {
    id: asString(r.id),
    title: asString(r.title),
    ...(description !== undefined ? { description } : {}),
    area: asString(r.area, 'general') as WeeklyTask['area'],
    assigneeId: asString(r.assignee_id, 'beik') as UserId,
    dueDate: asString(r.due_date),
    weight: (asNumber(r.weight, 1) as WeeklyTask['weight']) || 1,
    isDone: asBool(r.is_done),
    completedAt: asNullString(r.completed_at),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function taskToRow(t: WeeklyTask): Row {
  return {
    id: t.id,
    title: t.title,
    description: t.description ?? null,
    area: t.area,
    assignee_id: t.assigneeId,
    due_date: t.dueDate,
    weight: t.weight,
    is_done: t.isDone,
    completed_at: t.completedAt ?? null,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
    created_by: t.createdBy,
    deleted_at: t.deletedAt ?? null,
    activity_log: t.activityLog,
  }
}

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

export function contentFromRow(r: Row): ContentItem {
  const base = {
    id: asString(r.id),
    title: asString(r.title),
    platforms: asArray<ContentPlatform>(r.platforms),
    assigneeId: asString(r.assignee_id, 'beik') as UserId,
    stageDeadline: asNullString(r.stage_deadline),
    stageEnteredAt: asString(r.stage_entered_at),
    publishDate: asNullString(r.publish_date),
    coverStatus: asString(r.cover_status, 'not_needed') as ContentItem['coverStatus'],
    revisionCount: asNumber(r.revision_count, 0),
    weight: (asNumber(r.weight, 2) as ContentItem['weight']) || 2,
    note: asString(r.note),
    ...(typeof r.reference_link === 'string' && r.reference_link ? { referenceLink: r.reference_link } : {}),
    ...(asRecord<Partial<Record<ContentPlatform, string>>>(r.publish_links)
      ? { publishLinks: asRecord<Partial<Record<ContentPlatform, string>>>(r.publish_links) }
      : {}),
    ...(typeof r.published_at === 'string' && r.published_at ? { publishedAt: r.published_at } : {}),
    ...(typeof r.is_reserve_content === 'boolean' ? { isReserveContent: r.is_reserve_content } : {}),
    ...(asRecord<PostMetrics>(r.post_metrics) ? { postMetrics: asRecord<PostMetrics>(r.post_metrics) } : {}),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }

  if (r.track === 'text') {
    return {
      ...base,
      track: 'text',
      stage: asString(r.stage, 'idea') as TextContent['stage'],
      body: asString(r.body),
    }
  }

  return {
    ...base,
    track: 'reels',
    stage: asString(r.stage, 'idea') as ReelsContent['stage'],
    script: asString(r.script),
    caption: asString(r.caption),
    rawFileUrl: asString(r.raw_file_url),
    finalFileUrl: asString(r.final_file_url),
    prePrintNote: asString(r.pre_print_note),
    shootingDayId: asNullString(r.shooting_day_id),
    editorId: (asNullString(r.editor_id) as ReelsContent['editorId']) ?? null,
    revisionNotes: asString(r.revision_notes),
    shotRecorded: asBool(r.shot_recorded),
    ...(typeof r.shoot_assignee_id === 'string' ? { shootAssigneeId: r.shoot_assignee_id as UserId } : {}),
    ...(typeof r.shoot_date === 'string' ? { shootDate: r.shoot_date } : {}),
    ...(typeof r.edit_deadline === 'string' ? { editDeadline: r.edit_deadline } : {}),
    ...(typeof r.raw_file_handed_off_manually === 'boolean'
      ? { rawFileHandedOffManually: r.raw_file_handed_off_manually }
      : {}),
  }
}

export function contentToRow(c: ContentItem): Row {
  const base: Row = {
    id: c.id,
    track: c.track,
    stage: c.stage,
    title: c.title,
    platforms: c.platforms,
    assignee_id: c.assigneeId,
    stage_deadline: c.stageDeadline ?? null,
    stage_entered_at: c.stageEnteredAt,
    publish_date: c.publishDate ?? null,
    published_at: c.publishedAt ?? null,
    cover_status: c.coverStatus,
    revision_count: c.revisionCount,
    weight: c.weight,
    note: c.note,
    reference_link: c.referenceLink ?? null,
    publish_links: c.publishLinks ?? null,
    is_reserve_content: c.isReserveContent ?? false,
    post_metrics: c.postMetrics ?? null,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
    created_by: c.createdBy,
    deleted_at: c.deletedAt ?? null,
    activity_log: c.activityLog,
  }
  if (c.track === 'text') {
    return { ...base, body: c.body }
  }
  return {
    ...base,
    script: c.script,
    caption: c.caption,
    raw_file_url: c.rawFileUrl,
    final_file_url: c.finalFileUrl,
    pre_print_note: c.prePrintNote,
    shooting_day_id: c.shootingDayId ?? null,
    editor_id: c.editorId ?? null,
    revision_notes: c.revisionNotes,
    shot_recorded: c.shotRecorded,
    shoot_assignee_id: c.shootAssigneeId ?? null,
    shoot_date: c.shootDate ?? null,
    edit_deadline: c.editDeadline ?? null,
    raw_file_handed_off_manually: c.rawFileHandedOffManually ?? false,
  }
}

// ---------------------------------------------------------------------------
// Shooting Days & Monthly Analytics
// ---------------------------------------------------------------------------

export function shootingDayFromRow(r: Row): ShootingDay {
  return {
    id: asString(r.id),
    title: asString(r.title),
    date: asNullString(r.date),
    attendeeIds: asArray<UserId>(r.attendee_ids),
    contentIds: asArray<string>(r.content_ids),
    checklist: asArray<ChecklistItem>(r.checklist),
    adHocShots: asArray<ChecklistItem>(r.ad_hoc_shots),
    isCompleted: asBool(r.is_completed),
    note: asString(r.note),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function shootingDayToRow(s: ShootingDay): Row {
  return {
    id: s.id,
    title: s.title,
    date: s.date ?? null,
    attendee_ids: s.attendeeIds,
    content_ids: s.contentIds,
    checklist: s.checklist,
    ad_hoc_shots: s.adHocShots,
    is_completed: s.isCompleted,
    note: s.note,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
    created_by: s.createdBy,
    deleted_at: s.deletedAt ?? null,
    activity_log: s.activityLog,
  }
}

export function analyticsFromRow(r: Row): MonthlyAnalytics {
  return {
    id: asString(r.id),
    monthStart: asString(r.month_start),
    platform: asString(r.platform, 'instagram') as ContentPlatform,
    views: asNumber(r.views, 0),
    followers: asNumber(r.followers, 0),
    reach: asNumber(r.reach, 0),
    interactions: asNumber(r.interactions, 0),
    inquiries: asNumber(r.inquiries, 0),
    topContentId: asNullString(r.top_content_id),
    note: asString(r.note),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function analyticsToRow(a: MonthlyAnalytics): Row {
  return {
    id: a.id,
    month_start: a.monthStart,
    platform: a.platform,
    views: a.views,
    followers: a.followers,
    reach: a.reach,
    interactions: a.interactions,
    inquiries: a.inquiries,
    top_content_id: a.topContentId ?? null,
    note: a.note,
    created_at: a.createdAt,
    updated_at: a.updatedAt,
    created_by: a.createdBy,
    deleted_at: a.deletedAt ?? null,
    activity_log: a.activityLog,
  }
}

// ---------------------------------------------------------------------------
// Leads (non-financial `leads` + sensitive `lead_financials`)
// ---------------------------------------------------------------------------

export function leadFromRows(r: Row, fin?: Row): Lead {
  const base = {
    id: asString(r.id),
    source: asString(r.source, 'corporate_call') as Lead['source'],
    contactName: asString(r.contact_name),
    phone: asString(r.phone),
    request: asString(r.request),
    assigneeId: asString(r.assignee_id, 'davari') as UserId,
    stageEnteredAt: asString(r.stage_entered_at),
    followUpDate: asNullString(r.follow_up_date),
    // Financial columns come ONLY from `lead_financials` (empty/inert for `jahangiri`)
    estimatedValue: fin ? asNullNumber(fin.estimated_value) : null,
    commissionPercent: fin ? asNumber(fin.commission_percent, 0) : 0,
    paymentStatus: (fin ? asString(fin.payment_status, 'pending') : 'pending') as Lead['paymentStatus'],
    paidAmount: fin ? asNumber(fin.paid_amount, 0) : 0,
    settlementMonth: fin ? asNullString(fin.settlement_month) : null,
    clientSettled: fin ? asBool(fin.client_settled) : false,
    rejectionReason: asNullString(r.rejection_reason),
    rejectionCategory: (asNullString(r.rejection_category) as Lead['rejectionCategory']) ?? null,
    referredAt: asNullString(r.referred_at),
    reorderReminderDate: asNullString(r.reorder_reminder_date),
    reorderDismissed: asBool(r.reorder_dismissed),
    printCategory: (asString(r.print_category, 'standard') as Lead['printCategory']) || 'standard',
    deliveryDate: asNullString(r.delivery_date),
    note: asString(r.note),
    ...(typeof r.submitted_by === 'string' ? { submittedBy: r.submitted_by as UserId } : {}),
    ...(typeof r.lost_reason === 'string' ? { lostReason: r.lost_reason as Lead['lostReason'] } : {}),
    ...(typeof r.lost_note === 'string' ? { lostNote: r.lost_note } : {}),
    ...(typeof r.lost_at === 'string' ? { lostAt: r.lost_at } : {}),
    ...(typeof r.lost_from_stage === 'string' ? { lostFromStage: r.lost_from_stage as Lead['lostFromStage'] } : {}),
    ...(typeof r.confirmed_at === 'string' ? { confirmedAt: r.confirmed_at } : {}),
    ...(r.contact_owner_id === 'beik' || r.contact_owner_id === 'davari'
      ? { contactOwnerId: r.contact_owner_id as SalesContactOwnerId }
      : {}),
    ...(typeof r.workshop_summary === 'string' ? { workshopSummary: r.workshop_summary } : {}),
    ...(typeof r.quote_note === 'string' ? { quoteNote: r.quote_note } : {}),
    ...(typeof r.missing_info_note === 'string' ? { missingInfoNote: r.missing_info_note } : {}),
    ...(typeof r.re_quote_count === 'number' ? { reQuoteCount: r.re_quote_count } : {}),
    ...(typeof r.re_quote_reason === 'string' ? { reQuoteReason: r.re_quote_reason } : {}),
    ...(typeof r.has_workshop_history === 'boolean' ? { hasWorkshopHistory: r.has_workshop_history } : {}),
    ...(typeof r.referral_card_sent === 'boolean' ? { referralCardSent: r.referral_card_sent } : {}),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }

  if (r.track === 'b2c') {
    return {
      ...base,
      track: 'b2c',
      stage: asString(r.stage, 'call_queue') as B2CLead['stage'],
      isUrgent: asBool(r.is_urgent),
    }
  }

  return {
    ...base,
    track: 'b2b',
    stage: asString(r.stage, 'wednesday_review') as B2BLead['stage'],
    companyName: asString(r.company_name),
    industry: asString(r.industry),
    suggestedBy: asString(r.suggested_by, 'beik') as UserId,
  }
}

export function leadToMetadataRow(l: Lead): Row {
  return {
    id: l.id,
    track: l.track,
    stage: l.stage,
    source: l.source,
    contact_name: l.contactName,
    phone: l.phone,
    request: l.request,
    assignee_id: l.assigneeId,
    stage_entered_at: l.stageEnteredAt,
    follow_up_date: l.followUpDate ?? null,
    rejection_reason: l.rejectionReason ?? null,
    rejection_category: l.rejectionCategory ?? null,
    referred_at: l.referredAt ?? null,
    reorder_reminder_date: l.reorderReminderDate ?? null,
    reorder_dismissed: l.reorderDismissed,
    print_category: l.printCategory,
    delivery_date: l.deliveryDate ?? null,
    note: l.note,
    company_name: l.track === 'b2b' ? l.companyName : null,
    industry: l.track === 'b2b' ? l.industry : null,
    suggested_by: l.track === 'b2b' ? l.suggestedBy : null,
    is_urgent: l.track === 'b2c' ? l.isUrgent : null,
    submitted_by: l.submittedBy ?? null,
    lost_reason: l.lostReason ?? null,
    lost_note: l.lostNote ?? null,
    lost_at: l.lostAt ?? null,
    lost_from_stage: l.lostFromStage ?? null,
    confirmed_at: l.confirmedAt ?? null,
    contact_owner_id: l.contactOwnerId ?? null,
    workshop_summary: l.workshopSummary ?? null,
    quote_note: l.quoteNote ?? null,
    missing_info_note: l.missingInfoNote ?? null,
    re_quote_count: l.reQuoteCount ?? null,
    re_quote_reason: l.reQuoteReason ?? null,
    has_workshop_history: l.hasWorkshopHistory ?? false,
    referral_card_sent: l.referralCardSent ?? false,
    created_at: l.createdAt,
    updated_at: l.updatedAt,
    created_by: l.createdBy,
    deleted_at: l.deletedAt ?? null,
    activity_log: l.activityLog,
  }
}

export function leadToFinancialRow(l: Lead, actorId: UserId): Row {
  return {
    lead_id: l.id,
    estimated_value: l.estimatedValue ?? null,
    commission_percent: l.commissionPercent,
    payment_status: l.paymentStatus,
    paid_amount: l.paidAmount,
    settlement_month: l.settlementMonth ?? null,
    client_settled: l.clientSettled,
    updated_at: l.updatedAt,
    updated_by: actorId,
  }
}

// ---------------------------------------------------------------------------
// Ledger Entries, Fixed Retainers, Settlements
// ---------------------------------------------------------------------------

export function ledgerFromRow(r: Row): LedgerEntry {
  const base = {
    id: asString(r.id),
    title: asString(r.title),
    amount: asNumber(r.amount, 0),
    date: asString(r.date),
    settlementId: asNullString(r.settlement_id),
    note: asString(r.note),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }

  if (r.entry_type === 'revenue') {
    return {
      ...base,
      entryType: 'revenue',
      kind: asString(r.kind, 'commission') as RevenueEntry['kind'],
      paymentStage: asString(r.payment_stage, 'settled') as RevenueEntry['paymentStage'],
      leadId: asNullString(r.lead_id),
      orderValue: asNullNumber(r.order_value),
      commissionPercent: asNullNumber(r.commission_percent),
    }
  }

  return {
    ...base,
    entryType: 'expense',
    category: asString(r.category, 'other') as ExpenseEntry['category'],
    paidBy: asString(r.paid_by, 'team_fund') as ExpenseEntry['paidBy'],
  }
}

export function ledgerToRow(e: LedgerEntry): Row {
  const base: Row = {
    id: e.id,
    entry_type: e.entryType,
    title: e.title,
    amount: e.amount,
    date: e.date,
    settlement_id: e.settlementId ?? null,
    note: e.note,
    created_at: e.createdAt,
    updated_at: e.updatedAt,
    created_by: e.createdBy,
    deleted_at: e.deletedAt ?? null,
    activity_log: e.activityLog,
  }
  if (e.entryType === 'revenue') {
    return {
      ...base,
      kind: e.kind,
      payment_stage: e.paymentStage,
      lead_id: e.leadId ?? null,
      order_value: e.orderValue ?? null,
      commission_percent: e.commissionPercent ?? null,
    }
  }
  return {
    ...base,
    category: e.category,
    paid_by: e.paidBy,
  }
}

export function retainerFromRow(r: Row): FixedRetainer {
  return {
    id: asString(r.id),
    month: asString(r.month),
    amount: asNumber(r.amount, 0),
    isSettled: asBool(r.is_settled),
    settledAt: asNullString(r.settled_at),
    note: asString(r.note),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function retainerToRow(ret: FixedRetainer): Row {
  return {
    id: ret.id,
    month: ret.month,
    amount: ret.amount,
    is_settled: ret.isSettled,
    settled_at: ret.settledAt ?? null,
    note: ret.note,
    created_at: ret.createdAt,
    updated_at: ret.updatedAt,
    created_by: ret.createdBy,
    deleted_at: ret.deletedAt ?? null,
    activity_log: ret.activityLog,
  }
}

export function settlementFromRow(r: Row): SettlementCycle {
  return {
    id: asString(r.id),
    periodStart: asString(r.period_start),
    periodEnd: asString(r.period_end),
    status: asString(r.status, 'open') as SettlementCycle['status'],
    settledAt: asNullString(r.settled_at),
    note: asString(r.note),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function settlementToRow(s: SettlementCycle): Row {
  return {
    id: s.id,
    period_start: s.periodStart,
    period_end: s.periodEnd,
    status: s.status,
    settled_at: s.settledAt ?? null,
    note: s.note,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
    created_by: s.createdBy,
    deleted_at: s.deletedAt ?? null,
    activity_log: s.activityLog,
  }
}

// ---------------------------------------------------------------------------
// Website Projects & Site Tickets
// ---------------------------------------------------------------------------

export function siteTicketFromRow(r: Row): PostLaunchRevision {
  return {
    id: asString(r.id),
    title: asString(r.title),
    description: asString(r.description),
    assigneeId: asString(r.assignee_id, 'jahangiri') as UserId,
    requestedAt: asString(r.requested_at),
    dueDate: asNullString(r.due_date),
    status: asString(r.status, 'todo') as PostLaunchRevision['status'],
    isOutOfContract: asBool(r.is_out_of_contract),
    extraCost: asNullNumber(r.extra_cost),
    ...(typeof r.stage === 'string' ? { stage: r.stage as PostLaunchRevision['stage'] } : {}),
    ...(typeof r.category === 'string' ? { category: r.category as PostLaunchRevision['category'] } : {}),
    ...(typeof r.priority === 'string' ? { priority: r.priority as PostLaunchRevision['priority'] } : {}),
    ...(typeof r.request_source === 'string'
      ? { requestSource: r.request_source as PostLaunchRevision['requestSource'] }
      : {}),
    ...(typeof r.changed_page_url === 'string' ? { changedPageUrl: r.changed_page_url } : {}),
    ...(typeof r.is_global_change === 'boolean' ? { isGlobalChange: r.is_global_change } : {}),
    ...(r.sent_to_client_at !== undefined ? { sentToClientAt: asNullString(r.sent_to_client_at) } : {}),
    ...(r.completed_at !== undefined ? { completedAt: asNullString(r.completed_at) } : {}),
    ...(typeof r.revision_count === 'number' ? { revisionCount: r.revision_count } : {}),
    ...(Array.isArray(r.revision_history)
      ? { revisionHistory: r.revision_history as SiteRevisionEntry[] }
      : {}),
    ...(typeof r.execution_notes === 'string' ? { executionNotes: r.execution_notes } : {}),
    ...(typeof r.created_by === 'string' ? { createdBy: r.created_by as UserId } : {}),
    ...(typeof r.created_at === 'string' ? { createdAt: r.created_at } : {}),
    deletedAt: asNullString(r.deleted_at),
  }
}

export function siteTicketToRow(projectId: string, t: PostLaunchRevision): Row {
  return {
    id: t.id,
    project_id: projectId,
    title: t.title,
    description: t.description ?? '',
    assignee_id: t.assigneeId,
    requested_at: t.requestedAt,
    due_date: t.dueDate ?? null,
    status: t.status,
    is_out_of_contract: t.isOutOfContract ?? false,
    extra_cost: null, // Zero Toman in پشتیبانی سایت
    stage: t.stage ?? 'requested',
    category: t.category ?? null,
    priority: t.priority ?? null,
    request_source: t.requestSource ?? null,
    changed_page_url: t.changedPageUrl ?? null,
    is_global_change: t.isGlobalChange ?? false,
    sent_to_client_at: t.sentToClientAt ?? null,
    completed_at: t.completedAt ?? null,
    revision_count: t.revisionCount ?? 0,
    revision_history: t.revisionHistory ?? [],
    execution_notes: t.executionNotes ?? null,
    created_by: t.createdBy ?? 'beik',
    created_at: t.createdAt ?? nowISO(),
    updated_at: nowISO(),
    deleted_at: t.deletedAt ?? null,
  }
}

export function websiteProjectFromRows(r: Row, tickets: PostLaunchRevision[]): WebsiteProject {
  return {
    id: asString(r.id),
    title: asString(r.title),
    status: (asString(r.status, 'active') as WebsiteProject['status']) || 'active',
    archivedAt: asNullString(r.archived_at),
    launchedAt: asNullString(r.launched_at),
    pages: asArray<WebsitePage>(r.pages),
    deliverables: asArray<ClientDeliverable>(r.deliverables),
    revisions: tickets,
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function websiteProjectToRow(p: WebsiteProject): Row {
  return {
    id: p.id,
    title: p.title,
    status: p.status,
    archived_at: p.archivedAt ?? null,
    launched_at: p.launchedAt ?? null,
    pages: p.pages,
    deliverables: p.deliverables,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
    created_by: p.createdBy,
    deleted_at: p.deletedAt ?? null,
    activity_log: p.activityLog,
  }
}

// ---------------------------------------------------------------------------
// Wednesday Meetings, Phase Zero, Wiki
// ---------------------------------------------------------------------------

export function meetingFromRow(r: Row): WednesdayMeeting {
  return {
    id: asString(r.id),
    date: asString(r.date),
    isHeld: asBool(r.is_held),
    attendeeIds: asArray<UserId>(r.attendee_ids),
    notes: asString(r.notes),
    approvedCompanies: asArray<MeetingCompany>(r.approved_companies),
    rejectedCompanies: asArray<RejectedMeetingCompany>(r.rejected_companies),
    createdTaskIds: asArray<string>(r.created_task_ids),
    ...(typeof r.scheduled_date === 'string' ? { scheduledDate: r.scheduled_date } : {}),
    ...(typeof r.scheduled_time === 'string' ? { scheduledTime: r.scheduled_time } : {}),
    ...(typeof r.location === 'string' ? { location: r.location } : {}),
    ...(asRecord<Record<string, boolean>>(r.agenda_checks)
      ? { agendaChecks: asRecord<Record<string, boolean>>(r.agenda_checks) }
      : {}),
    ...(Array.isArray(r.custom_agenda_items)
      ? { customAgendaItems: r.custom_agenda_items as CustomAgendaItem[] }
      : {}),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function meetingToRow(m: WednesdayMeeting): Row {
  return {
    id: m.id,
    date: m.date,
    is_held: m.isHeld,
    attendee_ids: m.attendeeIds,
    notes: m.notes,
    approved_companies: m.approvedCompanies,
    rejected_companies: m.rejectedCompanies,
    created_task_ids: m.createdTaskIds,
    scheduled_date: m.scheduledDate ?? null,
    scheduled_time: m.scheduledTime ?? null,
    location: m.location ?? null,
    agenda_checks: m.agendaChecks ?? null,
    custom_agenda_items: m.customAgendaItems ?? null,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
    created_by: m.createdBy,
    deleted_at: m.deletedAt ?? null,
    activity_log: m.activityLog,
  }
}

export function phaseZeroFromRow(r: Row): PhaseZeroItem {
  return {
    id: asString(r.id),
    title: asString(r.title),
    group: asString(r.group, 'workshop') as PhaseZeroItem['group'],
    order: asNumber(r.order, 0),
    assigneeId: asString(r.assignee_id, 'beik') as UserId,
    dueDate: asNullString(r.due_date),
    note: asString(r.note),
    isDone: asBool(r.is_done),
    completedAt: asNullString(r.completed_at),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function phaseZeroToRow(p: PhaseZeroItem): Row {
  return {
    id: p.id,
    title: p.title,
    group: p.group,
    order: p.order,
    assignee_id: p.assigneeId,
    due_date: p.dueDate ?? null,
    note: p.note,
    is_done: p.isDone,
    completed_at: p.completedAt ?? null,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
    created_by: p.createdBy,
    deleted_at: p.deletedAt ?? null,
    activity_log: p.activityLog,
  }
}

export function wikiFromRow(r: Row): WikiArticle {
  return {
    id: asString(r.id),
    category: asString(r.category, 'faq') as WikiArticle['category'],
    title: asString(r.title),
    body: asString(r.body),
    links: asArray<ExternalLink>(r.links),
    isPinned: asBool(r.is_pinned),
    ...(typeof r.visibility === 'string' ? { visibility: r.visibility as WikiVisibility } : {}),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
    createdBy: asString(r.created_by, 'beik') as UserId,
    deletedAt: asNullString(r.deleted_at),
    activityLog: asArray<ActivityLog>(r.activity_log),
  }
}

export function wikiToRow(w: WikiArticle): Row {
  return {
    id: w.id,
    category: w.category,
    title: w.title,
    body: w.body,
    links: w.links,
    is_pinned: w.isPinned,
    visibility: w.visibility ?? 'all',
    created_at: w.createdAt,
    updated_at: w.updatedAt,
    created_by: w.createdBy,
    deleted_at: w.deletedAt ?? null,
    activity_log: w.activityLog,
  }
}

// ---------------------------------------------------------------------------
// Settings (split across `app_settings`, `finance_settings`, `site_settings`)
// ---------------------------------------------------------------------------

export function settingsFromRows(appRow?: Row | null, finRow?: Row | null, siteRow?: Row | null): AppSettings {
  const settings: AppSettings = {
    monthlyReelsMin: asNumber(appRow?.monthly_reels_min, MONTHLY_REELS_MIN),
    monthlyReelsMax: asNumber(appRow?.monthly_reels_max, MONTHLY_REELS_MAX),
  }
  const baseline = asRecord<ChannelGrowthBaseline>(appRow?.channel_growth_baseline)
  if (baseline) settings.channelGrowthBaseline = baseline
  if (Array.isArray(appRow?.channel_growth_snapshots)) {
    settings.channelGrowthSnapshots = appRow.channel_growth_snapshots as ChannelGrowthSnapshot[]
  }
  if (Array.isArray(finRow?.retainer_schedule)) {
    settings.retainerSchedule = finRow.retainer_schedule as RetainerScheduleEntry[]
  }
  const siteHealth = asRecord<SiteHealth>(siteRow?.site_health)
  if (siteHealth && Object.keys(siteHealth).length > 0) {
    settings.siteHealth = siteHealth
  }
  return settings
}
