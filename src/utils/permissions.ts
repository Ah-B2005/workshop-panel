import {
  EMPLOYER_LIAISON,
  FINANCE_OWNER,
  getUserName,
  isPmMember,
  SITE_SUPPORT_OWNER,
  TEAM,
  TEAM_IDS,
  UPLOAD_OWNER,
} from '../constants/team'
import type {
  ContentItem,
  ExpenseEntry,
  ExpensePayer,
  Lead,
  SalesContactOwnerId,
  SalesStage,
  SalesTab,
  SiteRequestSource,
  SiteTicketStage,
  TaskArea,
  User,
  UserId,
} from '../types'

/**
 * Who may change what. Pure: screens hide or disable their controls with it, and every mutation, undo and
 * trash restore checks it again before it writes. The repository (`services/db.ts`), the seed, backups and
 * the tests never call it, so they can always write.
 *
 * Assigned records: general tasks (the Wednesday action items are general tasks too), Phase 0 items, content
 * cards, sales leads and website items (pages, milestones, client deliverables and revisions: each one has a
 * responsible member). The project manager may change any of them; a member only the ones assigned to them.
 *
 * - Always checked against the STORED record's assignee, never the form being saved. A member may hand their
 *   own item to someone else (it is read-only for them from then on), but can never take over someone else's
 *   item, not even by assigning it to themselves.
 * - An undo is checked again when it runs, with the member signed in at that moment, against the record as it
 *   was before the change it undoes (the record the member was allowed to change). Switching member also
 *   clears every undo toast, so an undo never outlives the member who acted.
 * - Creating is open to everyone, for anyone: a new record has no stored owner to protect. A record created for
 *   someone else says so in its toast (`createdForMessage`).
 *
 * Shared records, open to every signed-in member, so nothing ever deadlocks:
 * - the shooting day: its date, attendees, checklist, extra shots, closing the day, and the `ضبط شد` tick of a
 *   card on it (what was filmed is a fact of the shared day). Choosing the editor and moving the card on to
 *   editing change the card, so they follow the content rule.
 * - monthly analytics,
 * - the Wednesday session record: notes, attendees, held or not. Its company decisions follow the sales rule
 *   below, its action items the task rule.
 * - wiki articles and the website project itself (archiving and un-archiving).
 *
 * Sales and finance (Batch 3) have three levels, decided here and nowhere else:
 * - Full sales access (`hasFullSalesAccess`): the project manager and the ledger keeper see the whole of
 *   فروش و مالی: the pipeline, `بایگانی ناموفق`, the ledger, the range report and the Excel files. Everyone
 *   else gets the non-financial referral desk (`salesTabsFor`): no figure in Toman reaches them anywhere.
 * - Leads (`canMutateLead`): a company waiting in صندوق شرکت‌ها belongs to whoever proposed it; approving or
 *   rejecting it is a sales decision (`canTriageCompany`). Past the inbox, a lead follows the assignee rule,
 *   for full sales access only. A customer introduced from the referral desk is handed over at once.
 * - Money owed by the client is the project manager's alone (`canManageEmployerSettlement`): the retainer's
 *   and each order's `تسویه کارفرما`, `ثبت تسویه` in the arrears, and `تغییر نرخ قرارداد`. Once an order is
 *   settled, its amount, print type, date, stage and deletion are locked for everyone else
 *   (`isSettledOrderLocked`).
 * - Expenses belong to whoever recorded them (`isOwnExpense`); the project manager may change any.
 *
 * Nothing here loosens a rule that is already limited to the project manager, e.g. the PM-only view.
 */

export function canMutateAssignedItem(
  currentUser: User | null | undefined,
  existingAssigneeId: UserId | null | undefined,
): boolean {
  if (!currentUser) return false
  if (isPmMember(currentUser)) return true
  return existingAssigneeId !== null && existingAssigneeId !== undefined && existingAssigneeId === currentUser.id
}

