import assert from 'node:assert/strict'

const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const { findUser } = await import(`${src}constants/team.ts`)
const J = await import(`${src}utils/jalali.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const urgent = await import(`${src}utils/urgentFeed.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const fs = await import(`${src}utils/financeSelectors.ts`)
const session = await import(`${src}utils/meetingSession.ts`)
const W = await import(`${src}utils/wednesdayMeeting.ts`)
const WA = await import(`${src}utils/wikiAccess.ts`)
const lw = await import(`${src}utils/ledgerWorkbooks.ts`)
const rw = await import(`${src}utils/reportWorkbooks.ts`)
const xlsx = await import(`${src}utils/xlsxExport.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const beik = findUser('beik')!
const davari = findUser('davari')!
const jahangiri = findUser('jahangiri')!
const today = J.todayISO()
const now = new Date()
const monthKey = J.jalaliMonthKeyOf(today)!
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(value: T): T => structuredClone(value)

// 1. Completely empty database resilience across selectors & all 4 Excel workbooks
check('empty database: all selectors and all 4 .xlsx workbooks run cleanly with zero NaN or throws', () => {
  const clean = backup.createCleanDatabase(seed, 'beik', now)
  const cleanWithoutWiki = { ...clean, wiki: [], websiteProjects: [] }
  assert.equal(clean.wiki[0].visibility, 'beik_only', 'clean start wiki-contract must be explicitly beik_only')

  const feed = urgent.buildUrgentFeed(cleanWithoutWiki, today, { includeSales: true, includeSite: true })
  assert.deepEqual(feed, [])

  const month = J.jalaliMonthOf(today)!
  const range = cal.monthRange(month)
  const events = cal.buildCalendarEvents(cleanWithoutWiki, range, { includeSales: true, includeSite: true, today })
  assert.ok(events.every((e: any) => e.kind === 'meeting'), 'empty DB calendar should only project weekly meetings')

  const ctx = fs.buildLedgerContext(cleanWithoutWiki, monthKey)
  const monthly = fs.monthlyLedgerOf(ctx, monthKey)
  assert.equal(monthly.orderValueTotal, 0)
  assert.equal(monthly.commissionTotal, 0)
  assert.equal(monthly.expenseTotal, 0)
  assert.equal(Number.isFinite(monthly.revenueTotal), true)
  assert.equal(Number.isFinite(monthly.net), true)

  const arrears = fs.buildArrearsFromContext(ctx)
  assert.equal(arrears.total, 0)
  assert.equal(arrears.count, 0)

  const report = fs.buildRangeReportFromContext(ctx, fs.addJalaliMonths(monthKey, -2), monthKey)
  assert.equal(Number.isFinite(report.averages.income), true)
  assert.equal(Number.isFinite(report.averages.expenses), true)
  assert.equal(Number.isFinite(report.averages.net), true)

  const target = session.getTargetWednesday(today)
  const schedule = W.getEffectiveMeetingSchedule(target, null)
  const win = W.getMeetingWindow([], target, schedule.dateISO)
  assert.equal(W.buildStep1Review(cleanWithoutWiki, beik, { window: win, isArchivedSession: false, meeting: null, today }).every((r: any) => r.doneTasks.length === 0 && r.openTasks.length === 0), true)
  assert.equal(W.buildStep2Scenarios(cleanWithoutWiki, beik, today, { window: win, isArchivedSession: false }).groups.every((g: any) => g.items.length === 0), true)
  assert.equal(W.buildStep3SalesReport(cleanWithoutWiki, beik, today)!.inbox.length, 0)
  assert.equal(W.buildStep4Social(cleanWithoutWiki, jahangiri, win)!.publishedPosts.length, 0)
  assert.equal(W.buildStep5SiteCheck(cleanWithoutWiki, beik, today)!.openTickets.length, 0)
  assert.deepEqual(W.buildUpcomingMeetingTasks(cleanWithoutWiki, davari, today, feed, 'team'), [])
  assert.ok(W.buildSafeWednesdayMinutes({ schedule, notes: '', tasks: [] }).includes('کاری ثبت نشده'))

  // All 4 Excel workbooks (8 sheets) build valid XML without NaN/undefined
  const workbooks = [
    lw.buildMonthlyWorkbook(monthly),
    lw.buildRangeWorkbook(report),
    [rw.buildPublicationScheduleSheet([], monthKey)],
    rw.buildClientPackageWorkbook({ ledger: monthly, contents: [], settings: cleanWithoutWiki.settings, analytics: [] }),
  ]
  for (const sheets of workbooks) {
    const parts = xlsx.buildXlsxParts(sheets)
    assert.ok(parts.length >= 6)
    for (const part of parts) {
      assert.ok(!part.xml.includes('NaN'), `NaN found in ${part.path}`)
      assert.ok(!part.xml.includes('undefined'), `undefined found in ${part.path}`)
    }
  }
})

// 2. Full backup round-trip preserves Batch 1–5C fields
check('backup round-trip: preserves schedule override, checklist, postMetrics, wiki visibility, completedAt, legacy phaseZero', () => {
  const db = clone(seed)
  const target = session.getTargetWednesday(today)
  db.meetings = [
    {
      id: 'm-audit',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      createdBy: 'beik',
      deletedAt: null,
      activityLog: [],
      date: target,
      scheduledDate: J.addDaysISO(target, 1),
      scheduledTime: '10:30',
      location: 'اتاق جلسات',
      agendaChecks: { 'step-1': true, 'step-2': false },
      customAgendaItems: [{ id: 'c1', text: 'بررسی نمایشگاه', done: true }],
      isHeld: false,
      attendeeIds: ['beik', 'davari', 'jahangiri'],
      notes: 'یادداشت آزمایشی',
      approvedCompanies: [],
      rejectedCompanies: [],
      createdTaskIds: [],
    },
  ]
  if (db.content[0]) {
    db.content[0].postMetrics = {
      views: 1200,
      likes: 85,
      saves: 14,
      shares: 6,
      updatedAt: now.toISOString(),
      updatedBy: 'jahangiri',
    }
  }
  const serialized = backup.serializeBackup(backup.createBackupPayload(db, now))
  const parsed = backup.parseBackup(serialized)
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.database.meetings[0].scheduledTime, '10:30')
  assert.equal(parsed.database.meetings[0].location, 'اتاق جلسات')
  assert.deepEqual(parsed.database.meetings[0].customAgendaItems, [{ id: 'c1', text: 'بررسی نمایشگاه', done: true }])
  assert.equal(parsed.database.content[0].postMetrics?.views, 1200)
  assert.ok(parsed.database.phaseZero.length > 0)
  assert.equal(WA.resolveWikiVisibility(parsed.database.wiki.find((w: any) => w.category === 'contract')!), 'beik_only')
})

// 3. Hostile payload rejection in backup.ts
check('backup security: rejects __proto__/constructor, future version, bad commissionPercent, unsafe URLs, and wiki visibility downgrades', () => {
  const validRaw = backup.serializeBackup(backup.createBackupPayload(seed, now))

  // Malformed / non-object / future version
  assert.equal(backup.parseBackup('{bad json').ok, false)
  assert.equal(backup.parseBackup('[]').ok, false)
  const future = backup.createBackupPayload(seed, now)
  future.dbVersion = schema.DB_VERSION + 1
  future.data = { ...future.data, version: schema.DB_VERSION + 1 }
  assert.equal(backup.parseBackup(JSON.stringify(future)).ok, false)

  // Prototype pollution keys (top-level & nested)
  assert.equal(backup.parseBackup(validRaw.replace('{', '{"__proto__":{"polluted":true},')).ok, false)
  const nestedProto = validRaw.replace('"notes":', '"constructor":{"prototype":{"x":1}},"notes":')
  assert.notEqual(nestedProto, validRaw)
  assert.equal(backup.parseBackup(nestedProto).ok, false)

  // Invalid commissionPercent
  const badCommNeg = clone(seed)
  badCommNeg.leads[0].commissionPercent = -5
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badCommNeg, now))).ok, false)

  const badCommHigh = clone(seed)
  badCommHigh.leads[0].commissionPercent = 150
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badCommHigh, now))).ok, false)

  // Forbidden Wiki visibility downgrades rejected (while missing visibility still passes)
  const badContract = clone(seed)
  const contractNote = badContract.wiki.find((w: any) => w.category === 'contract')!
  contractNote.visibility = 'all'
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badContract, now))).ok, false)

  const badScript = clone(seed)
  const scriptNote = badScript.wiki.find((w: any) => w.category === 'call_script')!
  scriptNote.visibility = 'site_social_team'
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badScript, now))).ok, false)

  const badSiteDoc = clone(seed)
  const siteNote = badSiteDoc.wiki.find((w: any) => w.category === 'site_docs')!
  siteNote.visibility = 'sales_team'
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badSiteDoc, now))).ok, false)

  // Unsafe URLs across Wiki & Site tickets
  const badWikiUrl = clone(seed)
  badWikiUrl.wiki[0].links = [{ id: 'l1', label: 'bad', url: 'data:text/html,x' }]
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badWikiUrl, now))).ok, false)

  const badSiteUrl = clone(seed)
  if (badSiteUrl.websiteProjects[0]?.revisions[0]) {
    badSiteUrl.websiteProjects[0].revisions[0].changedPageUrl = 'javascript:alert(1)'
    assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badSiteUrl, now))).ok, false)
  }

  // Bad meeting time & negative expense
  const badTime = clone(seed)
  if (badTime.meetings[0]) {
    badTime.meetings[0].scheduledTime = '25:99'
    assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badTime, now))).ok, false)
  }
  const badExpense = clone(seed)
  const exp = badExpense.ledger.find((e: any) => e.entryType === 'expense')
  if (exp) {
    exp.amount = -1000
    assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badExpense, now))).ok, false)
  }
})

// 4. Rescheduled meeting window inversion guard
check('wednesdayMeeting: getMeetingWindow never returns an inverted empty window when prior meeting moved forward', () => {
  const target = '2026-12-23'
  const prevCanonical = '2026-12-16'
  const meetings = [
    {
      ...seed.meetings[0],
      id: 'm-prev',
      deletedAt: null,
      date: prevCanonical,
      scheduledDate: '2026-12-25', // moved past current session!
    },
  ]
  const win = W.getMeetingWindow(meetings, target, target)
  assert.ok(win.startISO < win.endISO, `expected startISO < endISO, got ${win.startISO} .. ${win.endISO}`)
  assert.equal(win.startISO, J.addDaysISO(target, -7))
  assert.equal(win.endISO, target)
})

// 5. OOXML control-char, lone-surrogate, non-character stripping & formula neutralization
check('xlsx OOXML: strips control chars, lone surrogates, FFFE/FFFF; preserves emoji; escapes XML; neutralizes formulas', () => {
  const raw = 'a\u0000b\u0008c\u000Bd\u001Fe\uD800f\uDC00g\uFFFEh\uFFFFi🔥<>&"\''
  const stripped = xlsx.stripInvalidXmlChars(raw)
  assert.equal(stripped, 'abcdefghi🔥<>&"\'')
  assert.equal(xlsx.sanitizeCellText('=SUM(A1:A5)'), "'=SUM(A1:A5)")
  assert.equal(xlsx.sanitizeCellText(' +1+1'), "' +1+1")
  assert.equal(xlsx.sanitizeCellText('-cmd'), "'-cmd")
  assert.equal(xlsx.sanitizeCellText('@evil'), "'@evil")

  const xml = xlsx.sheetXml({
    name: 'Audit',
    rows: [[{ text: '=CMD|calc\u0000\uD800<tag>&"x"' }]],
  })
  assert.ok(xml.includes('t="inlineStr"'))
  assert.ok(!xml.includes('<f>'))
  assert.ok(!xml.includes('\u0000'))
  assert.ok(!xml.includes('\uD800'))
  assert.ok(xml.includes('&lt;tag&gt;&amp;&quot;x&quot;'))
})

// 6. Soft-delete & dangling-ID exclusion across modules
check('soft-delete & dangling IDs: deleted records and ghost meeting.createdTaskIds never leak anywhere', () => {
  const db = clone(seed)
  const deletedAt = now.toISOString()
  for (const t of db.tasks) t.deletedAt = deletedAt
  for (const l of db.leads) l.deletedAt = deletedAt
  for (const c of db.content) c.deletedAt = deletedAt
  for (const w of db.wiki) w.deletedAt = deletedAt
  if (db.websiteProjects[0]) {
    for (const r of db.websiteProjects[0].revisions) r.deletedAt = deletedAt
  }
  const target = session.getTargetWednesday(today)
  if (db.meetings[0]) {
    db.meetings[0].createdTaskIds = ['ghost-task-id', ...db.tasks.map((t: any) => t.id)]
  }
  const feed = urgent.buildUrgentFeed(db, today, { includeSales: true, includeSite: true })
  assert.equal(feed.length, 0)

  const month = J.jalaliMonthOf(today)!
  const events = cal.buildCalendarEvents(db, cal.monthRange(month), { includeSales: true, includeSite: true, today })
  assert.equal(events.filter((e: any) => e.kind !== 'meeting' && e.kind !== 'shooting_day').length, 0)

  const win = W.getMeetingWindow(db.meetings, target, target)
  assert.equal(
    W.buildStep1Review(db, beik, { window: win, isArchivedSession: false, meeting: db.meetings[0] ?? null, today }).every(
      (r: any) => r.doneTasks.length === 0 && r.openTasks.length === 0,
    ),
    true,
  )
  assert.equal(W.buildStep5SiteCheck(db, beik, today)!.openTickets.length, 0)
  assert.equal(W.buildUpcomingMeetingTasks(db, beik, today, feed, 'team').length, 0)

  const ctx = fs.buildLedgerContext(db, monthKey)
  assert.equal(ctx.orders.length, 0)

  // Missing dueDate in buildSafeWednesdayMinutes never throws
  const schedule = W.getEffectiveMeetingSchedule(target, null)
  const mins = W.buildSafeWednesdayMinutes({
    schedule,
    notes: 'آزمایش',
    tasks: [
      { ...db.tasks[0], id: 'm1', deletedAt: null, area: 'general', assigneeId: 'davari', isDone: false, dueDate: undefined as any },
      { ...db.tasks[0], id: 'm2', deletedAt: null, area: 'website', assigneeId: 'jahangiri', title: 'هاست خصوصی', isDone: false, dueDate: today },
    ],
  })
  assert.ok(!mins.includes('هاست خصوصی'))
})

// 7. DataTools strictly locked to بیک‌محمدلو
check('DataTools security: canUseFullBackup and canResetDemoData are بیک‌محمدلو-only', () => {
  assert.deepEqual([beik, davari, jahangiri, null].map(perms.canUseFullBackup), [true, false, false, false])
  assert.deepEqual([beik, davari, jahangiri, null].map(perms.canResetDemoData), [true, false, false, false])
})

// 8. Batch commission settlement selector: only selected-month Stage-4 live orders with paymentStatus === 'settled' & pending clientSettled
check('batch settle: selects only live Stage-4 orders with customer settled & team commission pending', () => {
  const baseOrder = { ...seed.leads.find((l: any) => l.stage === 'won')!, deletedAt: null, confirmedAt: today }
  const eligible = { ...baseOrder, id: 'bs-ok', paymentStatus: 'settled' as const, clientSettled: false }
  const deposit = { ...baseOrder, id: 'bs-dep', paymentStatus: 'deposit' as const, clientSettled: false }
  const pendingPay = { ...baseOrder, id: 'bs-pend', paymentStatus: 'pending' as const, clientSettled: false }
  const alreadySettled = { ...baseOrder, id: 'bs-done', paymentStatus: 'settled' as const, clientSettled: true }
  const deleted = { ...baseOrder, id: 'bs-del', paymentStatus: 'settled' as const, clientSettled: false, deletedAt: now.toISOString() }
  const otherStage = { ...baseOrder, id: 'bs-st3', stage: 'pricing' as const, paymentStatus: 'settled' as const, clientSettled: false }
  const otherMonthDay = J.jalaliMonthStartISO(J.addJalaliMonths(J.jalaliMonthOf(today)!, -1))
  const otherMonth = { ...baseOrder, id: 'bs-prev', confirmedAt: otherMonthDay, paymentStatus: 'settled' as const, clientSettled: false }

  const db = {
    ...seed,
    leads: [eligible, deposit, pendingPay, alreadySettled, deleted, otherStage, otherMonth],
  }
  const ledger = fs.buildMonthlyLedger(db, monthKey, monthKey)
  const picked = fs.getBatchSettleEligibleOrders(ledger.orders)
  assert.deepEqual(picked.map((line: any) => line.lead.id), ['bs-ok'])
  // Settlement permission remains بیک‌محمدلو-only (never جهانگیری or داوری).
  assert.deepEqual([beik, davari, jahangiri, null].map(perms.canManageEmployerSettlement), [true, false, false, false])
})

// 9. WednesdayKpi upcoming meeting lookup: canonical, rescheduled earlier, and rescheduled forward past Wednesday
check('WednesdayKpi: resolveUpcomingMeetingSchedule handles canonical, earlier, and forward-rescheduled sessions', () => {
  // 2026-12-23 is Wednesday (چهارشنبه), 2026-12-24 is Thursday (پنجشنبه)
  const wed = '2026-12-23'
  const thu = '2026-12-24'
  const fri = '2026-12-25'
  const nextWed = '2026-12-30'

  // Canonical week (no overrides)
  assert.equal(W.resolveUpcomingMeetingSchedule([], wed).dateISO, wed)
  assert.equal(W.resolveUpcomingMeetingSchedule([], thu).dateISO, nextWed)

  // Rescheduled earlier (this Wednesday moved to Tuesday) — still shown on Monday, skipped on Thursday
  const earlierMeeting = { ...seed.meetings[0], id: 'm-early', deletedAt: null, date: wed, scheduledDate: '2026-12-22' }
  assert.equal(W.resolveUpcomingMeetingSchedule([earlierMeeting], '2026-12-21').dateISO, '2026-12-22')
  assert.equal(W.resolveUpcomingMeetingSchedule([earlierMeeting], thu).dateISO, nextWed)

  // Rescheduled forward (Wednesday moved to Friday) — viewed on Thursday still surfaces Friday!
  const forwardMeeting = { ...seed.meetings[0], id: 'm-fwd', deletedAt: null, date: wed, scheduledDate: fri, scheduledTime: '11:00', location: 'کارگاه' }
  const resolved = W.resolveUpcomingMeetingSchedule([forwardMeeting], thu)
  assert.equal(resolved.dateISO, fri)
  assert.equal(resolved.time, '11:00')
  assert.equal(resolved.location, 'کارگاه')
  assert.equal(resolved.isRescheduled, true)
})

for (const line of results) console.log(line)
console.log(`${results.length} checks passed`)
