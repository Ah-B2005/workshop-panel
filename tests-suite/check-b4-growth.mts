import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// A minimal localStorage, so the real repository (db.ts) runs in Node.
const store = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() {
      return store.size
    },
  },
})

const root = 'D:/Amir/3dprint-panel/src/'
const src = 'file:///D:/Amir/3dprint-panel/src/'
const G = await import(`${src}utils/channelGrowth.ts`)
const J = await import(`${src}utils/jalali.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const team = await import(`${src}constants/team.ts`)
const labels = await import(`${src}constants/labels.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const { buildSeedGrowthSettings } = await import(`${src}services/seedGrowth.ts`)
const { getTargetWednesday } = await import(`${src}utils/meetingSession.ts`)
const { db } = await import(`${src}services/db.ts`)

const results: string[] = []
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn()
  results.push(`ok  ${name}`)
}

const today = J.todayISO()
const now = new Date()
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const day = (offset: number) => J.addDaysISO(today, offset)
const clone = <T,>(value: T): T => structuredClone(value)
const beik = team.findUser('beik')!
const davari = team.findUser('davari')!
const jahangiri = team.findUser('jahangiri')!
const seed = createSeedDatabase(schema.DB_VERSION)

/** The Wednesday on or before `iso`. */
const wednesdayOnOrBefore = (iso: string) => J.addDaysISO(iso, -((J.persianWeekdayIndex(iso) - J.WEDNESDAY_INDEX + 7) % 7))
const counts = (instagram: number | null, telegram: number | null, bale: number | null) => ({ instagram, telegram, bale })
let seq = 0
const snap = (date: string, c: ReturnType<typeof counts>, sessionKey?: string, note = '') => {
  seq += 1
  return {
    id: `s-${seq}`,
    date,
    ...(sessionKey ? { sessionKey } : {}),
    counts: c,
    note,
    recordedBy: 'jahangiri',
    recordedAt: hoursAgo(1000 - seq),
  }
}
const baselineOf = (date: string, c: ReturnType<typeof counts>) => ({
  date,
  counts: c,
  setBy: 'beik',
  setAt: hoursAgo(2000),
})

// ---------------------------------------------------------------------------
// 1. Counts: Persian digits, non-negative integers, never NaN
// ---------------------------------------------------------------------------

await check('growth: counts parse Persian, Arabic and Latin digits with separators; blank is null', () => {
  assert.deepEqual(G.parseChannelCount('۱۲٬۳۴۵'), { ok: true, value: 12345 })
  assert.deepEqual(G.parseChannelCount('١٢٣'), { ok: true, value: 123 })
  assert.deepEqual(G.parseChannelCount(' 4,800 '), { ok: true, value: 4800 })
  assert.deepEqual(G.parseChannelCount('۰'), { ok: true, value: 0 })
  assert.deepEqual(G.parseChannelCount(''), { ok: true, value: null })
  assert.deepEqual(G.parseChannelCount('  \u200c '), { ok: true, value: null })
  for (const bad of ['-5', '۱٫۵', '1.5', 'abc', '12x', 'NaN', 'Infinity', '1e3']) {
    const parsed = G.parseChannelCount(bad)
    assert.equal(parsed.ok, false, bad)
  }
  assert.equal(G.parseChannelCount('2000000000').ok, false, 'above the bound')
  const { counts: parsed, errors } = G.parseCountInputs({ instagram: '۵٬۰۰۰', telegram: '', bale: '-1' })
  assert.deepEqual(parsed, counts(5000, null, null))
  assert.deepEqual(Object.keys(errors), ['bale'])
  assert.equal(errors.bale, G.CHANNEL_COUNT_ERROR)
  assert.equal(G.countInputValue(12345), '۱۲٬۳۴۵')
  assert.equal(G.formatChannelCount(null), '—')
  assert.ok(G.sameCountInputs({ instagram: '1200', telegram: '', bale: '۷' }, { instagram: '۱٬۲۰۰', telegram: ' ', bale: '7' }))
  assert.ok(!G.sameCountInputs({ instagram: '1200', telegram: '', bale: '' }, { instagram: '1201', telegram: '', bale: '' }))
})

