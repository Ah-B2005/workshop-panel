import { TEAM_IDS } from '../../constants/team'
import type {
  ContentItem,
  Database,
  ISODate,
  ISODateTime,
  Lead,
  ShootingDay,
  UserId,
  WebsiteTab,
} from '../../types'
import { isActive } from '../../utils/entities'
import { isOpenSalesLead } from '../../utils/salesWorkflow'
import { addDaysISO, diffDaysISO, isISODate, jalaliMonthKeyOf, parseISO, startOfPersianWeekISO } from '../../utils/jalali'
import { isSiteTicketActionable, isSiteTicketOverdue, liveSiteTickets } from '../../utils/siteSupport'

/**
 * Figures behind the private PM view. Pure and free of UI text: the view words them. Records in the trash never
 * count, nor does a ticket of پشتیبانی سایت waiting on the employer or done.
 */

// ---------------------------------------------------------------------------
// Weighted workload
// ---------------------------------------------------------------------------

export type WorkloadScope = 'all' | 'week_and_overdue'
export type WorkloadArea = 'content' | 'sales' | 'website' | 'general'
export type WorkloadStatus = 'idle' | 'balanced' | 'high' | 'free'

export const WORKLOAD_WEIGHTS = {
  reels: 3,
  lightweight: 1,
  lead: 2,
  website: 2,
  general: 1,
} as const

/** Above this share of the team average a member is overloaded; below the second, they have room. */
export const HIGH_LOAD_RATIO = 1.25
export const FREE_LOAD_RATIO = 0.75

interface WorkItem {
  assigneeId: UserId
  area: WorkloadArea
  weight: number
  dueDate: ISODate | null
}

export interface MemberWorkload {
  userId: UserId
  score: number
  byArea: Record<WorkloadArea, number>
  itemCount: number
  /** Open items due from today to the end of this week (Friday). */
  dueThisWeek: number
  /** Open items whose day has passed. */
  overdue: number
  status: WorkloadStatus
}

export interface WorkloadSummary {
  members: MemberWorkload[]
  total: number
  average: number
}

const validDay = (value: string | null | undefined): ISODate | null =>
  typeof value === 'string' && isISODate(value) ? value : null

function isTeamMember(id: unknown): id is UserId {
  return TEAM_IDS.some((member) => member === id)
}

export const TASK_WEIGHT_RANGE = { min: 1, max: 3 } as const

/** A task's own weight when it is a whole number from 1 to 3, else the general default. */
export function taskWeight(weight: unknown): number {
  return typeof weight === 'number' &&
    Number.isInteger(weight) &&
    weight >= TASK_WEIGHT_RANGE.min &&
    weight <= TASK_WEIGHT_RANGE.max
    ? weight
    : WORKLOAD_WEIGHTS.general
}

/** Every open, assigned piece of work, weighted. */
export function collectWorkItems(data: Database): WorkItem[] {
  const items: WorkItem[] = []
  const push = (assigneeId: unknown, area: WorkloadArea, weight: number, dueDate: string | null | undefined) => {
    if (isTeamMember(assigneeId)) items.push({ assigneeId, area, weight, dueDate: validDay(dueDate) })
  }

  for (const item of data.content) {
    if (!isActive(item) || item.stage === 'published') continue
    push(
      item.assigneeId,
      'content',
      item.track === 'reels' ? WORKLOAD_WEIGHTS.reels : WORKLOAD_WEIGHTS.lightweight,
      item.stageDeadline ?? item.publishDate,
    )
  }

  // A company waiting for the Wednesday review is not anyone's work yet: it joins a queue once approved.
  for (const lead of data.leads) {
    if (!isActive(lead) || !isOpenSalesLead(lead)) continue
    push(lead.assigneeId, 'sales', WORKLOAD_WEIGHTS.lead, lead.followUpDate)
  }

  // پشتیبانی سایت: the team's own stages only (1–2, the executor's). A ticket waiting on the employer or done
  // is no one's work.
  for (const ticket of liveSiteTickets(data)) {
    if (isSiteTicketActionable(ticket)) push(ticket.assigneeId, 'website', WORKLOAD_WEIGHTS.website, ticket.dueDate)
  }

  // A general task carries its own size (`حجم کار`, 1 to 3); a damaged value counts as the light default.
  for (const task of data.tasks) {
    if (!isActive(task) || task.isDone) continue
    push(task.assigneeId, task.area, taskWeight(task.weight), task.dueDate)
  }

  for (const item of data.phaseZero) {
    if (isActive(item) && !item.isDone) push(item.assigneeId, 'general', WORKLOAD_WEIGHTS.general, item.dueDate)
  }

  return items
}

function workloadStatus(score: number, average: number, total: number): WorkloadStatus {
  if (total === 0) return 'idle'
  if (score > average * HIGH_LOAD_RATIO) return 'high'
  if (score < average * FREE_LOAD_RATIO) return 'free'
  return 'balanced'
}

