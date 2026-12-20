import assert from 'node:assert/strict'

const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const { migrateToV5 } = await import(`${src}services/migrateToV5.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const websiteTemplates = await import(`${src}utils/websiteTemplates.ts`)
const siteSupport = await import(`${src}utils/siteSupport.ts`)
const { getWebsiteProject } = await import(`${src}utils/websiteProject.ts`)
const { buildUrgentFeed } = await import(`${src}utils/urgentFeed.ts`)
const jalali = await import(`${src}utils/jalali.ts`)
const { toGregorian, jalaaliMonthLength } = await import('file:///D:/Amir/3dprint-panel/node_modules/jalaali-js/dist/index.js')

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}
const clone = <T,>(value: T): T => structuredClone(value)
const pad = (n: number) => String(n).padStart(2, '0')

// --- (a) Grid alignment ----------------------------------------------------
check('Esfand lengths: 1403 leap (30), 1404 and 1405 not (29), 1408 leap (30)', () => {
  assert.equal(jalali.jalaliMonthLength(1403, 12), 30)
  assert.equal(jalali.jalaliMonthLength(1404, 12), 29)
  assert.equal(jalali.jalaliMonthLength(1405, 12), 29)
  assert.equal(jalali.jalaliMonthLength(1408, 12), 30)
  assert.equal(cal.buildMonthCells({ jy: 1403, jm: 12 }).filter(Boolean).length, 30)
  assert.equal(cal.buildMonthCells({ jy: 1405, jm: 12 }).filter(Boolean).length, 29)
})

check('known weekdays: 1405/01/01 Sat, 1404/01/01 Fri, 1403/12/01 Wed, 1403/12/30 Thu', () => {
  assert.equal(jalali.jalaliWeekdayIndex(1405, 1, 1), 0)
  assert.equal(jalali.jalaliWeekdayIndex(1404, 1, 1), 6)
  assert.equal(jalali.jalaliWeekdayIndex(1403, 12, 1), 4)
  assert.equal(jalali.jalaliWeekdayIndex(1403, 12, 30), 5)
  assert.equal(jalali.persianWeekdayIndex('2026-03-21'), 0)
  const first = cal.buildMonthCells({ jy: 1405, jm: 1 })
  assert.equal(first[0]?.iso, '2026-03-21')
  const esfand = cal.buildMonthCells({ jy: 1403, jm: 12 })
  assert.equal(esfand.slice(0, 4).every((cell) => cell === null), true)
  assert.equal(esfand[4]?.iso, '2025-02-19')
})

check('every month 1400-1410: Sat-first columns, contiguous days, full rows', () => {
  for (let jy = 1400; jy <= 1410; jy += 1) {
    for (let jm = 1; jm <= 12; jm += 1) {
      const cells = cal.buildMonthCells({ jy, jm })
      assert.equal(cells.length % 7, 0)
      const days = cells.filter(Boolean)
      assert.equal(days.length, jalaaliMonthLength(jy, jm))
      cells.forEach((cell, index) => {
        if (!cell) return
        assert.equal(cell.weekday, index % 7)
        const { gy, gm, gd } = toGregorian(jy, jm, cell.jd)
        assert.equal(cell.iso, `${gy}-${pad(gm)}-${pad(gd)}`)
        // Independent check: noon UTC of that day, JS weekday mapped Sat=0.
        const utc = new Date(`${cell.iso}T12:00:00Z`).getUTCDay()
        assert.equal(cell.weekday, (utc + 1) % 7, `${jy}/${jm}/${cell.jd}`)
      })
      for (let i = 1; i < days.length; i += 1) {
        assert.equal(jalali.addDaysISO(days[i - 1]!.iso, 1), days[i]!.iso)
      }
      const range = cal.monthRange({ jy, jm })
      assert.equal(range.start, days[0]!.iso)
      assert.equal(range.end, days[days.length - 1]!.iso)
    }
  }
})

check('week ranges run Saturday to Friday; titles read across months and years', () => {
  const range = cal.weekRange('2026-12-17')
  assert.equal(jalali.persianWeekdayIndex(range.start), 0)
  assert.equal(jalali.persianWeekdayIndex(range.end), 6)
  assert.equal(cal.formatWeekTitle({ start: '2026-12-12', end: '2026-12-18' }), '۲۱ تا ۲۷ آذر ۱۴۰۵')
  assert.equal(cal.formatWeekTitle({ start: '2026-12-19', end: '2026-12-25' }), '۲۸ آذر تا ۴ دی ۱۴۰۵')
  assert.equal(cal.formatWeekTitle({ start: '2026-03-14', end: '2026-03-20' }), '۲۳ تا ۲۹ اسفند ۱۴۰۴')
  assert.equal(cal.formatWeekTitle({ start: '2026-03-15', end: '2026-03-21' }), '۲۴ اسفند ۱۴۰۴ تا ۱ فروردین ۱۴۰۵')
})

// --- (b) Events ------------------------------------------------------------
const today = jalali.todayISO()
const seed = createSeedDatabase(5)
const wide = { start: jalali.addDaysISO(today, -40), end: jalali.addDaysISO(today, 40) }
const visible = (data: unknown, filters = {}) =>
  cal.filterCalendarEvents(cal.buildCalendarEvents(data, wide), { ...cal.DEFAULT_CALENDAR_FILTERS, ...filters }, today)

check('published content: no stage deadline, publish event done and never overdue', () => {
  const data = clone(seed)
  const item = data.content.find((candidate: { stage: string }) => candidate.stage !== 'published')
  item.stage = 'published'
  item.stageDeadline = jalali.addDaysISO(today, -3)
  item.publishDate = jalali.addDaysISO(today, -2)
  const events = visible(data).filter((event: { key: string }) => event.key.endsWith(item.id))
  assert.equal(events.some((event: { kind: string }) => event.kind === 'content_deadline'), false)
  const publish = events.find((event: { kind: string }) => event.kind === 'content_publish')
  assert.ok(publish)
  assert.equal(publish.isCompleted, true)
  assert.equal(cal.isCalendarEventOverdue(publish, today), false)
  assert.equal(publish.title, `انتشار: ${item.title}`)
})

check('open content keeps its stage deadline, overdue once past', () => {
  const data = clone(seed)
  const item = data.content.find((candidate: { stage: string }) => candidate.stage === 'editing')
  item.stageDeadline = jalali.addDaysISO(today, -1)
  const event = visible(data).find((candidate: { key: string }) => candidate.key === `content-deadline-${item.id}`)
  assert.ok(event)
  assert.ok(event.title.startsWith('ددلاین در حال تدوین: '))
  assert.equal(cal.isCalendarEventOverdue(event, today), true)
})

check('weekly meeting: every Wednesday, kept under a single-member filter, never overdue', () => {
  const meetings = visible(seed, { assigneeId: 'davari' }).filter((event: { kind: string }) => event.kind === 'meeting')
  const wednesdays = jalali.eachDayISO(wide.start, wide.end).filter((day: string) => jalali.persianWeekdayIndex(day) === 4)
  assert.deepEqual(meetings.map((event: { date: string }) => event.date), wednesdays)
  assert.ok(meetings.some((event: { date: string }) => event.date < today))
  assert.equal(meetings.some((event: { date: string }) => cal.isCalendarEventOverdue(event, today)), false)
  assert.equal(visible(seed, { isOverdueOnly: true }).some((event: { kind: string }) => event.kind === 'meeting'), false)
  assert.equal(visible(seed, { category: 'content' }).some((event: { kind: string }) => event.kind === 'meeting'), false)
  assert.equal(visible(seed, { category: 'general' }).filter((event: { kind: string }) => event.kind === 'meeting').length, wednesdays.length)
  assert.equal(seed.meetings.length, createSeedDatabase(5).meetings.length, 'projection never writes meetings')
})

// Batch 4: پشتیبانی سایت replaced pages, deliverables and out-of-contract costs with four-stage tickets.
const siteEvents = (data: any) => cal.buildCalendarEvents(data, wide, { includeSite: true, today })
const siteVisible = (data: unknown, filters = {}) =>
  cal.filterCalendarEvents(siteEvents(data), { ...cal.DEFAULT_CALENDAR_FILTERS, ...filters }, today)
const rawTicket = (data: any, id: string) => data.websiteProjects[0].revisions.find((raw: any) => raw.id === id)

check('soft-deleted records never appear; site tickets only for a member who sees پشتیبانی سایت', () => {
  const data = clone(seed)
  rawTicket(data, 'site-4').deletedAt = new Date().toISOString()
  data.tasks[1].deletedAt = new Date().toISOString()
  const keys = new Set(siteVisible(data, { showArchivedWebsite: true }).map((event: { key: string }) => event.key))
  assert.equal(keys.has('site-ticket-site-4'), false)
  assert.equal(keys.has(`task-${data.tasks[1].id}`), false)
  const liveKeys = new Set(siteVisible(seed).map((event: { key: string }) => event.key))
  assert.equal(liveKeys.has('site-ticket-site-4'), true)
  assert.equal(liveKeys.has(`task-${data.tasks[1].id}`), true)
  // Without access (the default): not one ticket, whatever the filters.
  assert.equal(visible(seed, { showArchivedWebsite: true }).some((event: { kind: string }) => event.kind === 'site_ticket'), false)
})

check('site tickets: stage 3 never overdue, legacy داوری reads as جهانگیری, archive hidden until the toggle', () => {
  const data = clone(seed)
  rawTicket(data, 'site-9').dueDate = jalali.addDaysISO(today, -3)
  const byKey = Object.fromEntries(siteEvents(data).map((event: any) => [event.key, event]))
  const review = byKey['site-ticket-site-6']
  assert.equal(review.isCompleted, true)
  assert.equal(cal.isCalendarEventOverdue(review, today), false)
  assert.equal(review.statusLabel, 'در انتظار بررسی اولیه')
  assert.deepEqual(review.assigneeIds, ['beik'])
  const late = byKey['site-ticket-site-4']
  assert.equal(cal.isCalendarEventOverdue(late, today), true)
  assert.deepEqual(late.assigneeIds, ['jahangiri'])
  const legacy = byKey['site-ticket-site-3']
  assert.equal(rawTicket(data, 'site-3').assigneeId, 'davari', 'the stored record is never rewritten by reading')
  assert.deepEqual(legacy.assigneeIds, ['jahangiri'])
  assert.equal(legacy.statusLabel, 'ثبت درخواست')
  const archived = byKey['site-ticket-site-9']
  assert.equal(archived.isArchived, true)
  assert.equal(archived.link.tab, 'archive')
  assert.equal(siteVisible(data).some((event: { key: string }) => event.key === archived.key), false)
  assert.equal(siteVisible(data, { showArchivedWebsite: true }).some((event: { key: string }) => event.key === archived.key), true)
})

check('done tasks stay visible and are never overdue', () => {
  const data = clone(seed)
  data.tasks[0].dueDate = jalali.addDaysISO(today, -2)
  data.tasks[0].isDone = true
  const done = visible(data).find((event: { key: string }) => event.key === `task-${data.tasks[0].id}`)
  assert.ok(done)
  assert.equal(cal.isCalendarEventOverdue(done, today), false)
})

check('sales: open follow-ups and live reorder reminders only', () => {
  const data = clone(seed)
  const won = data.leads.find((lead: { stage: string }) => lead.stage === 'won')
  won.reorderReminderDate = jalali.addDaysISO(today, 2)
  won.reorderDismissed = false
  let events = visible(data)
  assert.ok(events.some((event: { key: string }) => event.key === `reorder-${won.id}`))
  won.reorderDismissed = true
  events = visible(data)
  assert.equal(events.some((event: { key: string }) => event.key === `reorder-${won.id}`), false)
  const closed = events.filter((event: { kind: string; link: { leadId: string } }) => event.kind === 'lead_follow_up')
    .map((event: { link: { leadId: string } }) => data.leads.find((lead: { id: string }) => lead.id === event.link.leadId))
  assert.equal(closed.some((lead: { stage: string }) => lead.stage === 'won' || lead.stage === 'lost'), false)
})

// --- Dashboard feed ----------------------------------------------------------
check('dashboard feed: site tickets only with access; urgent, late and stage 3 join; done and trash never', () => {
  const siteKeys = (feed: any[]) => feed.filter((item) => item.key.startsWith('site-')).map((item) => item.key)
  assert.deepEqual(siteKeys(buildUrgentFeed(seed, today)), [])
  const feed = buildUrgentFeed(seed, today, { includeSite: true })
  assert.deepEqual(new Set(siteKeys(feed)), new Set(['site-site-1', 'site-site-4', 'site-site-6', 'site-site-7']))
  const row = (key: string) => feed.find((item: { key: string }) => item.key === key)
  assert.equal(row('site-site-4').tier, 'overdue')
  assert.equal(row('site-site-1').tier, 'awaiting', 'فوری whatever its date')
  assert.equal(row('site-site-6').tier, 'awaiting')
  assert.equal(row('site-site-6').assigneeId, 'beik')
  assert.equal(row('site-site-6').stage.label, 'در انتظار بررسی اولیه')
  assert.equal(row('site-site-7').stage.label, 'ارسال‌شده به کارفرما')
  // A ticket back from the employer carries its round as a pill.
  const data = clone(seed)
  rawTicket(data, 'site-5').dueDate = today
  const revised = buildUrgentFeed(data, today, { includeSite: true }).find((item: { key: string }) => item.key === 'site-site-5')
  assert.deepEqual(revised.badge, { label: 'بازنگری ۱', tone: 'rose' })
})

// --- (c) Seed and texts ------------------------------------------------------
check('site seed: every stage, one archived, one trashed, one legacy; zero cost anywhere', () => {
  const tickets = siteSupport.liveSiteTickets(seed)
  assert.deepEqual(siteSupport.summarizeSiteSupport(tickets, today), {
    requested: 3, inProgress: 2, awaitingClient: 2, sentToClient: 1, doneThisMonth: 1, overdue: 1, urgent: 1,
  })
  assert.deepEqual(siteSupport.archivedSiteTickets(tickets, today).map((ticket: { id: string }) => ticket.id), ['site-9'])
  assert.deepEqual(siteSupport.trashedSiteTickets(siteSupport.allSiteTickets(seed)).map((ticket: { id: string }) => ticket.id), ['site-10'])
  const project = getWebsiteProject(seed)!
  assert.ok(project.revisions.every((raw: any) => raw.isOutOfContract === false && raw.extraCost === null))
  assert.deepEqual([project.pages.length, project.deliverables.length], [0, 0])
  assert.ok(seed.settings.siteHealth?.siteUrl?.startsWith('https://'))
})

check('support report: this month only, links kept Latin, Persian digits elsewhere, never a Toman', () => {
  const report = websiteTemplates.buildSiteMonthlyReport(siteSupport.liveSiteTickets(seed), today)
  assert.ok(report.includes('اصلاح شماره تماس در فوتر'))
  assert.ok(report.includes('لینک: https://example.com/contact'))
  assert.equal(report.includes('افزودن نقشه کارگاه'), false, 'approved last month: in the archive, not this report')
  assert.equal(report.includes('صفحه آزمایشی کمپین'), false, 'trashed')
  assert.equal(/تومان|undefined|NaN|null/.test(report), false)
  const withoutLinks = report.split('\n').filter((line: string) => !line.trimStart().startsWith('لینک:')).join('\n')
  assert.equal(/\d/.test(withoutLinks), false, 'Persian digits only')
})

check('legacy revision with a cost: read losslessly as a ticket, the cost kept in storage and never read', () => {
  const raw = {
    id: 'legacy-cost', title: 'وبلاگ', description: '', requestedAt: today, dueDate: null, status: 'in_progress',
    assigneeId: 'davari', isOutOfContract: true, extraCost: 4_500_000, deletedAt: null,
  }
  const ticket = siteSupport.normalizeSiteTicket(raw)
  assert.equal('extraCost' in ticket || 'isOutOfContract' in ticket, false)
  assert.equal(ticket.stage, 'in_progress')
  assert.equal(ticket.assigneeId, 'jahangiri')
  assert.equal(ticket.requestSource, 'client_request')
  const written = siteSupport.applySiteTicketPatch(raw, { executionNotes: 'شروع شد' })
  assert.equal(written.extraCost, 4_500_000)
  assert.equal(written.isOutOfContract, true)
  assert.equal(written.executionNotes, 'شروع شد')
})

// --- Migration -----------------------------------------------------------------
check('v4 -> v5 migration keeps every item and backfills defaults', () => {
  const v4 = {
    version: 4,
    tasks: [{ id: 't1' }],
    websiteProjects: [
      {
        id: 'w1',
        createdBy: 'beik',
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-02T08:00:00.000Z',
        title: 'سایت',
        status: 'active',
        archivedAt: null,
        launchedAt: null,
        pages: [
          { id: 'p1', title: 'اصلی', status: 'in_review', assigneeId: 'davari', deadline: '2026-12-01' },
          { id: 'p2', title: 'تماس', status: 'done', assigneeId: 'ghost', deadline: null },
        ],
        milestones: [
          { id: 'm1', title: 'طرح', dueDate: '2026-11-20', assigneeId: 'jahangiri', completedAt: '2026-11-19T10:00:00.000Z' },
          { id: 'm2', title: 'انتشار', dueDate: '2026-12-30', assigneeId: 'davari', completedAt: null },
        ],
        deliverables: [
          { id: 'd1', kind: 'domain', title: 'دامنه', isReceived: true, dueDate: null, receivedAt: '2026-11-03T10:00:00.000Z', note: '' },
          { id: 'd2', kind: 'weird', title: 'عکس', isReceived: false, dueDate: '2026-12-10', receivedAt: null, note: 'x' },
        ],
        revisions: [
          { id: 'r1', title: 'رنگ', requestedAt: '2026-12-01', status: 'in_review', isOutOfContract: false, extraCost: 500 },
          { id: 'r2', title: 'وبلاگ', requestedAt: '2026-12-02', status: 'todo', isOutOfContract: true, extraCost: 1234.6 },
          { id: 'r3', title: 'درگاه', status: 'todo', isOutOfContract: true, extraCost: Number.NaN },
        ],
      },
    ],
  }
  const v5 = migrateToV5(v4)
  const site = v5.websiteProjects[0]
  assert.equal('milestones' in site, false)
  assert.deepEqual(site.pages.map((page: { id: string }) => page.id), ['p1', 'p2', 'm1', 'm2'])
  assert.deepEqual(site.pages.map((page: { status: string }) => page.status), ['in_progress', 'done', 'done', 'todo'])
  assert.deepEqual(site.pages.map((page: { kind: string }) => page.kind), ['page', 'page', 'milestone', 'milestone'])
  assert.equal(site.pages[1].assigneeId, 'beik')
  assert.equal(site.pages[2].deadline, '2026-11-20')
  assert.ok(site.pages.every((page: { deletedAt: unknown; description: string; previewUrl: string }) => page.deletedAt === null && page.description === '' && page.previewUrl === ''))
  assert.deepEqual(site.deliverables.map((item: { status: string }) => item.status), ['received', 'pending'])
  assert.equal(site.deliverables[1].kind, 'other')
  assert.equal('isReceived' in site.deliverables[0], false)
  assert.equal(site.deliverables[0].driveUrl, '')
  assert.equal(site.revisions[0].status, 'in_progress')
  assert.equal(site.revisions[0].extraCost, null, 'in-contract never keeps a fee')
  assert.equal(site.revisions[1].extraCost, 1235)
  assert.equal(site.revisions[2].extraCost, null)
  assert.equal(site.revisions[2].requestedAt, jalali.toISODate(new Date('2026-11-01T08:00:00.000Z')))
  assert.ok(site.revisions.every((item: { dueDate: unknown; description: string }) => item.dueDate === null && item.description === ''))
  assert.deepEqual(v5.tasks, v4.tasks)
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'system'}, today=${today})`)
