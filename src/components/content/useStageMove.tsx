import { useEffect, useRef, useState } from 'react'
import { RESERVE_BANK_LABEL } from '../../constants/labels'
import { findUser } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { ContentItem, ContentStage, EntityPatch } from '../../types'
import {
  buildReleasePatch,
  buildRestorePatchFor,
  buildTransitionPatch,
  getStageLabel,
  getTransitionGateSpec,
  isParkedReserve,
  needsTransitionGate,
  type TransitionInput,
} from '../../utils/contentWorkflow'
import { isActive } from '../../utils/entities'
import { StageGateModal, type GateTarget } from './StageGateModal'

export interface MoveOptions {
  /**
   * Unsaved edits of an open drawer, already checked: saved in the same write as the move, so a confirmed gate
   * commits both at once and a cancelled one leaves the drawer and its edits as they were.
   */
  draftPatch?: EntityPatch<'content'>
  /** Runs once the move is saved, e.g. to close the drawer or keep the card on its shooting day. */
  onDone?: () => void | Promise<void>
}

interface PendingGate extends MoveOptions {
  itemId: string
  /** The stage and last change of the card when the gate opened: the dialog closes if it moves meanwhile. */
  fromStage: ContentStage
  fromUpdatedAt: string
  target: GateTarget
}

/**
 * The one transition controller of the content relay (board, list, `ذخیره‌ها`, drawer, dashboard and shooting
 * day). Every move goes: permission for the member signed in → the gate the move needs (`StageGateModal`:
 * production team and schedule, publish plan or reserve, links with `تحویل دستی`, `تاریخ نهایی بارگذاری`,
 * the revision note) → ONE write of the drawer's edits, the gate's input, the stage and the relay's new owner
 * and deadline (`buildTransitionPatch`) → an undo that restores every one of those fields, after checking
 * permission again. A double click moves a card once.
 */
