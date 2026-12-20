import assert from 'node:assert/strict'

const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const { migrateToV6 } = await import(`${src}services/migrateToV6.ts`)
const pm = await import(`${src}components/monitor/pmMetrics.ts`)
const backup = await import(`${src}utils/backup.ts`)
const session = await import(`${src}utils/meetingSession.ts`)
const { buildMeetingPulse } = await import(`${src}utils/meetingPulse.ts`)
const { buildMeetingMinutes } = await import(`${src}utils/meetingTemplates.ts`)
const { containsPasswordLikeText } = await import(`${src}utils/passwordGuard.ts`)
const { parseWikiBody, buildWikiCopyText } = await import(`${src}utils/wikiText.ts`)
const ledgerSel = await import(`${src}utils/financeSelectors.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const { getNextShootingDay } = await import(`${src}utils/shootingDay.ts`)
const { approveCompanyPatch, rejectCompanyPatch, triageUndoPatch } = await import(`${src}utils/leadWorkflow.ts`)
const { CONTRACT_SUMMARY_BODY } = await import(`${src}constants/contractSummary.ts`)
const jalali = await import(`${src}utils/jalali.ts`)

const { todayISO, addDaysISO, startOfPersianWeekISO, jalaliMonthKeyOf, toISODate, parseISO } = jalali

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
const noBadText = (text: string) => {
  assert.ok(!/undefined|NaN|Invalid Date|\[object Object\]|null/.test(text), `bad text in: ${text}`)
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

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
const text = (fields: Record<string, unknown>) => ({
  ...base(),
  track: 'text', title: 'پست آزمایشی', platforms: ['bale'], assigneeId: 'jahangiri', stage: 'idea',
  stageDeadline: null, stageEnteredAt: hoursAgo(1), publishDate: null, coverStatus: 'not_needed', revisionCount: 0,
  weight: 1, note: '', body: '', ...fields,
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
const clean = backup.createCleanDatabase(seed, 'beik', now)
const withData = (patch: Record<string, unknown>) => ({ ...clean, ...patch }) as typeof seed

// ---------------------------------------------------------------------------
// (a) PM metrics
// ---------------------------------------------------------------------------

check('workload: zero work is idle, no NaN', () => {
  const summary = pm.buildWorkload(clean, 'all', today)
  assert.equal(summary.total, 0)
  assert.equal(summary.average, 0)
  assert.ok(summary.members.every((member: { status: string; score: number }) => member.status === 'idle' && member.score === 0))
})

const workloadDb = withData({
  content: [
    reels({ assigneeId: 'davari', stage: 'editing', stageDeadline: day(-1) }), // 3, overdue
    text({ assigneeId: 'jahangiri', stage: 'idea' }), // 1, undated
    reels({ assigneeId: 'davari', stage: 'published' }), // done
    { ...reels({ assigneeId: 'jahangiri' }), deletedAt: hoursAgo(2) }, // trash
  ],
  leads: [
    lead({ assigneeId: 'davari', followUpDate: day(30) }), // 2, later
    lead({ assigneeId: 'davari', stage: 'won' }),
    lead({ assigneeId: 'davari', stage: 'lost' }),
  ],
  tasks: [
    task({ assigneeId: 'beik', dueDate: today }), // 1, this week
    task({ assigneeId: 'beik', dueDate: day(-3) }), // 1, overdue
    task({ assigneeId: 'beik', dueDate: day(-3), isDone: true }),
  ],
  phaseZero: [phase0({ assigneeId: 'beik', dueDate: day(20) }), phase0({ assigneeId: 'beik', isDone: true })], // 1
})

check('workload: weights, statuses against the team average', () => {
  const { members, total, average } = pm.buildWorkload(workloadDb, 'all', today)
  const by = Object.fromEntries(members.map((m: { userId: string }) => [m.userId, m]))
  assert.equal(by.davari.score, 5)
  assert.equal(by.jahangiri.score, 1)
  assert.equal(by.beik.score, 3)
  assert.equal(total, 9)
  assert.equal(average, 3)
  assert.equal(by.davari.status, 'high')
  assert.equal(by.jahangiri.status, 'free')
  assert.equal(by.beik.status, 'balanced')
  assert.deepEqual(by.davari.byArea, { content: 3, sales: 2, website: 0, general: 0 })
  assert.equal(by.beik.overdue, 1)
  assert.equal(by.davari.overdue, 1)
})

check('workload: week scope keeps overdue work and drops undated or later work', () => {
  const { members } = pm.buildWorkload(workloadDb, 'week_and_overdue', today)
  const by = Object.fromEntries(members.map((m: { userId: string }) => [m.userId, m]))
  assert.equal(by.davari.score, 3) // overdue reels only
  assert.equal(by.jahangiri.score, 0)
  assert.equal(by.beik.score, 2) // today's task + overdue task
  const weekEnd = addDaysISO(startOfPersianWeekISO(today), 6)
  const later = withData({ tasks: [task({ dueDate: addDaysISO(weekEnd, 1) })] })
  assert.equal(pm.buildWorkload(later, 'week_and_overdue', today).total, 0)
  assert.equal(pm.buildWorkload(later, 'all', today).total, 1)
})

check('workload (Batch 4): site tickets count while they are the team\'s (stages 1–2); legacy pages never', () => {
  const page = { id: 'p1', title: 'خانه', assigneeId: 'jahangiri', kind: 'page', description: '', status: 'in_progress', deadline: null, previewUrl: '' }
  const revision = { id: 'r1', title: 'اصلاح', assigneeId: 'jahangiri', description: '', requestedAt: today, dueDate: null, status: 'todo', isOutOfContract: false, extraCost: null }
  const doneRevision = { ...revision, id: 'r2', status: 'done' }
  const waiting = { ...revision, id: 'r3', status: 'in_progress', stage: 'client_review' }
  // A legacy revision still assigned to داوری is carried out by جهانگیری.
  const legacy = { ...revision, id: 'r4', assigneeId: 'davari' }
  const siteTask = task({ area: 'website', assigneeId: 'jahangiri' })
  const open = withData({
    websiteProjects: [site({ pages: [page], revisions: [revision, doneRevision, waiting, legacy] })],
    tasks: [siteTask],
  })
  const member = (db: typeof seed, id: string) =>
    pm.buildWorkload(db, 'all', today).members.find((m: { userId: string }) => m.userId === id)
  assert.equal(member(open, 'jahangiri').score, 2 + 2 + 1)
  assert.equal(member(open, 'jahangiri').byArea.website, 5)
  assert.equal(member(open, 'davari').byArea.website, 0)
})

const radarKeys = (db: typeof seed) => pm.buildDelayRadar(db, today, now)

check('radar: leads — scheduled follow-up is never stuck; overdue and idle ones are flagged', () => {
  const scheduled = lead({ stageEnteredAt: hoursAgo(200), followUpDate: day(2) })
  const idle = lead({ stageEnteredAt: hoursAgo(200), followUpDate: null })
  const late = lead({ stageEnteredAt: hoursAgo(2), followUpDate: day(-2) })
  const inbox = lead({ stage: 'wednesday_review', stageEnteredAt: hoursAgo(300) })
  const won = lead({ stage: 'won', stageEnteredAt: hoursAgo(300), followUpDate: day(-9) })
  const lost = lead({ stage: 'lost', stageEnteredAt: hoursAgo(300) })
  const trashed = { ...lead({ stageEnteredAt: hoursAgo(300) }), deletedAt: hoursAgo(1) }
  const items = radarKeys(withData({ leads: [scheduled, idle, late, inbox, won, lost, trashed] }))
  const ids = items.map((item: { key: string }) => item.key)
  assert.deepEqual(ids.sort(), [`lead-${idle.id}`, `lead-${late.id}`].sort())
  const lateItem = items.find((item: { key: string }) => item.key === `lead-${late.id}`)
  assert.equal(lateItem.overdueDays, 2)
  assert.equal(lateItem.stuckHours, 0)
  const idleItem = items.find((item: { key: string }) => item.key === `lead-${idle.id}`)
  assert.ok(idleItem.stuckHours >= 199 && Number.isInteger(idleItem.stuckHours))
  assert.deepEqual(idleItem.link, { kind: 'lead', leadId: idle.id })
})

check('radar: content — ideas, published and trash are skipped; ready-to-shoot waits for an upcoming shoot', () => {
  const ready = reels({ stage: 'ready_to_shoot', stageEnteredAt: hoursAgo(120) })
  const idea = reels({ stage: 'idea', stageEnteredAt: hoursAgo(500) })
  const textIdea = text({ stage: 'idea', stageEnteredAt: hoursAgo(500) })
  const published = reels({ stage: 'published', stageEnteredAt: hoursAgo(500), stageDeadline: day(-5) })
  const trashed = { ...reels({ stageEnteredAt: hoursAgo(500) }), deletedAt: hoursAgo(1) }
  const fresh = reels({ stage: 'editing', stageEnteredAt: hoursAgo(47) })
  const content = [ready, idea, textIdea, published, trashed, fresh]
  const future = radarKeys(withData({ content, shootingDays: [shootDay(day(3))] }))
  assert.equal(future.length, 0, 'a future shooting day keeps the ready reel on schedule')
  const shootToday = radarKeys(withData({ content, shootingDays: [shootDay(today)] }))
  assert.equal(shootToday.length, 0)
  const noDate = radarKeys(withData({ content, shootingDays: [shootDay(null), shootDay(day(-2), { isCompleted: true })] }))
  assert.deepEqual(noDate.map((item: { key: string }) => item.key), [`content-${ready.id}`])
  assert.equal(noDate[0].module, 'content')
})

check('radar (Batch 4): site tickets late in stages 1–2 only; stage 3, done, trashed and legacy pages never', () => {
  const ticket = { id: 'r1', title: 'اصلاح', assigneeId: 'jahangiri', description: '', requestedAt: day(-9), dueDate: day(-1), status: 'todo', isOutOfContract: false, extraCost: null }
  const lateInProgress = { ...ticket, id: 'r2', status: 'in_progress', stage: 'in_progress', dueDate: day(-3) }
  const future = { ...ticket, id: 'r3', dueDate: day(4) }
  const waitingLate = { ...ticket, id: 'r4', status: 'in_progress', stage: 'client_review', dueDate: day(-6) }
  const doneLate = { ...ticket, id: 'r5', status: 'done', stage: 'done', dueDate: day(-6), completedAt: hoursAgo(2) }
  const trashedLate = { ...ticket, id: 'r6', deletedAt: hoursAgo(3) }
  const latePage = { id: 'p2', title: 'خانه', assigneeId: 'jahangiri', kind: 'page', description: '', status: 'in_progress', deadline: day(-1), previewUrl: '' }
  const project = site({ pages: [latePage], revisions: [ticket, lateInProgress, future, waitingLate, doneLate, trashedLate] })
  const items = radarKeys(withData({ websiteProjects: [project] }))
  assert.deepEqual(items.map((item: { key: string }) => item.key).sort(), ['site-r1', 'site-r2'])
  assert.ok(items.every((item: { stuckHours: number }) => item.stuckHours === 0))
  assert.deepEqual(items.find((item: { key: string }) => item.key === 'site-r2').link, { kind: 'website', tab: 'board', ticketId: 'r2' })
})

check('radar: tasks and Phase 0 are flagged only once overdue; bad timestamps never yield NaN', () => {
  const lateTask = task({ dueDate: day(-2), updatedAt: hoursAgo(400) })
  const oldButFuture = task({ dueDate: day(4), updatedAt: hoursAgo(400) })
  const doneLate = task({ dueDate: day(-2), isDone: true })
  const latePhase = phase0({ dueDate: day(-1) })
  const undatedPhase = phase0({ dueDate: null, updatedAt: hoursAgo(900) })
  const broken = reels({ stageEnteredAt: 'garbage', updatedAt: 'garbage', createdAt: 'garbage', stageDeadline: 'not-a-day' })
  const items = radarKeys(withData({ tasks: [lateTask, oldButFuture, doneLate], phaseZero: [latePhase, undatedPhase], content: [broken] }))
  assert.deepEqual(items.map((item: { key: string }) => item.key).sort(), [`phase0-${latePhase.id}`, `task-${lateTask.id}`].sort())
  for (const item of items) {
    assert.ok(Number.isFinite(item.overdueDays) && Number.isFinite(item.stuckHours))
  }
  assert.deepEqual(items.find((item: { module: string }) => item.module === 'phase0').link, { kind: 'phase0' })
})

check('B2B sourcing: B2B only, every stage, trash excluded, month vs all time', () => {
  const thisMonth = hoursAgo(0)
  const longAgo = new Date(now.getTime() - 70 * 86_400_000).toISOString()
  const leads = [
    lead({ suggestedBy: 'davari', stage: 'won', createdAt: thisMonth }),
    lead({ suggestedBy: 'davari', stage: 'lost', createdAt: thisMonth }),
    lead({ suggestedBy: 'davari', stage: 'wednesday_review', createdAt: longAgo }),
    lead({ suggestedBy: 'jahangiri', createdAt: longAgo }),
    { ...lead({ suggestedBy: 'beik', createdAt: thisMonth }), deletedAt: hoursAgo(1) },
    { ...lead({ suggestedBy: 'beik', createdAt: thisMonth }), track: 'b2c', isUrgent: false },
  ]
  const { rows, monthTotal, allTimeTotal } = pm.buildB2BSourcing(leads, today)
  const by = Object.fromEntries(rows.map((row: { userId: string }) => [row.userId, row]))
  assert.deepEqual([by.davari.thisMonth, by.davari.allTime], [2, 3])
  assert.deepEqual([by.jahangiri.thisMonth, by.jahangiri.allTime], [0, 1])
  assert.deepEqual([by.beik.thisMonth, by.beik.allTime], [0, 0])
  assert.equal(monthTotal, 2)
  assert.equal(allTimeTotal, 4)
})

check('seed: monitor figures are finite', () => {
  for (const scope of ['all', 'week_and_overdue'] as const) {
    const summary = pm.buildWorkload(seed, scope, today)
    assert.ok(Number.isFinite(summary.total) && Number.isFinite(summary.average))
  }
  assert.ok(pm.buildDelayRadar(seed, today, now).length > 0)
})

// ---------------------------------------------------------------------------
// (b) Backup, restore, clean start
// ---------------------------------------------------------------------------

check('backup: round trip keeps every record', () => {
  const text = backup.serializeBackup(backup.createBackupPayload(seed, now))
  const parsed = JSON.parse(text)
  assert.equal(parsed.app, '3dprint-panel')
  assert.equal(parsed.dbVersion, schema.DB_VERSION)
  const result = backup.parseBackup(text)
  assert.ok(result.ok)
  assert.deepEqual(result.database, JSON.parse(JSON.stringify(seed)))
  assert.equal(result.counts.content, seed.content.filter((item: { deletedAt?: string | null }) => !item.deletedAt).length)
  assert.equal(result.exportedAt, now.toISOString())
  assert.match(backup.backupFileName(now), /^3dprint-panel-backup-1[34]\d\d-\d\d-\d\d\.json$/)
})

check('backup: corrupt, wrong app, future version and missing data are refused without throwing', () => {
  const payload = backup.createBackupPayload(seed, now)
  const cases: [string, string][] = [
    ['{not json', backup.BACKUP_ERRORS.corrupt],
    ['', backup.BACKUP_ERRORS.corrupt],
    ['null', backup.BACKUP_ERRORS.shape],
    ['[]', backup.BACKUP_ERRORS.shape],
    ['"text"', backup.BACKUP_ERRORS.shape],
    [JSON.stringify({ ...payload, app: 'other-app' }), backup.BACKUP_ERRORS.wrongApp],
    [JSON.stringify({ ...payload, dbVersion: 99, data: { ...seed, version: 99 } }), backup.BACKUP_ERRORS.newer],
    [JSON.stringify({ ...payload, data: { ...seed, leads: undefined } }), backup.BACKUP_ERRORS.missing],
    [JSON.stringify({ ...payload, data: { ...seed, settings: null } }), backup.BACKUP_ERRORS.missing],
    [JSON.stringify({ ...payload, data: 5 }), backup.BACKUP_ERRORS.shape],
    [JSON.stringify({ ...payload, data: { ...seed, version: 1 } }), backup.BACKUP_ERRORS.upgrade],
  ]
  for (const [input, error] of cases) {
    const result = backup.parseBackup(input)
    assert.equal(result.ok, false, input.slice(0, 40))
    assert.equal(result.error, error, input.slice(0, 40))
  }
})

/** The seed as it was stored by Sprint 4 (v5): embedded action items, the old Phase 0 groups. */
function asV5(database: typeof seed) {
  const v5 = JSON.parse(JSON.stringify(database))
  v5.version = 5
  v5.tasks = v5.tasks.filter((t: { id: string }) => !['task-10', 'task-11', 'task-12'].includes(t.id))
  v5.meetings = [
    {
      ...v5.meetings[0],
      approvedCompanies: undefined,
      rejectedCompanies: undefined,
      createdTaskIds: undefined,
      actionItems: [
        { id: 'action-1', title: 'پیگیری عکس نمونه‌کارها', assigneeId: 'beik', dueDate: day(1), isDone: false },
        { id: 'action-2', title: 'به‌روزرسانی کاتالوگ', assigneeId: 'ghost', dueDate: null, isDone: true },
        { id: 'action-3', title: '   ', assigneeId: 'davari', dueDate: day(1), isDone: false },
      ],
    },
    { ...v5.meetings[0], id: 'meeting-2', date: day(30), deletedAt: hoursAgo(2), createdTaskIds: undefined, approvedCompanies: undefined, rejectedCompanies: undefined, actionItems: [{ id: 'a', title: 'حذف‌شده', assigneeId: 'davari', dueDate: day(2), isDone: false }] },
  ]
  v5.phaseZero = v5.phaseZero.map((item: Record<string, unknown>, index: number) => {
    const next = { ...item, group: ['contract', 'access', 'content', 'sales', 'website', 'mystery'][index % 6] }
    delete next.dueDate
    delete next.note
    return next
  })
  return v5
}

check('migration v5 → v6: action items become linked general tasks; Phase 0 regrouped', () => {
  const v5 = asV5(seed)
  const migrated = schema.migrateDatabase(v5)
  assert.ok(migrated && schema.isCurrentDatabase(migrated))
  const meeting = migrated.meetings.find((m: { id: string }) => m.id === 'meeting-1')
  assert.equal(meeting.actionItems, undefined)
  assert.deepEqual(meeting.approvedCompanies, [])
  assert.equal(meeting.createdTaskIds.length, 2, 'the blank action item is dropped')
  const tasks = session.resolveMeetingTasks(meeting, migrated.tasks)
  assert.equal(tasks.length, 2)
  assert.ok(tasks.every((t: { area: string; weight: number }) => t.area === 'general' && t.weight === 1))
  assert.equal(tasks[1].assigneeId, 'beik', 'unknown member falls back')
  assert.equal(tasks[1].dueDate, meeting.date, 'undated item is due on the meeting day')
  assert.equal(tasks[1].isDone, true)
  const trashedMeeting = migrated.meetings.find((m: { id: string }) => m.id === 'meeting-2')
  const trashedTask = migrated.tasks.find((t: { id: string }) => t.id === trashedMeeting.createdTaskIds[0])
  assert.ok(trashedTask.deletedAt, 'a trashed meeting keeps its tasks in the trash')
  const groups = new Set(migrated.phaseZero.map((p: { group: string }) => p.group))
  assert.deepEqual([...groups].sort(), ['content', 'sales', 'website', 'workshop'])
  assert.ok(migrated.phaseZero.every((p: { dueDate: unknown; note: unknown }) => p.dueDate === null && p.note === ''))
  assert.equal(migrated.tasks.length, v5.tasks.length + 3)
  // Running v6 again on v6 data adds nothing.
  const again = migrateToV6(migrated)
  assert.equal(again.tasks.length, migrated.tasks.length)
})

check('backup: an older (v5) backup is migrated on restore; unknown members reconciled', () => {
  const v5 = asV5(seed)
  v5.content[0].assigneeId = 'ghost'
  v5.content[0].activityLog = [{ id: 'l', actorId: 'nobody', action: 'created', timestamp: hoursAgo(3) }]
  const result = backup.parseBackup(JSON.stringify({ app: '3dprint-panel', exportedAt: 'bad date', dbVersion: 5, data: v5 }))
  assert.ok(result.ok)
  assert.equal(result.database.version, schema.DB_VERSION)
  assert.equal(result.dbVersion, 5)
  assert.equal(result.exportedAt, null)
  assert.equal(result.database.content[0].assigneeId, 'beik')
  assert.equal(result.database.content[0].activityLog[0].actorId, 'beik')
  assert.ok(result.database.meetings.every((m: { createdTaskIds: unknown }) => Array.isArray(m.createdTaskIds)))
})

check('clean start: empty workspace with the kept pieces only', () => {
  assert.ok(schema.isCurrentDatabase(clean))
  for (const name of ['tasks', 'content', 'analytics', 'leads', 'ledger', 'fixedRetainers', 'settlements', 'meetings', 'phaseZero'] as const) {
    assert.equal(clean[name].length, 0, name)
  }
  assert.equal(clean.shootingDays.length, 1)
  const [shoot] = clean.shootingDays
  assert.equal(shoot.date, null)
  assert.equal(shoot.title, '')
  assert.equal(shoot.checklist.length, 3)
  assert.ok(shoot.checklist.every((item: { isDone: boolean }) => !item.isDone))
  assert.equal(clean.websiteProjects.length, 1)
  const [project] = clean.websiteProjects
  assert.deepEqual([project.status, project.archivedAt, project.pages.length, project.deliverables.length, project.revisions.length], ['active', null, 0, 0, 0])
  assert.equal(clean.wiki.length, 1)
  assert.equal(clean.wiki[0].category, 'contract')
  assert.ok(!containsPasswordLikeText(clean.wiki[0].title, clean.wiki[0].body))
  const logs = schema.COLLECTION_NAMES.flatMap((name: string) => clean[name].flatMap((record: { activityLog: { detail?: string }[] }) => record.activityLog))
  // Sprint 5.5: nothing is logged, so the dashboard opens on its empty state; the note is only the toast.
  assert.equal(logs.length, 0)
  assert.equal(typeof backup.CLEAN_START_NOTE, 'string')
  // Batch 4: only the contract settings carry over; the demo's channel readings and site health start empty.
  const { channelGrowthBaseline, channelGrowthSnapshots, siteHealth, ...contract } = seed.settings
  assert.ok(channelGrowthBaseline && channelGrowthSnapshots?.length && siteHealth, 'the demo has them')
  assert.deepEqual(clean.settings, contract)
  // Restoring a clean-start backup works too.
  assert.ok(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(clean, now))).ok)
})

check('clean start: finance, calendar, dashboard helpers and the monitor stay finite', () => {
  {
    const ledger = ledgerSel.buildMonthlyLedger(clean, month, month)
    for (const value of [ledger.retainerAmount, ledger.commissionTotal, ledger.net, ledger.remaining, ledger.revenueTotal]) {
      assert.ok(Number.isFinite(value))
    }
    assert.equal(ledger.retainerAmount, 10_500_000)
    assert.equal(ledger.orders.length, 0)
    // A new workspace has no arrears and a one-month report.
    assert.equal(ledgerSel.buildArrears(clean, month).count, 0)
    const context = ledgerSel.buildLedgerContext(clean, month)
    const range = ledgerSel.resolveRangePreset('all', context)
    assert.equal(ledgerSel.buildRangeReportFromContext(context, range.from, range.to).activeMonthCount, 1)
  }
  const range = { start: day(-40), end: day(40) }
  const events = cal.buildCalendarEvents(clean, range)
  assert.ok(events.every((event: { date: string }) => typeof event.date === 'string' && event.date.length === 10))
  assert.ok(!events.some((event: { kind: string }) => event.kind === 'shooting_day'))
  assert.equal(getNextShootingDay(clean.shootingDays)?.id, 'shooting-day-1')
  assert.equal(pm.buildWorkload(clean, 'week_and_overdue', today).total, 0)
  assert.equal(pm.buildDelayRadar(clean, today, now).length, 0)
  assert.equal(pm.buildB2BSourcing(clean.leads, today).allTimeTotal, 0)
  // Batch 4: پشتیبانی سایت joins the pulse only for a member who sees it (the 4th argument).
  assert.equal(buildMeetingPulse(clean, today).website, null)
  const pulse = buildMeetingPulse(clean, today, true, true)
  assert.equal(pulse.content.nextShootDate, null)
  assert.equal(pulse.website.state, 'active')
  assert.deepEqual(pulse.website.summary, {
    requested: 0, inProgress: 0, awaitingClient: 0, sentToClient: 0, doneThisMonth: 0, overdue: 0, urgent: 0,
  })
  const minutes = buildMeetingMinutes({ date: session.getTargetWednesday(today), approvedCompanies: [], rejectedCompanies: [], notes: '', tasks: [], pulse })
  assert.ok(minutes.includes('تاریخ آفیش ثبت نشده'))
  assert.ok(minutes.includes('شرکتی در این جلسه بررسی نشد.'))
  noBadText(minutes)
})

check('shooting days: an undated day sorts after every dated one', () => {
  const dated = shootDay(day(10))
  const undated = shootDay(null)
  assert.equal(getNextShootingDay([undated, dated]).id, dated.id)
  assert.equal(getNextShootingDay([undated]).id, undated.id)
  const events = cal.buildCalendarEvents(withData({ shootingDays: [undated, dated] }), { start: day(-5), end: day(20) })
  assert.equal(events.filter((event: { kind: string }) => event.kind === 'shooting_day').length, 1)
})

check('calendar: dated Phase 0 items join جلسات و عمومی and open the Phase 0 tab', () => {
  const dated = phase0({ title: 'نور کارگاه', dueDate: day(2) })
  const undated = phase0({ dueDate: null })
  const trashed = { ...phase0({ dueDate: day(2) }), deletedAt: hoursAgo(1) }
  const events = cal.buildCalendarEvents(withData({ phaseZero: [dated, undated, trashed] }), { start: day(-5), end: day(20) })
  const phase = events.filter((event: { kind: string }) => event.kind === 'phase_zero')
  assert.equal(phase.length, 1)
  assert.equal(phase[0].category, 'general')
  assert.deepEqual(phase[0].link, { kind: 'wednesdays', tab: 'phase0' })
  const meeting = cal.buildCalendarEvents(clean, { start: day(0), end: day(7) }).find((event: { kind: string }) => event.kind === 'meeting')
  // Sprint 5.5: the link names its own session, so the meeting tab opens that Wednesday.
  assert.deepEqual(meeting.link, { kind: 'wednesdays', tab: 'meeting', date: meeting.date })
})

// ---------------------------------------------------------------------------
// (c) Meeting session and minutes
// ---------------------------------------------------------------------------

check('target Wednesday: today when Wednesday, otherwise the next one (UTC weekday math)', () => {
  for (let offset = -10; offset <= 10; offset += 1) {
    const from = day(offset)
    const target = session.getTargetWednesday(from)
    const gap = jalali.diffDaysISO(from, target)
    assert.ok(gap >= 0 && gap <= 6)
    assert.equal(jalali.persianWeekdayIndex(target), 4)
    if (jalali.persianWeekdayIndex(from) === 4) assert.equal(target, from)
  }
  // 1405/01/05 (2026-03-25) is a Wednesday.
  assert.equal(session.getTargetWednesday('2026-03-25'), '2026-03-25')
  assert.equal(session.getTargetWednesday('2026-03-26'), '2026-04-01')
})

check('session: decisions are deduplicated per lead; undo restores only that lead', () => {
  let lists = { approvedCompanies: [] as { leadId: string; companyName: string }[], rejectedCompanies: [] as { leadId: string; companyName: string; reason?: string }[] }
  lists = session.withApprovedCompany(lists, { leadId: 'a', companyName: 'آلفا' })
  lists = session.withApprovedCompany(lists, { leadId: 'a', companyName: 'آلفا' })
  lists = session.withRejectedCompany(lists, { leadId: 'b', companyName: 'بتا', reason: '  گران ' })
  assert.equal(lists.approvedCompanies.length, 1)
  assert.deepEqual(lists.rejectedCompanies, [{ leadId: 'b', companyName: 'بتا', reason: 'گران' }])
  const beforeA = lists
  lists = session.withRejectedCompany(lists, { leadId: 'a', companyName: 'آلفا', reason: '' })
  assert.deepEqual(lists.approvedCompanies, [])
  assert.deepEqual(lists.rejectedCompanies.map((c) => c.leadId), ['b', 'a'])
  assert.equal('reason' in lists.rejectedCompanies[1], false)
  // Meanwhile another company was approved; undoing the decision on `a` keeps it.
  lists = session.withApprovedCompany(lists, { leadId: 'c', companyName: 'گاما' })
  lists = session.restoreCompanyEntry(lists, beforeA, 'a')
  assert.deepEqual(lists.approvedCompanies.map((c) => c.leadId).sort(), ['a', 'c'])
  assert.deepEqual(lists.rejectedCompanies.map((c) => c.leadId), ['b'])
  // Undo of a first decision removes the lead from both lists.
  const empty = { approvedCompanies: [], rejectedCompanies: [] }
  assert.deepEqual(session.restoreCompanyEntry(session.withApprovedCompany(empty, { leadId: 'x', companyName: 'x' }), empty, 'x'), empty)
})

check('triage patches: approve to the call queue, reject to lost, undo restores every field', () => {
  const waiting = lead({ stage: 'wednesday_review', assigneeId: 'jahangiri', followUpDate: null })
  assert.deepEqual(approveCompanyPatch(waiting, today), {
    stage: 'call_queue',
    contactOwnerId: 'davari',
    assigneeId: 'davari',
    followUpDate: day(1),
  })
  // Batch 3: a rejection goes to بایگانی ناموفق with its reason, its day and where it came from.
  assert.deepEqual(rejectCompanyPatch(waiting, 'other', '  دور  ', today), {
    stage: 'lost', lostReason: 'other', lostNote: 'دور', lostAt: today, lostFromStage: 'wednesday_review',
    rejectionCategory: 'other', rejectionReason: 'دور',
  })
  assert.deepEqual(rejectCompanyPatch(waiting, 'high_price', '', today), {
    stage: 'lost', lostReason: 'high_price', lostNote: undefined, lostAt: today, lostFromStage: 'wednesday_review',
    rejectionCategory: 'price', rejectionReason: null,
  })
  assert.deepEqual(triageUndoPatch(waiting), {
    stage: 'wednesday_review', contactOwnerId: undefined, assigneeId: 'jahangiri', followUpDate: null,
    rejectionCategory: null, rejectionReason: null,
    lostReason: undefined, lostNote: undefined, lostAt: undefined, lostFromStage: undefined,
  })
})

check('seed: last session lists its companies and three live action items', () => {
  const target = session.getTargetWednesday(today)
  const past = session.listPastMeetings(seed.meetings, target)
  assert.equal(past.length, 1)
  assert.equal(session.findMeeting(seed.meetings, target), null, 'this week\'s session is created on first use')
  const tasks = session.resolveMeetingTasks(past[0], seed.tasks)
  assert.equal(tasks.length, 3)
  assert.equal(past[0].approvedCompanies[0].leadId, 'b2b-6')
  assert.ok(seed.leads.some((l: { id: string }) => l.id === 'b2b-6') && seed.leads.some((l: { id: string }) => l.id === 'b2b-8'))
  const carried = session.getCarriedOverTasks(seed.meetings, seed.tasks, target)
  assert.deepEqual(carried.map((t: { id: string }) => t.id), ['task-10'])
})

check('minutes: deduped companies, live pulse, live non-deleted action items, no undefined/NaN', () => {
  const [meeting] = seed.meetings
  const tasks = seed.tasks.map((t: { id: string; title: string }) => (t.id === 'task-11' ? { ...t, title: 'کاتالوگ نسخه دوم' } : t))
    .map((t: { id: string }) => (t.id === 'task-12' ? { ...t, deletedAt: hoursAgo(1) } : t))
  const resolved = session.resolveMeetingTasks(meeting, tasks)
  assert.equal(resolved.length, 2)
  const minutes = buildMeetingMinutes({
    date: meeting.date,
    approvedCompanies: [...meeting.approvedCompanies, meeting.approvedCompanies[0]],
    rejectedCompanies: [...meeting.rejectedCompanies, { leadId: 'b2b-6', companyName: 'غرفه‌سازی نمونه آریا' }],
    notes: meeting.notes,
    tasks: resolved,
    pulse: buildMeetingPulse(seed, today, true, true),
  })
  noBadText(minutes)
  assert.equal(minutes.split('غرفه‌سازی نمونه آریا').length - 1, 1, 'listed once')
  assert.ok(minutes.includes('لوازم خانگی نمونه مهر؛ دلیل: تیراژ بالا'))
  assert.ok(minutes.includes('کاتالوگ نسخه دوم'), 'edited title read live')
  assert.ok(!minutes.includes('ثبت آمار ماه گذشته'), 'deleted task left out')
  // Batch 4: پشتیبانی سایت reports by stage counts; `پروژه سایت` is gone.
  assert.ok(minutes.includes('نبض فروش') && minutes.includes('نبض تولید محتوا') && minutes.includes('پشتیبانی سایت:'))
  assert.ok(!minutes.includes('پروژه سایت'))
  assert.ok(minutes.includes('ثبت درخواست: ۳ | در حال انجام: ۲ (۱ فوری)'))
  assert.ok(minutes.includes('بررسی و تایید کارفرما: ۲ (۱ ارسال‌شده به کارفرما)'))
  // The finance pulse may name Toman (full sales access); the site section never does.
  const siteSection = minutes.slice(minutes.indexOf('پشتیبانی سایت:'), minutes.indexOf('یادداشت و تصمیمات جلسه'))
  assert.ok(siteSection.length > 0 && !/تومان|٬۰۰۰/.test(siteSection))
  // A member who does not see پشتیبانی سایت gets minutes without it.
  const withoutSite = buildMeetingMinutes({
    date: meeting.date, approvedCompanies: [], rejectedCompanies: [], notes: '', tasks: [], pulse: buildMeetingPulse(seed, today, true, false),
  })
  assert.ok(withoutSite.includes('نبض فروش') && !withoutSite.includes('سایت'))
  assert.ok(minutes.includes(jalali.formatJalali(meeting.date, 'full')))
  assert.ok(!/[0-9]/.test(minutes.replace(/https?:\S+/g, '').replaceAll('B2B', '')), 'digits are Persian')
  const past = buildMeetingMinutes({ date: meeting.date, approvedCompanies: [], rejectedCompanies: [], notes: '', tasks: [], pulse: null })
  assert.ok(!past.includes('نبض فروش'))
  assert.ok(past.includes('کاری ثبت نشده است.'))
  noBadText(past)
})

check('minutes: an empty board and no project read cleanly', () => {
  const empty = withData({ websiteProjects: [site({ revisions: [] })] })
  const text = buildMeetingMinutes({ date: today, approvedCompanies: [], rejectedCompanies: [], notes: 'x', tasks: [], pulse: buildMeetingPulse(empty, today, true, true) })
  assert.ok(text.includes('ثبت درخواست: ۰ | در حال انجام: ۰\n'))
  noBadText(text)
  const none = withData({ websiteProjects: [] })
  const noneText = buildMeetingMinutes({ date: today, approvedCompanies: [], rejectedCompanies: [], notes: '', tasks: [], pulse: buildMeetingPulse(none, today, true, true) })
  assert.ok(noneText.includes('سایتی ثبت نشده است.'))
  noBadText(noneText)
})

// ---------------------------------------------------------------------------
// (d) Wiki, password guard, contract summary
// ---------------------------------------------------------------------------

check('password guard: blocks credentials, allows the seed and ordinary words', () => {
  for (const bad of ['رمز عبور: 1234', 'پسورد پیج', 'کلمه عبور هاست', 'کلمه‌ی عبور', 'گذرواژه', 'Password', 'passwd', 'pwd 1', 'pass: x', 'pass=x', 'https://admin:secret@example.com']) {
    assert.ok(containsPasswordLikeText(bad), bad)
  }
  for (const fine of ['پاسخ به مشتری', 'passport', 'compass', 'https://example.com/catalog', 'اطلاعات ورود نزد کارفرما می‌ماند', '', null, undefined]) {
    assert.ok(!containsPasswordLikeText(fine), String(fine))
  }
  for (const article of seed.wiki) {
    assert.ok(!containsPasswordLikeText(article.title, article.body, ...article.links.flatMap((l: { label: string; url: string }) => [l.label, l.url])), article.title)
  }
})

check('wiki seed: four categories; contract summary carries the contract terms (no Toman figure since Batch 3)', () => {
  assert.deepEqual([...new Set(seed.wiki.map((a: { category: string }) => a.category))].sort(), ['call_script', 'contract', 'faq', 'links'])
  for (const phrase of ['حق‌الزحمه ثابت ماهانه', 'نرخ جاری قرارداد', '۱۰٪', '۶٪', '۴ تا ۶ ریلز در ماه', 'بله', 'تلگرام', 'استوری', 'پشتیبانی و نگهداری سایت']) {
    assert.ok(CONTRACT_SUMMARY_BODY.includes(phrase), phrase)
  }
  // Batch 4: no more out-of-contract site costs, and not the module's own title (داوری reads the wiki too).
  for (const phrase of ['پروژه سایت', 'خارج از قرارداد', 'برآورد هزینه', 'پشتیبانی سایت', 'مدیر پروژه']) {
    assert.equal(CONTRACT_SUMMARY_BODY.includes(phrase), false, phrase)
  }
  assert.equal(CONTRACT_SUMMARY_BODY.includes('تومان'), false)
  const faq = seed.wiki.find((a: { id: string }) => a.id === 'wiki-2')
  for (const word of ['STL', 'STEP', 'تلرانس']) assert.ok(faq.body.includes(word), word)
})

check('wiki text: bullets group into lists; copy text has title, body and safe links', () => {
  const blocks = parseWikiBody('مقدمه\n\n- یک\n- دو\nپاراگراف\n• سه')
  assert.deepEqual(blocks, [
    { kind: 'paragraph', text: 'مقدمه' },
    { kind: 'list', items: ['یک', 'دو'] },
    { kind: 'paragraph', text: 'پاراگراف' },
    { kind: 'list', items: ['سه'] },
  ])
  const copy = buildWikiCopyText({ title: 'عنوان', body: 'متن', links: [{ id: '1', label: 'کاتالوگ', url: 'example.com/x' }, { id: '2', label: 'بد', url: 'javascript:alert(1)' }] })
  assert.equal(copy, 'عنوان\n\nمتن\n\nکاتالوگ: https://example.com/x')
})

check('seed: v6 shape is valid; Phase 0 spans four areas with dates, one overdue', () => {
  assert.ok(schema.isCurrentDatabase(seed))
  assert.equal(seed.version, schema.DB_VERSION)
  assert.equal(new Set(seed.phaseZero.map((p: { group: string }) => p.group)).size, 4)
  assert.ok(seed.phaseZero.some((p: { isDone: boolean; dueDate: string }) => !p.isDone && p.dueDate < today))
  assert.ok(seed.meetings.every((m: { date: string }) => jalali.persianWeekdayIndex(m.date) === 4))
  assert.equal(toISODate(parseISO(today)!), today)
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'system'}, today=${today})`)