/**
 * The weighted load of each member. `week_and_overdue` keeps only dated items due by the end of this week,
 * so anything already late is always included.
 */
export function buildWorkload(data: Database, scope: WorkloadScope, today: ISODate): WorkloadSummary {
  const weekEnd = addDaysISO(startOfPersianWeekISO(today), 6)
  const all = collectWorkItems(data)
  const inScope =
    scope === 'all' ? all : all.filter((item) => item.dueDate !== null && item.dueDate <= weekEnd)

  const members = TEAM_IDS.map((userId) => {
    const own = inScope.filter((item) => item.assigneeId === userId)
    const byArea: Record<WorkloadArea, number> = { content: 0, sales: 0, website: 0, general: 0 }
    for (const item of own) byArea[item.area] += item.weight
    const dated = all.filter((item) => item.assigneeId === userId && item.dueDate !== null)
    return {
      userId,
      score: own.reduce((sum, item) => sum + item.weight, 0),
      byArea,
      itemCount: own.length,
      dueThisWeek: dated.filter((item) => item.dueDate! >= today && item.dueDate! <= weekEnd).length,
      overdue: dated.filter((item) => item.dueDate! < today).length,
    }
  })
  const total = members.reduce((sum, member) => sum + member.score, 0)
  const average = members.length > 0 ? total / members.length : 0
  return {
    members: members.map((member) => ({ ...member, status: workloadStatus(member.score, average, total) })),
    total,
    average,
  }
}

// ---------------------------------------------------------------------------
// Delay radar (+48h)
// ---------------------------------------------------------------------------

export const STUCK_AFTER_HOURS = 48

export type RadarModule = 'content' | 'sales' | 'website' | 'phase0' | 'task'

export type RadarLink =
  | { kind: 'content'; contentId: string }
  | { kind: 'lead'; leadId: string }
  | { kind: 'website'; tab: WebsiteTab; ticketId: string }
  | { kind: 'phase0' }
  | { kind: 'task' }

export interface RadarItem {
  key: string
  title: string
  module: RadarModule
  assigneeId: UserId | null
  /** Whole days past the deadline; 0 when not overdue. */
  overdueDays: number
  /** Hours without moving on; 0 unless stuck for at least `STUCK_AFTER_HOURS`. */
  stuckHours: number
  link: RadarLink
}

/** Days a dated item is late by, or 0. Invalid dates are never late. */
function daysLate(dueDate: string | null | undefined, today: ISODate): number {
  const day = validDay(dueDate)
  return day !== null && day < today ? diffDaysISO(day, today) : 0
}

/** Whole hours since a valid timestamp, or `null` when there is none. Future moments count as 0. */
function hoursSinceAt(timestamp: ISODateTime | null | undefined, nowMs: number): number | null {
  if (!timestamp) return null
  const date = parseISO(timestamp)
  if (!date || !Number.isFinite(date.getTime()) || !Number.isFinite(nowMs)) return null
  return Math.max(0, Math.floor((nowMs - date.getTime()) / 3_600_000))
}

function stuckHoursOf(timestamp: ISODateTime | null | undefined, nowMs: number): number {
  const hours = hoursSinceAt(timestamp, nowMs)
  return hours !== null && hours >= STUCK_AFTER_HOURS ? hours : 0
}

/** The stage clock: when the item entered its stage, else its own last change, else its creation. */
function stageClock(record: { stageEnteredAt?: string; updatedAt?: string; createdAt?: string }): string | null {
  return record.stageEnteredAt || record.updatedAt || record.createdAt || null
}

/**
 * A reel ready to shoot is on schedule, not stuck, while a shooting day is still ahead (today included): it
 * is filmed then, whichever day it was first planned for. A day without a date does not count.
 */
function hasUpcomingShoot(item: ContentItem, days: readonly ShootingDay[], today: ISODate): boolean {
  if (item.track !== 'reels' || item.stage !== 'ready_to_shoot') return false
  return days.some((day) => {
    const date = validDay(day.date)
    return isActive(day) && !day.isCompleted && date !== null && date >= today
  })
}

function contentRadar(data: Database, today: ISODate, nowMs: number): RadarItem[] {
  return data.content.flatMap((item): RadarItem[] => {
    // Done (published) and backlog (ideas) are not in flight.
    if (!isActive(item) || item.stage === 'published' || item.stage === 'idea') return []
    // Late on either clock: the stage deadline, or the publish date it was promised for.
    const overdueDays = Math.max(daysLate(item.stageDeadline, today), daysLate(item.publishDate, today))
    const stuckHours = hasUpcomingShoot(item, data.shootingDays, today) ? 0 : stuckHoursOf(stageClock(item), nowMs)
    if (overdueDays === 0 && stuckHours === 0) return []
    return [
      {
        key: `content-${item.id}`,
        title: item.title,
        module: 'content',
        assigneeId: item.assigneeId,
        overdueDays,
        stuckHours,
        link: { kind: 'content', contentId: item.id },
      },
    ]
  })
}

