import { ACTIVITY_VERBS } from '../constants/labels'
import { findUser } from '../constants/team'
import type { ActivityLog } from '../types'

/**
 * One line of a record's own history (the content and lead drawers), in natural Persian word order.
 * `detail` is the resolved stage label for a stage change, or the short note of an edit. A stage change
 * may also carry its own `log.note` (e.g. an undo), shown after it.
 */
export function ActivitySentence({ log, detail }: { log: ActivityLog; detail: string | null }) {
  const actorName = findUser(log.actorId)?.name ?? '—'

  return (
    <>
      <span className="font-semibold text-slate-900">{actorName}</span>{' '}
      {log.action === 'stage_changed' && detail ? (
        <>
          به <span className="font-medium text-slate-900">«{detail}»</span> {ACTIVITY_VERBS.stage_changed}
          {log.note && <span className="text-slate-500"> ({log.note})</span>}
        </>
      ) : (
        <>
          {log.action === 'stage_changed' ? ACTIVITY_VERBS.updated : ACTIVITY_VERBS[log.action]}
          {detail && <span className="text-slate-500">: {detail}</span>}
        </>
      )}
    </>
  )
}
