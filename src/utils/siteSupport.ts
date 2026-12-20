import { SITE_REVISION_ROUND_LABEL, SITE_TICKET_ACTION_LABELS } from '../constants/labels'
import { EMPLOYER_LIAISON, SITE_SUPPORT_OWNER, TEAM_IDS } from '../constants/team'
import type {
  Database,
  ISODate,
  ISODateTime,
  PostLaunchRevision,
  SiteHealth,
  SiteRequestSource,
  SiteRevisionEntry,
  SiteRevisionSource,
  SiteTicketCategory,
  SiteTicketPriority,
  SiteTicketStage,
  UserId,
  WebsiteWorkStatus,
} from '../types'
import { toPersianDigits } from './format'
import { diffDaysISO, isISODate, jalaliMonthKeyOf, parseISO } from './jalali'
import { containsPasswordLikeText, PASSWORD_GUARD_ERROR } from './passwordGuard'
import { normalizeAndValidateUrl } from './url'
import { getWebsiteProject, isItemLive } from './websiteProject'

/**
 * پشتیبانی سایت (Batch 4): the 4-stage support board of the launched site, its tickets and the health bar.
 * Pure: the screens, the dashboard feed, the calendar, the meeting pulse and the backup check all read from here.
 *
 * Storage (DB v6, no new collection): a ticket is an item of the live project's `revisions` list, every Batch 4
 * field optional. Old revisions are read through `normalizeSiteTicket()` and never rewritten by reading; any
 * write stores the normalized ticket (`writeSiteTicket`) and keeps the legacy `status` in step with `stage`.
 * `isOutOfContract` and `extraCost` are carried along untouched and never shown: پشتیبانی سایت holds no figure
 * in Toman.
 */

export const SITE_TICKET_STAGES: readonly SiteTicketStage[] = ['requested', 'in_progress', 'client_review', 'done']
export const SITE_TICKET_CATEGORIES: readonly SiteTicketCategory[] = ['content', 'design', 'bug', 'feature', 'technical']
export const SITE_TICKET_PRIORITIES: readonly SiteTicketPriority[] = ['urgent', 'normal']
export const SITE_REQUEST_SOURCES: readonly SiteRequestSource[] = ['client_request', 'team_proposal']
export const SITE_REVISION_SOURCES: readonly SiteRevisionSource[] = ['client_feedback', 'internal_review']

/** Who may carry out a ticket (its `assigneeId` in stages 1, 2 and 4). */
export const SITE_EXECUTOR_IDS: readonly UserId[] = [SITE_SUPPORT_OWNER, EMPLOYER_LIAISON]

/** A domain or host renewal this close (in days) shows a warning on the health bar. */
export const RENEWAL_WARNING_DAYS = 30

const NOTE_MAX_LENGTH = 2000

function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && parseISO(value) !== null
}

function isDay(value: unknown): value is ISODate {
  return typeof value === 'string' && isISODate(value)
}

function isTeamMember(value: unknown): value is UserId {
  return typeof value === 'string' && TEAM_IDS.includes(value as UserId)
}

// ---------------------------------------------------------------------------
// The normalized ticket
// ---------------------------------------------------------------------------

/** A ticket as every screen reads it: each optional field resolved, legacy values mapped. */
export interface SiteTicket {
  id: string
  title: string
  description: string
  /** The executor (`جهانگیری` or `بیک‌محمدلو`). In stage 3 the ticket waits on `siteTicketStageOwnerId`. */
  assigneeId: UserId
  deletedAt: ISODateTime | null
  stage: SiteTicketStage
  category: SiteTicketCategory
  priority: SiteTicketPriority
  requestSource: SiteRequestSource
  requestedAt: ISODate
  dueDate: ISODate | null
  changedPageUrl: string
  isGlobalChange: boolean
  sentToClientAt: ISODateTime | null
  completedAt: ISODateTime | null
  revisionCount: number
  revisionHistory: SiteRevisionEntry[]
  executionNotes: string
  createdBy: UserId | null
  createdAt: ISODateTime | null
}

