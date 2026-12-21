import type { CollectionName } from '../types'
import { isISODate } from '../utils/jalali'
import { normalizeAndValidateUrl } from '../utils/url'
import { migrateToV4 } from './migrateToV4'
import { migrateToV5 } from './migrateToV5'
import { migrateToV6 } from './migrateToV6'

/**
 * Stored data shape: the version, the migration chain and the shape check. Pure, with no storage access, so
 * the repository (`db.ts`) and JSON backups (`utils/backup.ts`) upgrade old data the same way.
 */

/**
 * Bump on every change to a stored entity's shape or to the seed data.
 * 2 (Sprint 2): Reels workflow fields, ad-hoc shots, weekly Story rotation, analytics views.
 * 3 (Sprint 2.5): Story rotation removed; planned stories are now items of the lightweight content track.
 * 4 (Sprint 3): Contract fields on leads, customers on the shared pipeline, `fixedRetainers`, expense payers.
 * 5 (Sprint 4): Website items get soft delete, descriptions and links; milestones join the pages list;
 *   three-way deliverable status; revisions get a due date and a responsible member.
 * 6 (Sprint 5): Wednesday sessions record triaged companies and link real tasks; Phase 0 regrouped into four
 *   areas with a due date and a note; a shooting day may have no date yet.
 * Batch 2 kept 6 on purpose (it was asked to): content cards gained OPTIONAL `referenceLink`, `publishLinks`
 *   and `publishedAt`, so every v6 record and backup is still valid as it is and nothing needs migrating.
 * Batch 3 kept 6 too, for the same reason: leads gained OPTIONAL `submittedBy`, `lostReason`, `lostNote`,
 *   `lostAt`, `lostFromStage` and `confirmedAt`, the stage id `awaiting_workshop` joined the list, and settings
 *   gained an OPTIONAL `retainerSchedule`. Old stage ids are read through `normalizeSalesStage`, never rewritten.
 */
export const DB_VERSION = 6

export type UnknownRecord = Record<string, unknown>
type Migration = (database: UnknownRecord) => UnknownRecord

/**
 * `MIGRATIONS[n]` upgrades a version `n` database to version `n + 1`.
 * With no complete path to `DB_VERSION`, the old data is backed up and the demo data is reseeded.
 */
const MIGRATIONS: Partial<Record<number, Migration>> = {
  // Drops the Story rotation and, with its records, their activity log. Everything else is kept as is.
  2: (database) => {
    const next = { ...database }
    delete next.storyTurns
    return next
  },
  3: migrateToV4,
  4: migrateToV5,
  5: migrateToV6,
}

/** A record rather than an array, so TypeScript reports any collection that is missing here. */
const COLLECTIONS: Record<CollectionName, true> = {
  tasks: true,
  content: true,
  shootingDays: true,
  analytics: true,
  leads: true,
  ledger: true,
  fixedRetainers: true,
  settlements: true,
  websiteProjects: true,
  meetings: true,
  phaseZero: true,
  wiki: true,
}

export const COLLECTION_NAMES = Object.keys(COLLECTIONS) as CollectionName[]

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Lists inside records that views iterate without a guard. A hand-edited backup missing one of them would
 * crash a page after it replaced the stored data, so the shape check below refuses it first.
 */
const NESTED_LISTS: Partial<Record<CollectionName, readonly string[]>> = {
  content: ['platforms'],
  shootingDays: ['attendeeIds', 'contentIds', 'checklist', 'adHocShots'],
  websiteProjects: ['pages', 'deliverables', 'revisions'],
  meetings: ['attendeeIds', 'approvedCompanies', 'rejectedCompanies', 'createdTaskIds'],
  wiki: ['links'],
}

/** Lists of nested records (no activity log of their own) that still need an id each. */
const NESTED_RECORD_LISTS = new Set(['pages', 'deliverables', 'revisions', 'checklist', 'adHocShots', 'links'])

const isPositiveNumber = (value: unknown): boolean =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

const hasId = (value: unknown): boolean => isRecord(value) && typeof value.id === 'string' && value.id !== ''

/** Every stored record: an object with a non-empty string id and an activity log. */
function isEntity(value: unknown): value is UnknownRecord {
  return hasId(value) && Array.isArray((value as UnknownRecord).activityLog)
}