await check('growth: an empty or zero baseline gives `—`, never +2000 from nothing, never NaN or Infinity', () => {
  const wed = wednesdayOnOrBefore(day(-1))
  const zero = baselineOf(J.addDaysISO(wed, -7), counts(0, null, 0))
  const rows = G.buildGrowthTimeline(zero, [snap(wed, counts(2000, 500, null), wed)])
  assert.deepEqual(rows[0].deltas, { instagram: null, telegram: null, bale: null })
  assert.equal(rows[0].reference.kind, 'baseline')
  for (const platform of G.GROWTH_PLATFORMS) assert.equal(G.formatChannelDelta(rows[0].deltas[platform]), '—')
  // No baseline at all: no reference, every delta `—`.
  const lone = G.buildGrowthTimeline(null, [snap(wed, counts(10, 10, 10), wed)])
  assert.equal(lone[0].reference, null)
  assert.deepEqual(lone[0].deltas, { instagram: null, telegram: null, bale: null })
  assert.equal(G.channelDelta(NaN, 5), null)
  assert.equal(G.channelDelta(5, Infinity), null)
  assert.equal(G.formatChannelDelta(NaN), '—')
  assert.equal(G.deltaTone(null), 'none')
  // Wrapped in a left-to-right isolate (formatSignedNumber), so the sign never flips in RTL text.
  assert.equal(G.formatChannelDelta(120).replace(/[\u2066-\u2069]/g, ''), '+۱۲۰')
  assert.equal(G.deltaTone(-3), 'down')
  assert.equal(G.deltaTone(0), 'flat')
})

// ---------------------------------------------------------------------------
// 2. The timeline: interleaved Wednesday and off-cycle readings, cross-month deltas
// ---------------------------------------------------------------------------

await check('growth: an off-cycle reading between two Wednesdays re-measures the next one (chronological)', () => {
  const w2 = wednesdayOnOrBefore(day(-1))
  const w1 = J.addDaysISO(w2, -7)
  const off = J.addDaysISO(w1, 3) // Saturday between them
  const base = baselineOf(J.addDaysISO(w1, -7), counts(1000, 400, 200))
  // Stored out of order on purpose.
  const list = [snap(w2, counts(1300, 420, 215), w2), snap(w1, counts(1100, 410, 205), w1), snap(off, counts(1250, 405, null))]
  const rows = G.buildGrowthTimeline(base, list)
  assert.deepEqual(rows.map((row: any) => row.snapshot.date), [w1, off, w2])
  assert.deepEqual(rows[0].deltas, { instagram: 100, telegram: 10, bale: 5 })
  assert.equal(rows[0].reference.kind, 'baseline')
  assert.deepEqual(rows[1].deltas, { instagram: 150, telegram: -5, bale: null })
  assert.equal(rows[1].reference.date, w1)
  // Measured against the off-cycle reading, the one immediately before it; Bale missing there gives `—`.
  assert.deepEqual(rows[2].deltas, { instagram: 50, telegram: 15, bale: null })
  assert.equal(rows[2].reference.date, off)
  // Without the off-cycle reading, w2 is measured against w1 again.
  const without = G.buildGrowthTimeline(base, list.filter((entry) => entry.date !== off))
  assert.deepEqual(without[1].deltas, { instagram: 200, telegram: 10, bale: 10 })
  // A baseline set later than a reading becomes the newer starting point for what follows.
  const late = G.buildGrowthTimeline(baselineOf(J.addDaysISO(w1, 1), counts(1150, 400, 200)), list)
  assert.equal(late[1].reference.kind, 'baseline')
  assert.equal(late[1].deltas.instagram, 100)
  // The same day: the baseline wins (it is the newer starting point).
  assert.equal(G.referenceFor(w1, baselineOf(w1, counts(1, 1, 1)), null).kind, 'baseline')
})

await check('growth: filtered to a month, its first row keeps the delta against the previous month', () => {
  const thisMonth = J.jalaliMonthKeyOf(today)!
  const monthStart = J.startOfJalaliMonthISO(today)
  // The last Wednesday of the previous month and the first one of this month.
  const lastPrev = wednesdayOnOrBefore(J.addDaysISO(monthStart, -1))
  const firstThis = J.addDaysISO(lastPrev, 7)
  const base = baselineOf(J.addDaysISO(lastPrev, -14), counts(900, 300, 100))
  const list = [snap(J.addDaysISO(lastPrev, -7), counts(950, 310, 110), J.addDaysISO(lastPrev, -7)), snap(lastPrev, counts(1000, 320, 120), lastPrev), snap(firstThis, counts(1040, 318, 120), firstThis)]
  const timeline = G.buildGrowthTimeline(base, list)
  const inMonth = G.filterGrowthRows(timeline, G.monthGrowthRange(thisMonth))
  assert.equal(inMonth.length, 1)
  assert.equal(inMonth[0].snapshot.date, firstThis)
  assert.equal(inMonth[0].reference.date, lastPrev, 'measured against the previous month, never reset')
  assert.deepEqual(inMonth[0].deltas, { instagram: 40, telegram: -2, bale: 0 })
  assert.notDeepEqual(inMonth[0].deltas, { instagram: 0, telegram: 0, bale: 0 })
  // The month's net: its last count minus the point just before the month.
  const summary = G.summarizeGrowthRange(inMonth)
  assert.equal(summary.instagram.latest, 1040)
  assert.equal(summary.instagram.net, 40)
  assert.equal(summary.telegram.net, -2)
  // The previous month's range keeps its own rows and deltas.
  const prevRows = G.filterGrowthRows(timeline, G.monthGrowthRange(J.jalaliMonthKeyOf(lastPrev)!))
  assert.ok(prevRows.every((row: any) => row.snapshot.date < monthStart))
  assert.ok(prevRows.some((row: any) => row.snapshot.date === lastPrev))
  // Empty range: nothing, and a summary of `—`.
  const empty = G.summarizeGrowthRange([])
  assert.deepEqual(empty.bale, { latest: null, latestDate: null, net: null })
})

