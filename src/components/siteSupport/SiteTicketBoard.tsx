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
import { ExternalLinkChip, MemberChip } from '../website/WebsiteParts'
import type { useSiteTicketActions } from './useSiteTicketActions'

type Actions = ReturnType<typeof useSiteTicketActions>

const COLUMN_ACCENTS: Record<SiteTicketStage, string> = {
  requested: 'bg-ink-muted',
  in_progress: 'bg-accent',
  client_review: 'bg-tone-sky-dot',
  done: 'bg-tone-emerald-dot',
}

/**
 * `بورد پشتیبانی`: the four stages side by side (one column at a time on a phone). `tickets` are the board's:
 * live, and done ones only while their approval month lasts (`boardSiteTickets`).
 */
export function SiteTicketBoard({
  tickets,
  today,
  actions,
  onOpen,
}: {
  tickets: readonly SiteTicket[]
  today: ISODate
  actions: Actions
  onOpen: (ticketId: string) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {SITE_TICKET_STAGES.map((stage, index) => {
          const column = ticketsInStage(tickets, stage)
          return (
            <section
              key={stage}
              aria-label={SITE_TICKET_STAGE_STEP_LABELS[stage]}
              style={index < 6 ? { animationDelay: `${index * 50}ms` } : undefined}
              className={`${CARD} motion-safe:animate-card-in flex min-w-0 flex-col overflow-hidden`}
            >
              <div aria-hidden className={`h-[2px] w-full ${COLUMN_ACCENTS[stage]}`} />
              <header className="flex items-center gap-2 border-b border-edge-subtle px-3 py-2.5">
                <span aria-hidden className={`size-2 rounded-full ${COLUMN_ACCENTS[stage]}`} />
                <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                  {SITE_TICKET_STAGE_STEP_LABELS[stage]}
                </h3>
                <span className="shrink-0 rounded-full border border-edge bg-subtle px-2 text-xs text-ink-secondary tabular-nums">
                  {toPersianDigits(column.length)}
                </span>
              </header>
              {column.length === 0 ? (
                stage === 'done' ? (
                  <div className="py-2">
                    <EmptyState
                      icon={CheckCircle2}
                      title="هنوز کاری تایید نشده"
                      description="کارهای تاییدشده این ماه اینجا قرار می‌گیرند."
                    />
                  </div>
                ) : (
                  <p className="px-3 py-6 text-center text-xs text-ink-muted">موردی نیست</p>
                )
              ) : (
                <ul className="flex flex-col gap-2 px-2 pt-2.5 pb-2">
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
      className={`studio-card-hover rounded-lg border bg-surface p-3 shadow-card ${
        isUrgent ? 'border-tone-amber-border' : 'border-edge'
      }`}
    >
      <button type="button" onClick={onOpen} className="block w-full text-start">
        <p className="text-sm font-medium break-words text-ink">{ticket.title || 'بدون عنوان'}</p>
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
          <span className="text-xs text-ink-muted">{`تایید: ${formatJalali(siteTicketCompletedOn(ticket), 'short')}`}</span>
        )}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <MemberChip userId={ticket.assigneeId} />
        <span className="ms-auto flex gap-1.5">
          {primary ? (
            <button
              type="button"
              onClick={primary.kind === 'run' ? primary.run : onOpen}
              className={`${buttonClass('tonal', 'sm')} min-w-[88px] justify-center`}
            >
              {primary.label}
            </button>
          ) : (
            <button type="button" onClick={onOpen} className={`${buttonClass('ghost', 'sm')} min-w-[88px] justify-center`}>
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
  return (
    <StatusPill tone={pill.tone === 'sky' ? 'slate' : pill.tone} variant={pill.tone === 'sky' ? 'ghost' : 'tonal'}>
      {pill.label}
    </StatusPill>
  )
}

/** `آرشیو سایت`: done tickets of earlier Jalali months, newest month first. Read through the drawer. */
export function SiteArchiveList({ tickets, onOpen }: { tickets: readonly SiteTicket[]; onOpen: (id: string) => void }) {
  const toast = useToast()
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
  const copyMonth = async (monthKey: string, monthTickets: readonly SiteTicket[]) => {
    const isCopied = await copyText(buildSiteMonthlyReport(monthTickets, `${monthKey}-15`))
    if (isCopied) toast.success(`گزارش ${formatJalaliMonthKey(monthKey)} کپی شد.`)
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }
  return (
    <div className="space-y-4">
      {archiveMonthKeys(tickets).map((key) => {
        const month = tickets
          .filter((ticket) => jalaliMonthKeyOf(siteTicketCompletedOn(ticket)) === key)
          .sort((a, b) => (siteTicketCompletedOn(b) ?? '').localeCompare(siteTicketCompletedOn(a) ?? ''))
        return (
          <section key={key} aria-label={formatJalaliMonthKey(key)} className={`${CARD} overflow-hidden`}>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-edge-subtle px-4 py-2.5">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">{formatJalaliMonthKey(key)}</h3>
                <span className="rounded-full border border-edge bg-subtle px-2 text-xs text-ink-secondary tabular-nums">
                  {toPersianDigits(month.length)}
                </span>
              </div>
              <button type="button" onClick={() => void copyMonth(key, month)} className={buttonClass('secondary', 'sm')}>
                <ClipboardCopy aria-hidden className="size-3.5" />
                کپی گزارش این ماه
              </button>
            </header>
            <ul className="divide-y divide-edge-subtle">
              {month.map((ticket) => {
                const badge = siteRevisionBadge(ticket)
                return (
                  <li key={ticket.id} className="studio-row-hover flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
                    <button type="button" onClick={() => onOpen(ticket.id)} className="min-w-0 flex-1 text-start">
                      <span className="block text-sm font-medium break-words text-ink">{ticket.title}</span>
                      <span className="mt-0.5 block text-xs text-ink-muted">
                        {`${SITE_TICKET_CATEGORY_LABELS[ticket.category]} · ${SITE_REQUEST_SOURCE_LABELS[ticket.requestSource]} · تایید: ${formatJalali(siteTicketCompletedOn(ticket), 'short')}`}
                      </span>
                    </button>
                    {badge && <StatusPill tone="amber" variant="ghost">{badge}</StatusPill>}
                    {ticket.changedPageUrl ? (
                      <ExternalLinkChip url={ticket.changedPageUrl} label="صفحه تغییریافته" />
                    ) : (
                      ticket.isGlobalChange && <StatusPill tone="sky">{SITE_GLOBAL_CHANGE_LABEL}</StatusPill>
                    )}
                    <MemberChip userId={ticket.assigneeId} />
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
    <ul className={`${CARD} divide-y divide-edge-subtle`}>
      {visible.map((ticket) => (
        <li key={ticket.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium break-words text-ink">{ticket.title}</p>
            {ticket.deletedAt && (
              <p className="mt-0.5 text-xs text-ink-muted">{`حذف در ${formatJalaliDateTime(ticket.deletedAt, 'short')}`}</p>
            )}
          </div>
          {confirmingId === ticket.id ? (
            <span role="group" aria-label="تایید حذف دائمی" className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-tone-crimson-text">برای همیشه حذف شود؟ این کار برگشت ندارد.</span>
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
                <button
                  type="button"
                  onClick={() => setConfirmingId(ticket.id)}
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-edge px-3 text-xs font-medium whitespace-nowrap text-tone-crimson-text transition-[background-color,border-color,color] duration-150 hover:border-tone-crimson-border hover:bg-tone-crimson-bg/60 sm:min-h-8"
                >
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
