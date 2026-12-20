import assert from 'node:assert/strict'

const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const urgent = await import(`${src}utils/urgentFeed.ts`)
const tasks = await import(`${src}utils/tasks.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const session = await import(`${src}services/session.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const nav = await import(`${src}constants/navigation.ts`)
const { containsPasswordLikeText } = await import(`${src}utils/passwordGuard.ts`)
const { findUser, getUserName } = await import(`${src}constants/team.ts`)
const { todayISO, addDaysISO, toISODate } = await import(`${src}utils/jalali.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = todayISO()
const now = new Date()
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const day = (offset: number) => addDaysISO(today, offset)
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(value: T): T => structuredClone(value)

let seq = 0
const base = () => {
  seq += 1
  return { id: `b1-${seq}`, createdAt: hoursAgo(500), updatedAt: hoursAgo(1), createdBy: 'beik', deletedAt: null, activityLog: [] }
}
const reels = (fields: Record<string, unknown>) => ({
  ...base(),
  track: 'reels', title: `ریلز ${seq}`, platforms: ['instagram'], assigneeId: 'davari', stage: 'editing',
  stageDeadline: null, stageEnteredAt: hoursAgo(1), publishDate: null, coverStatus: 'not_needed', revisionCount: 0,
  weight: 2, note: '', script: '', caption: '', rawFileUrl: '', finalFileUrl: '', prePrintNote: '',
  shootingDayId: null, editorId: null, revisionNotes: '', shotRecorded: false, ...fields,
})
const lead = (fields: Record<string, unknown>) => ({
  ...base(),
  track: 'b2b', stage: 'call_queue', companyName: `شرکت ${seq}`, industry: '', suggestedBy: 'davari',
  source: 'corporate_call', contactName: '', phone: '', request: '', assigneeId: 'davari', stageEnteredAt: hoursAgo(1),
  followUpDate: null, estimatedValue: null, rejectionReason: null, rejectionCategory: null, referredAt: null,
  reorderReminderDate: null, reorderDismissed: false, printCategory: 'standard', commissionPercent: 10,
  paymentStatus: 'pending', paidAmount: 0, settlementMonth: null, clientSettled: false, deliveryDate: null, note: '',
  ...fields,
})
const task = (fields: Record<string, unknown>) => ({
  ...base(), title: `کار ${seq}`, area: 'general', assigneeId: 'beik', dueDate: today, weight: 1, isDone: false,
  completedAt: null, ...fields,
})
const phase0 = (fields: Record<string, unknown>) => ({
  ...base(), title: `فاز صفر ${seq}`, group: 'workshop', order: 1, assigneeId: 'jahangiri', dueDate: null, note: '',
  isDone: false, completedAt: null, ...fields,
})
const page = (fields: Record<string, unknown>) => ({
  id: `page-${++seq}`, title: `صفحه ${seq}`, assigneeId: 'jahangiri', kind: 'page', description: '', status: 'todo',
  deadline: null, previewUrl: '', deletedAt: null, ...fields,
})
const site = (fields: Record<string, unknown>) => ({
  ...base(), title: 'سایت', status: 'active', archivedAt: null, launchedAt: null,
  pages: [], deliverables: [], revisions: [], ...fields,
})
const clean = backup.createCleanDatabase(seed, 'beik', now)
const withData = (patch: Record<string, unknown>) => ({ ...clean, ...patch }) as typeof seed

const beik = findUser('beik')!
const davari = findUser('davari')!
const jahangiri = findUser('jahangiri')!

// ---------------------------------------------------------------------------
// Urgent selector
// ---------------------------------------------------------------------------

check('urgent: overdue, today and waiting cards are in; later, undated, done and trashed are out', () => {
  const overdue = task({ dueDate: day(-3) })
  const dueToday = task({ dueDate: today })
  const later = task({ dueDate: day(2) })
  const done = task({ dueDate: day(-1), isDone: true, completedAt: hoursAgo(2) })
  const trashed = { ...task({ dueDate: day(-1) }), deletedAt: hoursAgo(1) }
  const waiting = reels({ stage: 'team_review', assigneeId: 'beik' })
  const scriptOk = reels({ stage: 'script_approval', stageDeadline: day(4) })
  const fixing = reels({ stage: 'needs_revision' })
  const editingLater = reels({ stage: 'editing', stageDeadline: day(3) })
  const published = reels({ stage: 'published', publishDate: day(-2) })
  const feed = urgent.buildUrgentFeed(
    withData({
      tasks: [overdue, dueToday, later, done, trashed],
      content: [waiting, scriptOk, fixing, editingLater, published],
      leads: [], phaseZero: [], websiteProjects: [],
    }),
    today,
  )
  const keys = new Set(feed.map((item: any) => item.key))
  for (const id of [overdue.id, dueToday.id]) assert.ok(keys.has(`task-${id}`), id)
  for (const id of [waiting.id, scriptOk.id, fixing.id]) assert.ok(keys.has(`content-${id}`), id)
  for (const id of [later.id, done.id, trashed.id]) assert.ok(!keys.has(`task-${id}`), id)
  for (const id of [editingLater.id, published.id]) assert.ok(!keys.has(`content-${id}`), id)
  assert.equal(feed.length, 5)
})

check('urgent: one row per record, in its highest tier; sorted overdue (oldest) → waiting → today', () => {
  const lateWaiting = reels({ stage: 'team_review', stageDeadline: day(-1) })
  const waitingUndated = reels({ stage: 'needs_revision' })
  const waitingSoon = reels({ stage: 'script_approval', stageDeadline: day(1) })
  const publishToday = reels({ stage: 'editing', stageDeadline: day(5), publishDate: today })
  const older = task({ dueDate: day(-6) })
  const feed = urgent.buildUrgentFeed(
    withData({ tasks: [older], content: [publishToday, waitingUndated, waitingSoon, lateWaiting], leads: [], phaseZero: [], websiteProjects: [] }),
    today,
  )
  assert.equal(feed.filter((item: any) => item.key === `content-${lateWaiting.id}`).length, 1)
  assert.deepEqual(
    feed.map((item: any) => [item.key, item.tier]),
    [
      [`task-${older.id}`, 'overdue'],
      [`content-${lateWaiting.id}`, 'overdue'],
      [`content-${waitingSoon.id}`, 'awaiting'],
      [`content-${waitingUndated.id}`, 'awaiting'],
      [`content-${publishToday.id}`, 'today'],
    ],
  )
})

check('urgent: sales follow-ups and Phase 0 join; inbox, closed and trashed do not; legacy site pages never (Batch 4)', () => {
  const followUp = lead({ followUpDate: day(-2) })
  const inbox = lead({ stage: 'wednesday_review', followUpDate: today })
  const won = lead({ stage: 'won', followUpDate: day(-1) })
  const due = page({ deadline: today })
  const trashedPage = page({ deadline: today, deletedAt: hoursAgo(1) })
  const donePage = page({ deadline: day(-1), status: 'done' })
  const open = phase0({ dueDate: today })
  const closed = phase0({ dueDate: day(-1), isDone: true, completedAt: hoursAgo(3) })
  const active = site({ pages: [due, trashedPage, donePage] })
  const data = withData({ tasks: [], content: [], leads: [followUp, inbox, won], phaseZero: [open, closed], websiteProjects: [active] })
  // پشتیبانی سایت lists tickets, and only for a member who sees it: the old pages and milestones are gone.
  for (const includeSite of [false, true]) {
    const keys = urgent.buildUrgentFeed(data, today, { includeSite }).map((item: any) => item.key)
    assert.deepEqual(new Set(keys), new Set([`lead-${followUp.id}`, `phase0-${open.id}`]))
  }
})

check('urgent: banner, KPI #1 and the «کارهای من» list share one count; «همه تیم» holds everyone', () => {
  const feed = urgent.buildUrgentFeed(seed, today)
  let total = 0
  for (const user of [beik, davari, jahangiri]) {
    const mine = urgent.urgentItemsFor(feed, user.id)
    const summary = urgent.summarizeUrgent(mine)
    assert.equal(summary.total, mine.length)
    assert.equal(summary.overdue + summary.awaiting + summary.dueToday, mine.length)
    assert.ok(mine.every((item: any) => item.assigneeId === user.id))
    total += mine.length
  }
  assert.equal(total, feed.length)
  assert.equal(new Set(feed.map((item: any) => item.key)).size, feed.length)
  assert.ok(feed.length > 0, 'the seed should look alive')
})

check('urgent: «امروز انجام شده» counts only this member’s tasks and Phase 0 items ticked today', () => {
  const midnight = new Date(now)
  midnight.setHours(0, 5, 0, 0)
  const yesterday = new Date(midnight.getTime() - 24 * 3_600_000)
  const data = withData({
    tasks: [
      task({ assigneeId: 'davari', isDone: true, completedAt: midnight.toISOString() }),
      task({ assigneeId: 'davari', isDone: true, completedAt: yesterday.toISOString() }),
      task({ assigneeId: 'beik', isDone: true, completedAt: midnight.toISOString() }),
      { ...task({ assigneeId: 'davari', isDone: true, completedAt: midnight.toISOString() }), deletedAt: hoursAgo(1) },
    ],
    phaseZero: [phase0({ assigneeId: 'davari', isDone: true, completedAt: midnight.toISOString() })],
  })
  assert.equal(toISODate(midnight), today)
  assert.equal(urgent.countDoneToday(data, 'davari', today), 2)
  assert.equal(urgent.countDoneToday(data, 'jahangiri', today), 0)
})

check('dashboard link: the week link opens the calendar in its weekly view', () => {
  assert.equal(nav.CALENDAR_WEEK_HASH, '#/calendar?view=week')
  assert.ok(nav.isCalendarWeekHash('#/calendar?view=week'))
  assert.ok(!nav.isCalendarWeekHash('#/calendar'))
  assert.ok(!nav.isCalendarWeekHash('#/dashboard?view=week'))
})

// ---------------------------------------------------------------------------
// General task description
// ---------------------------------------------------------------------------

const values = (fields: Record<string, unknown> = {}) => ({
  title: '  تماس با کارفرما  ', description: '', area: 'general', assigneeId: 'davari', dueDate: today, weight: 1, ...fields,
})

check('description: trimmed on create, never stored blank', () => {
  assert.equal('description' in tasks.newTask(values()), false)
  assert.equal('description' in tasks.newTask(values({ description: '   \n ' })), false)
  const created = tasks.newTask(values({ description: '  خط اول\nخط دوم  ' }))
  assert.equal(created.description, 'خط اول\nخط دوم')
  assert.equal(created.title, 'تماس با کارفرما')
})

check('description: clearing it on edit removes it from storage (and from undo’s copy)', () => {
  const stored = { ...task({}), description: 'متن قبلی' }
  const patch = tasks.editTaskPatch(values({ description: '   ' }))
  assert.ok('description' in patch)
  assert.equal(patch.description, undefined)
  const saved = JSON.parse(JSON.stringify({ ...stored, ...patch }))
  assert.equal('description' in saved, false)
  const kept = JSON.parse(JSON.stringify({ ...stored, ...tasks.editTaskPatch(values({ description: ' تازه ' })) }))
  assert.equal(kept.description, 'تازه')
  // A soft delete and its restore only touch deletedAt, so the text survives the trash.
  const restored = { ...{ ...kept, deletedAt: hoursAgo(1) }, deletedAt: null }
  assert.equal(restored.description, 'تازه')
})

check('description: the password guard reads the title and the description', () => {
  assert.equal(containsPasswordLikeText('تماس با کارفرما', 'رمز هاست: abc123'), true)
  assert.equal(containsPasswordLikeText('رمز عبور: 1234', ''), true)
  assert.equal(containsPasswordLikeText('تماس با کارفرما', 'فیلامنت قرمز را سفارش بدهید'), false)
})

check('description: long text collapses beyond two lines or 110 characters', () => {
  assert.equal(tasks.isLongDescription('خط اول\nخط دوم'), false)
  assert.equal(tasks.isLongDescription('یک\nدو\nسه'), true)
  assert.equal(tasks.isLongDescription('ا'.repeat(110)), false)
  assert.equal(tasks.isLongDescription('ا'.repeat(111)), true)
})

check('description: the seed has one two-line and one longer description', () => {
  const lines = seed.tasks
    .map((item: any) => item.description)
    .filter((text: unknown): text is string => typeof text === 'string')
    .map((text: string) => text.split('\n').length)
  assert.ok(lines.includes(2))
  assert.ok(lines.some((count: number) => count >= 3))
  assert.ok(schema.isCurrentDatabase(seed))
})

check('description: backups keep text, drop blanks and refuse a non-string', () => {
  const payload = (mutate: (db: any) => void) => {
    const db = clone(seed)
    mutate(db)
    return backup.serializeBackup(backup.createBackupPayload(db, now))
  }
  const kept = backup.parseBackup(payload((db) => { db.tasks[0].description = '  یادداشت  ' }))
  assert.ok(kept.ok)
  assert.equal(kept.ok && kept.database.tasks[0].description, 'یادداشت')
  const blank = backup.parseBackup(payload((db) => { db.tasks[0].description = '   ' }))
  assert.ok(blank.ok)
  assert.equal(blank.ok && 'description' in blank.database.tasks[0], false)
  const broken = backup.parseBackup(payload((db) => { db.tasks[0].description = 42 }))
  assert.equal(broken.ok, false)
  const noField = clone(seed)
  delete noField.tasks[0].description
  assert.ok(schema.isCurrentDatabase(noField))
  const badShape = clone(seed)
  ;(badShape.tasks[0] as any).description = { text: 'x' }
  assert.equal(schema.isCurrentDatabase(badShape), false)
})

// ---------------------------------------------------------------------------
// Ownership permissions
// ---------------------------------------------------------------------------

check('permissions: the project manager may change everything', () => {
  for (const owner of ['beik', 'davari', 'jahangiri']) assert.ok(perms.canMutateAssignedItem(beik, owner))
})

check('permissions: a member changes only their own stored items, and nobody signed out changes anything', () => {
  assert.ok(perms.canMutateAssignedItem(davari, 'davari'))
  assert.ok(!perms.canMutateAssignedItem(davari, 'jahangiri'))
  assert.ok(!perms.canMutateAssignedItem(davari, 'beik'))
  assert.ok(!perms.canMutateAssignedItem(jahangiri, 'davari'))
  assert.ok(!perms.canMutateAssignedItem(null, 'davari'))
  assert.ok(!perms.canMutateAssignedItem(davari, null))
  assert.ok(!perms.canMutateAssignedItem(davari, undefined))
})

check('permissions: checked against the stored owner, so a hand-off works and a take-over does not', () => {
  // davari hands their own task to jahangiri: allowed (stored owner is davari) ...
  const mine = task({ assigneeId: 'davari' })
  assert.ok(perms.canMutateAssignedItem(davari, mine.assigneeId))
  const handedOff = { ...mine, ...tasks.editTaskPatch(values({ assigneeId: 'jahangiri' })) }
  // ... and from then on it is read-only for them.
  assert.ok(!perms.canMutateAssignedItem(davari, handedOff.assigneeId))
  // Re-assigning someone else's task to yourself is refused: the stored owner decides, not the form.
  const theirs = task({ assigneeId: 'jahangiri' })
  assert.ok(!perms.canMutateAssignedItem(davari, theirs.assigneeId))
})

check('permissions: anyone may create for anyone; the toast names the other member', () => {
  for (const user of [beik, davari, jahangiri]) assert.ok(perms.canCreateAssignedItem(user))
  assert.ok(!perms.canCreateAssignedItem(null))
  assert.equal(perms.createdForMessage('کار «الف»', 'davari', 'davari'), null)
  assert.equal(perms.createdForMessage('کار «الف»', 'jahangiri', 'davari'), `کار «الف» برای ${getUserName('jahangiri')} ثبت شد.`)
})

check('permissions: the read-only banner names the owner in the agreed words', () => {
  assert.equal(
    perms.readOnlyBannerText('jahangiri'),
    `فقط مشاهده — مسئول این مورد «${getUserName('jahangiri')}» است.`,
  )
  assert.equal(perms.readOnlyTaskTitle('davari'), `مسئول این کار «${getUserName('davari')}» است`)
  assert.equal(perms.readOnlyErrorText('beik'), `مسئول این مورد «${getUserName('beik')}» است`)
})

check('permissions: an undo runs as whoever is signed in when it is pressed', () => {
  session.rememberPageMember(davari)
  assert.ok(perms.canMutateAssignedItem(session.getPageMember(), 'davari'))
  session.rememberPageMember(jahangiri)
  assert.ok(!perms.canMutateAssignedItem(session.getPageMember(), 'davari'))
  session.rememberPageMember(null)
  assert.ok(!perms.canMutateAssignedItem(session.getPageMember(), 'davari'))
})

check('calendar: a member starts on their own work, the project manager on the whole team', () => {
  assert.equal(cal.defaultCalendarFiltersFor(davari).assigneeId, 'davari')
  assert.equal(cal.defaultCalendarFiltersFor(jahangiri).assigneeId, 'jahangiri')
  assert.equal(cal.defaultCalendarFiltersFor(beik).assigneeId, 'all')
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'system'})`)