await check('growth: presets and custom ranges (3 and 6 Jalali months, all, from ≤ to)', () => {
  const current = J.jalaliMonthOf(today)!
  const r3 = G.resolveGrowthPreset('last3', today)
  assert.equal(r3.from, J.jalaliMonthStartISO(J.addJalaliMonths(current, -2)))
  assert.equal(r3.to, null)
  const r6 = G.resolveGrowthPreset('last6', today)
  assert.equal(r6.from, J.jalaliMonthStartISO(J.addJalaliMonths(current, -5)))
  assert.deepEqual(G.resolveGrowthPreset('all', today), { from: null, to: null })
  assert.ok(G.isValidGrowthRange({ from: day(-10), to: day(-1) }))
  assert.ok(G.isValidGrowthRange({ from: day(-1), to: day(-1) }))
  assert.ok(!G.isValidGrowthRange({ from: day(-1), to: day(-10) }))
  assert.ok(!G.isValidGrowthRange({ from: '2025-02-30', to: null }))
  assert.ok(G.isInGrowthRange(day(-3), { from: day(-3), to: day(-3) }))
  assert.equal(G.growthRangeLabel({ from: null, to: null }), labels.GROWTH_RANGE_LABELS.all)
  assert.ok(/^از .+ تا .+$/.test(G.growthRangeLabel({ from: day(-10), to: day(-1) })))
  assert.ok(!/[0-9]/.test(G.growthRangeLabel({ from: day(-10), to: day(-1) })), 'Persian digits')
  const range = G.monthGrowthRange(J.jalaliMonthKeyOf(today)!)
  assert.equal(range.from, J.startOfJalaliMonthISO(today))
  assert.equal(range.to, J.endOfJalaliMonthISO(today))
})

// ---------------------------------------------------------------------------
// 3. Writes: canonical sessionKey upsert, same-day collisions, undo
// ---------------------------------------------------------------------------

await check('growth: a session reading is upserted by its canonical Wednesday key, dated on the meeting day', () => {
  const session = getTargetWednesday(today)
  assert.equal(J.persianWeekdayIndex(session), J.WEDNESDAY_INDEX)
  assert.ok(G.isSessionKey(session))
  assert.ok(!G.isSessionKey(J.addDaysISO(session, 1)))
  const first = G.upsertGrowthSnapshot([], { date: today, sessionKey: session, counts: counts(10, 20, 30), note: ' اول ' }, { id: 'n1', actor: 'jahangiri', now: hoursAgo(2) })
  assert.equal(first.before, null)
  assert.equal(first.isCollision, false)
  assert.equal(first.saved.date, session, 'dated on the session day even when logged early')
  assert.equal(first.saved.sessionKey, session)
  assert.equal(first.saved.note, 'اول')
  const second = G.upsertGrowthSnapshot(first.snapshots, { date: today, sessionKey: session, counts: counts(11, 21, null), note: 'دوم' }, { id: 'n2', actor: 'beik', now: hoursAgo(1) })
  assert.equal(second.snapshots.length, 1, 'one reading per session')
  assert.equal(second.saved.id, 'n1', 'same entry, same id')
  assert.equal(second.isCollision, false)
  assert.deepEqual(second.saved.counts, counts(11, 21, null))
  assert.equal(second.saved.recordedBy, 'beik')
  assert.deepEqual(second.before, first.saved)
  assert.ok(G.hasValidGrowthSettings({ channelGrowthSnapshots: second.snapshots }))
  assert.equal(G.findSessionSnapshot(second.snapshots, session).id, 'n1')
  const plan = G.planGrowthUpsert(second.snapshots, { date: session, sessionKey: session })
  assert.equal(plan.kind, 'update')
  assert.equal(plan.isCollision, false)
})

