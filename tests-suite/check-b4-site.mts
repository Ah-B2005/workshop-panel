import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Batch 4, area 4: پشتیبانی سایت. Lifecycle, the 3-role matrix, داوری's zero-leak hiding, zero Toman, legacy
// remapping, the delivery gate, overdue suppression, revisions, renewals, the monthly archive and backups.

const root = 'D:/Amir/3dprint-panel/src/'
const src = 'file:///D:/Amir/3dprint-panel/src/'
const S = await import(`${src}utils/siteSupport.ts`)
const J = await import(`${src}utils/jalali.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const team = await import(`${src}constants/team.ts`)
const labels = await import(`${src}constants/labels.ts`)
const nav = await import(`${src}constants/navigation.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const { buildUrgentFeed } = await import(`${src}utils/urgentFeed.ts`)
const { buildSiteMonthlyReport } = await import(`${src}utils/websiteTemplates.ts`)
const { buildMeetingPulse } = await import(`${src}utils/meetingPulse.ts`)
const { createSeedDatabase } = await import(`${src}services/seed.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = J.todayISO()
const now = new Date()
const nowISO = now.toISOString()
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const day = (offset: number) => J.addDaysISO(today, offset)
const clone = <T,>(value: T): T => structuredClone(value)
const beik = team.findUser('beik')!
const davari = team.findUser('davari')!
const jahangiri = team.findUser('jahangiri')!
const seed = createSeedDatabase(schema.DB_VERSION)
const rawOf = (db: any, id: string) => db.websiteProjects[0].revisions.find((raw: any) => raw.id === id)
const ticketOf = (db: any, id: string) => S.normalizeSiteTicket(rawOf(db, id))

function walk(dir: string): { path: string; text: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name).replaceAll('\\', '/')
    if (statSync(path).isDirectory()) return walk(path)
    return /\.(ts|tsx)$/.test(name) ? [{ path, text: readFileSync(path, 'utf8') }] : []
  })
}
const files = walk(root)
const fileText = (suffix: string) => files.find((file) => file.path.endsWith(suffix))!.text

/** A legacy revision as v6 stored it before Batch 4, website cost fields included. */
const legacyRaw = (fields: Record<string, unknown> = {}) => ({
  id: 'legacy-1',
  title: 'اصلاح قدیمی',
  description: '',
  requestedAt: day(-10),
  dueDate: day(-1),
  status: 'todo',
  assigneeId: 'davari',
  isOutOfContract: true,
  extraCost: 2_500_000,
  deletedAt: null,
  ...fields,
})

// ---------------------------------------------------------------------------
// Legacy reading
// ---------------------------------------------------------------------------

check('legacy: lossless reading, stage from status, داوری read as جهانگیری (1/2) or بیک‌محمدلو (3)', () => {
  const todo = S.normalizeSiteTicket(legacyRaw())
  assert.deepEqual([todo.stage, todo.assigneeId, todo.requestSource, todo.category, todo.priority], ['requested', 'jahangiri', 'client_request', 'content', 'normal'])
  assert.deepEqual([todo.revisionCount, todo.revisionHistory, todo.sentToClientAt, todo.completedAt], [0, [], null, null])
  assert.equal(S.normalizeSiteTicket(legacyRaw({ status: 'in_progress' })).stage, 'in_progress')
  assert.equal(S.normalizeSiteTicket(legacyRaw({ status: 'done' })).stage, 'done')
  assert.equal(S.normalizeSiteTicket(legacyRaw({ status: 'garbage' })).stage, 'requested')
  for (const stage of ['requested', 'in_progress', 'done']) assert.equal(S.remapSiteAssignee('davari', stage), 'jahangiri', stage)
  assert.equal(S.remapSiteAssignee('davari', 'client_review'), 'beik')
  assert.equal(S.remapSiteAssignee('ghost', 'requested'), 'jahangiri')
  assert.equal(S.remapSiteAssignee('beik', 'requested'), 'beik')
  assert.equal(S.remapSiteAssignee('jahangiri', 'client_review'), 'jahangiri')
  // The cost fields are never part of a ticket, and a write keeps them stored untouched.
  assert.equal(['extraCost', 'isOutOfContract'].some((key) => key in todo), false)
  const written = S.applySiteTicketPatch(legacyRaw(), S.startSiteTicketPatch())
  assert.deepEqual([written.extraCost, written.isOutOfContract, written.stage, written.status, written.assigneeId], [2_500_000, true, 'in_progress', 'in_progress', 'jahangiri'])
  // Reading never rewrites the store.
  assert.equal(rawOf(seed, 'site-3').assigneeId, 'davari')
  assert.equal(ticketOf(seed, 'site-3').assigneeId, 'jahangiri')
})

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

check('lifecycle: create → شروع انجام → delivery gate → sent → بازنگری → deliver → approve, one write each', () => {
  const draft = { ...S.emptySiteTicketDraft('client_request'), title: '  اصلاح بنر  ', description: ' بنر اصلی ', priority: 'urgent', dueDate: day(3) }
  assert.equal(S.hasDraftErrors(S.validateSiteTicketDraft(draft)), false)
  let raw: any = S.buildNewSiteTicket(draft, { id: 't1', actorId: 'beik', today, now: nowISO })
  let ticket = S.normalizeSiteTicket(raw)
  assert.deepEqual([ticket.stage, ticket.title, ticket.description, ticket.assigneeId, ticket.createdBy, ticket.requestedAt], ['requested', 'اصلاح بنر', 'بنر اصلی', 'jahangiri', 'beik', today])
  assert.deepEqual([raw.isOutOfContract, raw.extraCost, raw.status], [false, null, 'todo'])

  raw = S.applySiteTicketPatch(raw, S.startSiteTicketPatch())
  assert.equal(S.normalizeSiteTicket(raw).stage, 'in_progress')

  const gate = S.checkDeliveryGate({ url: 'example.com/banner', isGlobalChange: false })
  assert.ok(gate.ok)
  raw = S.applySiteTicketPatch(raw, S.deliverSiteTicketPatch(gate))
  ticket = S.normalizeSiteTicket(raw)
  assert.deepEqual([ticket.stage, ticket.changedPageUrl, ticket.sentToClientAt], ['client_review', 'https://example.com/banner', null])
  assert.deepEqual(S.siteReviewPill(ticket.sentToClientAt), { label: 'در انتظار بررسی اولیه', tone: 'amber' })

  raw = S.applySiteTicketPatch(raw, S.toggleSentToClientPatch(ticket, nowISO))
  ticket = S.normalizeSiteTicket(raw)
  assert.equal(ticket.sentToClientAt, nowISO)
  assert.deepEqual(S.siteReviewPill(ticket.sentToClientAt), { label: 'ارسال‌شده به کارفرما', tone: 'sky' })
  // Toggled back off.
  assert.equal(S.toggleSentToClientPatch(ticket, nowISO).sentToClientAt, null)

  const revision = S.revisionSiteTicketPatch(ticket, { source: 'client_feedback', note: '  رنگ بنر تیره‌تر شود  ', deadline: day(5) }, 'beik', nowISO)
  raw = S.applySiteTicketPatch(raw, revision)
  ticket = S.normalizeSiteTicket(raw)
  assert.deepEqual([ticket.stage, ticket.revisionCount, ticket.sentToClientAt, ticket.dueDate], ['in_progress', 1, null, day(5)])
  assert.deepEqual(ticket.revisionHistory, [{ round: 1, source: 'client_feedback', note: 'رنگ بنر تیره‌تر شود', deadline: day(5), at: nowISO, by: 'beik' }])
  assert.equal(S.siteRevisionBadge(ticket), 'بازنگری ۱')

  // Round 2 without a deadline: a new round starts a new clock.
  raw = S.applySiteTicketPatch(raw, S.deliverSiteTicketPatch({ changedPageUrl: '', isGlobalChange: true }))
  raw = S.applySiteTicketPatch(raw, S.revisionSiteTicketPatch(S.normalizeSiteTicket(raw), { source: 'internal_review', note: 'فونت', deadline: null }, 'beik', nowISO))
  ticket = S.normalizeSiteTicket(raw)
  assert.deepEqual([ticket.revisionCount, ticket.revisionHistory.length, ticket.dueDate, 'deadline' in ticket.revisionHistory[1]], [2, 2, null, false])
  assert.equal(S.siteRevisionBadge(ticket), 'بازنگری ۲')

  raw = S.applySiteTicketPatch(raw, S.deliverSiteTicketPatch({ changedPageUrl: 'https://example.com/banner', isGlobalChange: false }))
  raw = S.applySiteTicketPatch(raw, S.approveSiteTicketPatch(nowISO))
  ticket = S.normalizeSiteTicket(raw)
  assert.deepEqual([ticket.stage, ticket.completedAt, raw.status], ['done', nowISO, 'done'])
  assert.equal(S.isSiteTicketArchived(ticket, today), false)
  // Reopened by the project manager: back to stage 2, no completion stamp.
  const reopened = S.normalizeSiteTicket(S.applySiteTicketPatch(raw, S.reopenSiteTicketPatch()))
  assert.deepEqual([reopened.stage, reopened.completedAt, reopened.sentToClientAt], ['in_progress', null, null])
})

check('revision modal: source and a trimmed note required, the deadline optional and a real day', () => {
  const ticket = ticketOf(seed, 'site-6')
  assert.deepEqual(Object.keys(S.checkRevisionInput({ source: null, note: '   ', deadline: null })).sort(), ['note', 'source'])
  assert.deepEqual(Object.keys(S.checkRevisionInput({ source: 'client_feedback', note: 'x', deadline: '1405-13-01' })), ['deadline'])
  assert.deepEqual(Object.keys(S.checkRevisionInput({ source: 'client_feedback', note: 'رمز عبور هاست 1234', deadline: null })), ['note'])
  assert.equal(S.revisionSiteTicketPatch(ticket, { source: null, note: 'x', deadline: null }, 'beik', nowISO), null)
  assert.equal(S.revisionSiteTicketPatch(ticket, { source: 'client_feedback', note: '  ', deadline: null }, 'beik', nowISO), null)
  // The round follows the longer of the count and the history (a damaged count never repeats a round).
  const next = S.revisionSiteTicketPatch({ revisionCount: 0, revisionHistory: ticketOf(seed, 'site-5').revisionHistory }, { source: 'internal_review', note: 'x', deadline: null }, 'beik', nowISO)
  assert.equal(next.revisionCount, 2)
})

check('delivery gate: http(s) link or تغییر سراسری یا فنی; javascript:, data:, logins and nothing are refused', () => {
  for (const url of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', ' javascript:void(0)', 'data:text/html,<b>x</b>', 'ftp://example.com', 'https://admin:secret@example.com', 'localhost']) {
    for (const isGlobalChange of [false, true]) {
      assert.equal(S.checkDeliveryGate({ url, isGlobalChange }).ok, false, `${url} ${isGlobalChange}`)
    }
  }
  const empty = S.checkDeliveryGate({ url: '   ', isGlobalChange: false })
  assert.deepEqual(empty, { ok: false, error: S.DELIVERY_GATE_REQUIRED_ERROR })
  assert.deepEqual(S.checkDeliveryGate({ url: '', isGlobalChange: true }), { ok: true, changedPageUrl: '', isGlobalChange: true })
  assert.deepEqual(S.checkDeliveryGate({ url: 'http://example.com/a?b=1', isGlobalChange: false }), { ok: true, changedPageUrl: 'http://example.com/a?b=1', isGlobalChange: false })
  assert.deepEqual(S.checkDeliveryGate({ url: 'example.com/x', isGlobalChange: true }), { ok: true, changedPageUrl: 'https://example.com/x', isGlobalChange: true })
})

check('undo: every key the change wrote goes back, later edits to other keys stay, new keys are removed', () => {
  const before: any = legacyRaw()
  const after: any = S.applySiteTicketPatch(before, S.startSiteTicketPatch())
  const current = { ...after, executionNotes: 'یادداشت بعدی' }
  const undone: any = S.undoSiteTicketChange(current, before, after)
  assert.equal(undone.status, 'todo')
  assert.equal('stage' in undone, false)
  assert.equal(undone.assigneeId, 'davari')
  assert.equal(undone.extraCost, 2_500_000)
  assert.equal(undone.executionNotes, 'یادداشت بعدی', 'a note added after the first write survives its undo')
  assert.equal(S.normalizeSiteTicket(undone).stage, 'requested')
  // Nothing edited since: the record comes back exactly as it was.
  assert.deepEqual(S.undoSiteTicketChange(after, before, after), before)
})

// ---------------------------------------------------------------------------
// Overdue, order, archive, renewals
// ---------------------------------------------------------------------------

check('overdue: only stages 1–2 once the due day has passed; stage 3 and 4 never, whatever the date', () => {
  const at = (stage: string, dueDate: string | null) => S.isSiteTicketOverdue({ stage, dueDate }, today)
  assert.equal(at('requested', day(-1)), true)
  assert.equal(at('in_progress', day(-1)), true)
  assert.equal(at('in_progress', today), false)
  assert.equal(at('in_progress', null), false)
  assert.equal(at('client_review', day(-30)), false)
  assert.equal(at('done', day(-30)), false)
  const events = cal.buildCalendarEvents(seed, { start: day(-40), end: day(40) }, { includeSite: true, today })
  for (const event of events.filter((candidate: any) => candidate.kind === 'site_ticket')) {
    const ticket = ticketOf(seed, event.link.ticketId)
    if (ticket.stage === 'client_review' || ticket.stage === 'done') assert.equal(cal.isCalendarEventOverdue(event, today), false, ticket.id)
    assert.notEqual(event.statusTone, ticket.stage === 'client_review' ? 'rose' : '', 'stage 3 is never red')
  }
  const feed = buildUrgentFeed(seed, today, { includeSite: true })
  for (const item of feed.filter((row: any) => row.key === 'site-site-6' || row.key === 'site-site-7')) {
    assert.notEqual(item.tier, 'overdue')
    assert.notEqual(item.stage.tone, 'rose')
  }
})

check('board order: فوری first in every column, then due day (undated last), then the oldest request', () => {
  const base = { ...ticketOf(seed, 'site-2'), stage: 'requested' }
  const normal = { ...base, id: 'a', priority: 'normal', dueDate: day(1), requestedAt: day(-1) }
  const undated = { ...base, id: 'b', priority: 'normal', dueDate: null, requestedAt: day(-9) }
  const urgentLate = { ...base, id: 'c', priority: 'urgent', dueDate: day(9), requestedAt: day(0) }
  const older = { ...base, id: 'd', priority: 'normal', dueDate: day(1), requestedAt: day(-5) }
  assert.deepEqual(S.ticketsInStage([normal, undated, urgentLate, older], 'requested').map((t: any) => t.id), ['c', 'd', 'a', 'b'])
  const doneOld = { ...base, id: 'e', stage: 'done', completedAt: hoursAgo(48) }
  const doneNew = { ...base, id: 'f', stage: 'done', completedAt: hoursAgo(1) }
  assert.deepEqual(S.ticketsInStage([doneOld, doneNew], 'done').map((t: any) => t.id), ['f', 'e'])
})

check('archive: approval month decides it on local days, across اسفند → فروردین (۱۴۰۴/۱۲/۲۹ evening → ۱۴۰۵/۰۱/۰۱)', () => {
  const lastEvening = new Date(2026, 2, 20, 23, 30).toISOString()
  const ticket = { ...ticketOf(seed, 'site-8'), stage: 'done', completedAt: lastEvening }
  assert.equal(J.formatJalali('2026-03-20', 'short').includes('اسفند'), true)
  assert.equal(S.isSiteTicketArchived(ticket, '2026-03-20'), false)
  assert.equal(S.isSiteTicketArchived(ticket, '2026-03-21'), true)
  const firstMorning = { ...ticket, completedAt: new Date(2026, 2, 21, 0, 15).toISOString() }
  assert.equal(S.isSiteTicketArchived(firstMorning, '2026-03-21'), false)
  assert.deepEqual(S.archiveMonthKeys([ticket, firstMorning]), [J.jalaliMonthKeyOf('2026-03-21'), J.jalaliMonthKeyOf('2026-03-20')])
  // Not done: never archived, whatever its dates. Legacy done without a stamp: its request day decides.
  assert.equal(S.isSiteTicketArchived({ ...ticket, stage: 'client_review' }, '2026-04-30'), false)
  assert.equal(S.isSiteTicketArchived({ ...ticket, completedAt: null, requestedAt: '2026-03-01' }, '2026-03-21'), true)
  // The seed: site-9 in last month's archive, site-8 on the board, site-10 in the trash.
  const all = S.allSiteTickets(seed)
  assert.deepEqual(S.archivedSiteTickets(all, today).map((t: any) => t.id), ['site-9'])
  assert.deepEqual(S.trashedSiteTickets(all).map((t: any) => t.id), ['site-10'])
  const board = S.boardSiteTickets(all, today).map((t: any) => t.id)
  assert.ok(board.includes('site-8') && !board.includes('site-9') && !board.includes('site-10'))
})

check('renewals: local-day countdown, warning at ≤ ۳۰ days, safe across daylight saving and unset dates', () => {
  // US daylight saving starts 2026-03-08 and ends 2026-11-01: whole days, never 29.96 or 30.04.
  assert.deepEqual(S.renewalCountdown('2026-03-31', '2026-03-01'), { tone: 'warning', days: 30, label: '۳۰ روز مانده' })
  assert.deepEqual(S.renewalCountdown('2026-04-01', '2026-03-01'), { tone: 'ok', days: 31, label: '۳۱ روز مانده' })
  assert.equal(S.renewalCountdown('2026-11-19', '2026-10-20').days, 30)
  assert.equal(S.renewalCountdown('2026-03-21', '2026-03-20').days, 1)
  assert.deepEqual(S.renewalCountdown(today, today), { tone: 'warning', days: 0, label: 'امروز' })
  assert.deepEqual(S.renewalCountdown(day(-3), today), { tone: 'overdue', days: -3, label: '۳ روز گذشته' })
  for (const value of [null, undefined, '', '1405-01-01x']) assert.equal(S.renewalCountdown(value, today).tone, 'unset')
  const health = seed.settings.siteHealth
  assert.equal(S.renewalCountdown(health.domainRenewalDate, today).tone, 'warning')
  assert.equal(S.renewalCountdown(health.hostRenewalDate, today).tone, 'ok')
  assert.equal(S.daysSinceBackup(health, today), 9)
  assert.equal(S.daysSinceBackup(undefined, today), null)
})

check('health form: safe http(s) link only, real days, empty fields dropped', () => {
  const draft = { siteUrl: 'example.com', domainRenewalDate: day(5), hostRenewalDate: null, lastBackupDate: today }
  assert.deepEqual(S.checkSiteHealthDraft(draft), { ok: true, health: { siteUrl: 'https://example.com/', domainRenewalDate: day(5), lastBackupDate: today } })
  assert.equal(S.checkSiteHealthDraft({ ...draft, siteUrl: 'javascript:alert(1)' }).ok, false)
  assert.equal(S.checkSiteHealthDraft({ ...draft, siteUrl: 'https://user:pass@example.com' }).ok, false)
  assert.equal(S.checkSiteHealthDraft({ ...draft, hostRenewalDate: '2026-02-30' }).ok, false)
  assert.deepEqual(S.checkSiteHealthDraft({ siteUrl: '', domainRenewalDate: null, hostRenewalDate: null, lastBackupDate: null }), { ok: true, health: {} })
})

// ---------------------------------------------------------------------------
// The 3-role matrix
// ---------------------------------------------------------------------------

const facts = (stage: string, requestSource: string, createdBy: string | null) => ({ stage, requestSource, createdBy })
const STAGES = ['requested', 'in_progress', 'client_review', 'done']

check('matrix: بیک‌محمدلو does everything; stage moves only from their own stage', () => {
  assert.equal(perms.canAccessSiteSupport(beik), true)
  assert.deepEqual(perms.siteRequestSourceOptions(beik), ['client_request', 'team_proposal'])
  for (const stage of STAGES) {
    const ticket = facts(stage, 'client_request', 'beik')
    assert.equal(perms.canEditSiteTicketSpecs(beik, ticket), true)
    assert.equal(perms.canDeleteSiteTicket(beik, ticket), true)
    assert.equal(perms.canEditSiteExecutionNotes(beik, ticket), true)
    assert.equal(perms.canStartSiteTicket(beik, ticket), stage === 'requested')
    assert.equal(perms.canDeliverSiteTicket(beik, ticket), stage === 'in_progress')
    assert.equal(perms.canReviewSiteTicket(beik, ticket), stage === 'client_review')
    assert.equal(perms.canReopenSiteTicket(beik, ticket), stage === 'done')
  }
  assert.equal(perms.canPurgeSiteTicket(beik), true)
  assert.equal(perms.canEditSiteHealth(beik), true)
})

check('matrix: جهانگیری proposes only, edits and trashes only his own stage-1 proposals, starts and delivers', () => {
  assert.equal(perms.canAccessSiteSupport(jahangiri), true)
  assert.deepEqual(perms.siteRequestSourceOptions(jahangiri), ['team_proposal'])
  assert.equal(perms.canCreateSiteTicket(jahangiri, 'client_request'), false)
  assert.equal(perms.canCreateSiteTicket(jahangiri, 'team_proposal'), true)
  const own = facts('requested', 'team_proposal', 'jahangiri')
  assert.equal(perms.canEditSiteTicketSpecs(jahangiri, own), true)
  assert.equal(perms.canDeleteSiteTicket(jahangiri, own), true)
  // His proposal once started, a client request, or someone else's proposal: read-only specs, no trash.
  for (const ticket of [facts('in_progress', 'team_proposal', 'jahangiri'), facts('requested', 'client_request', 'beik'), facts('requested', 'team_proposal', 'beik'), facts('requested', 'team_proposal', null)]) {
    assert.equal(perms.canEditSiteTicketSpecs(jahangiri, ticket), false, JSON.stringify(ticket))
    assert.equal(perms.canDeleteSiteTicket(jahangiri, ticket), false, JSON.stringify(ticket))
  }
  for (const stage of STAGES) {
    const ticket = facts(stage, 'client_request', 'beik')
    assert.equal(perms.canEditSiteExecutionNotes(jahangiri, ticket), stage === 'requested' || stage === 'in_progress')
    assert.equal(perms.canStartSiteTicket(jahangiri, ticket), stage === 'requested')
    assert.equal(perms.canDeliverSiteTicket(jahangiri, ticket), stage === 'in_progress')
    assert.equal(perms.canReviewSiteTicket(jahangiri, ticket), false)
    assert.equal(perms.canReopenSiteTicket(jahangiri, ticket), false)
  }
  assert.equal(perms.canPurgeSiteTicket(jahangiri), false)
  assert.equal(perms.canEditSiteHealth(jahangiri), true)
  // Own-only trash: of the seed's trash and a trashed client request, he sees his own proposal alone.
  const trashedClient = { ...ticketOf(seed, 'site-1'), deletedAt: hoursAgo(1) }
  const trash = [...S.trashedSiteTickets(S.allSiteTickets(seed)), trashedClient]
  assert.deepEqual(trash.filter((ticket: any) => perms.canDeleteSiteTicket(jahangiri, ticket)).map((t: any) => t.id), ['site-10'])
  assert.deepEqual(trash.filter((ticket: any) => perms.canDeleteSiteTicket(beik, ticket)).map((t: any) => t.id).sort(), ['site-1', 'site-10'])
})

check('matrix: داوری gets nothing at all, on any stage, source or owner', () => {
  assert.equal(perms.canAccessSiteSupport(davari), false)
  assert.equal(perms.canAccessSiteSupport(null), false)
  assert.deepEqual(perms.siteRequestSourceOptions(davari), [])
  for (const source of ['client_request', 'team_proposal']) assert.equal(perms.canCreateSiteTicket(davari, source), false)
  for (const stage of STAGES) {
    for (const ticket of [facts(stage, 'client_request', 'beik'), facts(stage, 'team_proposal', 'davari')]) {
      for (const rule of ['canEditSiteTicketSpecs', 'canDeleteSiteTicket', 'canEditSiteExecutionNotes', 'canStartSiteTicket', 'canDeliverSiteTicket', 'canReviewSiteTicket', 'canReopenSiteTicket']) {
        assert.equal(perms[rule](davari, ticket), false, `${rule} ${stage}`)
      }
    }
  }
  assert.equal(perms.canPurgeSiteTicket(davari), false)
  assert.equal(perms.canEditSiteHealth(davari), false)
})

check('refusals name the owner, never a role: the proposer of a stage-1 proposal, else بیک‌محمدلو', () => {
  assert.equal(perms.siteTicketOwnerId(facts('requested', 'team_proposal', 'jahangiri')), 'jahangiri')
  assert.equal(perms.siteTicketOwnerId(facts('in_progress', 'team_proposal', 'jahangiri')), 'beik')
  assert.equal(perms.siteTicketOwnerId(facts('requested', 'client_request', 'beik')), 'beik')
  assert.equal(perms.siteTicketOwnerId(facts('requested', 'team_proposal', 'ghost')), 'beik')
  const text = perms.siteTicketRefusalText(facts('requested', 'client_request', 'beik'))
  assert.equal(text, `مسئول این مورد «${team.getUserName('beik')}» است`)
  assert.equal(perms.siteTicketRefusalText(), text)
  assert.ok(!/مدیر پروژه|دسترسی ندارید/.test(text + perms.siteClientRequestText()))
})

check('usePermissions: every site ensure re-reads the member signed in at that moment', () => {
  const hook = fileText('hooks/usePermissions.ts')
  const block = hook.slice(hook.indexOf('canAccessSite:'), hook.indexOf('canAccessSite:') + 4000)
  for (const name of ['ensureCanAccessSite', 'ensureCanCreateSiteTicket', 'ensureCanEditSiteSpecs', 'ensureCanDeleteSiteTicket', 'ensureCanPurgeSiteTicket', 'ensureCanEditSiteNotes', 'ensureCanStartSiteTicket', 'ensureCanDeliverSiteTicket', 'ensureCanReviewSiteTicket', 'ensureCanReopenSiteTicket', 'ensureCanEditSiteHealth']) {
    assert.ok(block.includes(name), name)
  }
  assert.ok((block.match(/getSignedInUser\(\)/g) ?? []).length >= 3)
  // The action hook reads the STORED ticket and re-checks on undo.
  const actions = fileText('components/siteSupport/useSiteTicketActions.tsx')
  assert.match(actions, /ensureCanAccessSite\(\)/)
  assert.match(actions, /undoSiteTicketChange/)
})

// ---------------------------------------------------------------------------
// داوری: zero-leak hiding
// ---------------------------------------------------------------------------

check('hiding: no nav item, no route, no Quick Add tab, no drawer and no page for داوری', () => {
  const websiteItem = nav.NAV_ITEMS.find((item: any) => item.route === 'website')
  assert.equal(websiteItem.label, 'پشتیبانی سایت')
  assert.equal(nav.isNavItemVisible(websiteItem, davari), false)
  assert.equal(nav.isNavItemVisible(websiteItem, beik), true)
  assert.equal(nav.isNavItemVisible(websiteItem, jahangiri), true)
  assert.equal(nav.visibleNavItems(nav.NAV_ITEMS, davari).some((item: any) => item.route === 'website'), false)
  // The route clamp runs while rendering (a stored route included), and the deep link is a no-op.
  const context = fileText('context/AppContext.tsx')
  assert.match(context, /hashRoute === 'website' && currentUser && !canAccessSiteSupport\(currentUser\) \? DEFAULT_ROUTE : hashRoute/)
  assert.match(context, /if \(!canAccessSiteSupport\(getPageMember\(\)\)\) return/)
  assert.match(fileText('components/QuickAddModal.tsx'), /\.\.\.\(canAccessSite \? \[\{ value: 'site'/)
  assert.match(fileText('components/siteSupport/SiteSupportDrawer.tsx'), /if \(!canAccessSite\) return null/)
  assert.match(fileText('pages/WebsiteProjectPage.tsx'), /if \(!canAccessSite\) return null/)
  assert.match(fileText('pages/DashboardPage.tsx'), /openRecord\?\.type === 'site' && canAccessSite && <SiteSupportDrawer/)
  assert.match(fileText('pages/CalendarPage.tsx'), /category !== 'website' \|\| canAccessSite/)
})

check('hiding: dashboard (کارهای من, همه تیم, KPIs), calendar and the meeting pulse carry no site work for داوری', () => {
  const withoutSite = buildUrgentFeed(seed, today, { includeSales: true, includeSite: false })
  assert.equal(withoutSite.some((item: any) => item.category === 'website'), false, 'no ticket and no سایت task')
  const withSite = buildUrgentFeed(seed, today, { includeSite: true })
  assert.ok(withSite.some((item: any) => item.key.startsWith('site-')))
  const range = { start: day(-60), end: day(60) }
  const events = cal.buildCalendarEvents(seed, range, { includeSite: false, today })
  assert.equal(events.some((event: any) => event.category === 'website'), false)
  assert.ok(cal.buildCalendarEvents(seed, range, { includeSite: true, today }).some((event: any) => event.category === 'website'))
  assert.equal(buildMeetingPulse(seed, today, true, false).website, null)
  // No seed task tagged سایت belongs to داوری: it would vanish from its own owner.
  assert.equal(seed.tasks.some((task: any) => task.area === 'website' && task.assigneeId === 'davari'), false)
  // The task form only hands a سایت task to the site's executors.
  const form = fileText('components/calendar/GeneralTaskForm.tsx')
  assert.match(form, /area === 'website' \? SITE_EXECUTOR_IDS : TEAM_IDS/)
  assert.match(form, /option !== 'website' \|\| canAccessSite/)
})

// ---------------------------------------------------------------------------
// Zero Toman, legacy costs gone from the UI
// ---------------------------------------------------------------------------

check('zero Toman: no cost figure, field or helper anywhere in پشتیبانی سایت', () => {
  const siteFiles = files.filter((file) =>
    /components\/siteSupport\/|pages\/WebsiteProjectPage\.tsx$|utils\/websiteTemplates\.ts$|utils\/siteSupport\.ts$|services\/seedSiteSupport\.ts$/.test(file.path),
  )
  assert.ok(siteFiles.length >= 9, String(siteFiles.length))
  for (const file of siteFiles) {
    const code = file.text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    const allowed = file.path.endsWith('seedSiteSupport.ts') || file.path.endsWith('utils/siteSupport.ts')
    assert.equal(/تومان|formatToman|TOMAN_UNIT|financeSelectors|خارج از قرارداد/.test(code), false, file.path)
    if (!allowed) assert.equal(/extraCost|isOutOfContract/.test(code), false, file.path)
  }
  // The old panel and its helpers are gone from the source tree.
  for (const gone of ['PostLaunchRevisionsTab.tsx', 'ClientDeliverablesTab.tsx', 'WebsitePagesTab.tsx', 'WebsiteItemModal.tsx', 'useWebsiteActions.ts', 'websiteStatus.ts']) {
    assert.equal(files.some((file) => file.path.endsWith(`/${gone}`)), false, gone)
  }
  assert.equal(files.some((file) => /buildExtraRevisionsMessage|extraTotal|extraUnpriced/.test(file.text)), false)
  // Every seed ticket is cost-free.
  assert.ok(seed.websiteProjects[0].revisions.every((raw: any) => raw.extraCost === null && raw.isOutOfContract === false))
})

check('monthly report: this month only, links kept Latin, the rest Persian, never a Toman', () => {
  const tickets = S.liveSiteTickets(seed)
  const report = buildSiteMonthlyReport(tickets, today)
  assert.ok(report.startsWith('گزارش پشتیبانی سایت — '))
  assert.ok(report.includes('کارهای انجام‌شده این ماه: ۱ مورد'))
  assert.ok(report.includes('   لینک: https://example.com/contact'))
  assert.ok(report.includes('- ثبت درخواست: ۳ مورد'))
  assert.ok(report.includes('- بررسی و تایید کارفرما: ۲ مورد'))
  assert.equal(report.includes('افزودن نقشه کارگاه'), false)
  assert.equal(/تومان|undefined|NaN|null/.test(report), false)
  // A cost-carrying legacy ticket done this month adds no figure.
  const legacy = S.normalizeSiteTicket(legacyRaw({ status: 'done', requestedAt: today }))
  const withLegacy = buildSiteMonthlyReport([...tickets, legacy], today)
  assert.ok(withLegacy.includes('اصلاح قدیمی'))
  assert.equal(/تومان|۲٬۵۰۰٬۰۰۰|2500000/.test(withLegacy), false)
  // An empty month reads cleanly.
  assert.ok(buildSiteMonthlyReport([], today).includes('— هنوز موردی در این ماه تایید نشده است.'))
})

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

check('drafts: title required, password guard on every text, patch carries only what changed (trimmed)', () => {
  const ticket = ticketOf(seed, 'site-4')
  const draft = S.draftFromSiteTicket(ticket)
  assert.deepEqual(S.siteTicketDraftPatch(ticket, draft), {})
  assert.deepEqual(S.siteTicketDraftPatch(ticket, { ...draft, executionNotes: `  ${draft.executionNotes} تمام شد  ` }), { executionNotes: `${draft.executionNotes} تمام شد` })
  assert.deepEqual(Object.keys(S.validateSiteTicketDraft({ ...draft, title: '  ' })), ['title'])
  assert.deepEqual(Object.keys(S.validateSiteTicketDraft({ ...draft, description: 'پسورد هاست: abc' })), ['description'])
  assert.deepEqual(Object.keys(S.validateSiteTicketDraft({ ...draft, executionNotes: 'کلمه عبور پنل' })), ['executionNotes'])
  assert.deepEqual(Object.keys(S.validateSiteTicketDraft({ ...draft, dueDate: 'tomorrow' })), ['dueDate'])
  // A new ticket for داوری is never built: the executor is remapped.
  const raw = S.buildNewSiteTicket({ ...S.emptySiteTicketDraft('team_proposal'), title: 'x', assigneeId: 'davari' }, { id: 'n', actorId: 'jahangiri', today, now: nowISO })
  assert.equal(raw.assigneeId, 'jahangiri')
  // Nor written by a crafted patch: the executor stays one of the two, in every stage.
  assert.equal(S.applySiteTicketPatch(rawOf(seed, 'site-4'), { assigneeId: 'davari' }).assigneeId, 'jahangiri')
  assert.equal(S.applySiteTicketPatch(rawOf(seed, 'site-6'), { assigneeId: 'davari' }).assigneeId, 'beik')
  assert.equal(S.applySiteTicketPatch(rawOf(seed, 'site-4'), { assigneeId: 'beik' }).assigneeId, 'beik')
})

check('handlers: a changed source needs the right to record it; a ticket moved meanwhile is never written', () => {
  const actions = fileText('components/siteSupport/useSiteTicketActions.tsx')
  assert.match(actions, /if \(patch\.requestSource && patch\.requestSource !== ticket\.requestSource\) \{\s+if \(!permissions\.ensureCanCreateSiteTicket\(patch\.requestSource\)\) return false/)
  assert.match(actions, /if \(siteTicketStageOf\(before\) !== ticket\.stage\) \{/)
  // جهانگیری may never record `درخواست کارفرما`, not even by editing his own proposal.
  assert.equal(perms.canCreateSiteTicket(jahangiri, 'client_request'), false)
})

// ---------------------------------------------------------------------------
// Backups
// ---------------------------------------------------------------------------

const payloadOf = (db: unknown) => backup.serializeBackup(backup.createBackupPayload(db, now))
const restores = (mutate: (db: any) => void) => {
  const db = clone(seed)
  mutate(db)
  return backup.parseBackup(payloadOf(db)).ok
}

check('backups: the seed round-trips; a legacy v6 backup with site costs, pages and deliverables still loads', () => {
  const parsed = backup.parseBackup(payloadOf(seed))
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.database.websiteProjects, seed.websiteProjects)
  assert.deepEqual(parsed.database.settings.siteHealth, seed.settings.siteHealth)
  assert.equal(restores((db) => {
    delete db.settings.siteHealth
    db.websiteProjects[0].revisions = [legacyRaw(), legacyRaw({ id: 'legacy-2', status: 'done', extraCost: null, isOutOfContract: false })]
    db.websiteProjects[0].pages = [{ id: 'p1', title: 'اصلی', kind: 'page', description: '', status: 'done', assigneeId: 'davari', deadline: null, previewUrl: '' }]
    db.websiteProjects[0].deliverables = [{ id: 'd1', title: 'لوگو', kind: 'logo', status: 'received', assigneeId: 'beik', dueDate: null, receivedAt: null, driveUrl: '', note: '' }]
  }), true)
})

check('restore and clean start by داوری replace everything but the site; the dialogs never name it to him', () => {
  const restored = clone(seed)
  restored.websiteProjects[0].revisions = []
  restored.tasks = []
  delete restored.settings.siteHealth
  const kept = backup.keepSiteData(restored, seed)
  assert.deepEqual(kept.websiteProjects, seed.websiteProjects)
  assert.deepEqual(kept.settings.siteHealth, seed.settings.siteHealth)
  assert.deepEqual(kept.tasks, [])
  const clean = backup.keepSiteData(backup.createCleanDatabase(seed, 'davari', now), seed)
  assert.deepEqual(clean.websiteProjects, seed.websiteProjects)
  assert.deepEqual(clean.content, [])
  // A restore that brings its own health bar does not override the current one either.
  const other = clone(seed)
  other.settings.siteHealth = { siteUrl: 'https://other.example.com/' }
  assert.deepEqual(backup.keepSiteData(other, seed).settings.siteHealth, seed.settings.siteHealth)
  const tools = fileText('components/useDataTools.tsx')
  assert.match(tools, /if \(canAccessSiteSupport\(getSignedInUser\(\)\)\) return next[\s\S]*keepSiteData\(next, latest\)/)
  assert.match(tools, /replaceWith\(await withSiteGuard\(pendingRestore\.database\)/)
  assert.match(tools, /await withSiteGuard\(createCleanDatabase\(data, actorId\)\)/)
  assert.equal(tools.includes('پروژه سایت'), false)
  assert.match(tools, /\{canAccessSite && <li>\{SITE_SUPPORT_TITLE\}/)
})

check('backups: every Batch 4 site field is checked strictly', () => {
  const ticket = (id: string, mutate: (raw: any) => void) => (db: any) => mutate(rawOf(db, id))
  const refused: [string, (db: any) => void][] = [
    ['javascript: link', ticket('site-6', (raw) => (raw.changedPageUrl = 'javascript:alert(1)'))],
    ['data: link', ticket('site-6', (raw) => (raw.changedPageUrl = 'data:text/html,x'))],
    ['unknown stage', ticket('site-1', (raw) => (raw.stage = 'archived'))],
    ['unknown category', ticket('site-1', (raw) => (raw.category = 'seo'))],
    ['unknown priority', ticket('site-1', (raw) => (raw.priority = 'high'))],
    ['unknown source', ticket('site-1', (raw) => (raw.requestSource = 'employer'))],
    ['global flag not a boolean', ticket('site-7', (raw) => (raw.isGlobalChange = 'yes'))],
    ['sent stamp not a time', ticket('site-7', (raw) => (raw.sentToClientAt = 'yesterday'))],
    ['completion not a time', ticket('site-8', (raw) => (raw.completedAt = 42))],
    ['negative round count', ticket('site-5', (raw) => (raw.revisionCount = -1))],
    ['fractional round count', ticket('site-5', (raw) => (raw.revisionCount = 1.5))],
    ['round without a note', ticket('site-5', (raw) => (raw.revisionHistory[0].note = '  '))],
    ['round with an unknown source', ticket('site-5', (raw) => (raw.revisionHistory[0].source = 'boss'))],
    ['round by a stranger', ticket('site-5', (raw) => (raw.revisionHistory[0].by = 'stranger'))],
    ['round deadline not a day', ticket('site-5', (raw) => (raw.revisionHistory[0].deadline = '1405-01-40'))],
    ['history not a list', ticket('site-5', (raw) => (raw.revisionHistory = {}))],
    ['notes not text', ticket('site-4', (raw) => (raw.executionNotes = 5))],
    ['creator outside the team', ticket('site-2', (raw) => (raw.createdBy = 'stranger'))],
    ['revisions not a list', (db) => (db.websiteProjects[0].revisions = 'x')],
    ['health javascript: link', (db) => (db.settings.siteHealth.siteUrl = 'javascript:alert(1)')],
    ['health renewal not a day', (db) => (db.settings.siteHealth.domainRenewalDate = '2026-02-30')],
    ['health backup not a day', (db) => (db.settings.siteHealth.lastBackupDate = 20)],
    ['health by a stranger', (db) => (db.settings.siteHealth.updatedBy = 'stranger')],
    ['health unknown key', (db) => (db.settings.siteHealth.password = 'x')],
    ['health not a record', (db) => (db.settings.siteHealth = 'ok')],
  ]
  for (const [name, mutate] of refused) assert.equal(restores(mutate), false, name)
  // Absent or empty is fine.
  assert.equal(restores(ticket('site-6', (raw) => (raw.changedPageUrl = ''))), true)
  assert.equal(restores(ticket('site-6', (raw) => delete raw.stage)), true)
  assert.equal(restores((db) => (db.settings.siteHealth = {})), true)
  assert.equal(restores(ticket('site-5', (raw) => delete raw.revisionHistory[0].deadline)), true)
})

for (const line of results) console.log(line)
console.log(`${results.length} checks passed`)