const LEGACY_STAGE: Record<WebsiteWorkStatus, SiteTicketStage> = {
  todo: 'requested',
  in_progress: 'in_progress',
  done: 'done',
}

const LEGACY_STATUS: Record<SiteTicketStage, WebsiteWorkStatus> = {
  requested: 'todo',
  in_progress: 'in_progress',
  client_review: 'in_progress',
  done: 'done',
}

export function siteTicketStageOf(raw: Pick<PostLaunchRevision, 'status'> & { stage?: unknown }): SiteTicketStage {
  if (isOneOf(SITE_TICKET_STAGES, raw.stage)) return raw.stage
  return LEGACY_STAGE[raw.status] ?? 'requested'
}

/**
 * Who carries out the ticket. A legacy revision assigned to `داوری` (who no longer sees پشتیبانی سایت), or to
 * anyone outside the executors, reads as `بیک‌محمدلو` while it waits on the employer (stage 3) and as
 * `جهانگیری` otherwise. Only the reading changes; the stored record keeps its value until it is next saved.
 */
export function remapSiteAssignee(assigneeId: unknown, stage: SiteTicketStage): UserId {
  if (isOneOf(SITE_EXECUTOR_IDS, assigneeId)) return assigneeId
  return stage === 'client_review' ? EMPLOYER_LIAISON : SITE_SUPPORT_OWNER
}

export function isSiteRevisionEntry(value: unknown): value is SiteRevisionEntry {
  if (!isRecord(value)) return false
  return (
    typeof value.round === 'number' &&
    Number.isInteger(value.round) &&
    value.round >= 1 &&
    isOneOf(SITE_REVISION_SOURCES, value.source) &&
    typeof value.note === 'string' &&
    value.note.trim() !== '' &&
    (value.deadline === undefined || isDay(value.deadline)) &&
    isTimestamp(value.at) &&
    isTeamMember(value.by)
  )
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/** Lossless reading of a stored revision as a ticket (legacy or Batch 4). */
export function normalizeSiteTicket(raw: PostLaunchRevision): SiteTicket {
  const stage = siteTicketStageOf(raw)
  const history = Array.isArray(raw.revisionHistory) ? raw.revisionHistory.filter(isSiteRevisionEntry) : []
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? raw.title : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    assigneeId: remapSiteAssignee(raw.assigneeId, stage),
    deletedAt: raw.deletedAt ?? null,
    stage,
    category: isOneOf(SITE_TICKET_CATEGORIES, raw.category) ? raw.category : 'content',
    priority: isOneOf(SITE_TICKET_PRIORITIES, raw.priority) ? raw.priority : 'normal',
    // Every legacy revision came from the client: the team's own proposals are a Batch 4 idea.
    requestSource: isOneOf(SITE_REQUEST_SOURCES, raw.requestSource) ? raw.requestSource : 'client_request',
    requestedAt: raw.requestedAt,
    dueDate: isDay(raw.dueDate) ? raw.dueDate : null,
    changedPageUrl: typeof raw.changedPageUrl === 'string' ? raw.changedPageUrl : '',
    isGlobalChange: raw.isGlobalChange === true,
    sentToClientAt: isTimestamp(raw.sentToClientAt) ? raw.sentToClientAt : null,
    completedAt: isTimestamp(raw.completedAt) ? raw.completedAt : null,
    revisionCount: isCount(raw.revisionCount) ? raw.revisionCount : history.length,
    revisionHistory: history,
    executionNotes: typeof raw.executionNotes === 'string' ? raw.executionNotes : '',
    createdBy: isTeamMember(raw.createdBy) ? raw.createdBy : null,
    createdAt: isTimestamp(raw.createdAt) ? raw.createdAt : null,
  }
}