await check('growth: a same-day collision updates the existing reading and is flagged for the warning', () => {
  const wed = wednesdayOnOrBefore(day(-1))
  const sat = J.addDaysISO(wed, -4)
  const list = [snap(wed, counts(100, 50, 20), wed), snap(sat, counts(90, 45, 18))]
  // An off-cycle reading on a Wednesday that already has the session's reading: merged, session kept.
  assert.deepEqual(G.planGrowthUpsert(list, { date: wed }).isCollision, true)
  const merged = G.upsertGrowthSnapshot(list, { date: wed, counts: counts(101, 51, 21), note: '' }, { id: 'x', actor: 'beik', now: hoursAgo(1) })
  assert.equal(merged.isCollision, true)
  assert.equal(merged.snapshots.length, 2)
  assert.equal(merged.saved.id, list[0].id)
  assert.equal(merged.saved.sessionKey, wed, 'the session link survives')
  // A session saved onto an off-cycle reading of its own day: that reading becomes the session's.
  const offOnWed = [snap(wed, counts(70, 30, 10))]
  const promoted = G.upsertGrowthSnapshot(offOnWed, { date: wed, sessionKey: wed, counts: counts(72, 31, 11), note: '' }, { id: 'y', actor: 'jahangiri', now: hoursAgo(1) })
  assert.equal(promoted.isCollision, true)
  assert.equal(promoted.saved.id, offOnWed[0].id)
  assert.equal(promoted.saved.sessionKey, wed)
  assert.equal(promoted.snapshots.length, 1)
  // A new day: created, list kept sorted, nothing else touched.
  const created = G.upsertGrowthSnapshot(list, { date: J.addDaysISO(sat, -2), counts: counts(80, null, null), note: '' }, { id: 'z', actor: 'jahangiri', now: hoursAgo(1) })
  assert.equal(created.snapshots.length, 3)
  assert.deepEqual(created.snapshots.map((entry: any) => entry.date), [...created.snapshots.map((entry: any) => entry.date)].sort())
  assert.ok(created.snapshots.includes(list[0]) && created.snapshots.includes(list[1]), 'others kept as they are')
  assert.ok(G.hasValidGrowthSettings({ channelGrowthSnapshots: created.snapshots }))
})

await check('growth: undo restores only its own entry and never overwrites a reading saved since', () => {
  const wed = wednesdayOnOrBefore(day(-1))
  const list = [snap(wed, counts(100, 50, 20), wed)]
  const saved = G.upsertGrowthSnapshot(list, { date: wed, sessionKey: wed, counts: counts(200, 60, 25), note: 'x' }, { id: 'u', actor: 'beik', now: hoursAgo(1) })
  // Meanwhile another reading on another day.
  const other = snap(J.addDaysISO(wed, -3), counts(1, 1, 1))
  const restored = G.restoreGrowthSnapshot([...saved.snapshots, other], saved.saved.id, saved.before)
  assert.deepEqual(restored.find((entry: any) => entry.id === list[0].id), list[0])
  assert.ok(restored.some((entry: any) => entry.id === other.id), 'the other reading stays')
  // Undo of a new reading removes it.
  const fresh = G.upsertGrowthSnapshot([], { date: day(-2), counts: counts(5, 5, 5), note: '' }, { id: 'f', actor: 'jahangiri', now: hoursAgo(1) })
  assert.deepEqual(G.restoreGrowthSnapshot(fresh.snapshots, 'f', null), [])
  // Delete and its undo; the undo is refused when the day was taken again meanwhile.
  const removed = G.removeGrowthSnapshot(list, list[0].id)
  assert.equal(removed.snapshots.length, 0)
  assert.deepEqual(removed.removed, list[0])
  assert.deepEqual(G.restoreGrowthSnapshot(removed.snapshots, list[0].id, removed.removed), list)
  const retaken = [snap(wed, counts(1, 1, 1))]
  assert.equal(G.restoreGrowthSnapshot(retaken, list[0].id, removed.removed), null)
  assert.deepEqual(G.removeGrowthSnapshot(list, 'missing').removed, null)
})

await check('growth: the baseline is built clean, with a note only when written', () => {
  const plain = G.buildGrowthBaseline({ date: day(-30), counts: counts(1, 2, 3), note: '  ' }, { actor: 'beik', now: hoursAgo(1) })
  assert.ok(!('note' in plain))
  assert.ok(G.isValidGrowthBaseline(plain))
  const noted = G.buildGrowthBaseline({ date: day(-30), counts: counts(1, null, 3), note: ' شروع ' }, { actor: 'beik', now: hoursAgo(1) })
  assert.equal(noted.note, 'شروع')
  assert.ok(G.isValidGrowthBaseline(noted))
})

