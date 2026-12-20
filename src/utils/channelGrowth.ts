import { GROWTH_RANGE_LABELS } from '../constants/labels'
import { TEAM_IDS } from '../constants/team'
import type {
  AppSettings,
  ChannelCounts,
  ChannelGrowthBaseline,
  ChannelGrowthSnapshot,
  ContentPlatform,
  ISODate,
  ISODateTime,
  JalaliMonthKey,
  UserId,
} from '../types'
import { formatNumber, formatSignedNumber, parseNumericInput } from './format'
import {
  addJalaliMonths,
  endOfJalaliMonthISO,
  formatJalali,
  isISODate,
  jalaliMonthOf,
  jalaliMonthStartISO,
  parseJalaliMonthKey,
  persianWeekdayIndex,
  WEDNESDAY_INDEX,
} from './jalali'

/**
 * Weekly channel growth (Batch 4): followers on Instagram, members of the Telegram and Bale channels.
 * One source of truth in `settings`: `channelGrowthBaseline` (`تنظیم مبنا`) and `channelGrowthSnapshots` (the
 * Wednesday session readings and the off-cycle ones). Pure: the Wednesday card, the growth trend of
 * `آنالیز ماهانه`, the workbooks, backups and the tests all share it.
 *
 * Deltas:
 * - Every reading is measured against the point IMMEDIATELY before it on the whole timeline: the previous reading,
 *   or the baseline when it is later than that reading (or nothing precedes). A view filtered to a month or a range
 *   keeps these deltas, so the first row of a month is never measured against zero.
 * - `null` (shown `—`) when either value is missing, or when the reference is 0 (an empty baseline): never a bogus
 *   `+2000` from nothing, never `NaN` or `Infinity`.
 */

// ---------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------

/** The three channels, in the order every view and workbook lists them. */
export const GROWTH_PLATFORMS: readonly ContentPlatform[] = ['instagram', 'telegram', 'bale']

/** Upper bound of a stored count: anything above it is a typo. */
export const MAX_CHANNEL_COUNT = 1_000_000_000

/** The dash shown for a missing count or a delta that cannot be measured. */
export const NO_GROWTH_VALUE = '—'

export function isChannelCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_CHANNEL_COUNT
}