/** The stored form of a ticket: the raw record (legacy cost fields untouched) with every ticket field written. */
export function writeSiteTicket(raw: PostLaunchRevision, ticket: SiteTicket): PostLaunchRevision {
  return {
    ...raw,
    title: ticket.title,
    description: ticket.description,
    assigneeId: ticket.assigneeId,
    deletedAt: ticket.deletedAt,
    requestedAt: ticket.requestedAt,
    dueDate: ticket.dueDate,
    status: LEGACY_STATUS[ticket.stage],
    stage: ticket.stage,
    category: ticket.category,
    priority: ticket.priority,
    requestSource: ticket.requestSource,
    changedPageUrl: ticket.changedPageUrl,
    isGlobalChange: ticket.isGlobalChange,
    sentToClientAt: ticket.sentToClientAt,
    completedAt: ticket.completedAt,
    revisionCount: ticket.revisionCount,
    revisionHistory: ticket.revisionHistory,
    executionNotes: ticket.executionNotes,
    ...(ticket.createdBy ? { createdBy: ticket.createdBy } : {}),
    ...(ticket.createdAt ? { createdAt: ticket.createdAt } : {}),
  }
}

export type SiteTicketPatch = Partial<Omit<SiteTicket, 'id'>>

/** One write of a ticket. The executor is always one of `SITE_EXECUTOR_IDS`, whatever the patch says. */
export function applySiteTicketPatch(raw: PostLaunchRevision, patch: SiteTicketPatch): PostLaunchRevision {
  const next = { ...normalizeSiteTicket(raw), ...patch }
  return writeSiteTicket(raw, { ...next, assigneeId: remapSiteAssignee(next.assigneeId, next.stage) })
}

/**
 * The undo of a change: every key the change wrote goes back to its value before it (a key that did not exist
 * is removed). A key edited again since keeps its newer value: the first write to a legacy record fills every
 * ticket field (`یادداشت اجرا: ''` among them), and undoing it must never wipe a note added after it.
 */