/** Anyone signed in may create an assigned record, for any member. */
export function canCreateAssignedItem(currentUser: User | null | undefined): boolean {
  return Boolean(currentUser)
}

/** Shared records (see above): anyone signed in. */
export function canEditSharedRecord(currentUser: User | null | undefined): boolean {
  return Boolean(currentUser)
}

// ---------------------------------------------------------------------------
// Content relay (Batch 4)
// ---------------------------------------------------------------------------

/**
 * Who a content card's delete belongs to. A stage-1 idea (`۱. ایده و سناریو` / `۱. ایده و متن`) is its
 * creator's: only they or the project manager may send it to the trash. Past stage 1 the assignee rule applies.
 */
export function contentDeleteOwnerId(item: { stage: string; assigneeId: UserId; createdBy?: UserId | null }): UserId {
  if (item.stage === 'idea' && item.createdBy && TEAM_IDS.includes(item.createdBy)) return item.createdBy
  return item.assigneeId
}

export function canDeleteContent(
  user: User | null | undefined,
  item: { stage: string; assigneeId: UserId; createdBy?: UserId | null },
): boolean {
  return canMutateAssignedItem(user, contentDeleteOwnerId(item))
}

/**
 * The production schedule of a card in flight (filmer, editor, shoot day, edit deadline, target day or the
 * reserve choice) and `ارسال به صف انتشار` of a parked `محتوای ذخیره`: the project manager's decisions.
 */
export function canManageContentSchedule(user: User | null | undefined): boolean {
  return !!user && isPmMember(user)
}

// ---------------------------------------------------------------------------
// Sales & finance
// ---------------------------------------------------------------------------

/** The project manager and the ledger keeper: the whole of فروش و مالی, figures included. */
export function hasFullSalesAccess(user: User | null | undefined): boolean {
  if (!user) return false
  return isPmMember(user) || user.id === FINANCE_OWNER
}

/** Batch 4 name of `hasFullSalesAccess`, used by the newer entry points (client package, sales drawer). */
export const canAccessFullSalesFinance = hasFullSalesAccess

/**
 * Batch 4: پشتیبانی سایت exists only for the project manager and the site support owner. For everyone else
 * (the ledger keeper) it is absent everywhere: navigation, route, dashboard, calendar, quick add, every write.
 */
export function canAccessSiteSupport(user: User | null | undefined): boolean {
  if (!user) return false
  return isPmMember(user) || user.id === SITE_SUPPORT_OWNER
}

/**
 * Batch 5A: members who may hold `contactOwnerId` (`مسئول تماس`). Strictly `'beik' | 'davari'`, never `'jahangiri'`.
 */
export const SALES_CONTACT_OWNER_IDS: readonly SalesContactOwnerId[] = ['beik', 'davari']

export function isSalesContactOwnerId(value: unknown): value is SalesContactOwnerId {
  return value === 'beik' || value === 'davari'
}

/** Strict fallback for missing/legacy/invalid `contactOwnerId`: always `'davari'`, never `'jahangiri'`. */
export function resolveContactOwnerId(lead: Pick<Lead, 'contactOwnerId'>): SalesContactOwnerId {
  return isSalesContactOwnerId(lead.contactOwnerId) ? lead.contactOwnerId : 'davari'
}

/** Only the project manager may reassign `contactOwnerId` inside `LeadDrawer`. */
export function canReassignContactOwner(user: User | null | undefined): boolean {
  return isPmMember(user)
}

function normalizedLeadStageKey(stage: Lead['stage']): 'wednesday_review' | SalesStage | 'lost' {
  if (stage === 'catalog_sent' || stage === 'awaiting_3d_file') return 'call_queue'
  return stage
}

/** Strict transition matrix of the Batch 5A 4-stage sales relay. Illegal jumps (`1→4`, `2→4`, etc.) are blocked. */
export const ALLOWED_SALES_TRANSITIONS: Record<
  'wednesday_review' | SalesStage | 'lost',
  readonly (SalesStage | 'lost')[]
