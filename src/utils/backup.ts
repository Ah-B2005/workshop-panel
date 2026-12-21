import { CONTRACT_SUMMARY_BODY, CONTRACT_SUMMARY_TITLE } from '../constants/contractSummary'
import { EDITOR_IDS, TEAM_IDS } from '../constants/team'
import {
  COLLECTION_NAMES,
  DB_VERSION,
  isCurrentDatabase,
  isRecord,
  LEAD_BATCH3_FIELDS,
  LEAD_BATCH5_TEXT_FIELDS,
  migrateDatabase,
} from '../services/schema'
import type { BaseEntity, Database, ISODateTime, UserId } from '../types'
import { isReelsStage, isTextStage } from './contentWorkflow'
import { isActive } from './entities'
import { isRetainerScheduleEntry, normalizeRetainerSchedule } from './financeSelectors'
import { isISODate, isoToJalali } from './jalali'
import { hasValidGrowthSettings } from './channelGrowth'
import { isLeadStage, isLostReason } from './salesWorkflow'
import { buildStandardChecklist } from './shootingDay'
import { hasValidSiteSupportData } from './siteSupport'
import { isSafeHttpUrl, normalizeAndValidateUrl } from './url'

/**
 * JSON backups, restore and the clean start. Pure: nothing here reads or writes storage, so a failed check
 * can never touch the saved data. `AppContext.replaceData()` does the one write.
 */

export const BACKUP_APP_ID = '3dprint-panel'

export interface BackupPayload {
  app: typeof BACKUP_APP_ID
  exportedAt: ISODateTime
  dbVersion: number
  data: Database
}

export function createBackupPayload(database: Database, now: Date = new Date()): BackupPayload {
  return { app: BACKUP_APP_ID, exportedAt: now.toISOString(), dbVersion: database.version, data: database }
}

export function serializeBackup(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2)
}

/** `3dprint-panel-backup-1405-09-28.json`: the local Jalali day, Latin digits so every OS sorts it. */
export function backupFileName(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const local = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const jalali = isoToJalali(local)
  const day = jalali ? `${jalali.jy}-${pad(jalali.jm)}-${pad(jalali.jd)}` : local
  return `${BACKUP_APP_ID}-backup-${day}.json`
}

// ---------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------

export interface BackupCounts {
  content: number
  leads: number
  tasks: number
  phaseZero: number
  meetings: number
  wiki: number
  expenses: number
}

export type BackupParseResult =
  | { ok: true; database: Database; exportedAt: ISODateTime | null; dbVersion: number; counts: BackupCounts }
  | { ok: false; error: string }

export const BACKUP_ERRORS = {
  corrupt: 'فایل خراب است یا JSON معتبر نیست.',
  shape: 'ساختار این فایل با پشتیبان پنل جور نیست.',
  wrongApp: 'این فایل، پشتیبانِ این پنل نیست.',
  missing: 'بخش‌های اصلی داده (محتوا، سرنخ‌ها، کارها و ...) در این فایل پیدا نشد.',
  newer: 'این پشتیبان با نسخه جدیدتری از پنل ساخته شده و اینجا قابل بازیابی نیست.',
  upgrade: 'این پشتیبان به نسخه فعلی پنل قابل ارتقا نیست.',
  invalid: 'بعضی مقادیر این پشتیبان معتبر نیست (مبلغ، تاریخ، دلیل بایگانی یا نرخ قرارداد)؛ بازیابی انجام نشد.',
} as const

/** Collections every backup since Sprint 1 carries. Later ones are added by the migrations. */
const CORE_COLLECTIONS = ['content', 'leads', 'tasks', 'shootingDays', 'meetings', 'phaseZero', 'wiki'] as const

const isTeamId = (value: unknown): value is UserId => TEAM_IDS.some((id) => id === value)

type UnknownRecord = Record<string, unknown>

/** A member field that holds something, but not one of the three members (e.g. a renamed id). */
const isUnknownMember = (value: unknown): boolean => value !== null && value !== undefined && !isTeamId(value)

