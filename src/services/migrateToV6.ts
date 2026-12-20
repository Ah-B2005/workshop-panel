import { TEAM_IDS } from '../constants/team'
import type { PhaseZeroGroup, UserId } from '../types'

/**
 * v5 -> v6 (Sprint 5, Wednesdays, Phase 0 and Wiki). Non-destructive: every record is kept.
 * - A Wednesday session's embedded action items become real general tasks (`area: 'general'`), linked back
 *   by id in `createdTaskIds`, so they show on the dashboard and in the calendar like any other task. A
 *   session in the trash keeps its tasks in the trash too.
 * - Sessions gain the companies approved and rejected in them (empty for older sessions).
 * - Phase 0 moves to four areas: `contract` joins `workshop` (آماده‌سازی کارگاه), `access` joins `content`
 *   (محتوا و هویت بصری). Items gain an optional due date and a note.
 * Shooting days, wiki articles and everything else already fit.
 */

type UnknownRecord = Record<string, unknown>

function asRecords(value: unknown): UnknownRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is UnknownRecord => typeof item === 'object' && item !== null)
    : []
}

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')
const asDateOrNull = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)

function asUserId(value: unknown, fallback: UserId): UserId {
  return TEAM_IDS.find((id) => id === value) ?? fallback
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/** Companies already recorded on a session, kept only when they still have a lead id and a name. */
function asCompanies(value: unknown, withReason: boolean): UnknownRecord[] {
  return asRecords(value)
    .filter((company) => asString(company.leadId) && asString(company.companyName))
    .map((company) => {
      const reason = asString(company.reason).trim()
      return {
        leadId: asString(company.leadId),
        companyName: asString(company.companyName),
        ...(withReason && reason ? { reason } : {}),
      }
    })
}

interface MeetingUpgrade {
  meeting: UnknownRecord
  tasks: UnknownRecord[]
}

function upgradeMeeting(meeting: UnknownRecord, takenIds: Set<string>): MeetingUpgrade {
  const owner = asUserId(meeting.createdBy, TEAM_IDS[0])
  const meetingDay = asString(meeting.date)
  const createdAt = asString(meeting.createdAt) || asString(meeting.updatedAt)
  const updatedAt = asString(meeting.updatedAt) || createdAt
  const deletedAt = asDateOrNull(meeting.deletedAt)
  const next: UnknownRecord = { ...meeting }
  const actionItems = asRecords(next.actionItems)
  delete next.actionItems

  const tasks: UnknownRecord[] = []
  for (const action of actionItems) {
    const title = asString(action.title).trim()
    const dueDate = asDateOrNull(action.dueDate) ?? meetingDay
    if (!title || !dueDate) continue

    let id = `task-${asString(meeting.id)}-${asString(action.id) || tasks.length + 1}`
    while (takenIds.has(id)) id = `${id}-1`
    takenIds.add(id)

    const isDone = action.isDone === true
    tasks.push({
      id,
      createdAt,
      updatedAt,
      createdBy: owner,
      deletedAt,
      activityLog: [
        { id: `${id}-log-1`, actorId: owner, action: 'created', timestamp: createdAt, detail: 'از مصوبات جلسه چهارشنبه' },
      ],
      title,
      area: 'general',
      assigneeId: asUserId(action.assigneeId, owner),
      dueDate,
      weight: 1,
      isDone,
      completedAt: isDone ? updatedAt : null,
    })
  }

  return {
    meeting: {
      ...next,
      date: meetingDay,
      isHeld: next.isHeld === true,
      attendeeIds: asStringList(next.attendeeIds).filter((id) => TEAM_IDS.some((member) => member === id)),
      notes: asString(next.notes),
      approvedCompanies: asCompanies(next.approvedCompanies, false),
      rejectedCompanies: asCompanies(next.rejectedCompanies, true),
      createdTaskIds: [...new Set([...asStringList(next.createdTaskIds), ...tasks.map((task) => String(task.id))])],
    },
    tasks,
  }
}

const PHASE_ZERO_GROUPS: Record<string, PhaseZeroGroup> = {
  workshop: 'workshop',
  contract: 'workshop',
  access: 'content',
  content: 'content',
  sales: 'sales',
  website: 'website',
}

function upgradePhaseZeroItem(item: UnknownRecord): UnknownRecord {
  return {
    ...item,
    group: PHASE_ZERO_GROUPS[asString(item.group)] ?? 'workshop',
    dueDate: asDateOrNull(item.dueDate),
    note: asString(item.note),
  }
}

export function migrateToV6(database: UnknownRecord): UnknownRecord {
  const existingTasks = asRecords(database.tasks)
  const takenIds = new Set(existingTasks.map((task) => asString(task.id)))
  const upgrades = asRecords(database.meetings).map((meeting) => upgradeMeeting(meeting, takenIds))

  return {
    ...database,
    tasks: [...existingTasks, ...upgrades.flatMap((upgrade) => upgrade.tasks)],
    meetings: upgrades.map((upgrade) => upgrade.meeting),
    phaseZero: asRecords(database.phaseZero).map(upgradePhaseZeroItem),
  }
}