function hasNestedLists(record: UnknownRecord, lists: readonly string[]): boolean {
  return lists.every((key) => {
    const list = record[key]
    return Array.isArray(list) && (!NESTED_RECORD_LISTS.has(key) || list.every(hasId))
  })
}

/**
 * Optional text that views render as text: absent, or a string. Anything else (a number, `null`, an object)
 * would reach the screen as-is, so the record is refused. A general task's description is the only one so far.
 */
const OPTIONAL_TEXT_FIELDS: Partial<Record<CollectionName, readonly string[]>> = {
  tasks: ['description'],
}

function hasOptionalText(record: UnknownRecord, fields: readonly string[]): boolean {
  return fields.every((key) => record[key] === undefined || typeof record[key] === 'string')
}

/** The three content platforms. Kept here, not imported from the workflow, so the shape check stays standalone. */
export const CONTENT_PLATFORM_IDS: ReadonlySet<string> = new Set(['instagram', 'telegram', 'bale'])

/** Absent, or text that is empty or a safe http(s) link (`normalizeAndValidateUrl`). */
const isSafeOptionalLink = (value: unknown): boolean =>
  value === undefined || (typeof value === 'string' && normalizeAndValidateUrl(value).ok)

/**
 * A content card's platforms and its Batch 2 links. The link fields are optional, so a v6 card without them
 * passes as it is; when present they must be the right type and safe: known platforms only, `http(s)` links
 * only (no `javascript:`, no login inside), and `publishedAt` a real `YYYY-MM-DD` day.
 */
export function hasValidContentFields(record: UnknownRecord): boolean {
  const platforms = record.platforms
  const isKnownPlatform = (platform: unknown) => typeof platform === 'string' && CONTENT_PLATFORM_IDS.has(platform)
  if (!Array.isArray(platforms) || !platforms.every(isKnownPlatform)) return false
  if (!isSafeOptionalLink(record.referenceLink)) return false
  const publishedAt = record.publishedAt
  if (publishedAt !== undefined && !(typeof publishedAt === 'string' && isISODate(publishedAt))) return false
  const metrics = record.postMetrics
  if (metrics !== undefined && metrics !== null) {
    if (!isRecord(metrics)) return false
    const numsOk = (['views', 'likes', 'saves', 'shares'] as const).every(
      (key) => typeof metrics[key] === 'number' && Number.isFinite(metrics[key]) && metrics[key] >= 0,
    )
    const metaOk =
      (metrics.updatedAt === undefined || typeof metrics.updatedAt === 'string') &&
      (metrics.updatedBy === undefined || typeof metrics.updatedBy === 'string')
    if (!numsOk || !metaOk) return false
  }
  const links = record.publishLinks
  if (links === undefined) return true
  return (
    isRecord(links) &&
    Object.entries(links).every(
      ([platform, link]) => CONTENT_PLATFORM_IDS.has(platform) && typeof link === 'string' && isSafeOptionalLink(link),
    )
  )
}

/**
 * Batch 5C optional fields on `WednesdayMeeting`, by type only so stored data is never dropped. Strict value
 * checks live in `utils/backup.ts`.
 */
export function hasValidMeetingFieldTypes(record: UnknownRecord): boolean {
  const textsOk = (['scheduledDate', 'scheduledTime', 'location'] as const).every(
    (key) => record[key] === undefined || record[key] === null || typeof record[key] === 'string',
  )
  const checks = record.agendaChecks
  const checksOk =
    checks === undefined ||
    checks === null ||
    (isRecord(checks) && Object.values(checks).every((value) => typeof value === 'boolean'))
  const custom = record.customAgendaItems
  const customOk =
    custom === undefined ||
    custom === null ||
    (Array.isArray(custom) &&
      custom.every(
        (item) =>
          isRecord(item) &&
          typeof item.id === 'string' &&
          item.id !== '' &&
          typeof item.text === 'string' &&
          typeof item.done === 'boolean',
      ))
  return textsOk && checksOk && customOk
}

/**
 * Batch 3's optional lead fields (`submittedBy`, the archive's `lostReason` / `lostNote` / `lostAt` /
 * `lostFromStage`, the order's `confirmedAt`), by type only: absent, empty or text. Every v6 lead passes as it
 * is. The values themselves (a known reason, a real day, a team member) are checked strictly when a backup is
 * restored (`utils/backup.ts`); here a stricter check would only throw away stored work.
 */