/**
 * Keeps every member reference pointing at one of the three members. A reference to anyone else (e.g. a
 * renamed id in a hand-edited file) falls back to the first member; an editor falls back to none. An empty
 * optional field (`null`, or missing) stays empty: "nobody yet" is a valid answer, not a broken one.
 */
function reconcileMembers(record: UnknownRecord): UnknownRecord {
  const next: UnknownRecord = { ...record }
  // Every record has an author, so this one is always repaired.
  if ('createdBy' in next && !isTeamId(next.createdBy)) next.createdBy = TEAM_IDS[0]
  for (const key of ['assigneeId', 'suggestedBy'] as const) {
    if (isUnknownMember(next[key])) next[key] = TEAM_IDS[0]
  }
  if (next.editorId !== null && next.editorId !== undefined && !EDITOR_IDS.some((id) => id === next.editorId)) {
    next.editorId = null
  }
  if (next.paidBy !== 'team_fund' && isUnknownMember(next.paidBy)) next.paidBy = 'team_fund'
  if (Array.isArray(next.attendeeIds)) next.attendeeIds = next.attendeeIds.filter(isTeamId)
  if (Array.isArray(next.activityLog)) {
    next.activityLog = next.activityLog
      .filter(isRecord)
      .map((log) => (isTeamId(log.actorId) ? log : { ...log, actorId: TEAM_IDS[0] }))
  }
  for (const list of ['pages', 'deliverables', 'revisions'] as const) {
    if (Array.isArray(next[list])) next[list] = (next[list] as unknown[]).filter(isRecord).map(reconcileMembers)
  }
  return next
}

/**
 * A general task's description, as the form saves it: trimmed, and dropped when blank. A value that is not text
 * is left alone here, so the shape check refuses the file instead of guessing.
 */
function reconcileTaskText(record: UnknownRecord): UnknownRecord {
  if (typeof record.description !== 'string') return record
  const { description, ...rest } = record
  const trimmed = description.trim()
  return trimmed ? { ...rest, description: trimmed } : rest
}

/**
 * A content card's Batch 2 fields, as the drawer saves them: links normalised (`https://` added), duplicate
 * platforms dropped, and blank or `null` optional fields removed. A wrong type, an unknown platform or an
 * unsafe link is left as it is, so the shape check refuses the file instead of guessing.
 */
function reconcileMeetingFields(record: UnknownRecord): UnknownRecord {
  const next: UnknownRecord = { ...record }
  for (const key of ['scheduledDate', 'scheduledTime', 'location'] as const) {
    if (isBlankValue(next[key])) delete next[key]
    else if (typeof next[key] === 'string') next[key] = (next[key] as string).trim()
  }
  if (next.agendaChecks === null) delete next.agendaChecks
  if (next.customAgendaItems === null) delete next.customAgendaItems
  return next
}

function reconcileContentFields(record: UnknownRecord): UnknownRecord {
  const next: UnknownRecord = { ...record }
  if (next.postMetrics === null) delete next.postMetrics
  if (Array.isArray(next.platforms)) next.platforms = [...new Set(next.platforms)]
  const isBlank = (value: unknown) => value === null || (typeof value === 'string' && !value.trim())
  const normalizeLink = (value: unknown): unknown => {
    if (typeof value !== 'string') return value
    const check = normalizeAndValidateUrl(value)
    return check.ok ? check.url : value
  }
  for (const key of ['referenceLink', 'publishedAt', 'publishLinks'] as const) {
    if (isBlank(next[key])) delete next[key]
  }
  if (typeof next.publishedAt === 'string') next.publishedAt = next.publishedAt.trim()
  if (next.referenceLink !== undefined) next.referenceLink = normalizeLink(next.referenceLink)
  if (isRecord(next.publishLinks)) {
    const links: UnknownRecord = {}
    for (const [platform, value] of Object.entries(next.publishLinks)) {
      if (!isBlank(value)) links[platform] = normalizeLink(value)
    }
    if (Object.keys(links).length > 0) next.publishLinks = links
    else delete next.publishLinks
  }
  return next
}