export function emptyChannelCounts(): ChannelCounts {
  return { instagram: null, telegram: null, bale: null }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Exactly the three channels, each a whole non-negative number or `null` (not recorded). */
export function isChannelCounts(value: unknown): value is ChannelCounts {
  if (!isPlainRecord(value)) return false
  const keys = Object.keys(value)
  return (
    keys.length === GROWTH_PLATFORMS.length &&
    GROWTH_PLATFORMS.every((platform) => platform in value && (value[platform] === null || isChannelCount(value[platform])))
  )
}

export function hasAnyCount(counts: ChannelCounts): boolean {
  return GROWTH_PLATFORMS.some((platform) => isChannelCount(counts[platform]))
}

export type ChannelCountParse = { ok: true; value: number | null } | { ok: false; error: string }

export const CHANNEL_COUNT_ERROR = 'یک عدد صحیح و مثبت وارد کنید.'

/**
 * What a member typed in a count box: Persian, Arabic or Latin digits, with or without separators. Empty is
 * `null` (not recorded). Never `NaN`: anything else is an error.
 */
export function parseChannelCount(raw: string): ChannelCountParse {
  if (!raw.replace(/[\s\u200B-\u200F\u2066-\u2069]/g, '')) return { ok: true, value: null }
  const value = parseNumericInput(raw)
  if (value === null || !Number.isInteger(value) || value < 0) return { ok: false, error: CHANNEL_COUNT_ERROR }
  if (value > MAX_CHANNEL_COUNT) {
    return { ok: false, error: `عدد حداکثر ${formatNumber(MAX_CHANNEL_COUNT, 0)} است.` }
  }
  return { ok: true, value }
}

export type ChannelCountInputs = Record<ContentPlatform, string>

export function emptyCountInputs(): ChannelCountInputs {
  return { instagram: '', telegram: '', bale: '' }
}

/** A stored count as an input shows it: Persian digits with separators, empty when not recorded. */
export function countInputValue(value: number | null | undefined): string {
  return isChannelCount(value) ? formatNumber(value, 0) : ''
}

export function countsToInputs(counts: ChannelCounts | null | undefined): ChannelCountInputs {
  return {
    instagram: countInputValue(counts?.instagram),
    telegram: countInputValue(counts?.telegram),
    bale: countInputValue(counts?.bale),
  }
}

/** The three boxes at once: the counts, or the error of each box that is wrong. */
export function parseCountInputs(inputs: ChannelCountInputs): {
  counts: ChannelCounts
  errors: Partial<Record<ContentPlatform, string>>
} {
  const counts = emptyChannelCounts()
  const errors: Partial<Record<ContentPlatform, string>> = {}
  for (const platform of GROWTH_PLATFORMS) {
    const parsed = parseChannelCount(inputs[platform])
    if (parsed.ok) counts[platform] = parsed.value
    else errors[platform] = parsed.error
  }
  return { counts, errors }
}

/** The same counts, however they are written (`1200`, `۱۲۰۰`, `۱٬۲۰۰`): a form is unchanged after a save. */
export function sameCountInputs(a: ChannelCountInputs, b: ChannelCountInputs): boolean {
  return GROWTH_PLATFORMS.every((platform) => {
    if (a[platform] === b[platform]) return true
    const left = parseChannelCount(a[platform])
    const right = parseChannelCount(b[platform])
    return left.ok && right.ok && left.value === right.value
  })
}

export function formatChannelCount(value: number | null | undefined): string {
  return isChannelCount(value) ? formatNumber(value, 0) : NO_GROWTH_VALUE
}

// ---------------------------------------------------------------------------
// Validation (restore) and defensive reading
// ---------------------------------------------------------------------------

const BASELINE_KEYS: ReadonlySet<string> = new Set(['date', 'counts', 'note', 'setBy', 'setAt'])
const SNAPSHOT_KEYS: ReadonlySet<string> = new Set([
  'id',
  'date',
  'sessionKey',
  'counts',
  'note',
  'recordedBy',
  'recordedAt',
])

const isTeamId = (value: unknown): value is UserId => TEAM_IDS.some((id) => id === value)
const isDay = (value: unknown): value is ISODate => typeof value === 'string' && isISODate(value)
const isTimestamp = (value: unknown): value is ISODateTime =>
  typeof value === 'string' && value.length >= 10 && Number.isFinite(Date.parse(value))

/** A Wednesday session's canonical key: the meeting day, a real Wednesday. */
export function isSessionKey(value: unknown): value is ISODate {
  return isDay(value) && persianWeekdayIndex(value) === WEDNESDAY_INDEX
}

export function isValidGrowthBaseline(value: unknown): value is ChannelGrowthBaseline {
  return (
    isPlainRecord(value) &&
    Object.keys(value).every((key) => BASELINE_KEYS.has(key)) &&
    isDay(value.date) &&
    isChannelCounts(value.counts) &&
    (value.note === undefined || typeof value.note === 'string') &&
    isTeamId(value.setBy) &&
    isTimestamp(value.setAt)
  )
}

export function isValidGrowthSnapshot(value: unknown): value is ChannelGrowthSnapshot {
  return (
    isPlainRecord(value) &&
    Object.keys(value).every((key) => SNAPSHOT_KEYS.has(key)) &&
    typeof value.id === 'string' &&
    value.id.trim() !== '' &&
    isDay(value.date) &&
    (value.sessionKey === undefined || isSessionKey(value.sessionKey)) &&
    isChannelCounts(value.counts) &&
    typeof value.note === 'string' &&
    isTeamId(value.recordedBy) &&
    isTimestamp(value.recordedAt)
  )
}

/**
 * Strict restore check of the growth settings. Both fields may be absent (every v6 backup). Otherwise: a valid
 * baseline, and a list of valid readings with unique ids, unique days and unique session keys. No unknown key,
 * no `null` in place of an object, no count that is negative, fractional or not a number.
 */
export function hasValidGrowthSettings(settings: Record<string, unknown>): boolean {
  if (!isPlainRecord(settings)) return false
  const baseline = settings.channelGrowthBaseline
  if (baseline !== undefined && !isValidGrowthBaseline(baseline)) return false
  const snapshots = settings.channelGrowthSnapshots
  if (snapshots === undefined) return true
  if (!Array.isArray(snapshots)) return false
  const ids = new Set<string>()
  const days = new Set<string>()
  const sessions = new Set<string>()
  for (const snapshot of snapshots) {
    if (!isValidGrowthSnapshot(snapshot)) return false
    if (ids.has(snapshot.id) || days.has(snapshot.date)) return false
    if (snapshot.sessionKey !== undefined && sessions.has(snapshot.sessionKey)) return false
    ids.add(snapshot.id)
    days.add(snapshot.date)
    if (snapshot.sessionKey !== undefined) sessions.add(snapshot.sessionKey)
  }
  return true
}

type GrowthSettings = Pick<AppSettings, 'channelGrowthBaseline' | 'channelGrowthSnapshots'>

/** The baseline, or `null` when it is absent or damaged. */
export function getGrowthBaseline(settings: GrowthSettings): ChannelGrowthBaseline | null {
  return isValidGrowthBaseline(settings.channelGrowthBaseline) ? settings.channelGrowthBaseline : null
}

function compareSnapshots(a: ChannelGrowthSnapshot, b: ChannelGrowthSnapshot): number {
  return a.date.localeCompare(b.date) || b.recordedAt.localeCompare(a.recordedAt) || a.id.localeCompare(b.id)
}

/**
 * The readings, oldest first. Damaged entries are skipped; should two share a day (a write from an older
 * version), the one recorded last wins, so a day never shows twice.
 */
export function getGrowthSnapshots(settings: GrowthSettings): ChannelGrowthSnapshot[] {
  const list = Array.isArray(settings.channelGrowthSnapshots) ? settings.channelGrowthSnapshots : []
  const days = new Set<string>()
  return list
    .filter(isValidGrowthSnapshot)
    .sort(compareSnapshots)
    .filter((snapshot) => !days.has(snapshot.date) && Boolean(days.add(snapshot.date)))
}

function sortForStorage(list: readonly ChannelGrowthSnapshot[]): ChannelGrowthSnapshot[] {
  return [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)))
}