export const LEAD_BATCH3_FIELDS = ['submittedBy', 'lostReason', 'lostNote', 'lostAt', 'lostFromStage', 'confirmedAt'] as const

/**
 * Batch 5A's optional sales relay fields, by type only so stored data is never dropped. Strict values
 * (`contactOwnerId` in `'beik' | 'davari'`, non-negative integer `reQuoteCount`, booleans) are enforced in
 * `utils/backup.ts` before any restore.
 */
export const LEAD_BATCH5_TEXT_FIELDS = [
  'contactOwnerId',
  'workshopSummary',
  'quoteNote',
  'missingInfoNote',
  'reQuoteReason',
] as const

export function hasValidLeadFieldTypes(record: UnknownRecord): boolean {
  const textsOk = [...LEAD_BATCH3_FIELDS, ...LEAD_BATCH5_TEXT_FIELDS].every(
    (key) => record[key] === undefined || record[key] === null || typeof record[key] === 'string',
  )
  const reQuoteOk =
    record.reQuoteCount === undefined ||
    record.reQuoteCount === null ||
    (typeof record.reQuoteCount === 'number' && Number.isFinite(record.reQuoteCount))
  const historyOk =
    record.hasWorkshopHistory === undefined ||
    record.hasWorkshopHistory === null ||
    typeof record.hasWorkshopHistory === 'boolean'
  const referralOk =
    record.referralCardSent === undefined ||
    record.referralCardSent === null ||
    typeof record.referralCardSent === 'boolean'
  return textsOk && reQuoteOk && historyOk && referralOk
}

/**
 * Optional fields on `WikiArticle` (Batch 5C), by type only so stored data is never dropped. Strict value checks
 * (valid category, visibility, and safe http/https URLs) run in `utils/backup.ts`.
 */
export function hasValidWikiFieldTypes(record: UnknownRecord): boolean {
  const visOk =
    record.visibility === undefined || record.visibility === null || typeof record.visibility === 'string'
  const createdByOk =
    record.createdBy === undefined || record.createdBy === null || typeof record.createdBy === 'string'
  const linksOk =
    Array.isArray(record.links) &&
    record.links.every(
      (link) =>
        isRecord(link) &&
        typeof link.id === 'string' &&
        typeof link.label === 'string' &&
        typeof link.url === 'string',
    )
  return visOk && createdByOk && linksOk
}

/**
 * The stored data is at `DB_VERSION` and has the shape every view relies on: valid settings, every collection
 * a list of records with an id and an activity log, and the nested lists above. Used for the stored data,
 * other tabs' writes, restored backups and the clean start alike. `settings.retainerSchedule` (Batch 3) is
 * optional: absent or a list (its steps are read through `normalizeRetainerSchedule`, which skips a bad one).
 */
export function isCurrentDatabase(value: UnknownRecord | null): boolean {
  if (value === null || value.version !== DB_VERSION) return false
  const settings = value.settings
  if (!isRecord(settings) || !isPositiveNumber(settings.monthlyReelsMin) || !isPositiveNumber(settings.monthlyReelsMax)) {
    return false
  }
  const schedule = settings.retainerSchedule
  if (schedule !== undefined && schedule !== null && !Array.isArray(schedule)) return false
  return COLLECTION_NAMES.every((name) => {
    const records = value[name]
    if (!Array.isArray(records) || !records.every(isEntity)) return false
    const lists = NESTED_LISTS[name]
    const texts = OPTIONAL_TEXT_FIELDS[name]
    return records.every(
      (record: UnknownRecord) =>
        (!lists || hasNestedLists(record, lists)) &&
        (!texts || hasOptionalText(record, texts)) &&
        (name !== 'content' || hasValidContentFields(record)) &&
        (name !== 'leads' || hasValidLeadFieldTypes(record)) &&
        (name !== 'meetings' || hasValidMeetingFieldTypes(record)) &&
        (name !== 'wiki' || hasValidWikiFieldTypes(record)),
    )
  })
}

/** Runs every step from the stored version up to `DB_VERSION`. `null` when a step is missing. May throw. */
export function migrateDatabase(stored: UnknownRecord): UnknownRecord | null {
  let current = stored
  let version = stored.version
  while (typeof version === 'number' && version < DB_VERSION) {
    const step = MIGRATIONS[version]
    if (!step) return null
    version += 1
    current = { ...step(current), version }
  }
  return current
}