// ---------------------------------------------------------------------------
// Batch 3 fields: checked strictly, before anything is reconciled
// ---------------------------------------------------------------------------

const isBlankValue = (value: unknown) => value === null || (typeof value === 'string' && !value.trim())

/** A Toman figure that may be stored: a finite number, never below zero. */
const isStoredAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0

const RETAINER_STEP_KEYS: ReadonlySet<string> = new Set(['effectiveFrom', 'amount', 'note'])

/** `settings.retainerSchedule`: absent, or a non-empty list of valid steps, one per month, with no other keys. */
export function isValidRetainerSchedule(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (!Array.isArray(value) || value.length === 0) return false
  const months = new Set<string>()
  for (const step of value) {
    if (!isRetainerScheduleEntry(step)) return false
    if (Object.keys(step).some((key) => !RETAINER_STEP_KEYS.has(key))) return false
    if (months.has(step.effectiveFrom)) return false
    months.add(step.effectiveFrom)
  }
  return true
}

const DANGEROUS_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype'])

function hasDangerousKey(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  if (Array.isArray(value)) return value.some(hasDangerousKey)
  for (const key of Object.getOwnPropertyNames(value)) {
    if (DANGEROUS_KEYS.has(key)) return true
    if (hasDangerousKey((value as Record<string, unknown>)[key])) return true
  }
  return false
}

/** A lead's Batch 3 fields: blank or absent, or a real value of the right kind. */
export function hasValidLeadBatch3Fields(lead: UnknownRecord): boolean {
  const optional = (key: string, check: (value: unknown) => boolean) =>
    lead[key] === undefined || isBlankValue(lead[key]) || check(lead[key])
  const isDay = (value: unknown) => typeof value === 'string' && isISODate(value.trim())
  const isCommissionPercent = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
  return (
    optional('submittedBy', isTeamId) &&
    optional('lostReason', isLostReason) &&
    (lead.lostNote === undefined || lead.lostNote === null || typeof lead.lostNote === 'string') &&
    optional('lostAt', isDay) &&
    optional('confirmedAt', isDay) &&
    optional('lostFromStage', isLeadStage) &&
    (lead.estimatedValue === undefined || lead.estimatedValue === null || isStoredAmount(lead.estimatedValue)) &&
    (lead.paidAmount === undefined || isStoredAmount(lead.paidAmount)) &&
    (lead.commissionPercent === undefined ||
      lead.commissionPercent === null ||
      isCommissionPercent(lead.commissionPercent))
  )
}

/**
 * Batch 3's fields of a backup, checked before the members are reconciled, so a broken value refuses the file
 * instead of being guessed: an unknown archive reason or stage, a date that is not a real day, a referral from
 * someone outside the team, an expense recorded by someone outside the team, a negative or non-numeric amount
 * (orders, payments, expenses, retainers) and a contract schedule with a bad month key, a bad amount, an
 * unknown key or two steps for one month. A v6 backup without any of these fields passes as it is.
 */
export function hasValidBatch3Fields(database: UnknownRecord): boolean {
  const settings = database.settings
  if (!isRecord(settings) || !isValidRetainerSchedule(settings.retainerSchedule)) return false
  const list = (name: string): UnknownRecord[] => (Array.isArray(database[name]) ? database[name].filter(isRecord) : [])
  return (
    list('leads').every(hasValidLeadBatch3Fields) &&
    // Expenses only: the legacy revenue entries (Sprint 3) are kept as they are and never counted.
    list('ledger').every(
      (entry) =>
        entry.entryType !== 'expense' ||
        (isStoredAmount(entry.amount) && (entry.createdBy === undefined || isTeamId(entry.createdBy))),
    ) &&
    list('fixedRetainers').every((record) => record.amount === undefined || isStoredAmount(record.amount))
  )
}

