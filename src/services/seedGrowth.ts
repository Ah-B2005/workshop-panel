import type { AppSettings, ChannelCounts, ChannelGrowthSnapshot, ISODate, ISODateTime, UserId } from '../types'
import { addDaysISO, diffDaysISO, nextWeekdayISO, WEDNESDAY_INDEX } from '../utils/jalali'

/** What the demo data's growth builder needs from the seed: today and relative days. */
export interface SeedGrowthContext {
  today: ISODate
  day: (offset: number) => ISODate
  hoursAgo: (hours: number) => ISODateTime
}

/** How many past Wednesday sessions carry a reading: twelve weeks, so at least two Jalali months are crossed. */
const SEED_WEEKS = 12

/**
 * Week by week, oldest first: Instagram followers, Telegram and Bale members. One dip on Telegram (a red delta),
 * one week where Bale was not counted (`—`), the rest steady growth.
 */
const WEEKLY_COUNTS: readonly ChannelCounts[] = [
  { instagram: 4_860, telegram: 1_175, bale: 628 },
  { instagram: 4_935, telegram: 1_190, bale: 640 },
  { instagram: 5_010, telegram: 1_204, bale: 651 },
  { instagram: 5_120, telegram: 1_221, bale: 663 },
  { instagram: 5_190, telegram: 1_209, bale: 672 },
  { instagram: 5_275, telegram: 1_236, bale: null },
  { instagram: 5_390, telegram: 1_258, bale: 694 },
  { instagram: 5_480, telegram: 1_280, bale: 705 },
  { instagram: 5_610, telegram: 1_301, bale: 719 },
  { instagram: 5_705, telegram: 1_322, bale: 731 },
  { instagram: 5_840, telegram: 1_348, bale: 748 },
  { instagram: 5_965, telegram: 1_371, bale: 762 },
]

const WEEKLY_NOTES: Readonly<Record<number, string>> = {
  2: 'ریلز «تعویض نازل در ۶۰ ثانیه» بیشترین ذخیره را گرفت؛ آموزش‌های کوتاه ادامه پیدا کند.',
  4: 'افت جزئی تلگرام بعد از پست تبلیغاتی؛ پست‌های تبلیغی را با نمونه‌کار همراه کنیم.',
  5: 'آمار بله این هفته ثبت نشد.',
  8: 'استوری‌های پشت صحنه کارگاه تعامل خوبی داشت.',
  11: 'رشد خوب اینستاگرام با همکاری صفحه معماری؛ همکاری مشابه برای ماه بعد پیشنهاد شود.',
}

/**
 * Demo channel growth for `settings`, all relative to today:
 * - the baseline (`تنظیم مبنا`) one week before the first reading, about three months back;
 * - one reading per past Wednesday session for the last twelve weeks (`sessionKey` = the meeting day), crossing at
 *   least two Jalali month boundaries;
 * - one off-cycle reading (`ثبت آمار خارج از نوبت`) on the Saturday between two of those Wednesdays;
 * - none for this week's session (today when today is a Wednesday, otherwise the coming one), so the Wednesday
 *   card opens on `در انتظار ثبت آمار این هفته`.
 */
export function buildSeedGrowthSettings(context: SeedGrowthContext): Partial<AppSettings> {
  const { today, hoursAgo } = context
  const thisSession = nextWeekdayISO(today, WEDNESDAY_INDEX)
  /** Hours from a moment on `day` (local morning) back to now, at least one. */
  const stampOn = (day: ISODate, hour: number): ISODateTime =>
    hoursAgo(Math.max(1, diffDaysISO(day, today) * 24 - hour + 12))

  const sessionDay = (weekIndex: number): ISODate => addDaysISO(thisSession, -7 * (SEED_WEEKS - weekIndex))
  const reporters: readonly UserId[] = ['jahangiri', 'jahangiri', 'beik']

  const snapshots: ChannelGrowthSnapshot[] = WEEKLY_COUNTS.map((counts, index) => {
    const date = sessionDay(index)
    return {
      id: `growth-${index + 1}`,
      date,
      sessionKey: date,
      counts: { ...counts },
      note: WEEKLY_NOTES[index] ?? '',
      recordedBy: reporters[index % reporters.length],
      recordedAt: stampOn(date, 10),
    }
  })

  // Saturday after the seventh session: a reading taken right after a collaboration post, between two Wednesdays.
  const offCycleDay = addDaysISO(sessionDay(6), 3)
  snapshots.push({
    id: 'growth-off-cycle-1',
    date: offCycleDay,
    counts: { instagram: 5_452, telegram: 1_266, bale: 699 },
    note: 'ثبت خارج از نوبت بعد از انتشار پست همکاری با صفحه معماری.',
    recordedBy: 'jahangiri',
    recordedAt: stampOn(offCycleDay, 18),
  })
  snapshots.sort((a, b) => a.date.localeCompare(b.date))

  const baselineDay = sessionDay(-1)
  return {
    channelGrowthBaseline: {
      date: baselineDay,
      counts: { instagram: 4_800, telegram: 1_160, bale: 615 },
      note: 'آمار شروع همکاری؛ همه رشدها از این نقطه سنجیده می‌شود.',
      setBy: 'beik',
      setAt: stampOn(baselineDay, 9),
    },
    channelGrowthSnapshots: snapshots,
  }
}