// ---------------------------------------------------------------------------
// Deltas and the timeline
// ---------------------------------------------------------------------------

export type ChannelDeltas = Record<ContentPlatform, number | null>

/** What a reading is measured against. */
export interface GrowthReference {
  kind: 'baseline' | 'snapshot'
  date: ISODate
  counts: ChannelCounts
}

export interface GrowthRow {
  snapshot: ChannelGrowthSnapshot
  reference: GrowthReference | null
  deltas: ChannelDeltas
}

/** `current - reference`, or `null` when either is missing or the reference is 0 (nothing to grow from). */
export function channelDelta(current: number | null | undefined, reference: number | null | undefined): number | null {
  if (!isChannelCount(current) || !isChannelCount(reference) || reference === 0) return null
  return current - reference
}

export function deltasBetween(counts: ChannelCounts, reference: GrowthReference | null): ChannelDeltas {
  return {
    instagram: channelDelta(counts.instagram, reference?.counts.instagram),
    telegram: channelDelta(counts.telegram, reference?.counts.telegram),
    bale: channelDelta(counts.bale, reference?.counts.bale),
  }
}

/**
 * The point a reading on `date` is measured against: the later of the previous reading (strictly earlier) and
 * the baseline (on or before `date`). On the same day the baseline wins: it is the newer starting point.
 */