// ---------------------------------------------------------------------------
// Batch 4 fields: checked strictly, before anything is reconciled
// ---------------------------------------------------------------------------

/**
 * Batch 4's fields of a backup: the content relay and schedule fields (`hasValidContentBatch4Fields`), the channel
 * growth settings (`utils/channelGrowth.ts`) and the site support tickets and health bar (`utils/siteSupport.ts`).
 * A v6 backup without any of them, or still holding the legacy website cost fields, passes as it is.
 */
export function hasValidBatch4Fields(database: UnknownRecord): boolean {
  const settings = database.settings
  if (!isRecord(settings)) return false
  const content = Array.isArray(database.content) ? database.content.filter(isRecord) : []
  return (
    content.every(hasValidContentBatch4Fields) &&
    hasValidGrowthSettings(settings) &&
    hasValidSiteSupportData(database)
  )
}

/**
 * A content card's Batch 4 fields: absent, or a real value. Members are checked strictly (an editor is only
 * `داوری` or `جهانگیری`), days are real local days, flags are booleans. `stageDeadline` and `publishDate` may be
 * empty at any stage: a new idea and a parked `محتوای ذخیره` have neither.
 */
export function hasValidContentBatch4Fields(item: UnknownRecord): boolean {
  const isDay = (value: unknown) => typeof value === 'string' && isISODate(value)
  const optional = (key: string, check: (value: unknown) => boolean) =>
    item[key] === undefined || item[key] === null || check(item[key])
  // Each track's own stages: the light track's `آماده انتشار` is real, a Reels-only stage on it is not.
  const stage = typeof item.stage === 'string' ? item.stage : ''
  const isTrackStage = item.track === 'reels' ? isReelsStage(stage) : item.track === 'text' && isTextStage(stage)
  return (
    isTrackStage &&
    optional('shootAssigneeId', isTeamId) &&
    optional('editorId', (value) => EDITOR_IDS.some((id) => id === value)) &&
    optional('shootDate', isDay) &&
    optional('editDeadline', isDay) &&
    optional('stageDeadline', isDay) &&
    optional('publishDate', isDay) &&
    optional('isReserveContent', (value) => typeof value === 'boolean') &&
    optional('rawFileHandedOffManually', (value) => typeof value === 'boolean')
  )
}

const SALES_CONTACT_OWNER_IDS: ReadonlySet<string> = new Set(['beik', 'davari'])

/**
 * A lead's Batch 5A relay fields: absent, or a strictly valid value. `contactOwnerId` may only be `'beik'` or
 * `'davari'` (never `'jahangiri'`, never an empty or unknown string); `reQuoteCount` must be a non-negative
 * integer; flags must be booleans.
 */
export function hasValidLeadBatch5Fields(lead: UnknownRecord): boolean {
  const isOwner = (value: unknown) => typeof value === 'string' && SALES_CONTACT_OWNER_IDS.has(value)
  const isOptionalText = (value: unknown) => value === undefined || value === null || typeof value === 'string'
  const isOptionalBool = (value: unknown) => value === undefined || value === null || typeof value === 'boolean'
  const isOptionalCount = (value: unknown) =>
    value === undefined ||
    value === null ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 0)

  return (
    (lead.contactOwnerId === undefined || lead.contactOwnerId === null || isOwner(lead.contactOwnerId)) &&
    isOptionalText(lead.workshopSummary) &&
    isOptionalText(lead.quoteNote) &&
    isOptionalText(lead.missingInfoNote) &&
    isOptionalText(lead.reQuoteReason) &&
    isOptionalCount(lead.reQuoteCount) &&
    isOptionalBool(lead.hasWorkshopHistory) &&
    isOptionalBool(lead.referralCardSent)
  )
}

const MEETING_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/

