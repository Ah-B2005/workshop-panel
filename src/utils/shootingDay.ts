import type { ChecklistItem, ContentItem, ReelsContent, ShootingDay } from '../types'
import { isActive } from './entities'

/** Equipment and coordination every shooting day starts with, all unticked. */
export const STANDARD_SHOOTING_CHECKLIST = [
  'هماهنگی ساعت حضور با کارگاه',
  'شارژ باتری و خالی کردن حافظه دوربین',
  'نور، سه‌پایه و میکروفون یقه‌ای',
] as const

export function buildStandardChecklist(idPrefix: string): ChecklistItem[] {
  return STANDARD_SHOOTING_CHECKLIST.map((title, index) => ({
    id: `${idPrefix}-${index + 1}`,
    title,
    isDone: false,
  }))
}

/**
 * The next live shooting day still to be held, earliest first. This is the one being prepared. A day without
 * a date yet (e.g. after a clean start) comes after every dated one.
 */
export function getNextShootingDay(days: readonly ShootingDay[]): ShootingDay | null {
  return (
    days
      .filter((day) => isActive(day) && !day.isCompleted)
      .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))[0] ?? null
  )
}

/**
 * Live Reels scripts waiting in `آماده آفیش`: soonest shoot day first (set by the production gate), then the
 * soonest publish date; undated last.
 */
export function getReadyToShoot(content: readonly ContentItem[]): ReelsContent[] {
  return content
    .filter(
      (item): item is ReelsContent =>
        isActive(item) && item.track === 'reels' && item.stage === 'ready_to_shoot',
    )
    .sort(
      (a, b) =>
        (a.shootDate ?? '9999').localeCompare(b.shootDate ?? '9999') ||
        (a.publishDate ?? '9999').localeCompare(b.publishDate ?? '9999'),
    )
}