export function referenceFor(
  date: ISODate,
  baseline: ChannelGrowthBaseline | null,
  previous: ChannelGrowthSnapshot | null,
): GrowthReference | null {
  const start = baseline && baseline.date <= date ? baseline : null
  if (previous && previous.date < date && (!start || previous.date > start.date)) {
    return { kind: 'snapshot', date: previous.date, counts: previous.counts }
  }
  return start ? { kind: 'baseline', date: start.date, counts: start.counts } : null
}

/** Every reading with its delta, oldest first, over the whole timeline. Filter afterwards, never before. */
export function buildGrowthTimeline(
  baseline: ChannelGrowthBaseline | null,
  snapshots: readonly ChannelGrowthSnapshot[],
): GrowthRow[] {
  const sorted = [...snapshots].sort(compareSnapshots)
  return sorted.map((snapshot, index) => {
    const reference = referenceFor(snapshot.date, baseline, index > 0 ? sorted[index - 1] : null)
    return { snapshot, reference, deltas: deltasBetween(snapshot.counts, reference) }
  })
}

export function buildGrowthTimelineOf(settings: GrowthSettings): GrowthRow[] {
  return buildGrowthTimeline(getGrowthBaseline(settings), getGrowthSnapshots(settings))
}

/** The live deltas of a reading being typed for `date` (it replaces whatever is recorded on that day). */
export function previewGrowthDeltas(
  baseline: ChannelGrowthBaseline | null,
  snapshots: readonly ChannelGrowthSnapshot[],
  date: ISODate,
  counts: ChannelCounts,
): { reference: GrowthReference | null; deltas: ChannelDeltas } {
  const previous = [...snapshots].filter((snapshot) => snapshot.date < date).sort(compareSnapshots).at(-1) ?? null
  const reference = referenceFor(date, baseline, previous)
  return { reference, deltas: deltasBetween(counts, reference) }
}

/** What the deltas on screen are measured against, in words. */
export function growthReferenceText(reference: GrowthReference | null): string {
  if (!reference) return 'هنوز مبنا یا آماری پیش از این تاریخ برای مقایسه ثبت نشده است.'
  return reference.kind === 'baseline'
    ? `تغییرها نسبت به مبنای ${formatJalali(reference.date, 'long')}`
    : `تغییرها نسبت به آمار ${formatJalali(reference.date, 'long')}`
}

export type DeltaTone = 'up' | 'down' | 'flat' | 'none'

export function deltaTone(delta: number | null): DeltaTone {
  if (delta === null || !Number.isFinite(delta)) return 'none'
  return delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
}

/** `+۱۲۰`, `−۳۵`, `۰`, or `—`. */
export function formatChannelDelta(delta: number | null): string {
  return delta === null || !Number.isFinite(delta) ? NO_GROWTH_VALUE : formatSignedNumber(delta)
}

// ---------------------------------------------------------------------------
// Ranges
// ---------------------------------------------------------------------------

export type GrowthRangePreset = 'last3' | 'last6' | 'all' | 'custom'

/** Days included, both ends inclusive; `null` leaves that end open. */
export interface GrowthRange {
  from: ISODate | null
  to: ISODate | null
}

export const ALL_GROWTH_RANGE: GrowthRange = { from: null, to: null }

/** `۳ ماه اخیر`: this Jalali month and the two before it; `۶ ماه اخیر` likewise; `کل دوره`: everything. */
export function resolveGrowthPreset(preset: Exclude<GrowthRangePreset, 'custom'>, today: ISODate): GrowthRange {
  const current = jalaliMonthOf(today)
  if (preset === 'all' || !current) return ALL_GROWTH_RANGE
  const months = preset === 'last3' ? 3 : 6
  return { from: jalaliMonthStartISO(addJalaliMonths(current, -(months - 1))), to: null }
}

/** One Jalali month, first to last day. */
export function monthGrowthRange(month: JalaliMonthKey): GrowthRange {
  const parsed = parseJalaliMonthKey(month)
  if (!parsed) return ALL_GROWTH_RANGE
  const from = jalaliMonthStartISO(parsed)
  return { from, to: endOfJalaliMonthISO(from) }
}