> = {
  wednesday_review: ['call_queue', 'lost'],
  call_queue: ['awaiting_workshop', 'pricing', 'lost'],
  awaiting_workshop: ['pricing', 'call_queue', 'lost'],
  pricing: ['awaiting_workshop', 'won', 'lost'],
  won: ['pricing', 'lost'],
  lost: ['call_queue'],
}

export function isAllowedLeadTransition(
  from: 'wednesday_review' | SalesStage | 'lost',
  to: SalesStage | 'lost',
): boolean {
  return ALLOWED_SALES_TRANSITIONS[from].includes(to)
}

/**
 * Who may perform a given sales relay transition. Checked against the currently signed-in user and the live
 * stored record.
 */
export function canTransitionLead(
  user: User | null | undefined,
  lead: Lead,
  to: SalesStage | 'lost',
): boolean {
  if (!user || !hasFullSalesAccess(user)) return false
  if (isSettledOrderLocked(user, lead)) return false
  const from = normalizedLeadStageKey(lead.stage)
  if (!isAllowedLeadTransition(from, to)) return false
  if (from === 'wednesday_review') return canTriageCompany(user)
  if (from === 'awaiting_workshop') return isPmMember(user)
  if (from === 'won') return canMutateLead(user, lead)
  return isPmMember(user) || resolveContactOwnerId(lead) === user.id
}

/** Who may be put in charge of a lead past the inbox: only members who can open the pipeline (`beik`, `davari`). */
export function leadAssigneeOptions(currentAssignee?: UserId | null): readonly UserId[] {
  const options = TEAM.filter((member) => hasFullSalesAccess(member)).map((member) => member.id)
  return currentAssignee && !options.includes(currentAssignee)
    ? TEAM_IDS.filter((id) => id === currentAssignee || options.includes(id))
    : options
}

/** Full sales access, in display order. */
export const FULL_SALES_TABS: readonly SalesTab[] = ['inbox', 'pipeline', 'ledger']
/** The non-financial referral desk, in display order. */
export const REFERRAL_DESK_TABS: readonly SalesTab[] = ['inbox', 'referrals', 'my_expenses']

export function salesTabsFor(user: User | null | undefined): readonly SalesTab[] {
  return hasFullSalesAccess(user) ? FULL_SALES_TABS : REFERRAL_DESK_TABS
}

/**
 * The sub-tab to show, derived while rendering: a tab the member may not open (e.g. `ledger` kept in state
 * after a switch of member) falls back to their first one at once, so not one frame of it renders.
 */
export function resolveSalesTab(user: User | null | undefined, requested: SalesTab | null | undefined): SalesTab {
  const tabs = salesTabsFor(user)
  if (requested && tabs.includes(requested)) return requested
  return hasFullSalesAccess(user) ? 'pipeline' : tabs[0]
}

/** `تسویه کارفرما`, `ثبت تسویه` and changing a settled order: the project manager. */
export function canManageEmployerSettlement(user: User | null | undefined): boolean {
  return isPmMember(user)
}

/** `تغییر نرخ قرارداد`: the project manager. */
export function canChangeContractRate(user: User | null | undefined): boolean {
  return isPmMember(user)
}

/** Approving or rejecting a proposed company, in صندوق شرکت‌ها or the Wednesday session. */
export function canTriageCompany(user: User | null | undefined): boolean {
  return hasFullSalesAccess(user)
}

/** Editing or deleting a company still waiting in صندوق شرکت‌ها: whoever proposed it, or the project manager. */
export function canEditPendingCompany(user: User | null | undefined, lead: Lead): boolean {
  if (!user) return false
  if (isPmMember(user)) return true
  return lead.track === 'b2b' && lead.suggestedBy === user.id
}

