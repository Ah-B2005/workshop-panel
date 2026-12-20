import { ArchiveRestore, CheckCircle2, ClipboardCopy, Eye, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  GLOSSARY,
  SITE_GLOBAL_CHANGE_LABEL,
  SITE_REQUEST_SOURCE_LABELS,
  SITE_TICKET_CATEGORY_LABELS,
  SITE_TICKET_PRIORITY_LABELS,
  SITE_TICKET_STAGE_STEP_LABELS,
} from '../../constants/labels'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import type { ISODate, SiteTicketStage } from '../../types'
import { copyText } from '../../utils/clipboard'
import { toPersianDigits } from '../../utils/format'
import { formatJalali, formatJalaliDateTime, formatJalaliMonthKey, jalaliMonthKeyOf } from '../../utils/jalali'
import {
  archiveMonthKeys,
  siteReviewPill,
  siteRevisionBadge,
  siteTicketCompletedOn,
  SITE_TICKET_STAGES,
  ticketsInStage,
  type SiteTicket,
} from '../../utils/siteSupport'
import { buildSiteMonthlyReport } from '../../utils/websiteTemplates'
import { DeadlinePill } from '../DeadlinePill'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD, EmptyState } from '../ui'
import { ExternalLinkChip, MemberEmblem } from '../website/WebsiteParts'
import type { useSiteTicketActions } from './useSiteTicketActions'

type Actions = ReturnType<typeof useSiteTicketActions>

const COLUMN_ACCENTS: Record<SiteTicketStage, string> = {
  requested: 'bg-slate-400',
  in_progress: 'bg-indigo-500',
  client_review: 'bg-sky-500',
  done: 'bg-emerald-500',
}

/**
 * `بورد پشتیبانی`: the four stages side by side (one column at a time on a phone). `tickets` are the board's:
 * live, and done ones only while their approval month lasts (`boardSiteTickets`).
 */