/** Real days where given, and `from` on or before `to`. */
export function isValidGrowthRange(range: GrowthRange): boolean {
  if (range.from !== null && !isISODate(range.from)) return false
  if (range.to !== null && !isISODate(range.to)) return false
  return range.from === null || range.to === null || range.from <= range.to
}

export function isInGrowthRange(date: ISODate, range: GrowthRange): boolean {
  return (range.from === null || date >= range.from) && (range.to === null || date <= range.to)
}

/** The rows of a range, deltas untouched: each still measured against the point before it on the whole timeline. */
export function filterGrowthRows(rows: readonly GrowthRow[], range: GrowthRange): GrowthRow[] {
  return rows.filter((row) => isInGrowthRange(row.snapshot.date, range))
}

export function growthRangeLabel(range: GrowthRange): string {
  if (range.from && range.to) return `از ${formatJalali(range.from, 'long')} تا ${formatJalali(range.to, 'long')}`
  if (range.from) return `از ${formatJalali(range.from, 'long')} به بعد`
  if (range.to) return `تا ${formatJalali(range.to, 'long')}`
  return GROWTH_RANGE_LABELS.all
}

export interface ChannelRangeSummary {
  /** The last count recorded in the range. */
  latest: number | null
  latestDate: ISODate | null
  /** `latest` minus the value just before the range (the first row's reference); `null` when unmeasurable. */
  net: number | null
}

/** Per channel: where it stands at the end of the range and how much it grew over it. */
export function summarizeGrowthRange(rows: readonly GrowthRow[]): Record<ContentPlatform, ChannelRangeSummary> {
  const start = rows[0]?.reference ?? null
  const summary = {} as Record<ContentPlatform, ChannelRangeSummary>
  for (const platform of GROWTH_PLATFORMS) {
    const last = [...rows].reverse().find((row) => isChannelCount(row.snapshot.counts[platform]))
    const latest = last ? last.snapshot.counts[platform] : null
    summary[platform] = {
      latest,
      latestDate: last?.snapshot.date ?? null,
      net: channelDelta(latest, start?.counts[platform]),
    }
  }
  return summary
}

// ---------------------------------------------------------------------------
// Writes: upsert, delete, undo, baseline
// ---------------------------------------------------------------------------

export interface GrowthReadingInput {
  /** The reading's day. A session reading is always dated on its session day (`sessionKey`). */
  date: ISODate
  /** The Wednesday session (`YYYY-MM-DD`, the meeting day); absent for an off-cycle reading. */
  sessionKey?: ISODate
  counts: ChannelCounts
  note: string
}

export type GrowthUpsertPlan =
  | { kind: 'create' }
  /** `isCollision`: another reading already holds that day; saving updates it (the screen says so first). */
  | { kind: 'update'; existing: ChannelGrowthSnapshot; isCollision: boolean }

/** What saving a reading would do: the session's own reading is updated; a reading on the same day is merged. */
export function planGrowthUpsert(
  snapshots: readonly ChannelGrowthSnapshot[],
  target: { date: ISODate; sessionKey?: ISODate },
): GrowthUpsertPlan {
  const bySession = target.sessionKey
    ? snapshots.find((snapshot) => snapshot.sessionKey === target.sessionKey)
    : undefined
  if (bySession) return { kind: 'update', existing: bySession, isCollision: false }
  const date = target.sessionKey ?? target.date
  const byDate = snapshots.find((snapshot) => snapshot.date === date)
  return byDate ? { kind: 'update', existing: byDate, isCollision: true } : { kind: 'create' }
}

export interface GrowthUpsertResult {
  snapshots: ChannelGrowthSnapshot[]
  saved: ChannelGrowthSnapshot
  /** The reading as it was, for the undo; `null` when it is new. */
  before: ChannelGrowthSnapshot | null
  isCollision: boolean
}

function validList(stored: readonly unknown[] | undefined): ChannelGrowthSnapshot[] {
  return getGrowthSnapshots({ channelGrowthSnapshots: (stored ?? []) as ChannelGrowthSnapshot[] })
}