function leadTitle(lead: Lead): string {
  return (lead.track === 'b2b' ? lead.companyName : lead.contactName).trim()
}

function leadRadar(data: Database, today: ISODate, nowMs: number): RadarItem[] {
  return data.leads.flatMap((lead): RadarItem[] => {
    // Settled (won, lost) and the Wednesday inbox are not in flight.
    if (!isActive(lead) || !isOpenSalesLead(lead)) {
      return []
    }
    const overdueDays = daysLate(lead.followUpDate, today)
    const followUp = validDay(lead.followUpDate)
    // A follow-up booked for today or later is on schedule, however long the lead has sat in its stage.
    const isScheduled = followUp !== null && followUp >= today
    const stuckHours = isScheduled ? 0 : stuckHoursOf(stageClock(lead), nowMs)
    if (overdueDays === 0 && stuckHours === 0) return []
    return [
      {
        key: `lead-${lead.id}`,
        title: leadTitle(lead),
        module: 'sales',
        assigneeId: lead.assigneeId,
        overdueDays,
        stuckHours,
        link: { kind: 'lead', leadId: lead.id },
      },
    ]
  })
}

/**
 * Tickets of پشتیبانی سایت carry no stage clock of their own, so they are flagged only once their due day has
 * passed, and only in the team's stages (1–2): waiting on the employer or done is never late.
 */
function websiteRadar(data: Database, today: ISODate): RadarItem[] {
  return liveSiteTickets(data).flatMap((ticket): RadarItem[] => {
    if (!isSiteTicketOverdue(ticket, today)) return []
    return [
      {
        key: `site-${ticket.id}`,
        title: ticket.title,
        module: 'website',
        assigneeId: ticket.assigneeId,
        overdueDays: daysLate(ticket.dueDate, today),
        stuckHours: 0,
        link: { kind: 'website', tab: 'board', ticketId: ticket.id },
      },
    ]
  })
}

/** Single-step items (tasks, Phase 0) have no stage to stall in: only a passed due date flags them. */
function checklistRadar(data: Database, today: ISODate): RadarItem[] {
  const tasks = data.tasks.flatMap((task): RadarItem[] => {
    if (!isActive(task) || task.isDone) return []
    const overdueDays = daysLate(task.dueDate, today)
    return overdueDays > 0
      ? [
          {
            key: `task-${task.id}`,
            title: task.title,
            module: 'task',
            assigneeId: task.assigneeId,
            overdueDays,
            stuckHours: 0,
            link: { kind: 'task' },
          },
        ]
      : []
  })
  const phaseZero = data.phaseZero.flatMap((item): RadarItem[] => {
    if (!isActive(item) || item.isDone) return []
    const overdueDays = daysLate(item.dueDate, today)
    return overdueDays > 0
      ? [
          {
            key: `phase0-${item.id}`,
            title: item.title,
            module: 'phase0',
            assigneeId: item.assigneeId,
            overdueDays,
            stuckHours: 0,
            link: { kind: 'phase0' },
          },
        ]
      : []
  })
  return [...tasks, ...phaseZero]
}

/** In-flight work that is late, or that has not moved for 48 hours. Most late first, then longest stuck. */
export function buildDelayRadar(data: Database, today: ISODate, now: Date): RadarItem[] {
  const nowMs = now.getTime()
  return [
    ...contentRadar(data, today, nowMs),
    ...leadRadar(data, today, nowMs),
    ...websiteRadar(data, today),
    ...checklistRadar(data, today),
  ]
    .map((item) => ({ ...item, title: item.title.trim() || '—' }))
    .sort((a, b) => b.overdueDays - a.overdueDays || b.stuckHours - a.stuckHours || a.title.localeCompare(b.title, 'fa'))
}

// ---------------------------------------------------------------------------
// B2B sourcing
// ---------------------------------------------------------------------------

export interface SourcingRow {
  userId: UserId
  thisMonth: number
  allTime: number
}

export interface SourcingSummary {
  rows: SourcingRow[]
  monthTotal: number
  allTimeTotal: number
}

/**
 * Companies each member suggested: live B2B leads in any stage, by `suggestedBy`. The month is the Jalali
 * month the lead was created in (local time).
 */
export function buildB2BSourcing(leads: readonly Lead[], today: ISODate): SourcingSummary {
  const month = jalaliMonthKeyOf(today)
  const companies = leads.filter((lead) => isActive(lead) && lead.track === 'b2b')
  const rows = TEAM_IDS.map((userId) => {
    const own = companies.filter((lead) => lead.track === 'b2b' && lead.suggestedBy === userId)
    return {
      userId,
      thisMonth: month ? own.filter((lead) => jalaliMonthKeyOf(lead.createdAt) === month).length : 0,
      allTime: own.length,
    }
  })
  return {
    rows,
    monthTotal: rows.reduce((sum, row) => sum + row.thisMonth, 0),
    allTimeTotal: rows.reduce((sum, row) => sum + row.allTime, 0),
  }
}