/** Whose a lead is: its proposer while it waits in صندوق شرکت‌ها, its assignee from then on. */
export function leadOwnerId(lead: Lead): UserId {
  return lead.stage === 'wednesday_review' && lead.track === 'b2b' ? lead.suggestedBy : lead.assigneeId
}

/** Whether the member may change this lead at all (edit, move, archive, delete, restore). */
export function canMutateLead(user: User | null | undefined, lead: Lead): boolean {
  if (lead.stage === 'wednesday_review') return canEditPendingCompany(user, lead)
  return hasFullSalesAccess(user) && canMutateAssignedItem(user, lead.assigneeId)
}

/**
 * An order the client has settled: its figures and stage stay as they are for everyone else. Whatever stage it
 * stands in: an order the project manager moved out of stage 4 or archived keeps `clientSettled`, and must not
 * come back through the order gate or the archive with figures nobody settled.
 */
export function isSettledOrderLocked(user: User | null | undefined, lead: Lead): boolean {
  return lead.clientSettled === true && !isPmMember(user)
}

/** The fields of a settled order nobody but the project manager may change. */
export const SETTLED_ORDER_FIELDS = [
  'estimatedValue',
  'printCategory',
  'commissionPercent',
  'confirmedAt',
  'settlementMonth',
  'stage',
] as const

export type LeadPatchRefusal = 'owner' | 'settlement' | 'settled' | 'contact_owner'

/**
 * Checks a lead change before it is written: `null` when the member may write it. `settlement` refuses any
 * change of `clientSettled` by anyone but the project manager; `settled` refuses a change to a settled
 * order's locked fields; `contact_owner` refuses an invalid `contactOwnerId` (e.g. `'jahangiri'`) or a
 * reassignment by anyone other than the project manager. Unchanged values in the patch are fine.
 */
export function leadPatchRefusal(
  user: User | null | undefined,
  lead: Lead,
  patch: Readonly<Record<string, unknown>>,
): LeadPatchRefusal | null {
  if (!canMutateLead(user, lead)) return 'owner'
  if ('contactOwnerId' in patch && patch.contactOwnerId !== lead.contactOwnerId) {
    if (patch.contactOwnerId !== undefined && !isSalesContactOwnerId(patch.contactOwnerId)) {
      return 'contact_owner'
    }
    if (!canReassignContactOwner(user)) {
      return 'contact_owner'
    }
  }
  if ('clientSettled' in patch && patch.clientSettled !== lead.clientSettled && !canManageEmployerSettlement(user)) {
    return 'settlement'
  }
  if (isSettledOrderLocked(user, lead)) {
    const stored = lead as unknown as Record<string, unknown>
    const changes = (key: string) => key in patch && patch[key] !== undefined && patch[key] !== stored[key]
    if (SETTLED_ORDER_FIELDS.some(changes)) return 'settled'
  }
  return null
}

/**
 * Moving a lead to the trash (`حذف`): strictly allowed ONLY on
 * - unapproved `صندوق شرکت‌ها` proposals (`beik`, or the proposer themselves);
 * - Stage 1 leads with `!hasWorkshopHistory`, for `beik` and `davari` only (never `jahangiri`).
 * Stages 2, 3, 4, `lost`, and any Stage 1 lead with `hasWorkshopHistory === true` must use `ناموفق / بایگانی`.
 */
export function canDeleteLead(user: User | null | undefined, lead: Lead): boolean {
  if (!user) return false
  if (lead.stage === 'wednesday_review') return canEditPendingCompany(user, lead)
  const isStage1 = normalizedLeadStageKey(lead.stage) === 'call_queue'
  if (!isStage1 || lead.hasWorkshopHistory === true) return false
  return hasFullSalesAccess(user) && canMutateLead(user, lead) && !isSettledOrderLocked(user, lead)
}