/**
 * Saves a reading: a session's reading is upserted by its canonical Wednesday key, any reading by its day. The
 * rest of the stored list is kept exactly as it is.
 */
export function upsertGrowthSnapshot(
  stored: readonly ChannelGrowthSnapshot[] | undefined,
  input: GrowthReadingInput,
  meta: { id: string; actor: UserId; now: ISODateTime },
): GrowthUpsertResult {
  const list = Array.isArray(stored) ? stored : []
  const date = input.sessionKey ?? input.date
  const plan = planGrowthUpsert(validList(list), { date, sessionKey: input.sessionKey })
  const fields = {
    counts: { instagram: input.counts.instagram, telegram: input.counts.telegram, bale: input.counts.bale },
    note: input.note.trim(),
    recordedBy: meta.actor,
    recordedAt: meta.now,
  }
  if (plan.kind === 'create') {
    const saved: ChannelGrowthSnapshot = {
      id: meta.id,
      date,
      ...(input.sessionKey ? { sessionKey: input.sessionKey } : {}),
      ...fields,
    }
    return { snapshots: sortForStorage([...list, saved]), saved, before: null, isCollision: false }
  }
  const before = plan.existing
  const saved: ChannelGrowthSnapshot = {
    ...before,
    ...(input.sessionKey ? { sessionKey: input.sessionKey } : {}),
    ...fields,
  }
  return {
    snapshots: sortForStorage(list.map((snapshot) => (snapshot.id === before.id ? saved : snapshot))),
    saved,
    before,
    isCollision: plan.isCollision,
  }
}

export function removeGrowthSnapshot(
  stored: readonly ChannelGrowthSnapshot[] | undefined,
  id: string,
): { snapshots: ChannelGrowthSnapshot[]; removed: ChannelGrowthSnapshot | null } {
  const list = Array.isArray(stored) ? stored : []
  const removed = list.find((snapshot) => snapshot.id === id) ?? null
  return { snapshots: list.filter((snapshot) => snapshot.id !== id), removed }
}

/**
 * The undo of one change: the entry `id` goes back to `before`, or away when it was new. Every other reading
 * keeps whatever happened since. `null` when another reading now holds `before`'s day or session: nothing is
 * overwritten.
 */
export function restoreGrowthSnapshot(
  stored: readonly ChannelGrowthSnapshot[] | undefined,
  id: string,
  before: ChannelGrowthSnapshot | null,
): ChannelGrowthSnapshot[] | null {
  const rest = (Array.isArray(stored) ? stored : []).filter((snapshot) => snapshot.id !== id)
  if (!before) return rest
  const isTaken = validList(rest).some(
    (snapshot) =>
      snapshot.date === before.date || (before.sessionKey !== undefined && snapshot.sessionKey === before.sessionKey),
  )
  return isTaken ? null : sortForStorage([...rest, before])
}

export function buildGrowthBaseline(
  input: { date: ISODate; counts: ChannelCounts; note: string },
  meta: { actor: UserId; now: ISODateTime },
): ChannelGrowthBaseline {
  const note = input.note.trim()
  return {
    date: input.date,
    counts: { instagram: input.counts.instagram, telegram: input.counts.telegram, bale: input.counts.bale },
    ...(note ? { note } : {}),
    setBy: meta.actor,
    setAt: meta.now,
  }
}

/** The reading of a Wednesday session, if one was logged. */
export function findSessionSnapshot(
  snapshots: readonly ChannelGrowthSnapshot[],
  sessionKey: ISODate,
): ChannelGrowthSnapshot | null {
  return snapshots.find((snapshot) => snapshot.sessionKey === sessionKey) ?? null
}

export function findSnapshotOnDate(
  snapshots: readonly ChannelGrowthSnapshot[],
  date: ISODate,
): ChannelGrowthSnapshot | null {
  return snapshots.find((snapshot) => snapshot.date === date) ?? null
}