export function undoSiteTicketChange(
  current: PostLaunchRevision,
  before: PostLaunchRevision,
  after: PostLaunchRevision,
): PostLaunchRevision {
  const next: Record<string, unknown> = { ...current }
  const previous = before as unknown as Record<string, unknown>
  const written = after as unknown as Record<string, unknown>
  const latest = current as unknown as Record<string, unknown>
  for (const key of new Set([...Object.keys(previous), ...Object.keys(written)])) {
    if (JSON.stringify(previous[key]) === JSON.stringify(written[key])) continue
    if (JSON.stringify(latest[key]) !== JSON.stringify(written[key])) continue
    if (key in previous) next[key] = previous[key]
    else delete next[key]
  }
  return next as unknown as PostLaunchRevision
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

/** Every ticket of the live project, trashed ones included. */
export function allSiteTickets(data: Pick<Database, 'websiteProjects'>): SiteTicket[] {
  const project = getWebsiteProject(data)
  return project ? project.revisions.map(normalizeSiteTicket) : []
}

export function liveSiteTickets(data: Pick<Database, 'websiteProjects'>): SiteTicket[] {
  return allSiteTickets(data).filter(isItemLive)
}

export function findSiteTicket(data: Pick<Database, 'websiteProjects'>, ticketId: string): SiteTicket | null {
  return allSiteTickets(data).find((ticket) => ticket.id === ticketId) ?? null
}

/** A ticket that is not in the trash. */
export function findLiveSiteTicket(data: Pick<Database, 'websiteProjects'>, ticketId: string): SiteTicket | null {
  const ticket = findSiteTicket(data, ticketId)
  return ticket && isItemLive(ticket) ? ticket : null
}

/** When a done ticket was approved: `completedAt`, or (legacy, never stamped) the day it was requested. */
export function siteTicketCompletedOn(ticket: SiteTicket): ISODate | ISODateTime | null {
  if (ticket.stage !== 'done') return null
  return ticket.completedAt ?? (isDay(ticket.requestedAt) ? ticket.requestedAt : null)
}

/**
 * `آرشیو سایت`: a done ticket approved in an earlier Jalali month than `today` (local days, so a ticket approved
 * on the last evening of اسفند is archived on the first of فروردین, never earlier or later).
 */
export function isSiteTicketArchived(ticket: SiteTicket, today: ISODate): boolean {
  const completedOn = siteTicketCompletedOn(ticket)
  if (!completedOn) return false
  const month = jalaliMonthKeyOf(completedOn)
  const current = jalaliMonthKeyOf(today)
  return month !== null && current !== null && month < current
}

/** Tickets on the board: everything live but the archived months. */
export function boardSiteTickets(tickets: readonly SiteTicket[], today: ISODate): SiteTicket[] {
  return tickets.filter((ticket) => isItemLive(ticket) && !isSiteTicketArchived(ticket, today))
}

export function archivedSiteTickets(tickets: readonly SiteTicket[], today: ISODate): SiteTicket[] {
  return tickets
    .filter((ticket) => isItemLive(ticket) && isSiteTicketArchived(ticket, today))
    .sort((a, b) => (siteTicketCompletedOn(b) ?? '').localeCompare(siteTicketCompletedOn(a) ?? ''))
}

export function trashedSiteTickets(tickets: readonly SiteTicket[]): SiteTicket[] {
  return tickets
    .filter((ticket) => !isItemLive(ticket))
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
}

/** Archived months, newest first, as `JalaliMonthKey`s. */
export function archiveMonthKeys(tickets: readonly SiteTicket[]): string[] {
  const keys = new Set<string>()
  for (const ticket of tickets) {
    const key = jalaliMonthKeyOf(siteTicketCompletedOn(ticket))
    if (key) keys.add(key)
  }
  return [...keys].sort((a, b) => b.localeCompare(a))
}

/** Whose turn it is: the employer liaison while the ticket waits on the employer (stage 3), else the executor. */
export function siteTicketStageOwnerId(ticket: Pick<SiteTicket, 'stage' | 'assigneeId'>): UserId {
  return ticket.stage === 'client_review' ? EMPLOYER_LIAISON : ticket.assigneeId
}

/** The pill of a ticket waiting in stage 3: sent to the employer yet or not. Never red: nothing is late here. */
export function siteReviewPill(sentToClientAt: string | null): { label: string; tone: 'sky' | 'amber' } {
  return sentToClientAt
    ? { label: SITE_TICKET_ACTION_LABELS.sentToClient, tone: 'sky' }
    : { label: SITE_TICKET_ACTION_LABELS.awaitingFirstReview, tone: 'amber' }
}

/** Stages 1 and 2 are the team's work, so only they can run late. Stage 3 waits on the employer, 4 is done. */
export function isSiteTicketActionable(ticket: Pick<SiteTicket, 'stage'>): boolean {
  return ticket.stage === 'requested' || ticket.stage === 'in_progress'
}

/** Overdue once its due day has fully passed, and only in stages 1 and 2. Never in stage 3 or 4. */
export function isSiteTicketOverdue(ticket: Pick<SiteTicket, 'stage' | 'dueDate'>, today: ISODate): boolean {
  return isSiteTicketActionable(ticket) && ticket.dueDate !== null && ticket.dueDate < today
}

/**
 * Column order: `فوری` first (in every column, it matters most in stage 1), then by due day (undated last), then
 * the oldest request. Stage 4 shows the latest approval first.
 */
export function compareSiteTickets(a: SiteTicket, b: SiteTicket): number {
  if (a.stage === 'done' && b.stage === 'done') {
    return (siteTicketCompletedOn(b) ?? '').localeCompare(siteTicketCompletedOn(a) ?? '')
  }
  return (
    Number(b.priority === 'urgent') - Number(a.priority === 'urgent') ||
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
    a.requestedAt.localeCompare(b.requestedAt) ||
    a.title.localeCompare(b.title, 'fa')
  )
}

export function ticketsInStage(tickets: readonly SiteTicket[], stage: SiteTicketStage): SiteTicket[] {
  return tickets.filter((ticket) => ticket.stage === stage).sort(compareSiteTickets)
}

/** The figures of پشتیبانی سایت in the Wednesday session and its minutes. No figure in Toman. */
export interface SiteSupportSummary {
  requested: number
  inProgress: number
  /** Stage 3, whether sent to the employer yet or not. */
  awaitingClient: number
  sentToClient: number
  doneThisMonth: number
  /** Stages 1–2 whose due day has passed. */
  overdue: number
  /** `فوری` tickets still in stages 1–2. */
  urgent: number
}

export function summarizeSiteSupport(tickets: readonly SiteTicket[], today: ISODate): SiteSupportSummary {
  const live = tickets.filter(isItemLive)
  const month = jalaliMonthKeyOf(today)
  const inStage = (stage: SiteTicketStage) => live.filter((ticket) => ticket.stage === stage)
  return {
    requested: inStage('requested').length,
    inProgress: inStage('in_progress').length,
    awaitingClient: inStage('client_review').length,
    sentToClient: inStage('client_review').filter((ticket) => ticket.sentToClientAt).length,
    doneThisMonth: live.filter((ticket) => month !== null && jalaliMonthKeyOf(siteTicketCompletedOn(ticket)) === month)
      .length,
    overdue: live.filter((ticket) => isSiteTicketOverdue(ticket, today)).length,
    urgent: live.filter((ticket) => isSiteTicketActionable(ticket) && ticket.priority === 'urgent').length,
  }
}

/** `بازنگری ۲`: the round badge, or `null` before the first revision. */
export function siteRevisionBadge(ticket: Pick<SiteTicket, 'revisionCount'>): string | null {
  return ticket.revisionCount > 0 ? toPersianDigits(`${SITE_REVISION_ROUND_LABEL} ${ticket.revisionCount}`) : null
}

// ---------------------------------------------------------------------------
// Stage moves (each one write; the hooks add the permission checks and the undo)
// ---------------------------------------------------------------------------

/** `شروع انجام`: stage 1 → 2. */
export function startSiteTicketPatch(): SiteTicketPatch {
  return { stage: 'in_progress' }
}

export interface DeliveryGateInput {
  url: string
  isGlobalChange: boolean
}

export type DeliveryGateCheck =
  | { ok: true; changedPageUrl: string; isGlobalChange: boolean }
  | { ok: false; error: string }

export const DELIVERY_GATE_REQUIRED_ERROR =
  'لینک صفحه تغییریافته را وارد کنید، یا اگر تغییر سراسری یا فنی است گزینه آن را بزنید.'

/**
 * The delivery gate of stage 2 → 3: a safe http(s) link of the changed page, or `تغییر سراسری یا فنی`. Every
 * other scheme (`javascript:`, `data:`, ...) and a link carrying a login are refused.
 */
export function checkDeliveryGate({ url, isGlobalChange }: DeliveryGateInput): DeliveryGateCheck {
  const check = normalizeAndValidateUrl(url)
  if (!check.ok) return { ok: false, error: check.error }
  if (check.url && containsPasswordLikeText(url)) return { ok: false, error: PASSWORD_GUARD_ERROR }
  if (!check.url && !isGlobalChange) return { ok: false, error: DELIVERY_GATE_REQUIRED_ERROR }
  return { ok: true, changedPageUrl: check.url ?? '', isGlobalChange }
}

/** `انجام شد ← ارسال برای تایید`: stage 2 → 3, through the delivery gate. Not yet sent to the employer. */
export function deliverSiteTicketPatch(gate: { changedPageUrl: string; isGlobalChange: boolean }): SiteTicketPatch {
  return {
    stage: 'client_review',
    changedPageUrl: gate.changedPageUrl,
    isGlobalChange: gate.isGlobalChange,
    sentToClientAt: null,
  }
}

/** `ارسال‌شده به کارفرما` on or off (stage 3). */
export function toggleSentToClientPatch(ticket: Pick<SiteTicket, 'sentToClientAt'>, now: ISODateTime): SiteTicketPatch {
  return { sentToClientAt: ticket.sentToClientAt ? null : now }
}

/** `تایید کارفرما ← انجام شد`: stage 3 → 4, stamped with the approval moment (its month decides the archive). */
export function approveSiteTicketPatch(now: ISODateTime): SiteTicketPatch {
  return { stage: 'done', completedAt: now }
}

/** Reopening a done ticket (the project manager): back to stage 2, no longer stamped as done. */
export function reopenSiteTicketPatch(): SiteTicketPatch {
  return { stage: 'in_progress', completedAt: null, sentToClientAt: null }
}

export interface RevisionInput {
  source: SiteRevisionSource | null
  note: string
  deadline: ISODate | null
}

export type RevisionErrors = Partial<Record<'source' | 'note' | 'deadline', string>>

export function checkRevisionInput(input: RevisionInput): RevisionErrors {
  const errors: RevisionErrors = {}
  const note = input.note.trim()
  if (!input.source) errors.source = 'منبع بازنگری را انتخاب کنید.'
  if (!note) errors.note = 'توضیح بازنگری را بنویسید.'
  else if (note.length > NOTE_MAX_LENGTH) errors.note = 'توضیح بازنگری خیلی طولانی است.'
  else if (containsPasswordLikeText(note)) errors.note = PASSWORD_GUARD_ERROR
  if (input.deadline !== null && !isDay(input.deadline)) errors.deadline = 'تاریخ معتبر نیست.'
  return errors
}

/**
 * `نیاز به بازنگری`: back to stage 2 with the next round (`بازنگری N`) appended to the history, the flag
 * `ارسال‌شده به کارفرما` cleared and the round's own deadline (none when not given: a new round starts a new
 * clock). `null` when the input is not valid.
 */
export function revisionSiteTicketPatch(
  ticket: Pick<SiteTicket, 'revisionCount' | 'revisionHistory'>,
  input: RevisionInput,
  actorId: UserId,
  now: ISODateTime,
): SiteTicketPatch | null {
  if (Object.keys(checkRevisionInput(input)).length > 0 || !input.source) return null
  const round = Math.max(ticket.revisionCount, ticket.revisionHistory.length) + 1
  const entry: SiteRevisionEntry = {
    round,
    source: input.source,
    note: input.note.trim(),
    ...(input.deadline ? { deadline: input.deadline } : {}),
    at: now,
    by: actorId,
  }
  return {
    stage: 'in_progress',
    revisionCount: round,
    revisionHistory: [...ticket.revisionHistory, entry],
    sentToClientAt: null,
    completedAt: null,
    dueDate: input.deadline ?? null,
  }
}

// ---------------------------------------------------------------------------
// Create and edit
// ---------------------------------------------------------------------------

/** The editable fields of a ticket (form and drawer). */
export interface SiteTicketDraft {
  title: string
  description: string
  category: SiteTicketCategory
  priority: SiteTicketPriority
  requestSource: SiteRequestSource
  assigneeId: UserId
  dueDate: ISODate | null
  executionNotes: string
}

export type SiteTicketDraftErrors = Partial<Record<'title' | 'description' | 'executionNotes' | 'dueDate', string>>

export function emptySiteTicketDraft(requestSource: SiteRequestSource): SiteTicketDraft {
  return {
    title: '',
    description: '',
    category: 'content',
    priority: 'normal',
    requestSource,
    assigneeId: SITE_SUPPORT_OWNER,
    dueDate: null,
    executionNotes: '',
  }
}

export function draftFromSiteTicket(ticket: SiteTicket): SiteTicketDraft {
  return {
    title: ticket.title,
    description: ticket.description,
    category: ticket.category,
    priority: ticket.priority,
    requestSource: ticket.requestSource,
    assigneeId: ticket.assigneeId,
    dueDate: ticket.dueDate,
    executionNotes: ticket.executionNotes,
  }
}

export function validateSiteTicketDraft(draft: SiteTicketDraft): SiteTicketDraftErrors {
  const errors: SiteTicketDraftErrors = {}
  const title = draft.title.trim()
  if (!title) errors.title = 'عنوان درخواست را وارد کنید.'
  else if (containsPasswordLikeText(title)) errors.title = PASSWORD_GUARD_ERROR
  if (draft.description.length > NOTE_MAX_LENGTH) errors.description = 'شرح درخواست خیلی طولانی است.'
  else if (containsPasswordLikeText(draft.description)) errors.description = PASSWORD_GUARD_ERROR
  if (draft.executionNotes.length > NOTE_MAX_LENGTH) errors.executionNotes = 'یادداشت اجرا خیلی طولانی است.'
  else if (containsPasswordLikeText(draft.executionNotes)) errors.executionNotes = PASSWORD_GUARD_ERROR
  if (draft.dueDate !== null && !isDay(draft.dueDate)) errors.dueDate = 'تاریخ معتبر نیست.'
  return errors
}

export function hasDraftErrors(errors: SiteTicketDraftErrors): boolean {
  return Object.values(errors).some(Boolean)
}

/** The fields of a draft that differ from the ticket, as a patch (trimmed texts). Empty when nothing changed. */
export function siteTicketDraftPatch(ticket: SiteTicket, draft: SiteTicketDraft): SiteTicketPatch {
  const next: SiteTicketDraft = {
    ...draft,
    title: draft.title.trim(),
    description: draft.description.trim(),
    executionNotes: draft.executionNotes.trim(),
  }
  const patch: SiteTicketPatch = {}
  const current = draftFromSiteTicket(ticket)
  for (const key of Object.keys(next) as (keyof SiteTicketDraft)[]) {
    if (next[key] !== current[key]) (patch as Record<string, unknown>)[key] = next[key]
  }
  return patch
}

/** A new ticket in stage 1, from a validated draft. */
export function buildNewSiteTicket(
  draft: SiteTicketDraft,
  { id, actorId, today, now }: { id: string; actorId: UserId; today: ISODate; now: ISODateTime },
): PostLaunchRevision {
  const ticket: SiteTicket = {
    id,
    title: draft.title.trim(),
    description: draft.description.trim(),
    assigneeId: remapSiteAssignee(draft.assigneeId, 'requested'),
    deletedAt: null,
    stage: 'requested',
    category: draft.category,
    priority: draft.priority,
    requestSource: draft.requestSource,
    requestedAt: today,
    dueDate: draft.dueDate,
    changedPageUrl: '',
    isGlobalChange: false,
    sentToClientAt: null,
    completedAt: null,
    revisionCount: 0,
    revisionHistory: [],
    executionNotes: draft.executionNotes.trim(),
    createdBy: actorId,
    createdAt: now,
  }
  return writeSiteTicket(
    { id, title: '', assigneeId: ticket.assigneeId, description: '', requestedAt: today, dueDate: null, status: 'todo', isOutOfContract: false, extraCost: null },
    ticket,
  )
}

// ---------------------------------------------------------------------------
// Health bar
// ---------------------------------------------------------------------------

export type RenewalTone = 'ok' | 'warning' | 'overdue' | 'unset'

export interface RenewalCountdown {
  tone: RenewalTone
  /** Whole local days from today; negative once passed. `null` when no date is set. */
  days: number | null
  label: string
}

/** Days to a renewal, counted on local calendar days (`diffDaysISO`: daylight saving never shifts it). */
export function renewalCountdown(date: ISODate | null | undefined, today: ISODate): RenewalCountdown {
  if (!date || !isDay(date)) return { tone: 'unset', days: null, label: 'ثبت نشده' }
  const days = diffDaysISO(today, date)
  if (days < 0) return { tone: 'overdue', days, label: toPersianDigits(`${-days} روز گذشته`) }
  if (days === 0) return { tone: 'warning', days, label: 'امروز' }
  return {
    tone: days <= RENEWAL_WARNING_DAYS ? 'warning' : 'ok',
    days,
    label: toPersianDigits(`${days} روز مانده`),
  }
}

/** Days since the latest backup, or `null` when none was recorded. */
export function daysSinceBackup(health: SiteHealth | undefined, today: ISODate): number | null {
  const last = health?.lastBackupDate
  return last && isDay(last) ? diffDaysISO(last, today) : null
}

export interface SiteHealthDraft {
  siteUrl: string
  domainRenewalDate: ISODate | null
  hostRenewalDate: ISODate | null
  lastBackupDate: ISODate | null
}

export type SiteHealthErrors = Partial<Record<keyof SiteHealthDraft, string>>

export type SiteHealthCheck = { ok: true; health: Omit<SiteHealth, 'updatedAt' | 'updatedBy'> } | { ok: false; errors: SiteHealthErrors }

export function checkSiteHealthDraft(draft: SiteHealthDraft): SiteHealthCheck {
  const errors: SiteHealthErrors = {}
  const url = normalizeAndValidateUrl(draft.siteUrl)
  if (!url.ok) errors.siteUrl = url.error
  else if (containsPasswordLikeText(draft.siteUrl)) errors.siteUrl = PASSWORD_GUARD_ERROR
  for (const key of ['domainRenewalDate', 'hostRenewalDate', 'lastBackupDate'] as const) {
    const value = draft[key]
    if (value !== null && !isDay(value)) errors[key] = 'تاریخ معتبر نیست.'
  }
  if (Object.keys(errors).length > 0 || !url.ok) return { ok: false, errors }
  return {
    ok: true,
    health: {
      ...(url.url ? { siteUrl: url.url } : {}),
      ...(draft.domainRenewalDate ? { domainRenewalDate: draft.domainRenewalDate } : {}),
      ...(draft.hostRenewalDate ? { hostRenewalDate: draft.hostRenewalDate } : {}),
      ...(draft.lastBackupDate ? { lastBackupDate: draft.lastBackupDate } : {}),
    },
  }
}

// ---------------------------------------------------------------------------
// Backup check
// ---------------------------------------------------------------------------

function isSafeStoredUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false
  if (value.trim() === '') return true
  const check = normalizeAndValidateUrl(value)
  return check.ok && Boolean(check.url)
}