/** Restoring an already soft-deleted lead from `سطل زباله` (keeps legacy trashed records recoverable). */
export function canRestoreTrashedLead(user: User | null | undefined, lead: Lead): boolean {
  return canMutateLead(user, lead) && !isSettledOrderLocked(user, lead)
}

/** An expense is its recorder's. A legacy record without a recorder belongs to its payer. */
export function isOwnExpense(expense: Pick<ExpenseEntry, 'paidBy'> & { createdBy?: UserId | null }, userId: UserId): boolean {
  return expense.createdBy === userId || (!expense.createdBy && expense.paidBy === userId)
}

export function canMutateExpense(
  user: User | null | undefined,
  expense: Pick<ExpenseEntry, 'paidBy'> & { createdBy?: UserId | null },
): boolean {
  if (!user) return false
  return isPmMember(user) || isOwnExpense(expense, user.id)
}

/**
 * Who a new expense may be paid by: anyone for the project manager, the member or the team fund for the ledger
 * keeper, and only the member themselves on the referral desk.
 */
export function expensePayerOptions(user: User): readonly ExpensePayer[] {
  if (isPmMember(user)) return [...TEAM_IDS, 'team_fund']
  if (hasFullSalesAccess(user)) return [user.id, 'team_fund']
  return [user.id]
}

/** The full JSON backup, restore and clean start carry or erase every figure and site record: بیک‌محمدلو only. */
export function canUseFullBackup(user: User | null | undefined): boolean {
  return isPmMember(user)
}

/** Resetting live data back to demo seed records: بیک‌محمدلو only. */
export function canResetDemoData(user: User | null | undefined): boolean {
  return isPmMember(user)
}

// The texts below only name the item's owner. They never mention a role: every screen reads the same for all
// three members (CLAUDE.md, Symmetry & Discretion).

/** Tooltip of a checkbox the member may not tick. */
export function readOnlyTaskTitle(assigneeId: UserId): string {
  return `مسئول این کار «${getUserName(assigneeId)}» است`
}

/** Toast when an action or an undo is refused (e.g. after switching member), and the tooltip of a locked choice. */
export function readOnlyErrorText(assigneeId: UserId | null | undefined): string {
  return assigneeId ? `مسئول این مورد «${getUserName(assigneeId)}» است` : 'این مورد فقط‌خواندنی است'
}

/** The banner of a drawer or form opened in read-only mode. */
export function readOnlyBannerText(assigneeId: UserId): string {
  return `فقط مشاهده — مسئول این مورد «${getUserName(assigneeId)}» است.`
}

/** Toast of a refused company decision (only reachable after a switch of member). */
export const COMPANY_DECISION_TEXT = 'تصمیم درباره شرکت‌های معرفی‌شده در صندوق شرکت‌ها و جلسه چهارشنبه گرفته می‌شود.'

/** Toast of a refused settlement change (only reachable after a switch of member). */
export function employerSettlementText(): string {
  return `ثبت تسویه کارفرما با «${getUserName(EMPLOYER_LIAISON)}» است`
}

/** Toast of a refused contract-rate change (only reachable after a switch of member). */
export function contractRateText(): string {
  return `تغییر نرخ قرارداد با «${getUserName(EMPLOYER_LIAISON)}» است`
}

/** The calm note beside a settled order's locked fields. */
export const SETTLED_ORDER_TEXT = 'این سفارش با کارفرما تسویه شده است؛ مبلغ، نوع پرینت، تاریخ و مرحله آن ثابت می‌ماند.'

/** The toast of a refused lead change. */
export function contactOwnerChangeText(): string {
  return `تغییر مسئول تماس با «${getUserName(EMPLOYER_LIAISON)}» است`
}

export function leadRefusalText(refusal: LeadPatchRefusal, lead: Lead): string {
  if (refusal === 'settlement') return employerSettlementText()
  if (refusal === 'settled') return SETTLED_ORDER_TEXT
  if (refusal === 'contact_owner') return contactOwnerChangeText()
  return readOnlyErrorText(leadOwnerId(lead))
}

