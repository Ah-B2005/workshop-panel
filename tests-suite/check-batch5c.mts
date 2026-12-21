import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const src = 'file:///D:/Amir/3dprint-panel/src/'
const root = 'D:/Amir/3dprint-panel/src'
const dist = 'D:/Amir/3dprint-panel/dist'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const { findUser } = await import(`${src}constants/team.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const session = await import(`${src}utils/meetingSession.ts`)
const W = await import(`${src}utils/wednesdayMeeting.ts`)
const WA = await import(`${src}utils/wikiAccess.ts`)
const PG = await import(`${src}utils/passwordGuard.ts`)
const urlUtil = await import(`${src}utils/url.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const urgent = await import(`${src}utils/urgentFeed.ts`)
const J = await import(`${src}utils/jalali.ts`)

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
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString()
const target = session.getTargetWednesday(today)
const prevWed = J.addDaysISO(target, -7)
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(v: T): T => structuredClone(v)

const makeTask = (overrides: Record<string, unknown> = {}) => ({
  id: `tk-${Math.random().toString(36).slice(2, 8)}`,
  createdAt: hoursAgo(48),
  updatedAt: hoursAgo(1),
  createdBy: 'beik',
  deletedAt: null,
  activityLog: [],
  title: 'مصوبه تست',
  area: 'general',
  assigneeId: 'davari',
  dueDate: J.addDaysISO(today, 3),
  weight: 1,
  isDone: false,
  completedAt: null,
  ...overrides,
})

const makeMeeting = (overrides: Record<string, unknown> = {}) => ({
  id: `mt-${Math.random().toString(36).slice(2, 8)}`,
  createdAt: hoursAgo(200),
  updatedAt: hoursAgo(2),
  createdBy: 'beik',
  deletedAt: null,
  activityLog: [],
  date: target,
  isHeld: false,
  attendeeIds: ['beik', 'davari', 'jahangiri'],
  notes: '',
  approvedCompanies: [],
  rejectedCompanies: [],
  createdTaskIds: [],
  ...overrides,
})

// 1. Schedule default, admin-only override, reset, Calendar propagation, gap-free window
check('schedule: defaults to canonical Wednesday 08:00 دانشگاه; override & reset work cleanly', () => {
  const def = W.getEffectiveMeetingSchedule(target, null)
  assert.equal(def.dateISO, target)
  assert.equal(def.time, '08:00')
  assert.equal(def.location, 'دانشگاه')
  assert.equal(def.isRescheduled, false)
  assert.equal(def.weekdayLabel, 'چهارشنبه')

  const thursday = J.addDaysISO(target, 1)
  const patch = W.scheduleOverridePatch(target, { dateISO: thursday, time: '10:30', location: 'کارگاه' })
  assert.deepEqual(patch, { scheduledDate: thursday, scheduledTime: '10:30', location: 'کارگاه' })

  const overridden = W.getEffectiveMeetingSchedule(target, makeMeeting(patch))
  assert.equal(overridden.dateISO, thursday)
  assert.equal(overridden.time, '10:30')
  assert.equal(overridden.location, 'کارگاه')
  assert.equal(overridden.weekdayLabel, 'پنجشنبه')
  assert.equal(overridden.isRescheduled, true)
  const formatted = W.formatMeetingDateTime(overridden)
  assert.ok(formatted.includes('پنجشنبه') && !formatted.includes('چهارشنبه'))
  assert.ok(formatted.includes('۱۰:۳۰') && formatted.includes('کارگاه'))

  const back = W.getEffectiveMeetingSchedule(target, makeMeeting(W.resetSchedulePatch()))
  assert.equal(back.isRescheduled, false)
  assert.equal(back.dateISO, target)
  assert.equal(back.time, '08:00')
  assert.equal(back.location, 'دانشگاه')

  assert.ok(W.validateMeetingScheduleInput({ dateISO: null, time: '25:99', location: '  ' }).dateISO)
  assert.ok(W.validateMeetingScheduleInput({ dateISO: target, time: '25:99', location: 'دانشگاه' }).time)
  assert.ok(W.validateMeetingScheduleInput({ dateISO: target, time: '09:00', location: '   ' }).location)
})

check('permissions: schedule/minutes edit is admin-only; davari & jahangiri toggle own tasks only', () => {
  assert.equal(perms.canEditMeetingSchedule(beik), true)
  assert.equal(perms.canEditMeetingSchedule(davari), false)
  assert.equal(perms.canEditMeetingSchedule(jahangiri), false)

  assert.equal(perms.canEditMeetingMinutes(beik), true)
  assert.equal(perms.canEditMeetingMinutes(davari), false)
  assert.equal(perms.canEditMeetingMinutes(jahangiri), false)

  const davariTask = makeTask({ assigneeId: 'davari' })
  const jahangiriTask = makeTask({ assigneeId: 'jahangiri' })
  assert.equal(perms.canToggleMeetingTask(beik, davariTask), true)
  assert.equal(perms.canToggleMeetingTask(davari, davariTask), true)
  assert.equal(perms.canToggleMeetingTask(davari, jahangiriTask), false)
  assert.equal(perms.canToggleMeetingTask(jahangiri, jahangiriTask), true)
  assert.equal(perms.canToggleMeetingTask(jahangiri, davariTask), false)
})

check('calendar propagation: rescheduled meeting moves off old Wednesday with zero ghost event', () => {
  const thursday = J.addDaysISO(target, 1)
  const db = clone(seed)
  db.meetings = [makeMeeting({ date: target, scheduledDate: thursday, scheduledTime: '11:00', location: 'کافه مرکزی' })]
  const events = cal.buildCalendarEvents(db, { start: J.addDaysISO(target, -1), end: J.addDaysISO(target, 3) }, { includeSales: true, includeSite: true, today })
  const meetingEvents = events.filter((e: any) => e.kind === 'meeting')
  assert.equal(meetingEvents.length, 1)
  assert.equal(meetingEvents[0].date, thursday)
  assert.ok(meetingEvents[0].title.includes('۱۱:۰۰') && meetingEvents[0].title.includes('کافه مرکزی'))
  assert.deepEqual(meetingEvents[0].link, { kind: 'wednesdays', tab: 'meeting', date: target })
  assert.ok(!meetingEvents.some((e: any) => e.date === target))
})

check('window: gap-free Wed→Wed & rescheduled previous meeting boundary across local days', () => {
  const prevRescheduled = J.addDaysISO(prevWed, 1)
  const prev = makeMeeting({ id: 'm-prev', date: prevWed, scheduledDate: prevRescheduled, isHeld: true })
  const currEnd = J.addDaysISO(target, 2)
  const win = W.getMeetingWindow([prev], target, currEnd)
  assert.equal(win.startISO, prevRescheduled)
  assert.equal(win.endISO, currEnd)
  assert.equal(W.isInMeetingWindow(prevRescheduled, win), false, 'start exclusive')
  assert.equal(W.isInMeetingWindow(J.addDaysISO(prevRescheduled, 1), win), true)
  assert.equal(W.isInMeetingWindow(currEnd, win), true, 'end inclusive')
  assert.equal(W.isInMeetingWindow(J.addDaysISO(currEnd, 1), win), false)

  const firstWin = W.getMeetingWindow([], target, target)
  assert.equal(firstWin.startISO, J.addDaysISO(target, -7))
  assert.equal(firstWin.endISO, target)
})

// 2. Unified explicit Jalali date badges (exact precedence order)
check('date badge: explicit Jalali always visible with exact precedence and archive date-only', () => {
  const d = (offset: number) => J.addDaysISO(today, offset)
  const short = (iso: string) => J.formatJalali(iso, 'short')

  assert.equal(W.formatMeetingDateBadge(null, today, d(2), false), null)
  assert.deepEqual(W.formatMeetingDateBadge(d(-2), today, d(2), true), { label: short(d(-2)), tone: 'slate' })
  assert.deepEqual(W.formatMeetingDateBadge(today, today, today, true), { label: short(today), tone: 'slate' })
  assert.deepEqual(W.formatMeetingDateBadge(d(-1), today, d(2), false), { label: `${short(d(-1))} · عقب‌افتاده`, tone: 'rose' })
  assert.deepEqual(W.formatMeetingDateBadge(today, today, today, false), { label: `${short(today)} · امروز (روز جلسه)`, tone: 'indigo' })
  assert.deepEqual(W.formatMeetingDateBadge(today, today, d(3), false), { label: `${short(today)} · امروز`, tone: 'amber' })
  assert.deepEqual(W.formatMeetingDateBadge(d(1), today, d(1), false), { label: `${short(d(1))} · فردا (روز جلسه)`, tone: 'indigo' })
  assert.deepEqual(W.formatMeetingDateBadge(d(1), today, d(4), false), { label: `${short(d(1))} · فردا`, tone: 'amber' })
  assert.deepEqual(W.formatMeetingDateBadge(d(5), today, d(5), false), { label: `${short(d(5))} · روز جلسه`, tone: 'indigo' })
  assert.deepEqual(W.formatMeetingDateBadge(d(6), today, d(5), false), { label: short(d(6)), tone: 'slate' })
})

// 3. Step 1 tasks-only + strict 3-role matrix across Steps 1–5
check('roles: Step 1 tasks-only (no deleted, no site for davari), Step 2 excludes ready/published & has davari seed', () => {
  const db = clone(seed)
  const oldOverdue = makeTask({ id: 'old-ovd', area: 'general', assigneeId: 'davari', dueDate: J.addDaysISO(prevWed, -10) })
  const deletedTask = makeTask({ id: 'del-tk', area: 'general', assigneeId: 'davari', dueDate: today, deletedAt: hoursAgo(1) })
  const siteDoneDavari = makeTask({ id: 'site-done-d', area: 'website', assigneeId: 'davari', isDone: true, completedAt: hoursAgo(2) })
  const siteOpenDavari = makeTask({ id: 'site-open-d', area: 'website', assigneeId: 'davari', dueDate: today })
  const siteOpenJahangiri = makeTask({ id: 'site-tk-j', area: 'website', assigneeId: 'jahangiri', dueDate: today })
  db.tasks.push(oldOverdue, deletedTask, siteDoneDavari, siteOpenDavari, siteOpenJahangiri)
  const win = W.getMeetingWindow(db.meetings, target, target)

  const beikS1 = W.buildStep1Review(db, beik, { window: win, isArchivedSession: false, meeting: null, today })
  assert.deepEqual(beikS1.map((r: any) => r.userId), ['beik', 'davari', 'jahangiri'])
  assert.deepEqual(Object.keys(beikS1[0]).sort(), ['doneTasks', 'openTasks', 'userId'], 'Step 1 is strictly tasks-only')
  assert.ok(beikS1[1].openTasks.some((t: any) => t.id === 'old-ovd'), 'active session carries over overdue task')
  assert.ok(!beikS1[1].openTasks.some((t: any) => t.id === 'del-tk'), 'deleted task excluded')

  const davariS1 = W.buildStep1Review(db, davari, { window: win, isArchivedSession: false, meeting: null, today })
  assert.deepEqual(davariS1.map((r: any) => r.userId), ['davari'])
  assert.ok(!davariS1[0].doneTasks.some((t: any) => t.area === 'website'), 'zero website tasks in davari done list')
  assert.ok(!davariS1[0].openTasks.some((t: any) => t.area === 'website'), 'zero website tasks in davari open list')

  const jahangiriS1 = W.buildStep1Review(db, jahangiri, { window: win, isArchivedSession: false, meeting: null, today })
  assert.deepEqual(jahangiriS1.map((r: any) => r.userId), ['jahangiri'])
  assert.ok(jahangiriS1[0].openTasks.some((t: any) => t.id === 'site-tk-j'))

  // Archived session drops unrelated old overdue task
  const pastWin = { startISO: J.addDaysISO(prevWed, -7), endISO: prevWed }
  const archivedS1 = W.buildStep1Review(db, beik, { window: pastWin, isArchivedSession: true, meeting: db.meetings[0], today })
  assert.ok(!archivedS1[1].openTasks.some((t: any) => t.id === 'old-ovd'))

  // Step 2: strictly excludes ready_to_upload & published, and seed includes davari scenarios
  const s2Beik = W.buildStep2Scenarios(db, beik, today, { window: win, isArchivedSession: false })
  const allS2Items = s2Beik.groups.flatMap((g: any) => g.items)
  assert.ok(allS2Items.every((i: any) => i.stage !== 'ready_to_upload' && i.stage !== 'published'))
  const s2Davari = W.buildStep2Scenarios(db, davari, today, { window: win, isArchivedSession: false })
  assert.deepEqual(s2Davari.groups.map((g: any) => g.creatorId), ['davari'])
  assert.ok(s2Davari.groups[0].items.length >= 1, 'seed includes davari pre-production scenarios')
  const s2Jahangiri = W.buildStep2Scenarios(db, jahangiri, today, { window: win, isArchivedSession: false })
  assert.deepEqual(s2Jahangiri.groups.map((g: any) => g.creatorId), ['jahangiri'])

  // Steps 3, 4, 5 isolation
  assert.equal(W.buildStep3SalesReport(db, jahangiri, today), null)
  assert.equal(W.buildStep4Social(db, davari, win), null)
  assert.ok(W.buildStep4Social(db, jahangiri, win)!.publishedPosts.length >= 1)
  assert.equal(W.buildStep5SiteCheck(db, davari, today), null)
})

// 4. Hard davari + website cross-guard & post metrics permission preservation
check('cross-guard & post-metrics permission rules stay intact', () => {
  assert.equal(perms.canAssignTask('website', 'davari'), false)
  assert.ok(perms.validateTaskAssignment('website', 'davari'))
  assert.equal(perms.canAssignTask('website', 'beik'), true)
  assert.equal(perms.canAssignTask('website', 'jahangiri'), true)
  assert.equal(perms.canAssignTask('general', 'davari'), true)

  const davariPublished = { assigneeId: 'davari' as const, stage: 'published' as const }
  const metricsPatch = { postMetrics: { views: 1000, likes: 50, saves: 10, shares: 5 } }
  assert.equal(perms.canApplyContentPatch(jahangiri, davariPublished, metricsPatch), true)
  assert.equal(perms.canApplyContentPatch(jahangiri, davariPublished, { title: 'تغییر غیرمجاز' }), false)
})

// 5. buildSafeWednesdayMinutes privacy filter
check('safe minutes: zero Toman, zero site tasks/details, effective rescheduled date/time/location', () => {
  const thursday = J.addDaysISO(target, 1)
  const schedule = W.getEffectiveMeetingSchedule(target, makeMeeting({ scheduledDate: thursday, scheduledTime: '09:45', location: 'دفتر مرکزی' }))
  const tasks = [
    makeTask({ id: 'a1', title: 'ارسال کاتالوگ جدید', area: 'general', assigneeId: 'davari', dueDate: J.addDaysISO(target, 5) }),
    makeTask({ id: 'a2', title: 'رفع باگ سبد خرید سایت', area: 'website', assigneeId: 'jahangiri', dueDate: J.addDaysISO(target, 3) }),
    makeTask({ id: 'a3', title: 'آماده‌سازی استوری هفته', area: 'general', assigneeId: 'jahangiri', dueDate: J.addDaysISO(target, 2), isDone: true }),
  ]
  const text = W.buildSafeWednesdayMinutes({ schedule, notes: 'روی تولید دو ریلز آموزشی تمرکز می‌شود.', tasks })
  assert.ok(text.includes('پنجشنبه') && !text.includes('تاریخ: چهارشنبه'))
  assert.ok(text.includes('۰۹:۴۵') && text.includes('دفتر مرکزی'))
  assert.ok(text.includes('ارسال کاتالوگ جدید'))
  assert.ok(!text.includes('رفع باگ سبد خرید سایت'))
  assert.ok(!text.includes('تومان') && !text.includes('نبض فروش') && !text.includes('پورسانت'))
})

// 6. Dashboard unified card sync (mine & team scopes, empty urgent feed, zero site leak)
check('dashboard sync: upcoming meeting tasks work in mine & team scopes with empty urgent feed and zero duplicates', () => {
  const db = clone(seed)
  const futureDue = J.addDaysISO(today, 6)
  db.tasks.push(
    makeTask({ id: 'mtg-d-fut', title: 'تماس با شرکت‌های نمایشگاهی', assigneeId: 'davari', dueDate: futureDue }),
    makeTask({ id: 'mtg-d-now', title: 'گزارش امروز', assigneeId: 'davari', dueDate: today }),
    makeTask({ id: 'mtg-j-fut', title: 'بایگانی عکس‌ها', assigneeId: 'jahangiri', dueDate: futureDue }),
    makeTask({ id: 'mtg-d-site', title: 'تسک مخفی سایت', area: 'website', assigneeId: 'davari', dueDate: futureDue }),
  )
  db.meetings.push(makeMeeting({ date: target, createdTaskIds: ['mtg-d-fut', 'mtg-d-now', 'mtg-j-fut', 'mtg-d-site'] }))

  const feed = urgent.buildUrgentFeed(db, today, { includeSales: true, includeSite: false })
  const mine = W.buildUpcomingMeetingTasks(db, davari, today, feed, 'mine')
  assert.deepEqual(mine.map((t: any) => t.id), ['mtg-d-fut'])

  const teamDavari = W.buildUpcomingMeetingTasks(db, davari, today, feed, 'team')
  assert.ok(teamDavari.some((t: any) => t.id === 'mtg-d-fut') && teamDavari.some((t: any) => t.id === 'mtg-j-fut'))
  assert.ok(!teamDavari.some((t: any) => t.id === 'mtg-d-site'), 'zero website leak to davari in team scope')

  // Even when urgentFeed is completely empty, upcoming tasks still surface
  const emptyFeedUpcoming = W.buildUpcomingMeetingTasks(db, davari, today, [], 'mine')
  assert.ok(emptyFeedUpcoming.some((t: any) => t.id === 'mtg-d-fut'))
})

// 7. Phase 0 removal + legacy backup compatibility
check('phase 0 removed from active UI/feeds while legacy JSON backups containing phaseZero still validate', () => {
  const events = cal.buildCalendarEvents(seed, { start: J.addDaysISO(today, -30), end: J.addDaysISO(today, 30) }, { includeSales: true, includeSite: true, today })
  assert.equal(events.filter((e: any) => e.kind === 'phase_zero').length, 0)
  const feed = urgent.buildUrgentFeed(seed, today, { includeSales: true, includeSite: true })
  assert.equal(feed.filter((item: any) => item.target.kind === 'phase0').length, 0)
  assert.ok(seed.phaseZero.length > 0, 'legacy seed/backup records stay valid')
  const parsed = backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(seed, now)))
  assert.equal(parsed.ok, true)
})

