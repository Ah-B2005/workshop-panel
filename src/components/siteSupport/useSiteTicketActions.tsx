import { useEffect, useRef, useState } from 'react'
import { SITE_REQUEST_SOURCE_LABELS, SITE_TICKET_ACTION_LABELS, SITE_TICKET_STAGE_LABELS } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { PostLaunchRevision, SiteTicketStage } from '../../types'
import { createId } from '../../utils/id'
import { nowISO } from '../../utils/jalali'
import {
  applySiteTicketPatch,
  approveSiteTicketPatch,
  buildNewSiteTicket,
  deliverSiteTicketPatch,
  findLiveSiteTicket,
  normalizeSiteTicket,
  reopenSiteTicketPatch,
  revisionSiteTicketPatch,
  siteTicketStageOf,
  startSiteTicketPatch,
  toggleSentToClientPatch,
  undoSiteTicketChange,
  type SiteTicket,
  type SiteTicketDraft,
  type SiteTicketPatch,
} from '../../utils/siteSupport'
import { getWebsiteProject } from '../../utils/websiteProject'
import { SiteDeliveryGateModal, SiteRevisionModal } from './SiteTicketGates'

/** Options of a stage action started from the drawer: its checked edits are saved in the same write. */
export interface SiteActionOptions {
  draftPatch?: SiteTicketPatch
  onDone?: () => void
}

/** What a ticket's row or card offers: run a step now, or open the ticket (stage 3 is decided in the drawer). */
export type SitePrimaryAction = { label: string; kind: 'run'; run: () => void } | { label: string; kind: 'open' }

type PendingGate = { kind: 'deliver' | 'revision'; ticketId: string; fromStage: SiteTicketStage } & SiteActionOptions

/** Keys of a ticket only the specs' owner may change (`canEditSiteSpecs`). */
const SPEC_KEYS = ['title', 'description', 'category', 'priority', 'requestSource', 'assigneeId', 'dueDate'] as const

/**
 * The one controller of پشتیبانی سایت (board, drawer, dashboard): permission checks against the STORED ticket and
 * the member signed in at that moment, the delivery gate and the revision modal, one write per action (the
 * drawer's edits included) and an undo that checks again.
 */