/**
 * The toast of a record created for another member, e.g. `کار «...» برای بیک‌محمدلو ثبت شد.`; `null` when the
 * member created it for themselves, so the screen keeps its usual message.
 */
export function createdForMessage(subject: string, assigneeId: UserId, currentUserId: UserId): string | null {
  return assigneeId === currentUserId ? null : `${subject} برای ${getUserName(assigneeId)} ثبت شد.`
}

// ---------------------------------------------------------------------------
// Channel growth (Batch 4)
// ---------------------------------------------------------------------------

/**
 * The weekly channel readings (`ثبت و بررسی آمار هفتگی کانال‌ها`, `ثبت آمار خارج از نوبت`) are logged by the
 * project manager and the member who publishes and analyses the channels. Setting the baseline (`تنظیم مبنا`)
 * and deleting a reading are the project manager's. Everyone sees the readings, the trend and its Excel file;
 * the rest read them without the controls. Every write and every undo checks again (`ensure*`).
 */
const CHANNEL_GROWTH_REPORTER: UserId = UPLOAD_OWNER

export function canLogChannelGrowth(user: User | null | undefined): boolean {
  if (!user) return false
  return isPmMember(user) || user.id === CHANNEL_GROWTH_REPORTER
}

export function canSetGrowthBaseline(user: User | null | undefined): boolean {
  return isPmMember(user)
}

export function canDeleteGrowthSnapshot(user: User | null | undefined): boolean {
  return isPmMember(user)
}

/** `«بیک‌محمدلو» و «جهانگیری»`: the members a rule allows, named, never by role. */
function namesAllowedBy(rule: (user: User) => boolean): string {
  return TEAM.filter(rule)
    .map((member) => `«${member.name}»`)
    .join(' و ')
}

/** Toast of a refused reading, and the note above a read-only growth card. */
export function channelGrowthLogText(): string {
  return `ثبت آمار کانال‌ها با ${namesAllowedBy(canLogChannelGrowth)} است`
}

export function growthBaselineText(): string {
  return `تنظیم مبنای رشد کانال‌ها با ${namesAllowedBy(canSetGrowthBaseline)} است`
}

export function growthDeleteText(): string {
  return `حذف آمار ثبت‌شده کانال‌ها با ${namesAllowedBy(canDeleteGrowthSnapshot)} است`
}

/** The `فقط مشاهده` note of a growth card for a member who reads it without the controls. */
export function channelGrowthReadOnlyText(): string {
  return `فقط مشاهده — ${channelGrowthLogText()}.`
}

// ---------------------------------------------------------------------------
// Site support (Batch 4)
// ---------------------------------------------------------------------------

/**
 * پشتیبانی سایت, for the two members who see it (`canAccessSiteSupport`); every rule below is `false` for anyone
 * else, so the module is absent for them and every write is refused.
 * - The project manager: everything. Only they record a `درخواست کارفرما`, edit the client's specs, decide stage 3
 *   (`ارسال‌شده به کارفرما`, `تایید کارفرما ← انجام شد`, `نیاز به بازنگری`) and reopen a done ticket.
 * - The site support owner: creates `پیشنهاد تیم` tickets, and edits, deletes and restores only their own
 *   proposals still in stage 1. They carry out any ticket in stages 1 and 2 (`شروع انجام`, the delivery gate,
 *   `یادداشت اجرا`) and read stages 3 and 4, the archive and someone else's specs without the controls.
 * - The health bar (`لینک سایت`, renewals, `ثبت بکاپ امروز`) is shared by both.
 */

/** What the site support rules read of a ticket (the normalized ticket of `utils/siteSupport.ts`). */
export interface SiteTicketFacts {
  stage: SiteTicketStage
  requestSource: SiteRequestSource
  createdBy: UserId | null
}