const OPTIONAL_TICKET_CHECKS: Record<string, (value: unknown) => boolean> = {
  stage: (value) => isOneOf(SITE_TICKET_STAGES, value),
  category: (value) => isOneOf(SITE_TICKET_CATEGORIES, value),
  priority: (value) => isOneOf(SITE_TICKET_PRIORITIES, value),
  requestSource: (value) => isOneOf(SITE_REQUEST_SOURCES, value),
  changedPageUrl: isSafeStoredUrl,
  isGlobalChange: (value) => typeof value === 'boolean',
  sentToClientAt: (value) => value === null || isTimestamp(value),
  completedAt: (value) => value === null || isTimestamp(value),
  revisionCount: isCount,
  revisionHistory: (value) => Array.isArray(value) && value.every(isSiteRevisionEntry),
  executionNotes: (value) => typeof value === 'string',
  createdBy: isTeamMember,
  createdAt: isTimestamp,
}

/** A stored revision's Batch 4 fields: each absent, or a real value. Legacy fields are left as they are. */
export function hasValidSiteTicketFields(revision: Record<string, unknown>): boolean {
  return Object.entries(OPTIONAL_TICKET_CHECKS).every(
    ([key, isValid]) => revision[key] === undefined || isValid(revision[key]),
  )
}