/** Batch 5C: strict validation of optional `postMetrics` on a content card. */
export function hasValidContentPostMetrics(item: UnknownRecord): boolean {
  const metrics = item.postMetrics
  if (metrics === undefined || metrics === null) return true
  if (!isRecord(metrics)) return false
  const countsOk = (['views', 'likes', 'saves', 'shares'] as const).every((key) => {
    const value = metrics[key]
    return typeof value === 'number' && Number.isInteger(value) && value >= 0
  })
  const updatedAtOk =
    metrics.updatedAt === undefined ||
    (typeof metrics.updatedAt === 'string' && !Number.isNaN(Date.parse(metrics.updatedAt)))
  const updatedByOk = metrics.updatedBy === undefined || isTeamId(metrics.updatedBy)
  return countsOk && updatedAtOk && updatedByOk
}

/** Batch 5C: strict validation of optional schedule override and weekly checklist fields on `WednesdayMeeting`. */
export function hasValidMeetingBatch5CFields(meeting: UnknownRecord): boolean {
  const isOptionalDay = (value: unknown) =>
    value === undefined || value === null || (typeof value === 'string' && isISODate(value))
  const isOptionalTime = (value: unknown) =>
    value === undefined || value === null || (typeof value === 'string' && MEETING_TIME_PATTERN.test(value))
  const isOptionalText = (value: unknown) => value === undefined || value === null || typeof value === 'string'
  const checks = meeting.agendaChecks
  const checksOk =
    checks === undefined ||
    checks === null ||
    (isRecord(checks) && Object.values(checks).every((value) => typeof value === 'boolean'))
  const custom = meeting.customAgendaItems
  const customOk =
    custom === undefined ||
    custom === null ||
    (Array.isArray(custom) &&
      custom.every(
        (item) =>
          isRecord(item) &&
          typeof item.id === 'string' &&
          item.id.trim() !== '' &&
          typeof item.text === 'string' &&
          typeof item.done === 'boolean',
      ))
  return (
    isOptionalDay(meeting.scheduledDate) &&
    isOptionalTime(meeting.scheduledTime) &&
    isOptionalText(meeting.location) &&
    checksOk &&
    customOk
  )
}

const WIKI_CATEGORY_IDS: ReadonlySet<string> = new Set([
  'faq',
  'call_script',
  'links',
  'contract',
  'brand_guide',
  'site_docs',
])
const WIKI_VISIBILITY_IDS: ReadonlySet<string> = new Set([
  'all',
  'sales_team',
  'site_social_team',
  'beik_only',
])

/** Batch 5C: strict validation of optional `WikiArticle` fields, category hard-floors & link URLs. */
export function hasValidWikiBatch5CFields(article: UnknownRecord): boolean {
  const categoryOk = typeof article.category === 'string' && WIKI_CATEGORY_IDS.has(article.category)
  const rawVis = article.visibility
  const visOk =
    rawVis === undefined ||
    rawVis === null ||
    (typeof rawVis === 'string' && WIKI_VISIBILITY_IDS.has(rawVis))
  let floorOk = true
  if (categoryOk && typeof rawVis === 'string') {
    if (article.category === 'contract') floorOk = rawVis === 'beik_only'
    else if (article.category === 'call_script') floorOk = rawVis === 'sales_team' || rawVis === 'beik_only'
    else if (article.category === 'site_docs') floorOk = rawVis === 'site_social_team' || rawVis === 'beik_only'
  }
  const linksOk =
    article.links === undefined ||
    (Array.isArray(article.links) &&
      article.links.every((link) => {
        if (!isRecord(link) || typeof link.url !== 'string') return false
        const trimmed = link.url.trim()
        return trimmed === '' || isSafeHttpUrl(trimmed)
      }))
  return categoryOk && visOk && floorOk && linksOk
}