/** The member's own `پیشنهاد تیم`, still in stage 1. */
export function isOwnSiteProposal(user: User | null | undefined, ticket: SiteTicketFacts): boolean {
  return (
    Boolean(user) &&
    ticket.requestSource === 'team_proposal' &&
    ticket.createdBy === user?.id &&
    ticket.stage === 'requested'
  )
}

/** The sources the member may record: `درخواست کارفرما` is the project manager's alone. */
export function siteRequestSourceOptions(user: User | null | undefined): readonly SiteRequestSource[] {
  if (!canAccessSiteSupport(user)) return []
  return isPmMember(user) ? ['client_request', 'team_proposal'] : ['team_proposal']
}

export function canCreateSiteTicket(user: User | null | undefined, source: SiteRequestSource): boolean {
  return siteRequestSourceOptions(user).includes(source)
}

/** Title, description, category, priority, deadline, executor and source. */
export function canEditSiteTicketSpecs(user: User | null | undefined, ticket: SiteTicketFacts): boolean {
  if (!canAccessSiteSupport(user)) return false
  return isPmMember(user) || isOwnSiteProposal(user, ticket)
}

/** Moving to the trash, restoring and seeing it there: the same rule as the specs. */
export function canDeleteSiteTicket(user: User | null | undefined, ticket: SiteTicketFacts): boolean {
  return canEditSiteTicketSpecs(user, ticket)
}

/** `حذف دائمی` from the trash: the project manager. */
export function canPurgeSiteTicket(user: User | null | undefined): boolean {
  return canAccessSiteSupport(user) && isPmMember(user)
}

/** `یادداشت اجرا`: whoever carries out the work, while it is the team's (stages 1–2); the project manager always. */
export function canEditSiteExecutionNotes(user: User | null | undefined, ticket: SiteTicketFacts): boolean {
  if (!canAccessSiteSupport(user)) return false
  return isPmMember(user) || ticket.stage === 'requested' || ticket.stage === 'in_progress'
}

/** `شروع انجام` (stage 1 → 2). */
export function canStartSiteTicket(user: User | null | undefined, ticket: SiteTicketFacts): boolean {
  return canAccessSiteSupport(user) && ticket.stage === 'requested'
}

/** `انجام شد ← ارسال برای تایید` (stage 2 → 3, through the delivery gate). */
export function canDeliverSiteTicket(user: User | null | undefined, ticket: SiteTicketFacts): boolean {
  return canAccessSiteSupport(user) && ticket.stage === 'in_progress'
}

/** Stage 3: `ارسال‌شده به کارفرما`, `تایید کارفرما ← انجام شد` and `نیاز به بازنگری`. */
export function canReviewSiteTicket(user: User | null | undefined, ticket: SiteTicketFacts): boolean {
  return canAccessSiteSupport(user) && isPmMember(user) && ticket.stage === 'client_review'
}

/** Reopening a done ticket (back to stage 2). */
export function canReopenSiteTicket(user: User | null | undefined, ticket: SiteTicketFacts): boolean {
  return canAccessSiteSupport(user) && isPmMember(user) && ticket.stage === 'done'
}

export function canEditSiteHealth(user: User | null | undefined): boolean {
  return canAccessSiteSupport(user)
}

// ---------------------------------------------------------------------------
// Wednesday meeting runbook & cross-guards (Batch 5C)
// ---------------------------------------------------------------------------

/** Rescheduling meeting date, time, or location: بیک‌محمدلو only. */
export function canEditMeetingSchedule(user: User | null | undefined): boolean {
  return isPmMember(user)
}

/** Editing meeting notes, adding/editing/deleting action items, and managing the weekly checklist: بیک‌محمدلو only. */
export function canEditMeetingMinutes(user: User | null | undefined): boolean {
  return isPmMember(user)
}

/** Ticking an action item done: بیک‌محمدلو on any; داوری and جهانگیری on their own tasks only. */
export function canToggleMeetingTask(
  user: User | null | undefined,
  task: { assigneeId: UserId },
): boolean {
  return canMutateAssignedItem(user, task.assigneeId)
}

