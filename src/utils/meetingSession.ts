import { TEAM_IDS } from '../constants/team'
import type {
  EntityPatch,
  ISODate,
  MeetingCompany,
  NewEntity,
  RejectedMeetingCompany,
  WednesdayMeeting,
  WeeklyTask,
} from '../types'
import { isActive } from './entities'
import { nextWeekdayISO, WEDNESDAY_INDEX } from './jalali'

/** Which Wednesday session is which, and how its records change. Pure: the tab and the tests share it. */

/** This week's session: today when today is a Wednesday, otherwise the coming Wednesday. UTC weekday math. */
export function getTargetWednesday(today: ISODate): ISODate {
  return nextWeekdayISO(today, WEDNESDAY_INDEX)
}

/** The live session of a day. Should two exist, the most recently changed one wins. */
export function findMeeting(meetings: readonly WednesdayMeeting[], date: ISODate): WednesdayMeeting | null {
  return (
    meetings
      .filter((meeting) => isActive(meeting) && meeting.date === date)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
  )
}

/** Earlier sessions, newest first, one per day. */
export function listPastMeetings(meetings: readonly WednesdayMeeting[], target: ISODate): WednesdayMeeting[] {
  const days = [...new Set(meetings.filter((meeting) => isActive(meeting) && meeting.date < target).map((m) => m.date))]
  return days
    .sort((a, b) => b.localeCompare(a))
    .map((day) => findMeeting(meetings, day))
    .filter((meeting): meeting is WednesdayMeeting => meeting !== null)
}

export function newMeetingFields(date: ISODate, today: ISODate): NewEntity<'meetings'> {
  return {
    date,
    isHeld: date <= today,
    attendeeIds: [...TEAM_IDS],
    notes: '',
    approvedCompanies: [],
    rejectedCompanies: [],
    createdTaskIds: [],
  }
}

type CompanyLists = Pick<WednesdayMeeting, 'approvedCompanies' | 'rejectedCompanies'>

/** Both lists without any entry of the lead. A lead is listed once per session, in one list. */
export function withoutCompany(meeting: CompanyLists, leadId: string): CompanyLists {
  return {
    approvedCompanies: meeting.approvedCompanies.filter((company) => company.leadId !== leadId),
    rejectedCompanies: meeting.rejectedCompanies.filter((company) => company.leadId !== leadId),
  }
}

export function withApprovedCompany(meeting: CompanyLists, company: MeetingCompany): CompanyLists {
  const rest = withoutCompany(meeting, company.leadId)
  return {
    ...rest,
    approvedCompanies: [...rest.approvedCompanies, { leadId: company.leadId, companyName: company.companyName }],
  }
}

export function withRejectedCompany(meeting: CompanyLists, company: RejectedMeetingCompany): CompanyLists {
  const rest = withoutCompany(meeting, company.leadId)
  const reason = company.reason?.trim()
  return {
    ...rest,
    rejectedCompanies: [
      ...rest.rejectedCompanies,
      { leadId: company.leadId, companyName: company.companyName, ...(reason ? { reason } : {}) },
    ],
  }
}

/**
 * Undo of one decision: the lead's entries go back to what they were in `before`, and every other company
 * keeps whatever happened since.
 */
export function restoreCompanyEntry(current: CompanyLists, before: CompanyLists, leadId: string): CompanyLists {
  const rest = withoutCompany(current, leadId)
  return {
    approvedCompanies: [...rest.approvedCompanies, ...before.approvedCompanies.filter((c) => c.leadId === leadId)],
    rejectedCompanies: [...rest.rejectedCompanies, ...before.rejectedCompanies.filter((c) => c.leadId === leadId)],
  }
}

export function withTask(meeting: Pick<WednesdayMeeting, 'createdTaskIds'>, taskId: string): EntityPatch<'meetings'> {
  return { createdTaskIds: [...meeting.createdTaskIds.filter((id) => id !== taskId), taskId] }
}

/** The session's action items, read live: tasks in the trash are left out, edits show at once. */
export function resolveMeetingTasks(
  meeting: Pick<WednesdayMeeting, 'createdTaskIds'> | null,
  tasks: readonly WeeklyTask[],
): WeeklyTask[] {
  if (!meeting) return []
  return meeting.createdTaskIds
    .map((id) => tasks.find((task) => task.id === id && isActive(task)))
    .filter((task): task is WeeklyTask => task !== undefined)
}

/** Open action items decided in earlier sessions, oldest deadline first: they are reviewed again. */
export function getCarriedOverTasks(
  meetings: readonly WednesdayMeeting[],
  tasks: readonly WeeklyTask[],
  date: ISODate,
): WeeklyTask[] {
  const seen = new Set<string>()
  return listPastMeetings(meetings, date)
    .flatMap((meeting) => resolveMeetingTasks(meeting, tasks))
    .filter((task) => !task.isDone && !seen.has(task.id) && Boolean(seen.add(task.id)))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}