await check('growth: live preview measures a typed reading against the reading just before its day', () => {
  const session = getTargetWednesday(today)
  const prevWed = J.addDaysISO(session, -7)
  const off = J.addDaysISO(prevWed, 2)
  const list = [snap(prevWed, counts(100, 100, 100), prevWed), snap(off, counts(110, 100, null))]
  const preview = G.previewGrowthDeltas(null, list, session, counts(120, 95, 104))
  assert.equal(preview.reference.date, off)
  assert.deepEqual(preview.deltas, { instagram: 10, telegram: -5, bale: null })
  // Retyping the reading of the day itself is measured against the reading before, never against itself.
  const self = G.previewGrowthDeltas(null, list, off, counts(115, 100, 100))
  assert.equal(self.reference.date, prevWed)
  assert.equal(G.growthReferenceText(null).includes('مبنا'), true)
  assert.ok(G.growthReferenceText(preview.reference).startsWith('تغییرها نسبت به آمار'))
})

// ---------------------------------------------------------------------------
// 4. Permissions: three roles, named never by role
// ---------------------------------------------------------------------------

await check('growth permissions: log = بیک‌محمدلو & جهانگیری, baseline and delete = بیک‌محمدلو, داوری reads', () => {
  assert.equal(perms.canLogChannelGrowth(beik), true)
  assert.equal(perms.canLogChannelGrowth(jahangiri), true)
  assert.equal(perms.canLogChannelGrowth(davari), false)
  assert.equal(perms.canLogChannelGrowth(null), false)
  assert.equal(perms.canSetGrowthBaseline(beik), true)
  assert.equal(perms.canSetGrowthBaseline(jahangiri), false)
  assert.equal(perms.canSetGrowthBaseline(davari), false)
  assert.equal(perms.canDeleteGrowthSnapshot(beik), true)
  assert.equal(perms.canDeleteGrowthSnapshot(jahangiri), false)
  assert.equal(perms.canDeleteGrowthSnapshot(davari), false)
  const texts = [perms.channelGrowthLogText(), perms.growthBaselineText(), perms.growthDeleteText(), perms.channelGrowthReadOnlyText()]
  assert.ok(texts[0].includes('«بیک‌محمدلو»') && texts[0].includes('«جهانگیری»') && !texts[0].includes('داوری'))
  assert.ok(texts[1].includes('«بیک‌محمدلو»') && !texts[1].includes('جهانگیری'))
  assert.ok(texts[3].startsWith('فقط مشاهده — '))
  for (const text of texts) {
    assert.ok(!text.includes('دسترسی ندارید') && !text.includes('مدیر پروژه') && !/[A-Za-z]/.test(text), text)
  }
})

await check('growth permissions: every write and every undo checks the member signed in at that moment', () => {
  const hook = readFileSync(`${root}components/growth/useChannelGrowthActions.ts`, 'utf8')
  const count = (needle: string) => hook.split(needle).length - 1
  assert.ok(count('if (!ensureCanLogGrowth()) return') >= 2, 'save and its undo')
  assert.ok(count('if (!ensureCanDeleteGrowthSnapshot()) return') >= 2, 'delete and its undo')
  assert.ok(count('if (!ensureCanSetGrowthBaseline()) return') >= 2, 'baseline and its undo')
  assert.ok(count('updateSettings((current)') >= 4, 'always built from the stored settings')
  const usePerms = readFileSync(`${root}hooks/usePermissions.ts`, 'utf8')
  for (const name of ['ensureCanLogGrowth', 'ensureCanSetGrowthBaseline', 'ensureCanDeleteGrowthSnapshot']) {
    const at = usePerms.indexOf(`${name}: (): boolean =>`)
    assert.ok(at > 0, `${name} defined`)
    assert.ok(usePerms.slice(at, at + 200).includes('(getSignedInUser())'), `${name} reads the signed-in member`)
  }
  // The UI hides what it may not use, and closes a dialog on a switch of member.
  const trend = readFileSync(`${root}components/growth/ChannelGrowthTrend.tsx`, 'utf8')
  assert.ok(trend.includes("{canLogGrowth && (") && trend.includes("{canSetGrowthBaseline && (") && trend.includes('{canDeleteGrowthSnapshot && ('))
  assert.ok(trend.includes("dialog === 'offCycle' && canLogGrowth") && trend.includes("dialog === 'baseline' && canSetGrowthBaseline"))
  const card = readFileSync(`${root}components/wednesdays/ChannelGrowthCard.tsx`, 'utf8')
  assert.ok(card.includes('isCurrent && canLogGrowth ?'))
})