export function SiteTicketBoard({
  tickets,
  allTickets,
  today,
  actions,
  onOpen,
}: {
  tickets: readonly SiteTicket[]
  /** Every live ticket, for the month's report (approved this month, archived or not). */
  allTickets: readonly SiteTicket[]
  today: ISODate
  actions: Actions
  onOpen: (ticketId: string) => void
}) {
  const toast = useToast()
  const copyReport = async () => {
    const isCopied = await copyText(buildSiteMonthlyReport(allTickets, today))
    if (isCopied) toast.success('گزارش پشتیبانی این ماه کپی شد.')
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      {SITE_TICKET_STAGES.map((stage) => {
        const column = ticketsInStage(tickets, stage)
        return (
          <section
            key={stage}
            aria-label={SITE_TICKET_STAGE_STEP_LABELS[stage]}
            className={`${CARD} flex min-w-0 flex-col`}
          >
            <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5">
              <span aria-hidden className={`size-2 rounded-full ${COLUMN_ACCENTS[stage]}`} />
              <h3 className="text-sm font-semibold text-slate-800">{SITE_TICKET_STAGE_STEP_LABELS[stage]}</h3>
              <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600 tabular-nums">
                {toPersianDigits(column.length)}
              </span>
              {stage === 'done' && (
                <button type="button" onClick={copyReport} className={`${buttonClass('ghost', 'sm')} ms-auto`}>
                  <ClipboardCopy aria-hidden className="size-3.5" />
                  کپی گزارش پشتیبانی این ماه
                </button>
              )}
            </header>
            {column.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-slate-400">موردی نیست</p>
            ) : (
              <ul className="flex flex-col gap-2 p-2">
                {column.map((ticket) => (
                  <li key={ticket.id}>
                    <TicketCard ticket={ticket} today={today} actions={actions} onOpen={() => onOpen(ticket.id)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function TicketCard({
  ticket,
  today,
  actions,
  onOpen,
}: {
  ticket: SiteTicket
  today: ISODate
  actions: Actions
  onOpen: () => void
}) {
  const primary = actions.primaryAction(ticket)
  const badge = siteRevisionBadge(ticket)
  const isUrgent = ticket.priority === 'urgent' && ticket.stage !== 'done'
  return (
    <article
      className={`rounded-lg border bg-white p-3 transition-shadow hover:shadow-sm ${
        isUrgent ? 'border-amber-300' : 'border-slate-200'
      }`}
    >
      <button type="button" onClick={onOpen} className="block w-full text-start">
        <p className="text-sm font-medium break-words text-slate-900">{ticket.title || 'بدون عنوان'}</p>
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {isUrgent && <StatusPill tone="amber">{SITE_TICKET_PRIORITY_LABELS.urgent}</StatusPill>}
        <StatusPill tone="slate">{SITE_TICKET_CATEGORY_LABELS[ticket.category]}</StatusPill>
        {ticket.requestSource === 'team_proposal' && (
          <StatusPill tone="indigo">{SITE_REQUEST_SOURCE_LABELS.team_proposal}</StatusPill>
        )}
        {badge && <StatusPill tone="rose">{badge}</StatusPill>}
        {ticket.stage === 'client_review' && <ReviewPill ticket={ticket} />}
        {/* Only the team's stages can run late: stage 3 waits on the employer, stage 4 is done. */}
        {(ticket.stage === 'requested' || ticket.stage === 'in_progress') && (
          <DeadlinePill date={ticket.dueDate} prefix="مهلت" today={today} />
        )}
        {ticket.stage === 'done' && (
          <span className="text-xs text-slate-500">{`تایید: ${formatJalali(siteTicketCompletedOn(ticket), 'short')}`}</span>
        )}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <MemberEmblem userId={ticket.assigneeId} />
        <span className="ms-auto flex gap-1.5">
          {primary ? (
            <button
              type="button"
              onClick={primary.kind === 'run' ? primary.run : onOpen}
              className={buttonClass('primary', 'sm')}
            >
              {primary.label}
            </button>
          ) : (
            <button type="button" onClick={onOpen} className={buttonClass('ghost', 'sm')}>
              <Eye aria-hidden className="size-3.5" />
              مشاهده
            </button>
          )}
        </span>
      </div>
    </article>
  )
}

function ReviewPill({ ticket }: { ticket: SiteTicket }) {
  const pill = siteReviewPill(ticket.sentToClientAt)
  return <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
}

/** `آرشیو سایت`: done tickets of earlier Jalali months, newest month first. Read through the drawer. */
export function SiteArchiveList({ tickets, onOpen }: { tickets: readonly SiteTicket[]; onOpen: (id: string) => void }) {
  if (tickets.length === 0) {
    return (
      <div className={CARD}>
        <EmptyState
          icon={CheckCircle2}
          title="آرشیو سایت خالی است"
          description="کارهای تاییدشده هر ماه، از ماه بعد اینجا بایگانی می‌شوند."
        />
      </div>
    )
  }
  return (
    <div className="space-y-4">
      {archiveMonthKeys(tickets).map((key) => {
        const month = tickets
          .filter((ticket) => jalaliMonthKeyOf(siteTicketCompletedOn(ticket)) === key)
          .sort((a, b) => (siteTicketCompletedOn(b) ?? '').localeCompare(siteTicketCompletedOn(a) ?? ''))
        return (
          <section key={key} aria-label={formatJalaliMonthKey(key)} className={CARD}>
            <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
              <h3 className="text-sm font-semibold text-slate-800">{formatJalaliMonthKey(key)}</h3>
              <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600 tabular-nums">
                {toPersianDigits(month.length)}
              </span>
            </header>
            <ul className="divide-y divide-slate-100">
              {month.map((ticket) => {
                const badge = siteRevisionBadge(ticket)
                return (
                  <li key={ticket.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
                    <button type="button" onClick={() => onOpen(ticket.id)} className="min-w-0 flex-1 text-start">
                      <span className="block text-sm font-medium break-words text-slate-800">{ticket.title}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {`${SITE_TICKET_CATEGORY_LABELS[ticket.category]} · ${SITE_REQUEST_SOURCE_LABELS[ticket.requestSource]} · تایید: ${formatJalali(siteTicketCompletedOn(ticket), 'short')}`}
                      </span>
                    </button>
                    {badge && <StatusPill tone="rose">{badge}</StatusPill>}
                    {ticket.changedPageUrl ? (
                      <ExternalLinkChip url={ticket.changedPageUrl} label="صفحه تغییریافته" />
                    ) : (
                      ticket.isGlobalChange && <StatusPill tone="sky">{SITE_GLOBAL_CHANGE_LABEL}</StatusPill>
                    )}
                    <MemberEmblem userId={ticket.assigneeId} />
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/**
 * `سطل زباله` of پشتیبانی سایت: only the tickets the member may restore (the project manager every one, a
 * proposer their own stage-1 proposals). `حذف دائمی` (the project manager) asks once more in place.
 */
export function SiteTrashList({ tickets, actions }: { tickets: readonly SiteTicket[]; actions: Actions }) {
  const { canDeleteSiteTicket, canPurgeSiteTicket } = usePermissions()
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const visible = tickets.filter((ticket) => canDeleteSiteTicket(ticket))
  if (visible.length === 0) {
    return (
      <div className={CARD}>
        <EmptyState icon={Trash2} title={`${GLOSSARY.trash} خالی است`} />
      </div>
    )
  }
  return (
    <ul className={`${CARD} divide-y divide-slate-100`}>
      {visible.map((ticket) => (
        <li key={ticket.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium break-words text-slate-800">{ticket.title}</p>
            {ticket.deletedAt && (
              <p className="mt-0.5 text-xs text-slate-500">{`حذف در ${formatJalaliDateTime(ticket.deletedAt, 'short')}`}</p>
            )}
          </div>
          {confirmingId === ticket.id ? (
            <span role="group" aria-label="تایید حذف دائمی" className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-rose-700">برای همیشه حذف شود؟ این کار برگشت ندارد.</span>
              <button type="button" onClick={() => setConfirmingId(null)} className={buttonClass('ghost', 'sm')}>
                انصراف
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmingId(null)
                  await actions.purge(ticket)
                }}
                className={buttonClass('danger', 'sm')}
              >
                حذف دائمی
              </button>
            </span>
          ) : (
            <span className="flex gap-2">
              <button type="button" onClick={() => void actions.restore(ticket)} className={buttonClass('secondary', 'sm')}>
                <ArchiveRestore aria-hidden className="size-3.5" />
                بازیابی
              </button>
              {canPurgeSiteTicket && (
                <button type="button" onClick={() => setConfirmingId(ticket.id)} className={buttonClass('ghost', 'sm')}>
                  <Trash2 aria-hidden className="size-3.5" />
                  حذف دائمی
                </button>
              )}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}