export function useSiteTicketActions() {
  const { data, update, getSignedInUser } = useApp()
  const permissions = usePermissions()
  const toast = useToast()
  const today = useToday()
  const [gate, setGate] = useState<PendingGate | null>(null)
  const inFlight = useRef(new Set<string>())
  const latest = useRef(data)
  useEffect(() => {
    latest.current = data
  }, [data])

  /** The edits of a drawer may only touch what the member may change. */
  const ensureDraftPatch = (ticket: SiteTicket, patch: SiteTicketPatch | undefined): boolean => {
    if (!patch) return true
    const keys = Object.keys(patch)
    if (keys.some((key) => (SPEC_KEYS as readonly string[]).includes(key)) && !permissions.ensureCanEditSiteSpecs(ticket)) {
      return false
    }
    // A source the member may not record (`درخواست کارفرما` is بیک‌محمدلو's) is refused, even on their own proposal.
    if (patch.requestSource && patch.requestSource !== ticket.requestSource) {
      if (!permissions.ensureCanCreateSiteTicket(patch.requestSource)) return false
    }
    return !keys.includes('executionNotes') || permissions.ensureCanEditSiteNotes(ticket)
  }

  /** Writes `patch` on the stored ticket (as it is now), with its undo. */
  const commit = async (
    ticket: SiteTicket,
    patch: SiteTicketPatch,
    { message, note, ensure, onDone }: { message: string; note: string; ensure: () => boolean; onDone?: () => void },
  ): Promise<boolean> => {
    if (inFlight.current.has(ticket.id) || !permissions.ensureCanAccessSite() || !ensure()) return false
    const project = getWebsiteProject(latest.current)
    const before = project?.revisions.find((raw) => raw.id === ticket.id)
    if (!project || !before) {
      toast.error('این درخواست دیگر روی بورد نیست.')
      return false
    }
    // The checks above read the ticket on screen: if it changed stage meanwhile (another tab), nothing is written.
    if (siteTicketStageOf(before) !== ticket.stage) {
      toast.error('این درخواست در این فاصله جابه‌جا شده است؛ دوباره نگاه کنید.')
      return false
    }
    const after = applySiteTicketPatch(before, patch)
    inFlight.current.add(ticket.id)
    try {
      await update('websiteProjects', project.id, { revisions: replaceTicket(project.revisions, after) }, note)
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      return false
    } finally {
      inFlight.current.delete(ticket.id)
    }
    toast.success(message, {
      label: 'بازگردانی',
      onClick: async () => {
        // The same check as the change itself, against the ticket as it was, with whoever is signed in now.
        if (!permissions.ensureCanAccessSite() || !ensure()) return
        const current = getWebsiteProject(latest.current)
        const raw = current?.revisions.find((candidate) => candidate.id === ticket.id)
        if (!current || !raw) {
          toast.error('این درخواست دیگر روی بورد نیست؛ بازگردانی انجام نشد.')
          return
        }
        try {
          await update(
            'websiteProjects',
            current.id,
            { revisions: replaceTicket(current.revisions, undoSiteTicketChange(raw, before, after)) },
            'تغییر برگردانده شد',
          )
        } catch {
          toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
        }
      },
    })
    onDone?.()
    return true
  }

  const withDraft = (patch: SiteTicketPatch, options: SiteActionOptions): SiteTicketPatch => ({
    ...options.draftPatch,
    ...patch,
  })

  const start = (ticket: SiteTicket, options: SiteActionOptions = {}) =>
    commit(ticket, withDraft(startSiteTicketPatch(), options), {
      message: `«${ticket.title}» به «${SITE_TICKET_STAGE_LABELS.in_progress}» رفت.`,
      note: SITE_TICKET_ACTION_LABELS.start,
      ensure: () => permissions.ensureCanStartSiteTicket(ticket) && ensureDraftPatch(ticket, options.draftPatch),
      onDone: options.onDone,
    })

  /** `تحویل کار`: through the delivery gate. */
  const requestDelivery = (ticket: SiteTicket, options: SiteActionOptions = {}) => {
    if (!permissions.ensureCanDeliverSiteTicket(ticket) || !ensureDraftPatch(ticket, options.draftPatch)) return
    setGate({ kind: 'deliver', ticketId: ticket.id, fromStage: ticket.stage, ...options })
  }

  /** `نیاز به بازنگری`: through the revision modal. */
  const requestRevision = (ticket: SiteTicket, options: SiteActionOptions = {}) => {
    if (!permissions.ensureCanReviewSiteTicket(ticket) || !ensureDraftPatch(ticket, options.draftPatch)) return
    setGate({ kind: 'revision', ticketId: ticket.id, fromStage: ticket.stage, ...options })
  }

  const toggleSentToClient = (ticket: SiteTicket, options: SiteActionOptions = {}) =>
    commit(ticket, withDraft(toggleSentToClientPatch(ticket, nowISO()), options), {
      message: ticket.sentToClientAt
        ? `«${ticket.title}» دوباره «${SITE_TICKET_ACTION_LABELS.awaitingFirstReview}» شد.`
        : `«${ticket.title}» «${SITE_TICKET_ACTION_LABELS.sentToClient}» شد.`,
      note: SITE_TICKET_ACTION_LABELS.sentToClient,
      ensure: () => permissions.ensureCanReviewSiteTicket(ticket) && ensureDraftPatch(ticket, options.draftPatch),
      onDone: options.onDone,
    })

  const approve = (ticket: SiteTicket, options: SiteActionOptions = {}) =>
    commit(ticket, withDraft(approveSiteTicketPatch(nowISO()), options), {
      message: `«${ticket.title}» تایید شد و به «${SITE_TICKET_STAGE_LABELS.done}» رفت.`,
      note: SITE_TICKET_ACTION_LABELS.approve,
      ensure: () => permissions.ensureCanReviewSiteTicket(ticket) && ensureDraftPatch(ticket, options.draftPatch),
      onDone: options.onDone,
    })

  const reopen = (ticket: SiteTicket, options: SiteActionOptions = {}) =>
    commit(ticket, withDraft(reopenSiteTicketPatch(), options), {
      message: `«${ticket.title}» دوباره به «${SITE_TICKET_STAGE_LABELS.in_progress}» رفت.`,
      note: SITE_TICKET_ACTION_LABELS.reopen,
      ensure: () => permissions.ensureCanReopenSiteTicket(ticket) && ensureDraftPatch(ticket, options.draftPatch),
      onDone: options.onDone,
    })

  /** The drawer's save without a stage change. */
  const saveEdits = (ticket: SiteTicket, patch: SiteTicketPatch, onDone?: () => void) =>
    commit(ticket, patch, {
      message: 'تغییرات ذخیره شد.',
      note: 'جزئیات درخواست ویرایش شد',
      ensure: () => ensureDraftPatch(ticket, patch),
      onDone,
    })

  const trash = (ticket: SiteTicket, onDone?: () => void) =>
    commit(ticket, { deletedAt: nowISO() }, {
      message: `«${ticket.title}» به سطل زباله رفت.`,
      note: 'به سطل زباله رفت',
      ensure: () => permissions.ensureCanDeleteSiteTicket(ticket),
      onDone,
    })

  const restore = (ticket: SiteTicket) =>
    commit(ticket, { deletedAt: null }, {
      message: `«${ticket.title}» بازیابی شد.`,
      note: 'از سطل زباله بازیابی شد',
      ensure: () => permissions.ensureCanDeleteSiteTicket(ticket),
    })

  /** `حذف دائمی` from the trash (the project manager), after the list's own confirmation. No undo. */
  const purge = async (ticket: SiteTicket): Promise<boolean> => {
    if (!permissions.ensureCanAccessSite() || !permissions.ensureCanPurgeSiteTicket(ticket)) return false
    const project = getWebsiteProject(latest.current)
    const raw = project?.revisions.find((candidate) => candidate.id === ticket.id)
    // Only a ticket that is in the trash right now.
    if (!project || !raw || !raw.deletedAt) return false
    try {
      await update(
        'websiteProjects',
        project.id,
        { revisions: project.revisions.filter((candidate) => candidate.id !== ticket.id) },
        'یک درخواست برای همیشه حذف شد',
      )
    } catch {
      toast.error('حذف انجام نشد. دوباره تلاش کنید.')
      return false
    }
    toast.success(`«${ticket.title}» برای همیشه حذف شد.`)
    return true
  }

  /** A new ticket in stage 1. `درخواست کارفرما` is the project manager's; anyone with access proposes. */
  const create = async (draft: SiteTicketDraft): Promise<SiteTicket | null> => {
    if (!permissions.ensureCanCreateSiteTicket(draft.requestSource)) return null
    const actor = getSignedInUser()
    const project = getWebsiteProject(latest.current)
    if (!actor || !project) {
      toast.error('سایتی برای ثبت درخواست وجود ندارد.')
      return null
    }
    const raw = buildNewSiteTicket(draft, { id: createId(), actorId: actor.id, today, now: nowISO() })
    try {
      await update('websiteProjects', project.id, { revisions: [...project.revisions, raw] }, `${SITE_REQUEST_SOURCE_LABELS[draft.requestSource]} ثبت شد`)
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      return null
    }
    toast.success(`«${raw.title}» در «${SITE_TICKET_STAGE_LABELS.requested}» ثبت شد.`)
    return normalizeSiteTicket(raw)
  }

  /**
   * The row button of a ticket: `شروع انجام` (stage 1), `تحویل کار` (stage 2), `بررسی و تایید` (stage 3, opens the
   * drawer), each only for a member allowed to take it. `null`: nothing to do here (view only).
   */
  const primaryAction = (ticket: SiteTicket): SitePrimaryAction | null => {
    if (ticket.stage === 'requested' && permissions.canStartSiteTicket(ticket)) {
      return { label: SITE_TICKET_ACTION_LABELS.start, kind: 'run', run: () => void start(ticket) }
    }
    if (ticket.stage === 'in_progress' && permissions.canDeliverSiteTicket(ticket)) {
      return { label: SITE_TICKET_ACTION_LABELS.deliver, kind: 'run', run: () => requestDelivery(ticket) }
    }
    if (ticket.stage === 'client_review' && permissions.canReviewSiteTicket(ticket)) {
      return { label: SITE_TICKET_ACTION_LABELS.review, kind: 'open' }
    }
    return null
  }

  // The gate shows only while the live ticket is still in the stage it was opened in (another tab, an undo).
  const gateTicket = gate ? findLiveSiteTicket(data, gate.ticketId) : null
  const isGateCurrent = gate !== null && gateTicket !== null && gateTicket.stage === gate.fromStage
  const closeGate = () => setGate(null)

  let overlay = null
  if (gate && gateTicket && isGateCurrent && permissions.canAccessSite) {
    const options: SiteActionOptions = { draftPatch: gate.draftPatch, onDone: gate.onDone }
    overlay =
      gate.kind === 'deliver' ? (
        <SiteDeliveryGateModal
          key={`deliver-${gate.ticketId}`}
          ticket={gateTicket}
          onCancel={closeGate}
          onConfirm={async (result) => {
            const isSaved = await commit(gateTicket, withDraft(deliverSiteTicketPatch(result), options), {
              message: `«${gateTicket.title}» برای تایید کارفرما رفت.`,
              note: SITE_TICKET_ACTION_LABELS.deliverConfirm,
              ensure: () =>
                permissions.ensureCanDeliverSiteTicket(gateTicket) && ensureDraftPatch(gateTicket, options.draftPatch),
              onDone: options.onDone,
            })
            if (isSaved) closeGate()
            return isSaved
          }}
        />
      ) : (
        <SiteRevisionModal
          key={`revision-${gate.ticketId}`}
          ticket={gateTicket}
          onCancel={closeGate}
          onConfirm={async (input) => {
            const actor = getSignedInUser()
            const patch = actor ? revisionSiteTicketPatch(gateTicket, input, actor.id, nowISO()) : null
            if (!patch) return false
            const isSaved = await commit(gateTicket, withDraft(patch, options), {
              message: `«${gateTicket.title}» برای بازنگری به «${SITE_TICKET_STAGE_LABELS.in_progress}» برگشت.`,
              note: SITE_TICKET_ACTION_LABELS.needsRevision,
              ensure: () =>
                permissions.ensureCanReviewSiteTicket(gateTicket) && ensureDraftPatch(gateTicket, options.draftPatch),
              onDone: options.onDone,
            })
            if (isSaved) closeGate()
            return isSaved
          }}
        />
      )
  }

  return {
    start,
    requestDelivery,
    requestRevision,
    toggleSentToClient,
    approve,
    reopen,
    saveEdits,
    trash,
    restore,
    purge,
    create,
    primaryAction,
    overlay,
  }
}

function replaceTicket(revisions: readonly PostLaunchRevision[], next: PostLaunchRevision): PostLaunchRevision[] {
  return revisions.map((raw) => (raw.id === next.id ? next : raw))
}
