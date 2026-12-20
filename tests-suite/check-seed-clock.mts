import assert from 'node:assert/strict'
import { mock } from 'node:test'

// Saturday 01:00 local time: "done 6 hours ago" would land on last Friday without the clamp.
const saturdayEarly = new Date(2026, 11, 19, 1, 0, 0)
mock.timers.enable({ apis: ['Date'], now: saturdayEarly })

const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const { DB_VERSION, isCurrentDatabase } = await import(`${src}services/schema.ts`)
const { todayISO, startOfPersianWeekISO, parseISO, isInSamePersianWeek, toISODate } = await import(`${src}utils/jalali.ts`)

const today = todayISO()
assert.equal(today, '2026-12-19')
const weekStart = startOfPersianWeekISO(today)
assert.equal(weekStart, today, 'Saturday starts the Persian week')
const seed = createSeedDatabase(DB_VERSION)
assert.ok(isCurrentDatabase(seed))

const weekStartMs = parseISO(weekStart)!.getTime()
const doneThisWeek = seed.tasks.filter((task: any) => task.isDone && task.dueDate >= weekStart)
assert.ok(doneThisWeek.length > 0)
for (const task of doneThisWeek) {
  const at = new Date(task.completedAt)
  assert.ok(at.getTime() >= weekStartMs, `${task.id} done at ${task.completedAt}`)
  assert.ok(at.getTime() <= Date.now(), `${task.id} done in the future`)
  assert.ok(isInSamePersianWeek(toISODate(at), today), `${task.id} done outside this week`)
}
mock.timers.reset()
console.log(`ok  seed at Saturday 01:00: ${doneThisWeek.length} done tasks of this week all stamped this week (TZ=${process.env.TZ})`)