/** Step 4 (social stats & published post metrics) is visible to بیک‌محمدلو and جهانگیری only. */
export function canAccessWednesdaySocial(user: User | null | undefined): boolean {
  return canLogChannelGrowth(user)
}

/** Hard cross-guard: a `سایت`-tagged task may NEVER be assigned to داوری (or anyone outside پشتیبانی سایت). */
export function canAssignTask(area: TaskArea, assigneeId: UserId): boolean {
  if (area !== 'website') return TEAM_IDS.includes(assigneeId)
  const target = TEAM.find((member) => member.id === assigneeId)
  return canAccessSiteSupport(target)
}

export const TASK_WEBSITE_DAVARI_ERROR = 'کار با حوزه «سایت» فقط به بیک‌محمدلو یا جهانگیری قابل واگذاری است.'

export function validateTaskAssignment(area: TaskArea, assigneeId: UserId): string | null {
  return canAssignTask(area, assigneeId) ? null : TASK_WEBSITE_DAVARI_ERROR
}

/** Logging/updating per-post analytics metrics on a published post: بیک‌محمدلو and جهانگیری only. */
export function canLogPostMetrics(
  user: User | null | undefined,
  item: Pick<ContentItem, 'stage'>,
): boolean {
  return item.stage === 'published' && canLogChannelGrowth(user)
}

/** True iff every key in `patch` is `postMetrics` (no title, link, stage, or ownership change). */
export function isPostMetricsOnlyPatch(patch: Readonly<Record<string, unknown>>): boolean {
  const keys = Object.keys(patch)
  return keys.length > 0 && keys.every((key) => key === 'postMetrics')
}

/**
 * Allows content edits by the card owner / بیک‌محمدلو, OR metrics-only updates on a published post by
 * جهانگیری. Strictly refuses edits to title/links/stage of another member's published post.
 */
export function canApplyContentPatch(
  user: User | null | undefined,
  storedItem: Pick<ContentItem, 'assigneeId' | 'stage'>,
  patch: Readonly<Record<string, unknown>>,
): boolean {
  if (canMutateAssignedItem(user, storedItem.assigneeId)) return true
  return canLogPostMetrics(user, storedItem) && isPostMetricsOnlyPatch(patch)
}

/** Toast when a non-admin attempts to edit meeting schedule or minutes. */
export function meetingAdminOnlyText(): string {
  return `تغییر زمان، مکان و صورت‌جلسه با «${getUserName(EMPLOYER_LIAISON)}» است`
}

/** Toast when a non-authorized member tries to log post metrics. */
export function postMetricsAccessText(): string {
  return `ثبت آمار پست با ${namesAllowedBy(canLogChannelGrowth)} است`
}

/**
 * Whose decision a locked part of a ticket is, named by the read-only banner and the refusal toasts: the
 * proposer of a `پیشنهاد تیم` still in stage 1, `بیک‌محمدلو` for everything else.
 */
export function siteTicketOwnerId(ticket: SiteTicketFacts): UserId {
  if (
    ticket.stage === 'requested' &&
    ticket.requestSource === 'team_proposal' &&
    ticket.createdBy &&
    TEAM_IDS.includes(ticket.createdBy)
  ) {
    return ticket.createdBy
  }
  return EMPLOYER_LIAISON
}

/** Toast of a refused site change. Names the owner, never a role, never «no access». */
export function siteTicketRefusalText(ticket?: SiteTicketFacts | null): string {
  return readOnlyErrorText(ticket ? siteTicketOwnerId(ticket) : EMPLOYER_LIAISON)
}

/** Toast of a refused `درخواست کارفرما` (only reachable after a switch of member). */
export function siteClientRequestText(): string {
  return `ثبت درخواست کارفرما با «${getUserName(EMPLOYER_LIAISON)}» است`
}