export function useStageMove() {
  const { data, update, softDelete, restore } = useApp()
  const { ensureCanMutate, ensureCanManageSchedule, ensureCanDeleteContent } = usePermissions()
  const toast = useToast()
  const today = useToday()
  const [gate, setGate] = useState<PendingGate | null>(null)
  // Cards being written right now: a double click on a card button moves the card once, not twice.
  const inFlight = useRef(new Set<string>())
  // The latest data: an undo checks the card as it is when pressed (still live, not trashed meanwhile).
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])
  const isStillLive = (id: string) =>
    latest.current.content.some((candidate) => candidate.id === id && isActive(candidate))

  const findLive = (id: string) => data.content.find((candidate) => candidate.id === id && isActive(candidate))

  const ensureMayMove = (item: ContentItem, target: GateTarget): boolean => {
    // The stored card's owner decides, with whoever is signed in right now.
    if (!ensureCanMutate(item.assigneeId)) return false
    // Releasing a parked reserve is the project manager's alone.
    return target !== 'release' || ensureCanManageSchedule()
  }

  const commit = async (
    item: ContentItem,
    target: GateTarget,
    input: TransitionInput,
    { draftPatch, onDone }: MoveOptions,
  ): Promise<boolean> => {
    if (inFlight.current.has(item.id)) return false
    if (!ensureMayMove(item, target)) return false
    const planned = { ...item, ...draftPatch } as ContentItem
    let patch: EntityPatch<'content'>
    if (target === 'release') {
      if (!isParkedReserve(item) || !input.plan || input.plan.isReserve) return false
      patch = { ...draftPatch, ...buildReleasePatch(input.plan.publishDate) } as EntityPatch<'content'>
    } else {
      patch = { ...draftPatch, ...buildTransitionPatch(planned, target, input, today) } as EntityPatch<'content'>
    }
    const previous = buildRestorePatchFor(item, patch)

    inFlight.current.add(item.id)
    try {
      await update('content', item.id, patch, target === 'release' ? 'از ذخیره‌ها به صف انتشار رفت' : undefined)
    } catch {
      toast.error('انتقال انجام نشد. دوباره تلاش کنید.')
      return false
    } finally {
      inFlight.current.delete(item.id)
    }

    const moved = { ...item, ...patch } as ContentItem
    const owner = findUser(moved.assigneeId)?.name
    const message =
      target === 'release'
        ? `«${item.title}» به صف انتشار رفت؛ مسئول: ${owner ?? ''}.`
        : isParkedReserve(moved)
          ? `«${item.title}» تایید شد و به «${RESERVE_BANK_LABEL}» رفت.`
          : `«${item.title}» به «${getStageLabel(item.track, target)}» رفت${
              owner && moved.assigneeId !== item.assigneeId ? `؛ مسئول: ${owner}` : ''
            }.`
    toast.success(message, {
      label: 'بازگردانی',
      onClick: async () => {
        // Checked against the card as it was before the move, with whoever is signed in now; the card must
        // still be live (not trashed meanwhile).
        if (!ensureMayMove(item, target)) return
        if (!isStillLive(item.id)) {
          toast.error('این محتوا دیگر روی بورد نیست؛ بازگردانی انجام نشد.')
          return
        }
        try {
          await update('content', item.id, previous, 'انتقال برگردانده شد')
        } catch {
          toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
        }
      },
    })
    await onDone?.()
    return true
  }

  /** Moves `item` to `target`, through its gate when the move needs one. */
  const move = (item: ContentItem, target: ContentStage, options: MoveOptions = {}) => {
    if (target === item.stage) return
    if (!ensureMayMove(item, target)) return
    const planned = { ...item, ...options.draftPatch } as ContentItem
    if (needsTransitionGate(getTransitionGateSpec(planned, target))) {
      setGate({ itemId: item.id, fromStage: item.stage, fromUpdatedAt: item.updatedAt, target, ...options })
      return
    }
    void commit(item, target, {}, options)
  }

  /** `ارسال به صف انتشار`: a target day for a parked reserve (the project manager's). */
  const release = (item: ContentItem, options: MoveOptions = {}) => {
    if (!isParkedReserve(item) || !ensureMayMove(item, 'release')) return
    setGate({ itemId: item.id, fromStage: item.stage, fromUpdatedAt: item.updatedAt, target: 'release', ...options })
  }

  /** Stage 1 only (`حذف`): to the trash, for the creator or the project manager, with an undo. */
  const removeIdea = async (item: ContentItem, onDone?: () => void): Promise<void> => {
    if (item.stage !== 'idea' || inFlight.current.has(item.id) || !ensureCanDeleteContent(item)) return
    inFlight.current.add(item.id)
    try {
      await softDelete('content', item.id)
    } catch {
      toast.error('انتقال به سطل زباله انجام نشد.')
      return
    } finally {
      inFlight.current.delete(item.id)
    }
    toast.success(`«${item.title}» به سطل زباله رفت.`, {
      label: 'بازگردانی',
      onClick: async () => {
        if (!ensureCanDeleteContent(item)) return
        try {
          await restore('content', item.id)
          toast.success(`«${item.title}» بازیابی شد.`)
        } catch {
          toast.error('بازگردانی انجام نشد. از سطل زباله بازیابی کنید.')
        }
      },
    })
    onDone?.()
  }

  // The live card, so the dialog never saves over a change made meanwhile (another tab, an undo).
  const gateItem = gate ? findLive(gate.itemId) : undefined
  const isGateCurrent =
    gate !== null && gateItem !== undefined && gateItem.stage === gate.fromStage && gateItem.updatedAt === gate.fromUpdatedAt

  const gateDialog =
    gate && gateItem && isGateCurrent ? (
      <StageGateModal
        key={`${gate.itemId}-${gate.target}`}
        item={{ ...gateItem, ...gate.draftPatch } as ContentItem}
        target={gate.target}
        shootingDays={data.shootingDays}
        today={today}
        onCancel={() => setGate(null)}
        onConfirm={async (input) => {
          const isSaved = await commit(gateItem, gate.target, input, gate)
          if (isSaved) setGate(null)
          return isSaved
        }}
      />
    ) : null

  return { move, release, removeIdea, gateDialog }
}