// ---------------------------------------------------------------------------
// 5. Backups: strict acceptance and refusal
// ---------------------------------------------------------------------------

await check('growth backup: the seed, an empty and a legacy v6 settings object pass', () => {
  assert.ok(G.hasValidGrowthSettings(seed.settings))
  assert.ok(G.hasValidGrowthSettings({}))
  assert.ok(G.hasValidGrowthSettings({ monthlyReelsMin: 6, monthlyReelsMax: 10 }))
  assert.ok(G.hasValidGrowthSettings({ channelGrowthSnapshots: [] }))
  const legacy = clone(seed)
  delete legacy.settings.channelGrowthBaseline
  delete legacy.settings.channelGrowthSnapshots
  const parsed = backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(legacy, now)))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.database.settings.channelGrowthSnapshots, undefined)
})

await check('growth backup: a round trip keeps the baseline and every reading exactly', () => {
  const parsed = backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(seed, now)))
  assert.equal(parsed.ok, true, parsed.error)
  assert.deepEqual(parsed.database.settings.channelGrowthBaseline, seed.settings.channelGrowthBaseline)
  assert.deepEqual(parsed.database.settings.channelGrowthSnapshots, seed.settings.channelGrowthSnapshots)
})

await check('growth backup: anything malformed is refused, the whole file', () => {
  const good = seed.settings.channelGrowthSnapshots[0]
  const goodBase = seed.settings.channelGrowthBaseline
  const bad: [string, Record<string, unknown>][] = [
    ['null baseline', { channelGrowthBaseline: null }],
    ['snapshots not a list', { channelGrowthSnapshots: {} }],
    ['negative count', { channelGrowthSnapshots: [{ ...good, counts: { ...good.counts, instagram: -1 } }] }],
    ['fractional count', { channelGrowthSnapshots: [{ ...good, counts: { ...good.counts, telegram: 1.5 } }] }],
    ['string count', { channelGrowthSnapshots: [{ ...good, counts: { ...good.counts, bale: '12' } }] }],
    ['NaN count', { channelGrowthSnapshots: [{ ...good, counts: { ...good.counts, bale: Number.NaN } }] }],
    ['missing platform', { channelGrowthSnapshots: [{ ...good, counts: { instagram: 1, telegram: 2 } }] }],
    ['extra platform', { channelGrowthSnapshots: [{ ...good, counts: { ...good.counts, youtube: 3 } }] }],
    ['unknown key', { channelGrowthSnapshots: [{ ...good, extra: true }] }],
    ['invalid day', { channelGrowthSnapshots: [{ ...good, date: '2025-02-30' }] }],
    ['timestamp as day', { channelGrowthSnapshots: [{ ...good, date: `${good.date}T10:00:00.000Z` }] }],
    ['non-Wednesday session', { channelGrowthSnapshots: [{ ...good, sessionKey: J.addDaysISO(good.sessionKey, 1) }] }],
    ['unknown author', { channelGrowthSnapshots: [{ ...good, recordedBy: 'stranger' }] }],
    ['note not text', { channelGrowthSnapshots: [{ ...good, note: 5 }] }],
    ['blank id', { channelGrowthSnapshots: [{ ...good, id: ' ' }] }],
    ['bad recordedAt', { channelGrowthSnapshots: [{ ...good, recordedAt: 'دیروز' }] }],
    ['duplicate id', { channelGrowthSnapshots: [good, { ...good, date: J.addDaysISO(good.date, 1), sessionKey: undefined }] }],
    ['duplicate day', { channelGrowthSnapshots: [good, { ...good, id: 'other', sessionKey: undefined }] }],
    ['duplicate session', { channelGrowthSnapshots: [good, { ...good, id: 'other', date: J.addDaysISO(good.date, 1) }] }],
    ['baseline author', { channelGrowthBaseline: { ...goodBase, setBy: 'pm' } }],
    ['baseline unknown key', { channelGrowthBaseline: { ...goodBase, sessionKey: goodBase.date } }],
    ['baseline counts', { channelGrowthBaseline: { ...goodBase, counts: null } }],
  ]
  for (const [name, patch] of bad) {
    const settings = JSON.parse(JSON.stringify({ ...seed.settings, ...patch }))
    // JSON drops `undefined` and turns NaN into null: rebuild those two by hand.
    if (name === 'NaN count') settings.channelGrowthSnapshots[0].counts.bale = Number.NaN
    assert.equal(G.hasValidGrowthSettings(settings), false, name)
    // A JSON file cannot hold NaN (it is written as null, "not recorded"): that case is the validator's alone.
    if (name === 'NaN count') continue
    const database = { ...clone(seed), settings }
    const parsed = backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(database, now)))
    assert.equal(parsed.ok, false, `${name}: the restore is refused`)
  }
  assert.equal(G.hasValidGrowthSettings(null), false)
})