// 8. Wiki 3-role security, category hard-floors, ownership governance, Trash isolation
check('wiki security: strict 3-role visibility, category hard-floors, legacy fallbacks, ownership, and Trash isolation', () => {
  // Hard category floors even with wider explicit visibility
  assert.equal(WA.resolveWikiVisibility({ category: 'contract', visibility: 'all' }), 'beik_only')
  assert.equal(WA.resolveWikiVisibility({ category: 'call_script', visibility: 'all' }), 'sales_team')
  assert.equal(WA.resolveWikiVisibility({ category: 'call_script', visibility: 'site_social_team' }), 'sales_team')
  assert.equal(WA.resolveWikiVisibility({ category: 'site_docs', visibility: 'all' }), 'site_social_team')
  assert.equal(WA.resolveWikiVisibility({ category: 'site_docs', visibility: 'sales_team' }), 'site_social_team')
  // Legacy missing visibility/createdBy defaults safely
  assert.equal(WA.resolveWikiVisibility({ category: 'contract' }), 'beik_only')
  assert.equal(WA.resolveWikiVisibility({ category: 'call_script' }), 'sales_team')
  assert.equal(WA.resolveWikiVisibility({ category: 'site_docs' }), 'site_social_team')
  assert.equal(WA.resolveWikiVisibility({ category: 'faq' }), 'all')
  assert.equal(WA.resolveWikiCreator({}), 'beik')

  // Role category & visibility options
  assert.ok(!WA.getVisibleWikiCategories(davari).includes('contract'))
  assert.ok(!WA.getVisibleWikiCategories(davari).includes('site_docs'))
  assert.ok(WA.getVisibleWikiCategories(davari).includes('call_script'))
  assert.ok(!WA.getVisibleWikiCategories(jahangiri).includes('contract'))
  assert.ok(!WA.getVisibleWikiCategories(jahangiri).includes('call_script'))
  assert.ok(WA.getVisibleWikiCategories(jahangiri).includes('site_docs'))
  assert.deepEqual(WA.getAllowedWikiVisibilities(beik, 'contract'), ['beik_only'])
  assert.ok(!WA.getAllowedWikiVisibilities(davari, 'faq').includes('beik_only'))
  assert.ok(!WA.getAllowedWikiVisibilities(davari, 'faq').includes('site_social_team'))
  assert.ok(!WA.getAllowedWikiVisibilities(jahangiri, 'faq').includes('beik_only'))
  assert.ok(!WA.getAllowedWikiVisibilities(jahangiri, 'faq').includes('sales_team'))

  // Create validation
  assert.equal(WA.canCreateWikiNote(davari, 'site_docs', 'site_social_team'), false)
  assert.equal(WA.canCreateWikiNote(jahangiri, 'call_script', 'sales_team'), false)
  assert.equal(WA.canCreateWikiNote(davari, 'faq', 'all'), true)

  // Ownership & pin governance
  const ownDavari = { category: 'faq' as const, visibility: 'all' as const, createdBy: 'davari' as const, isPinned: false }
  const pinnedDavari = { ...ownDavari, isPinned: true }
  const beikNote = { ...ownDavari, createdBy: 'beik' as const }
  assert.equal(WA.canEditWikiNote(davari, ownDavari), true)
  assert.equal(WA.canDeleteWikiNote(davari, ownDavari), true)
  assert.equal(WA.canRestoreWikiNote(davari, ownDavari), true)
  assert.equal(WA.canEditWikiNote(davari, pinnedDavari), false, 'non-admin cannot edit pinned note')
  assert.equal(WA.canEditWikiNote(davari, beikNote), false, 'non-admin cannot edit others note')
  assert.equal(WA.canPinWikiNote(davari), false)
  assert.equal(WA.canPinWikiNote(jahangiri), false)
  assert.equal(WA.canPinWikiNote(beik), true)

  // Role-safe notice: zero هاست or دامنه for davari
  const davariNotice = WA.wikiSecurityNoticeFor(davari)
  assert.ok(!davariNotice.includes('هاست') && !davariNotice.includes('دامنه'))
  const davariWarn = WA.wikiCredentialWarningFor(davari)
  assert.ok(!davariWarn.includes('هاست') && !davariWarn.includes('دامنه'))
  assert.ok(WA.wikiSecurityNoticeFor(jahangiri).includes('هاست'))
})