export function hasValidBatch5Fields(database: UnknownRecord): boolean {
  const leads = Array.isArray(database.leads) ? database.leads.filter(isRecord) : []
  const meetings = Array.isArray(database.meetings) ? database.meetings.filter(isRecord) : []
  const content = Array.isArray(database.content) ? database.content.filter(isRecord) : []
  const wiki = Array.isArray(database.wiki) ? database.wiki.filter(isRecord) : []
  return (
    leads.every(hasValidLeadBatch5Fields) &&
    meetings.every(hasValidMeetingBatch5CFields) &&
    content.every(hasValidContentPostMetrics) &&
    wiki.every(hasValidWikiBatch5CFields)
  )
}

/** Blank Batch 3/5 lead fields are dropped and days trimmed, exactly as the app saves them. */
function reconcileLeadFields(record: UnknownRecord): UnknownRecord {
  const next: UnknownRecord = { ...record }
  for (const key of LEAD_BATCH3_FIELDS) {
    if (isBlankValue(next[key])) delete next[key]
    else if (typeof next[key] === 'string' && key !== 'lostNote') next[key] = (next[key] as string).trim()
  }
  for (const key of LEAD_BATCH5_TEXT_FIELDS) {
    if (isBlankValue(next[key])) delete next[key]
  }
  if (next.reQuoteCount === null) delete next.reQuoteCount
  if (next.hasWorkshopHistory === null) delete next.hasWorkshopHistory
  if (next.referralCardSent === null) delete next.referralCardSent
  return next
}

function reconcileSettings(settings: unknown): unknown {
  if (!isRecord(settings)) return settings
  const next: UnknownRecord = { ...settings }
  if (next.retainerSchedule === null) delete next.retainerSchedule
  else if (Array.isArray(next.retainerSchedule)) next.retainerSchedule = normalizeRetainerSchedule(next.retainerSchedule)
  return next
}

function reconcileDatabase(database: UnknownRecord): UnknownRecord {
  const next: UnknownRecord = { ...database, settings: reconcileSettings(database.settings) }
  for (const name of COLLECTION_NAMES) {
    const records = next[name]
    if (!Array.isArray(records)) continue
    const reconciled = records.filter(isRecord).map(reconcileMembers)
    next[name] =
      name === 'tasks'
        ? reconciled.map(reconcileTaskText)
        : name === 'content'
          ? reconciled.map(reconcileContentFields)
          : name === 'leads'
            ? reconciled.map(reconcileLeadFields)
            : name === 'meetings'
              ? reconciled.map(reconcileMeetingFields)
              : reconciled
  }
  return next
}

export function countBackup(database: Database): BackupCounts {
  const live = <T extends BaseEntity>(records: readonly T[]) => records.filter(isActive).length
  return {
    content: live(database.content),
    leads: live(database.leads),
    tasks: live(database.tasks),
    phaseZero: live(database.phaseZero),
    meetings: live(database.meetings),
    wiki: live(database.wiki),
    expenses: database.ledger.filter((entry) => isActive(entry) && entry.entryType === 'expense').length,
  }
}

/** Reads a backup file. Never throws: every problem comes back as a Persian message. */
export function parseBackup(text: string): BackupParseResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: BACKUP_ERRORS.corrupt }
  }
  if (!isRecord(parsed) || hasDangerousKey(parsed)) return { ok: false, error: BACKUP_ERRORS.shape }
  if (parsed.app !== BACKUP_APP_ID) return { ok: false, error: BACKUP_ERRORS.wrongApp }
  if (!isRecord(parsed.data)) return { ok: false, error: BACKUP_ERRORS.shape }

  const data = parsed.data
  const version = typeof data.version === 'number' ? data.version : parsed.dbVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: BACKUP_ERRORS.shape }
  }
  if (version > DB_VERSION || (typeof parsed.dbVersion === 'number' && parsed.dbVersion > DB_VERSION)) {
    return { ok: false, error: BACKUP_ERRORS.newer }
  }
  if (!isRecord(data.settings) || CORE_COLLECTIONS.some((name) => !Array.isArray(data[name]))) {
    return { ok: false, error: BACKUP_ERRORS.missing }
  }

  let upgraded: UnknownRecord | null
  try {
    upgraded = migrateDatabase({ ...data, version })
  } catch {
    upgraded = null
  }
  if (!upgraded) return { ok: false, error: BACKUP_ERRORS.upgrade }
  if (!hasValidBatch3Fields(upgraded) || !hasValidBatch4Fields(upgraded) || !hasValidBatch5Fields(upgraded)) {
    return { ok: false, error: BACKUP_ERRORS.invalid }
  }

  const reconciled = reconcileDatabase(upgraded)
  if (!isCurrentDatabase(reconciled)) return { ok: false, error: BACKUP_ERRORS.upgrade }

  const database = reconciled as unknown as Database
  const exportedAt = typeof parsed.exportedAt === 'string' && !Number.isNaN(Date.parse(parsed.exportedAt))
    ? parsed.exportedAt
    : null
  return { ok: true, database, exportedAt, dbVersion: version, counts: countBackup(database) }
}