// ---------------------------------------------------------------------------
// 6. The seed: relative dates only
// ---------------------------------------------------------------------------

await check('growth seed: baseline ~3 months back, 12 past Wednesdays across Jalali months, one off-cycle, none this week', () => {
  const settings = buildSeedGrowthSettings({ today, day, hoursAgo })
  const session = getTargetWednesday(today)
  const snapshots = settings.channelGrowthSnapshots!
  const sessions = snapshots.filter((entry: any) => entry.sessionKey)
  const offCycle = snapshots.filter((entry: any) => !entry.sessionKey)
  assert.equal(sessions.length, 12)
  assert.equal(offCycle.length, 1)
  for (const entry of sessions) {
    assert.equal(entry.date, entry.sessionKey)
    assert.equal(J.persianWeekdayIndex(entry.date), J.WEDNESDAY_INDEX)
    assert.ok(entry.date < today, 'every session reading is in the past')
  }
  assert.equal(G.findSessionSnapshot(snapshots, session), null, "this week's session is still to be logged")
  assert.equal(sessions.at(-1).date, J.addDaysISO(session, -7))
  const [off] = offCycle
  assert.ok(sessions.some((entry: any) => entry.date < off.date) && sessions.some((entry: any) => entry.date > off.date))
  assert.notEqual(J.persianWeekdayIndex(off.date), J.WEDNESDAY_INDEX)
  const months = new Set(snapshots.map((entry: any) => J.jalaliMonthKeyOf(entry.date)))
  assert.ok(months.size >= 3, `crosses at least two Jalali month boundaries (${months.size} months)`)
  const baseline = settings.channelGrowthBaseline!
  const back = J.diffDaysISO(baseline.date, today)
  assert.ok(back >= 85 && back <= 97, `baseline ${back} days back`)
  assert.ok(baseline.date < snapshots[0].date)
  assert.ok(G.hasValidGrowthSettings(settings))
  for (const entry of [...snapshots, baseline]) {
    const stamp = 'recordedAt' in entry ? entry.recordedAt : entry.setAt
    assert.ok(Date.parse(stamp) <= now.getTime(), 'stamped in the past')
  }
  // Live-looking: growth with one dip (red) and one missing count (`—`).
  const rows = G.buildGrowthTimeline(baseline, snapshots)
  const deltas = rows.flatMap((row: any) => G.GROWTH_PLATFORMS.map((platform: string) => row.deltas[platform]))
  assert.ok(deltas.some((delta: number | null) => delta !== null && delta > 0))
  assert.ok(deltas.some((delta: number | null) => delta !== null && delta < 0))
  assert.ok(deltas.some((delta: number | null) => delta === null))
  assert.ok(deltas.every((delta: number | null) => delta === null || Number.isFinite(delta)))
  // The seed source never hard-codes a date.
  const source = readFileSync(`${root}services/seedGrowth.ts`, 'utf8')
  assert.ok(!/\d{4}-\d{2}-\d{2}/.test(source), 'no hard-coded day')
  assert.ok(!source.includes('toISOString().slice(0, 10)'))
})

// ---------------------------------------------------------------------------
// 7. updateSettings: functional form, re-reads storage, plain patch still works
// ---------------------------------------------------------------------------

await check('settings: updateSettings takes a patch or a function of the stored settings', async () => {
  store.clear()
  const loaded = await db.load()
  assert.ok(G.hasValidGrowthSettings(loaded.settings))
  // Another tab writes straight to storage: the function sees it.
  const key = [...store.keys()].find((name) => !name.toLowerCase().includes('backup'))!
  const stored = JSON.parse(store.get(key)!)
  const extra = snap(day(-2), counts(1, 2, 3))
  stored.settings.channelGrowthSnapshots = [...stored.settings.channelGrowthSnapshots, extra]
  store.set(key, JSON.stringify(stored))
  const seen: unknown[] = []
  const next = await db.updateSettings((current: any) => {
    seen.push(current.channelGrowthSnapshots.length)
    return { channelGrowthSnapshots: current.channelGrowthSnapshots.filter((entry: any) => entry.id !== extra.id) }
  })
  assert.deepEqual(seen, [stored.settings.channelGrowthSnapshots.length])
  assert.equal(next.channelGrowthSnapshots.length, stored.settings.channelGrowthSnapshots.length - 1)
  // `null`: no write at all.
  const before = store.get(key)
  const same = await db.updateSettings(() => null)
  assert.equal(store.get(key), before)
  assert.equal(same.channelGrowthSnapshots.length, next.channelGrowthSnapshots.length)
  // A plain patch still works (ContractRateModal), and `undefined` removes a key.
  await db.updateSettings({ monthlyReelsMin: 7 })
  assert.equal(JSON.parse(store.get(key)!).settings.monthlyReelsMin, 7)
  await db.updateSettings({ channelGrowthBaseline: undefined })
  assert.ok(!('channelGrowthBaseline' in JSON.parse(store.get(key)!).settings))
  store.clear()
})

