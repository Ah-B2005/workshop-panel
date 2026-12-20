import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { ChannelCounts, ChannelGrowthBaseline, ChannelGrowthSnapshot, ISODate } from '../../types'
import {
  buildGrowthBaseline,
  isSessionKey,
  removeGrowthSnapshot,
  restoreGrowthSnapshot,
  upsertGrowthSnapshot,
  type GrowthReadingInput,
  type GrowthUpsertResult,
} from '../../utils/channelGrowth'
import { createId } from '../../utils/id'
import { formatJalali, nowISO } from '../../utils/jalali'

const UNDO_LABEL = 'بازگردانی'
const TAKEN_TEXT = 'بازگردانی انجام نشد؛ آمار این روز در این فاصله دوباره ثبت شده است.'

/**
 * Every write of the channel growth: a reading (a Wednesday session's or an off-cycle one), the baseline and a
 * deleted reading. Each one checks the member signed in at that moment first, is built from the settings as they
 * are stored at the moment of writing (`updateSettings` with a function, so a reading saved meanwhile in another
 * tab is never lost), and offers an undo that checks the permission again and puts back only its own change.
 */
export function useChannelGrowthActions() {
  const { updateSettings, getSignedInUser } = useApp()
  const toast = useToast()
  const { ensureCanLogGrowth, ensureCanSetGrowthBaseline, ensureCanDeleteGrowthSnapshot } = usePermissions()

  /** Puts one reading back as it was (or away), unless another reading took its day meanwhile. */
  const restoreEntry = async (id: string, before: ChannelGrowthSnapshot | null, message: string) => {
    const outcome = { isTaken: false }
    try {
      await updateSettings((current) => {
        const next = restoreGrowthSnapshot(current.channelGrowthSnapshots, id, before)
        if (!next) {
          outcome.isTaken = true
          return null
        }
        return { channelGrowthSnapshots: next }
      })
      if (outcome.isTaken) toast.error(TAKEN_TEXT)
      else toast.success(message)
    } catch {
      toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
    }
  }

  /** Saves a reading; `true` once it is stored. The toast says when it merged into a reading of the same day. */
  const saveReading = async (input: GrowthReadingInput, successText: string): Promise<boolean> => {
    if (!ensureCanLogGrowth()) return false
    // A session's key is always a real Wednesday (the meeting day): anything else would not survive a restore.
    if (input.sessionKey !== undefined && !isSessionKey(input.sessionKey)) return false
    const actor = getSignedInUser()
    if (!actor) return false
    const outcome: { result: GrowthUpsertResult | null } = { result: null }
    try {
      await updateSettings((current) => {
        const result = upsertGrowthSnapshot(current.channelGrowthSnapshots, input, {
          id: createId(),
          actor: actor.id,
          now: nowISO(),
        })
        outcome.result = result
        return { channelGrowthSnapshots: result.snapshots }
      })
    } catch {
      toast.error('ثبت آمار انجام نشد. دوباره تلاش کنید.')
      return false
    }
    const result = outcome.result
    if (!result) return false
    const merged = result.isCollision
      ? ` آمار ثبت‌شده ${formatJalali(result.saved.date, 'long')} با همین ثبت به‌روز شد.`
      : ''
    toast.success(`${successText}${merged}`, {
      label: UNDO_LABEL,
      onClick: async () => {
        if (!ensureCanLogGrowth()) return
        await restoreEntry(result.saved.id, result.before, 'آمار به حالت قبل برگشت.')
      },
    })
    return true
  }

  /** Deletes a reading (the project manager's), with an undo that brings it back. */
  const deleteReading = async (snapshot: ChannelGrowthSnapshot): Promise<boolean> => {
    if (!ensureCanDeleteGrowthSnapshot()) return false
    const outcome: { removed: ChannelGrowthSnapshot | null } = { removed: null }
    try {
      await updateSettings((current) => {
        const result = removeGrowthSnapshot(current.channelGrowthSnapshots, snapshot.id)
        if (!result.removed) return null
        outcome.removed = result.removed
        return { channelGrowthSnapshots: result.snapshots }
      })
    } catch {
      toast.error('حذف آمار انجام نشد. دوباره تلاش کنید.')
      return false
    }
    const removed = outcome.removed
    if (!removed) {
      toast.error('این آمار پیش‌تر حذف شده است.')
      return false
    }
    toast.success(`آمار ${formatJalali(removed.date, 'long')} حذف شد.`, {
      label: UNDO_LABEL,
      onClick: async () => {
        if (!ensureCanDeleteGrowthSnapshot()) return
        await restoreEntry(removed.id, removed, `آمار ${formatJalali(removed.date, 'long')} برگشت.`)
      },
    })
    return true
  }

  /** `تنظیم مبنا` (the project manager's), with an undo that restores the previous baseline, or none. */
  const setBaseline = async (input: { date: ISODate; counts: ChannelCounts; note: string }): Promise<boolean> => {
    if (!ensureCanSetGrowthBaseline()) return false
    const actor = getSignedInUser()
    if (!actor) return false
    const baseline = buildGrowthBaseline(input, { actor: actor.id, now: nowISO() })
    const outcome: { previous: ChannelGrowthBaseline | undefined } = { previous: undefined }
    try {
      await updateSettings((current) => {
        outcome.previous = current.channelGrowthBaseline
        return { channelGrowthBaseline: baseline }
      })
    } catch {
      toast.error('ثبت مبنا انجام نشد. دوباره تلاش کنید.')
      return false
    }
    const previous = outcome.previous
    toast.success(`مبنای رشد کانال‌ها برای ${formatJalali(baseline.date, 'long')} ثبت شد.`, {
      label: UNDO_LABEL,
      onClick: async () => {
        if (!ensureCanSetGrowthBaseline()) return
        const undo = { isChanged: false }
        try {
          await updateSettings((current) => {
            // A baseline set again meanwhile is someone's newer decision: it stays.
            if (current.channelGrowthBaseline?.setAt !== baseline.setAt) {
              undo.isChanged = true
              return null
            }
            return { channelGrowthBaseline: previous }
          })
          if (undo.isChanged) toast.error('بازگردانی انجام نشد؛ مبنا در این فاصله دوباره تنظیم شده است.')
          else toast.success('مبنای قبلی برگشت.')
        } catch {
          toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
        }
      },
    })
    return true
  }

  return { saveReading, deleteReading, setBaseline }
}