// ---------------------------------------------------------------------------
// Clean start
// ---------------------------------------------------------------------------

export const CLEAN_START_NOTE = 'فضای کاری برای شروع پروژه واقعی پاکسازی شد'

/**
 * Batch 4: a restore or a clean start by a member who does not see پشتیبانی سایت (`canAccessSiteSupport`) may
 * replace everything else, never the site: the current site project (its tickets, archive and trash) and the
 * health bar are kept exactly as they are.
 */
export function keepSiteData(next: Database, current: Database): Database {
  const { siteHealth: _replaced, ...settings } = next.settings
  void _replaced
  const { siteHealth } = current.settings
  return {
    ...next,
    websiteProjects: current.websiteProjects,
    settings: { ...settings, ...(siteHealth ? { siteHealth } : {}) },
  }
}

const DEFAULT_WEBSITE_TITLE = 'سایت کارگاه پرینت سه‌بعدی'

/**
 * An empty workspace for the real project. Kept: the contract summary article and the contract settings
 * (the monthly fee is a constant of the code, so it needs nothing stored). Everything else starts empty:
 * one undated shooting day with the standard checklist, and a clean, active website project.
 * No activity is recorded, so the dashboard opens on its empty state; `CLEAN_START_NOTE` is the toast.
 */
export function createCleanDatabase(current: Database, actorId: UserId, now: Date = new Date()): Database {
  const timestamp = now.toISOString()
  const base = (id: string): BaseEntity => ({
    id,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actorId,
    deletedAt: null,
    activityLog: [],
  })
  const currentSite = current.websiteProjects.find(isActive)
  // Only the contract settings carry over; the demo's channel readings and site health bar start empty.
  const { monthlyReelsMin, monthlyReelsMax, retainerSchedule } = current.settings

  return {
    version: DB_VERSION,
    seededAt: timestamp,
    settings: { monthlyReelsMin, monthlyReelsMax, ...(retainerSchedule ? { retainerSchedule } : {}) },
    tasks: [],
    content: [],
    shootingDays: [
      {
        ...base('shooting-day-1'),
        title: '',
        date: null,
        attendeeIds: [...TEAM_IDS],
        contentIds: [],
        checklist: buildStandardChecklist('shooting-day-1-check'),
        adHocShots: [],
        isCompleted: false,
        note: '',
      },
    ],
    analytics: [],
    leads: [],
    ledger: [],
    fixedRetainers: [],
    settlements: [],
    websiteProjects: [
      {
        ...base('website-project'),
        title: currentSite?.title.trim() || DEFAULT_WEBSITE_TITLE,
        status: 'active',
        archivedAt: null,
        launchedAt: null,
        pages: [],
        deliverables: [],
        revisions: [],
      },
    ],
    meetings: [],
    phaseZero: [],
    wiki: [
      {
        ...base('wiki-contract'),
        category: 'contract',
        visibility: 'beik_only',
        title: CONTRACT_SUMMARY_TITLE,
        body: CONTRACT_SUMMARY_BODY,
        links: [],
        isPinned: true,
      },
    ],
  }
}