// ---------------------------------------------------------------------------
// 8. Labels and hygiene of the growth UI
// ---------------------------------------------------------------------------

await check('growth UI: exact Persian labels, no English, logical CSS only, no unsafe dates', () => {
  assert.equal(labels.CHANNEL_GROWTH_TITLE, 'ثبت و بررسی آمار هفتگی کانال‌ها')
  assert.deepEqual(labels.CHANNEL_COUNT_LABELS, {
    instagram: 'تعداد دنبال‌کنندگان اینستاگرام',
    telegram: 'اعضای کانال تلگرام',
    bale: 'اعضای کانال بله',
  })
  assert.equal(labels.GROWTH_SESSION_NOTE_LABEL, 'نکته و تحلیل جلسه')
  assert.equal(labels.GROWTH_SESSION_STATUS_LABELS.pending, 'در انتظار ثبت آمار این هفته')
  assert.equal(labels.GROWTH_SESSION_STATUS_LABELS.done, 'آمار این هفته ثبت شد')
  assert.equal(labels.OFF_CYCLE_READING_LABEL, 'ثبت آمار خارج از نوبت')
  assert.equal(labels.SET_GROWTH_BASELINE_LABEL, 'تنظیم مبنا')
  assert.deepEqual(
    [labels.GROWTH_RANGE_LABELS.last3, labels.GROWTH_RANGE_LABELS.last6, labels.GROWTH_RANGE_LABELS.all],
    ['۳ ماه اخیر', '۶ ماه اخیر', 'کل دوره'],
  )
  assert.equal(labels.GROWTH_EXPORT_LABEL, 'خروجی اکسل روند رشد')
  const files = [
    'components/growth/ChannelGrowthTrend.tsx',
    'components/growth/GrowthFields.tsx',
    'components/growth/GrowthReadingModals.tsx',
    'components/growth/useChannelGrowthActions.ts',
    'components/wednesdays/ChannelGrowthCard.tsx',
    'components/content/PublicationScheduleExport.tsx',
    'utils/channelGrowth.ts',
    'services/seedGrowth.ts',
  ]
  for (const file of files) {
    const source = readFileSync(`${root}${file}`, 'utf8')
    for (const className of source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
      const value = className[1] ?? className[2]
      assert.ok(!/(^|\s)-?(ml|mr|pl|pr|left|right)-|text-(left|right)\b|tracking-/.test(value), `${file}: ${value}`)
    }
    assert.ok(!source.includes('toISOString().slice(0, 10)'), file)
    assert.ok(!source.includes('type="date"'), file)
    assert.ok(!/\b(alert|confirm)\(/.test(source), file)
    assert.ok(!source.includes('مدیر پروژه') && !source.includes('دسترسی ندارید'), file)
    // English in JSX text, aria-label, title or placeholder.
    for (const attr of source.matchAll(/(?:aria-label|title|placeholder)=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
      assert.ok(!/[A-Za-z]{2,}/.test((attr[1] ?? attr[2]).replace(/\$\{[^}]*\}/g, '')), `${file}: ${attr[0]}`)
    }
    if (!file.endsWith('.tsx')) continue
    for (const textNode of source.matchAll(/>\s*([^<>{}\n]+?)\s*</g)) {
      assert.ok(!/[A-Za-z]{3,}/.test(textNode[1]) || /=>|\(|\)|;|&&|\|\|/.test(textNode[1]), `${file}: text ${textNode[1]}`)
    }
  }
  // The card is mounted in the Wednesday session, the trend in آنالیز ماهانه.
  assert.ok(readFileSync(`${root}components/wednesdays/WednesdayMeetingTab.tsx`, 'utf8').includes('<ChannelGrowthCard sessionKey={date} isCurrent={isCurrent} />'))
  assert.ok(readFileSync(`${root}components/MonthlyAnalyticsTab.tsx`, 'utf8').includes('<ChannelGrowthTrend />'))
})

for (const line of results) console.log(line)
console.log(`${results.length} checks passed`)