// 9. Smart credential detector + safe http(s) URL filter + Wiki backup checks
check('wiki guard: credential warning avoids قرمز/بدون رمز/compass; isSafeHttpUrl blocks dangerous schemes', () => {
  assert.equal(PG.containsCredentialWarning('رمز عبور: 1234'), true)
  assert.equal(PG.containsCredentialWarning('پسورد پیج'), true)
  assert.equal(PG.containsCredentialWarning('password: abc'), true)
  assert.equal(PG.containsCredentialWarning('api_key=xyz'), true)
  assert.equal(PG.containsCredentialWarning('فیلامنت PLA قرمز و مشکی'), false)
  assert.equal(PG.containsCredentialWarning('پایگاه دانش بدون رمز'), false)
  assert.equal(PG.containsCredentialWarning('compass'), false)
  assert.equal(PG.containsCredentialWarning('bypass'), false)

  assert.equal(urlUtil.isSafeHttpUrl('https://example.com/path'), true)
  assert.equal(urlUtil.isSafeHttpUrl('http://example.com'), true)
  assert.equal(urlUtil.isSafeHttpUrl('javascript:alert(1)'), false)
  assert.equal(urlUtil.isSafeHttpUrl('data:text/html,hi'), false)
  assert.equal(urlUtil.isSafeHttpUrl('vbscript:msgbox(1)'), false)

  // Backup rejects invalid visibility or javascript: link, accepts pre-Batch-5C legacy wiki notes
  const badVis = clone(seed)
  badVis.wiki[0].visibility = 'secret_invalid' as any
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badVis, now))).ok, false)

  const badLink = clone(seed)
  badLink.wiki[0].links = [{ id: 'x', label: 'bad', url: 'javascript:alert(1)' }]
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(badLink, now))).ok, false)

  const legacy = clone(seed)
  for (const w of legacy.wiki) delete w.visibility
  assert.equal(backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(legacy, now))).ok, true)
})

