import assert from 'node:assert/strict'

const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const pm = await import(`${src}components/monitor/pmMetrics.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const finance = await import(`${src}utils/finance.ts`)
const ledgerSel = await import(`${src}utils/financeSelectors.ts`)
const { buildSettlementMessage } = await import(`${src}utils/salesTemplates.ts`)
const { neutralizeFormula } = await import(`${src}utils/csvExport.ts`)
const { containsPasswordLikeText } = await import(`${src}utils/passwordGuard.ts`)
const { normalizeExternalUrl } = await import(`${src}utils/url.ts`)
const { parseContact } = await import(`${src}utils/contactLink.ts`)
const { compareSortValues } = await import(`${src}utils/sort.ts`)
const { createLeadDraft, validateLeadDraft, draftToNewLead, defaultLeadAssignee } = await import(`${src}utils/leadDraft.ts`)
const { buildUrgentFeed } = await import(`${src}utils/urgentFeed.ts`)
const { getReelsQuota } = await import(`${src}utils/contentWorkflow.ts`)
const websiteTemplates: any = await import(`${src}utils/websiteTemplates.ts`)
const siteSupport = await import(`${src}utils/siteSupport.ts`)
const { buildMeetingPulse } = await import(`${src}utils/meetingPulse.ts`)
const { buildMeetingMinutes } = await import(`${src}utils/meetingTemplates.ts`)
const { getTargetWednesday } = await import(`${src}utils/meetingSession.ts`)
const { TEAM_IDS, B2B_FOLLOW_UP_OWNER } = await import(`${src}constants/team.ts`)
const jalali = await import(`${src}utils/jalali.ts`)

const {
  todayISO, addDaysISO, diffDaysISO, toISODate, parseISO, startOfPersianWeekISO, startOfJalaliMonthISO,
  endOfJalaliMonthISO, jalaliMonthKeyOf, jalaliMonthOf, formatRelativeDay,
} = jalali

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = todayISO()
const now = new Date()
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const day = (offset: number) => addDaysISO(today, offset)
const month = jalaliMonthKeyOf(today)!
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(value: T): T => structuredClone(value)
const payloadOf = (db: unknown) => backup.serializeBackup(backup.createBackupPayload(db, now))

// --- Fixtures --------------------------------------------------------------
let seq = 0
const base = (createdBy = 'beik', updatedAt = hoursAgo(1)) => {
  seq += 1
  return { id: `t-${seq}`, createdAt: hoursAgo(500), updatedAt, createdBy, deletedAt: null, activityLog: [] }
}
const reels = (fields: Record<string, unknown>) => ({
  ...base(),
  track: 'reels', title: 'ریلز آزمایشی', platforms: ['instagram'], assigneeId: 'davari', stage: 'editing',
  stageDeadline: null, stageEnteredAt: hoursAgo(1), publishDate: null, coverStatus: 'not_needed', revisionCount: 0,
  weight: 2, note: '', script: '', caption: '', rawFileUrl: '', finalFileUrl: '', prePrintNote: '',
  shootingDayId: null, editorId: null, revisionNotes: '', shotRecorded: false, ...fields,
})
const lead = (fields: Record<string, unknown>) => ({
  ...base(),
  track: 'b2b', stage: 'call_queue', companyName: 'شرکت آزمایشی', industry: '', suggestedBy: 'davari',
  source: 'corporate_call', contactName: '', phone: '', request: '', assigneeId: 'davari', stageEnteredAt: hoursAgo(1),
  followUpDate: null, estimatedValue: null, rejectionReason: null, rejectionCategory: null, referredAt: null,
  reorderReminderDate: null, reorderDismissed: false, printCategory: 'standard', commissionPercent: 10,
  paymentStatus: 'pending', paidAmount: 0, settlementMonth: null, clientSettled: false, deliveryDate: null, note: '',
  ...fields,
})
const task = (fields: Record<string, unknown>) => ({
  ...base(), title: 'کار آزمایشی', area: 'general', assigneeId: 'beik', dueDate: today, weight: 1, isDone: false,
  completedAt: null, ...fields,
})
const phase0 = (fields: Record<string, unknown>) => ({
  ...base(), title: 'مورد فاز صفر', group: 'workshop', order: 1, assigneeId: 'beik', dueDate: null, note: '',
  isDone: false, completedAt: null, ...fields,
})
const shootDay = (date: string | null, fields: Record<string, unknown> = {}) => ({
  ...base(), title: '', date, attendeeIds: ['beik'], contentIds: [], checklist: [], adHocShots: [], isCompleted: false,
  note: '', ...fields,
})
const site = (fields: Record<string, unknown>) => ({
  ...base('beik', hoursAgo(240)), title: 'سایت', status: 'active', archivedAt: null, launchedAt: null,
  pages: [], deliverables: [], revisions: [], ...fields,
})
const retainer = (fields: Record<string, unknown>) => ({
  ...base(), month, amount: 10_500_000, isSettled: false, note: '', ...fields,
})
const revision = (fields: Record<string, unknown>) => ({
  id: `rev-${++seq}`, title: 'اصلاح آزمایشی', assigneeId: 'jahangiri', description: '', requestedAt: today, dueDate: null,
  status: 'todo', isOutOfContract: true, extraCost: 1_000_000, deletedAt: null, ...fields,
})
const clean = backup.createCleanDatabase(seed, 'beik', now)
const withData = (patch: Record<string, unknown>) => ({ ...clean, ...patch }) as typeof seed

// ---------------------------------------------------------------------------
// Section 1: guard, backups, url
// ---------------------------------------------------------------------------

check('password guard: Persian word boundaries pass ordinary words, block credentials', () => {
  for (const text of ['فیلامنت قرمز', 'قطعه ترمز', 'دکمه قرمز', 'رمزارز', 'رنگ قرمز روشن برای ترمز دستی']) {
    assert.equal(containsPasswordLikeText(text), false, text)
  }
  for (const text of ['رمز عبور: 1234', 'پسورد هاست', 'رمز: abc', 'pass=123', 'https://admin:secret@site.ir', 'رمز هاست را فرستادم']) {
    assert.equal(containsPasswordLikeText(text), true, text)
  }
})

check('deep shape check: seed passes; broken nested lists, ids, logs and settings fail', () => {
  assert.ok(schema.isCurrentDatabase(seed))
  assert.ok(schema.isCurrentDatabase(clean))
  const breakers: ((db: any) => void)[] = [
    (db) => { db.websiteProjects[0].pages = 'خراب' },
    (db) => { db.shootingDays[0].checklist = [{ title: 'بدون شناسه' }] },
    (db) => { db.content[0] = { ...db.content[0], activityLog: undefined } },
    (db) => { db.meetings[0].createdTaskIds = null },
    (db) => { db.settings = { ...db.settings, monthlyReelsMin: 0 } },
    (db) => { db.leads[0] = { ...db.leads[0], id: '' } },
  ]
  for (const breakIt of breakers) {
    const db = clone(seed)
    breakIt(db)
    assert.equal(schema.isCurrentDatabase(db), false)
    const parsed = backup.parseBackup(payloadOf(db))
    assert.equal(parsed.ok, false)
  }
})

check('restore: unknown members repaired, empty optional fields stay empty', () => {
  const db = clone(seed)
  const reel = db.content.find((item: any) => item.track === 'reels')
  reel.editorId = null
  db.leads[0].assigneeId = 'ghost'
  const customer = db.leads.find((item: any) => item.track === 'b2c')
  assert.ok(customer && !('suggestedBy' in customer))
  const parsed = backup.parseBackup(payloadOf(db))
  assert.ok(parsed.ok)
  assert.equal(parsed.database.content.find((item: any) => item.id === reel.id).editorId, null)
  assert.equal(parsed.database.leads[0].assigneeId, TEAM_IDS[0])
  const restoredCustomer = parsed.database.leads.find((item: any) => item.id === customer.id)
  assert.ok(!('suggestedBy' in restoredCustomer), 'a customer never gains a suggestedBy')
})

check('clean start: no activity anywhere, website project included', () => {
  assert.equal(clean.websiteProjects[0].activityLog.length, 0)
  const logs = schema.COLLECTION_NAMES.flatMap((name: string) => (clean as any)[name].flatMap((record: any) => record.activityLog))
  assert.equal(logs.length, 0)
  assert.equal(clean.fixedRetainers.length, 0)
})

check('external links: trimmed, invisible marks stripped, inner spaces and unsafe schemes refused', () => {
  assert.equal(normalizeExternalUrl('  https://example.com/a  '), 'https://example.com/a')
  assert.equal(normalizeExternalUrl('exa\u200Bmple.com'), 'https://example.com/')
  assert.equal(normalizeExternalUrl('java\tscript:alert(1)'), null)
  assert.equal(normalizeExternalUrl('\u202Ejavascript:alert(1)'), null)
  assert.equal(normalizeExternalUrl('example .com'), null)
  assert.equal(normalizeExternalUrl('فایل خام.com'), null)
  assert.equal(normalizeExternalUrl('data:text/html,x'), null)
})

// ---------------------------------------------------------------------------
// Section 2: finance, CSV, Toman input, leads, contacts, sorting
// ---------------------------------------------------------------------------

check('retainers: a record saved ahead never stops this month owing; no record, no past debt', () => {
  const nextMonth = jalaliMonthKeyOf(addDaysISO(endOfJalaliMonthISO(today), 1))!
  const previousMonthDay = addDaysISO(startOfJalaliMonthISO(today), -1)
  const previousMonth = jalaliMonthKeyOf(previousMonthDay)!
  const twoMonthsAgo = jalaliMonthKeyOf(addDaysISO(startOfJalaliMonthISO(previousMonthDay), -1))!

  // Batch 3: a stored amount (here 12,000,000 saved ahead) is never read; the schedule decides every month.
  const ahead = withData({ fixedRetainers: [retainer({ month: nextMonth, amount: 12_000_000 })] })
  const thisMonth = ledgerSel.buildMonthlyLedger(ahead, month, month)
  assert.equal(thisMonth.retainerAmount, 10_500_000)
  assert.equal(thisMonth.retainer.isBillable, true)
  // A month after the current one is never billed, whatever was saved for it.
  assert.equal(ledgerSel.buildMonthlyLedger(ahead, nextMonth, month).retainerAmount, 0)

  // No record before this month: no past debt.
  assert.equal(ledgerSel.buildMonthlyLedger(clean, previousMonth, month).retainerAmount, 0)
  const older = withData({ fixedRetainers: [retainer({ month: twoMonthsAgo })] })
  const gap = ledgerSel.buildMonthlyLedger(older, previousMonth, month)
  assert.equal(gap.retainer.isBillable, true)
  assert.equal(gap.retainer.record, null)
  assert.equal(gap.retainerAmount, 10_500_000)
})

check('statement text: formulas neutralized; net in Toman; no NaN', () => {
  for (const value of ['=1+1', '  =SUM(A1)', '+98', '-5', '@cmd', '\t=x', '\r=x']) {
    assert.ok(neutralizeFormula(value).startsWith("'"), JSON.stringify(value))
  }
  for (const value of ['سلام', '—', '1500', 'a=b']) assert.equal(neutralizeFormula(value), value)
  const text = buildSettlementMessage(ledgerSel.buildMonthlyLedger(seed, month, month))
  assert.ok(/تومان/.test(text))
  assert.ok(!/NaN|undefined|null/.test(text))
})

check('Toman input: whole, non-negative, capped; 0.4 is refused, never saved as 0', () => {
  const E = finance.TOMAN_INPUT_ERRORS
  assert.equal(finance.tomanInputError(1_500_000), null)
  assert.equal(finance.tomanInputError(0), null)
  assert.equal(finance.tomanInputError(0, { allowZero: false }), E.zero)
  assert.equal(finance.tomanInputError(0.4), E.fraction)
  assert.equal(finance.tomanInputError(-1), E.negative)
  assert.equal(finance.tomanInputError(finance.MAX_TOMAN), null)
  assert.equal(finance.tomanInputError(finance.MAX_TOMAN + 1), E.tooLarge)
  assert.equal(finance.tomanInputError(null), E.invalid)
  assert.equal(finance.tomanInputError(Number.NaN), E.invalid)
  assert.ok(!E.tooLarge.includes('e+'))
})

check('lead drafts: defaults per type, outcome fields only on their outcome, fractions refused', () => {
  assert.equal(createLeadDraft('b2b', 'jahangiri', today).assigneeId, B2B_FOLLOW_UP_OWNER)
  assert.equal(defaultLeadAssignee('b2c', 'jahangiri'), 'jahangiri')
  const draft = {
    ...createLeadDraft('b2c', 'jahangiri', today),
    name: 'مشتری آزمایشی', source: 'website',
    paymentStatus: 'deposit', paidAmount: '100', clientSettled: true,
  }
  // Batch 5A: direct leads assign `contactOwnerId` (`'beik'` if created by `beik`, else `'davari'`, never `'jahangiri'`).
  assert.equal(draft.assigneeId, B2B_FOLLOW_UP_OWNER)
  assert.equal(draft.contactOwnerId, B2B_FOLLOW_UP_OWNER)
  assert.equal(draft.isUrgent, false)
  const { errors, values } = validateLeadDraft(draft)
  assert.deepEqual(errors, {})
  const open = draftToNewLead(draft, values, 'website')
  assert.deepEqual(
    [open.stage, open.rejectionReason, open.paymentStatus, open.paidAmount, open.settlementMonth, open.clientSettled],
    ['call_queue', null, 'pending', 0, null, false],
  )
  // Batch 3 + 5A: the drawer always creates direct leads in Stage 1 (`call_queue`); later stages go through relay gates.
  assert.equal(draftToNewLead({ ...draft, stage: 'won' }, values, 'website').stage, 'call_queue')
  assert.equal(draftToNewLead({ ...draft, stage: 'lost' }, values, 'website').stage, 'call_queue')
  assert.equal(draftToNewLead({ ...draft, stage: 'awaiting_workshop' }, values, 'website').stage, 'call_queue')
  assert.equal(validateLeadDraft({ ...draft, amount: '123.5' }).errors.amount, finance.TOMAN_INPUT_ERRORS.fraction)
  assert.equal(validateLeadDraft({ ...draft, amount: '۱۲۰٬۰۰۰' }).values?.amount, 120_000)
})

check('contacts: email gets mailto, social links show the account, other sites the host', () => {
  assert.deepEqual(parseContact('sales@example.co'), { kind: 'email', href: 'mailto:sales@example.co', display: 'sales@example.co' })
  assert.equal(parseContact('https://www.instagram.com/my.shop/reels/')?.display, 'instagram.com/my.shop')
  assert.equal(parseContact('linkedin.com/company/acme/about')?.display, 'linkedin.com/company/acme')
  assert.equal(parseContact('t.me/myshop')?.display, 't.me/myshop')
  assert.equal(parseContact('https://example.com/a/b')?.display, 'example.com')
  assert.equal(parseContact('0912 345 6789')?.kind, 'phone')
  assert.equal(parseContact('@myshop')?.kind, 'handle')
  assert.equal(parseContact('  ')?.kind, undefined)
})

check('sorting: empty values sit at the bottom in both directions', () => {
  const sorted = (values: (string | number | null)[], direction: 'asc' | 'desc') =>
    [...values].sort((a, b) => compareSortValues(a, b, direction))
  assert.deepEqual(sorted(['b', null, 'a', null], 'asc'), ['a', 'b', null, null])
  assert.deepEqual(sorted(['b', null, 'a', null], 'desc'), ['b', 'a', null, null])
  assert.deepEqual(sorted([3, null, 1, 2], 'asc'), [1, 2, 3, null])
  assert.deepEqual(sorted([3, null, 1, 2], 'desc'), [3, 2, 1, null])
  assert.equal(compareSortValues(null, null, 'asc'), 0)
  assert.deepEqual(sorted(['2026-03-01', null, '2026-01-01'], 'desc'), ['2026-03-01', '2026-01-01', null])
})

// ---------------------------------------------------------------------------
// Section 3: monitor and dashboard
// ---------------------------------------------------------------------------

check('workload: the Wednesday inbox is nobody\'s work; tasks count their own size (1..3)', () => {
  assert.deepEqual([1, 2, 3].map(pm.taskWeight), [1, 2, 3])
  for (const bad of [0, 4, 2.5, '3', undefined, null, Number.NaN]) assert.equal(pm.taskWeight(bad), pm.WORKLOAD_WEIGHTS.general)
  const db = withData({
    leads: [lead({ stage: 'wednesday_review', assigneeId: 'davari' }), lead({ assigneeId: 'davari' })],
    tasks: [task({ assigneeId: 'jahangiri', weight: 3 }), task({ assigneeId: 'jahangiri', weight: 99 })],
  })
  const by = Object.fromEntries(pm.buildWorkload(db, 'all', today).members.map((m: any) => [m.userId, m]))
  assert.equal(by.davari.score, pm.WORKLOAD_WEIGHTS.lead)
  assert.equal(by.jahangiri.score, 3 + pm.WORKLOAD_WEIGHTS.general)
})

check('radar: a missed publish date counts as late; a follow-up booked for today is on schedule', () => {
  const latePublish = reels({ stage: 'editing', stageDeadline: day(3), publishDate: day(-4), stageEnteredAt: hoursAgo(1) })
  const items = pm.buildDelayRadar(withData({ content: [latePublish] }), today, now)
  assert.equal(items.length, 1)
  assert.equal(items[0].overdueDays, 4)
  const dueToday = lead({ stageEnteredAt: hoursAgo(200), followUpDate: today })
  assert.equal(pm.buildDelayRadar(withData({ leads: [dueToday] }), today, now).length, 0)
  const dueYesterday = lead({ stageEnteredAt: hoursAgo(200), followUpDate: day(-1) })
  const late = pm.buildDelayRadar(withData({ leads: [dueYesterday] }), today, now)
  assert.equal(late[0].overdueDays, 1)
})

check('urgent feed: open Phase 0 items due today appear and open the Phase 0 tab; the inbox does not', () => {
  const weekEnd = addDaysISO(startOfPersianWeekISO(today), 6)
  const open = phase0({ title: 'نور کارگاه', dueDate: today })
  const done = phase0({ dueDate: today, isDone: true })
  const later = phase0({ dueDate: addDaysISO(weekEnd, 3) })
  const trashed = { ...phase0({ dueDate: today }), deletedAt: hoursAgo(1) }
  const inbox = lead({ stage: 'wednesday_review', followUpDate: today })
  const feed = buildUrgentFeed(withData({ phaseZero: [open, done, later, trashed], leads: [inbox] }), today)
  const phase = feed.filter((item: any) => item.target.kind === 'phase0')
  assert.equal(phase.length, 1)
  assert.ok(phase[0].title.includes('نور کارگاه'))
  assert.equal(phase[0].category, 'general')
  assert.ok(!feed.some((item: any) => item.target.kind === 'lead'))
})

check('reels quota: in progress follows the publish month; an undated reel counts only this month', () => {
  const thisMonth = jalaliMonthOf(today)!
  const nextMonthDay = addDaysISO(endOfJalaliMonthISO(today), 3)
  const nextMonth = jalaliMonthOf(nextMonthDay)!
  const content = [
    reels({ stage: 'editing', publishDate: null }),
    reels({ stage: 'editing', publishDate: nextMonthDay }),
    reels({ stage: 'idea', publishDate: null }),
    reels({ stage: 'published', publishDate: today }),
    { ...reels({ stage: 'editing' }), deletedAt: hoursAgo(1) },
  ]
  assert.deepEqual(getReelsQuota(content, thisMonth, today), { published: 1, inProgress: 1 })
  assert.deepEqual(getReelsQuota(content, nextMonth, today), { published: 0, inProgress: 1 })
})

// ---------------------------------------------------------------------------
// Section 4: calendar, website, Wednesdays, seed
// ---------------------------------------------------------------------------

check('calendar: an open shooting day counts what is ready now; a finished one what was filmed', () => {
  const ready = [reels({ stage: 'ready_to_shoot' }), reels({ stage: 'ready_to_shoot' })]
  const filmed = reels({ stage: 'editing' })
  const openDay = shootDay(day(2), { contentIds: [filmed.id] })
  const doneDay = shootDay(day(-2), { isCompleted: true, contentIds: [filmed.id, 'deleted-id'] })
  const events = cal.buildCalendarEvents(
    withData({ content: [...ready, filmed], shootingDays: [openDay, doneDay] }),
    { start: day(-5), end: day(5) },
  )
  const byKey = Object.fromEntries(events.map((event: any) => [event.key, event]))
  assert.equal(byKey[`shooting-${openDay.id}`].title, 'آفیش کارگاه (۲ سناریو)')
  assert.equal(byKey[`shooting-${doneDay.id}`].title, 'آفیش کارگاه (۱ سناریو)')
  const meetings = events.filter((event: any) => event.kind === 'meeting')
  assert.ok(meetings.length > 0)
  assert.ok(meetings.every((event: any) => event.link.date === event.date))
})

check('Batch 4: no out-of-contract message any more; the support report carries no Toman', () => {
  assert.equal(websiteTemplates.buildExtraRevisionsMessage, undefined)
  // A legacy revision with a cost: read as a ticket, reported by what was done, never by what it cost.
  const project = site({
    revisions: [revision({ status: 'done', isOutOfContract: true, extraCost: 4_500_000, title: 'وبلاگ' })],
  })
  const tickets = project.revisions.map(siteSupport.normalizeSiteTicket)
  const report = websiteTemplates.buildSiteMonthlyReport(tickets, today)
  assert.ok(!/تومان|۴٬۵۰۰٬۰۰۰|4500000|undefined|NaN|null/.test(report))
})

check('minutes and pulse wording: سناریو آماده آفیش, never اسکریپت', () => {
  const minutes = buildMeetingMinutes({
    date: getTargetWednesday(today), approvedCompanies: [], rejectedCompanies: [], notes: '', tasks: [],
    pulse: buildMeetingPulse(seed, today),
  })
  assert.ok(minutes.includes('سناریو آماده آفیش'))
  assert.ok(!minutes.includes('اسکریپت'))
})

check('seed: last month\'s analytics name no reel of this month; this week\'s done tasks were done this week', () => {
  assert.equal(seed.analytics.find((record: any) => record.id === 'analytics-1').topContentId, null)
  for (const record of seed.analytics) {
    if (!record.topContentId) continue
    const item = seed.content.find((candidate: any) => candidate.id === record.topContentId)
    assert.ok(item && jalaliMonthKeyOf(item.publishDate) === jalaliMonthKeyOf(record.month))
  }
  const weekStart = startOfPersianWeekISO(today)
  const weekStartMs = parseISO(weekStart)!.getTime()
  const doneThisWeek = seed.tasks.filter((item: any) => item.isDone && item.dueDate >= weekStart)
  assert.ok(doneThisWeek.length > 0)
  for (const item of doneThisWeek) {
    const at = Date.parse(item.completedAt)
    assert.ok(at >= weekStartMs && at <= Date.now() + 1000, `${item.id} completedAt ${item.completedAt}`)
  }
})

// ---------------------------------------------------------------------------
// Section 5: dates
// ---------------------------------------------------------------------------

check('addDaysISO: calendar arithmetic across daylight saving, month, leap and year ends', () => {
  assert.equal(addDaysISO('2026-03-07', 1), '2026-03-08')
  assert.equal(addDaysISO('2026-03-08', 1), '2026-03-09')
  assert.equal(addDaysISO('2026-10-31', 2), '2026-11-02')
  assert.equal(addDaysISO('2026-12-31', 1), '2027-01-01')
  assert.equal(addDaysISO('2028-02-28', 1), '2028-02-29')
  assert.equal(addDaysISO('2027-02-28', 1), '2027-03-01')
  assert.equal(addDaysISO('2026-03-22', -1), '2026-03-21')
  assert.equal(addDaysISO('2027-01-01', -366), '2025-12-31')
  for (let offset = -400; offset <= 800; offset += 1) {
    assert.equal(diffDaysISO('2026-01-01', addDaysISO('2026-01-01', offset)), offset)
  }
  const stamp = '2026-12-19T22:30:00.000Z'
  assert.equal(addDaysISO(stamp, 0), toISODate(new Date(stamp)))
  assert.equal(addDaysISO(stamp, 1), addDaysISO(toISODate(new Date(stamp)), 1))
})

check('formatRelativeDay: measured from the day it is given', () => {
  assert.equal(formatRelativeDay('2026-01-01', '2026-01-01'), 'امروز')
  assert.equal(formatRelativeDay('2026-01-02', '2026-01-01'), 'فردا')
  assert.equal(formatRelativeDay('2025-12-31', '2026-01-01'), 'دیروز')
  assert.equal(formatRelativeDay('2026-01-11', '2026-01-01'), '۱۰ روز دیگر')
  assert.equal(formatRelativeDay('2025-12-22', '2026-01-01'), '۱۰ روز پیش')
  assert.equal(formatRelativeDay(null, '2026-01-01'), '—')
  assert.equal(formatRelativeDay(today), 'امروز')
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'local'}, today=${today})`)
