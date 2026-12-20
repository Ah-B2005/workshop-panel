import { useEffect, useRef } from 'react'
import { useApp } from '../../context/useApp'
import type { EntityPatch, ISODate, WednesdayMeeting } from '../../types'
import { todayISO } from '../../utils/jalali'
import { findMeeting, newMeetingFields } from '../../utils/meetingSession'

/**
 * The session record of one Wednesday. It is created the first time something is saved in it, so opening the
 * tab never writes anything. Changes run one at a time, each from the latest copy of the record: two quick
 * decisions can never overwrite each other, and only one record is ever created for the day.
 */
export function useMeetingSession(date: ISODate) {
  const { data, create, update } = useApp()
  const meeting = findMeeting(data.meetings, date)
  const latestRef = useRef<WednesdayMeeting | null>(meeting)
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())

  // Follows the record as stored. Also when it is gone (trash, restored backup, another date): the next change
  // then creates a fresh session instead of writing to a record that no longer exists. A copy older than the
  // one a queued change just wrote is ignored.
  useEffect(() => {
    const latest = latestRef.current
    if (!meeting || !latest || latest.id !== meeting.id || meeting.updatedAt >= latest.updatedAt) {
      latestRef.current = meeting
    }
  }, [meeting])

  const change = (
    patchOf: (current: WednesdayMeeting) => EntityPatch<'meetings'>,
    note?: string,
  ): Promise<WednesdayMeeting> => {
    const run = async () => {
      const today = todayISO()
      const current = latestRef.current ?? (await create('meetings', newMeetingFields(date, today)))
      latestRef.current = current
      const next = await update('meetings', current.id, { ...patchOf(current), isHeld: date <= today }, note)
      latestRef.current = next
      return next
    }
    const result = queueRef.current.then(run, run)
    queueRef.current = result.catch(() => undefined)
    return result
  }

  return { meeting, change }
}

export type ChangeSession = ReturnType<typeof useMeetingSession>['change']