const HEALTH_CHECKS: Record<keyof SiteHealth, (value: unknown) => boolean> = {
  siteUrl: isSafeStoredUrl,
  domainRenewalDate: isDay,
  hostRenewalDate: isDay,
  lastBackupDate: isDay,
  updatedAt: isTimestamp,
  updatedBy: isTeamMember,
}

export function isValidSiteHealth(value: unknown): value is SiteHealth {
  if (!isRecord(value)) return false
  return Object.entries(value).every(([key, field]) => {
    const isValid = HEALTH_CHECKS[key as keyof SiteHealth]
    return isValid !== undefined && (field === undefined || isValid(field))
  })
}

/**
 * Strict restore check of the site support data: every ticket's Batch 4 fields (a `javascript:` link, an unknown
 * stage, category, priority or source, a date that is not a real day, someone outside the team or a broken
 * revision round refuses the file) and `settings.siteHealth`. A v6 backup without them, still holding the legacy
 * pages, deliverables and website cost fields, passes as it is.
 */
export function hasValidSiteSupportData(database: Record<string, unknown>): boolean {
  if (!isRecord(database)) return false
  const settings = database.settings
  if (isRecord(settings) && settings.siteHealth !== undefined && !isValidSiteHealth(settings.siteHealth)) return false
  const projects = Array.isArray(database.websiteProjects) ? database.websiteProjects : []
  return projects.every((project) => {
    if (!isRecord(project) || project.revisions === undefined) return true
    if (!Array.isArray(project.revisions)) return false
    return project.revisions.every((revision) => isRecord(revision) && hasValidSiteTicketFields(revision))
  })
}