// 10. Zero سرتیم, مدیر پروژه, or active چک‌لیست فاز صفر tab string in src/ and dist/
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

check('hygiene: zero سرتیم, مدیر پروژه, or active چک‌لیست فاز صفر tab in src/ and dist/', () => {
  for (const file of walk(root).filter((p) => /\.(ts|tsx|css)$/.test(p))) {
    const text = readFileSync(file, 'utf8')
    assert.ok(!text.includes('سرتیم'), `سرتیم found in ${file}`)
    assert.ok(!text.includes('مدیر پروژه'), `مدیر پروژه found in ${file}`)
    assert.ok(!text.includes('چک‌لیست فاز صفر'), `چک‌لیست فاز صفر found in ${file}`)
  }
  if (existsSync(dist)) {
    for (const file of walk(dist).filter((p) => /\.(js|css|html)$/.test(p))) {
      const text = readFileSync(file, 'utf8')
      assert.ok(!text.includes('سرتیم'), `سرتیم found in dist ${file}`)
      assert.ok(!text.includes('مدیر پروژه'), `مدیر پروژه found in dist ${file}`)
      assert.ok(!text.includes('چک‌لیست فاز صفر'), `چک‌لیست فاز صفر found in dist ${file}`)
    }
  }
})

for (const line of results) console.log(line)
console.log(`${results.length} checks passed`)
