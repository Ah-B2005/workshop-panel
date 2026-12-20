import { Building2, CalendarDays, Check, Hourglass, Inbox, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useId, useState } from 'react'
import { APPROVE_COMPANY_LABEL, AWAITING_DECISION_LABEL, GLOSSARY, LOST_ARCHIVE_LABEL } from '../../constants/labels'
import { findUser, TEAM } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToday } from '../../hooks/useToday'
import type { B2BLead, Lead, UserId } from '../../types'
import { isActive } from '../../utils/entities'
import { normalizeSearchText, toPersianDigits } from '../../utils/format'
import { formatJalali } from '../../utils/jalali'
import { searchableLeadText } from '../../utils/leadWorkflow'
import { getTargetWednesday } from '../../utils/meetingSession'
import { StatusPill } from '../StatusPill'
import { buttonClass, CARD, ChipToggle, EmptyState, INPUT } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { useCompanyTriage } from '../wednesdays/useCompanyTriage'
import { useMeetingSession } from '../wednesdays/useMeetingSession'
import { ContactChip } from './ContactChip'
import { LeadTrash } from './LeadTrash'
import { LostReasonModal } from './LostReasonModal'
import { ApproveCompanyModal } from './SalesRelayModals'

interface B2BInboxTabProps {
  onOpen: (lead: Lead) => void
  onCreate: () => void
}

/**
 * صندوق شرکت‌ها: companies the team proposed, waiting for a decision. Everyone may propose one and edit or
 * delete their own while it waits; approving or rejecting is for full sales access, here or in the Wednesday
 * session, on any day. A decision taken here is also written into this week's session, so the minutes list it.
 * Rejecting asks for a reason and files the company in `بایگانی ناموفق`, never in the trash. The session hook is
 * mounted once, here: every card shares its queue, so quick decisions never overwrite each other.
 */
export function B2BInboxTab({ onOpen, onCreate }: B2BInboxTabProps) {
  const { data } = useApp()
  const today = useToday()
  const searchId = useId()
  const { canMutateLead } = usePermissions()
  const { change } = useMeetingSession(getTargetWednesday(today))
  const decide = useCompanyTriage(change)
  const [suggester, setSuggester] = useState<UserId | 'all'>('all')
  const [query, setQuery] = useState('')
  const [isTrashOpen, setIsTrashOpen] = useState(false)
  const [approving, setApproving] = useState<B2BLead | null>(null)
  const [rejecting, setRejecting] = useState<B2BLead | null>(null)

  // Only what the member may restore: their own proposals, or every lead they may change.
  const deleted = data.leads.filter((lead) => !isActive(lead) && lead.track === 'b2b' && canMutateLead(lead))
  const waiting = data.leads.filter(
    (lead): lead is B2BLead => isActive(lead) && lead.track === 'b2b' && lead.stage === 'wednesday_review',
  )
  const normalizedQuery = normalizeSearchText(query)
  const visible = waiting
    .filter(
      (lead) =>
        (suggester === 'all' || lead.suggestedBy === suggester) &&
        (!normalizedQuery || searchableLeadText(lead).includes(normalizedQuery)),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">شرکت‌های پیشنهادی تیم در انتظار تصمیم جلسه چهارشنبه</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={isTrashOpen}
            onClick={() => setIsTrashOpen((current) => !current)}
            className={buttonClass(isTrashOpen ? 'primary' : 'secondary')}
          >
            <Trash2 aria-hidden className="size-4" />
            {toPersianDigits(`${GLOSSARY.trash} (${deleted.length})`)}
          </button>
          <button type="button" onClick={onCreate} className={buttonClass('primary')}>
            <Plus aria-hidden className="size-4" />
            معرفی شرکت جدید
          </button>
        </div>
      </div>

      {isTrashOpen ? (
        <LeadTrash leads={deleted} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="فیلتر معرفی‌کننده" className="flex flex-wrap gap-1.5">
              <ChipToggle isSelected={suggester === 'all'} onClick={() => setSuggester('all')}>
                همه
              </ChipToggle>
              {TEAM.map((user) => (
                <ChipToggle
                  key={user.id}
                  isSelected={suggester === user.id}
                  onClick={() => setSuggester(suggester === user.id ? 'all' : user.id)}
                >
                  <UserAvatar
                    user={user}
                    size="sm"
                    tone={suggester === user.id ? 'inverted' : 'default'}
                    isDecorative
                  />
                  {user.name}
                </ChipToggle>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <label htmlFor={searchId} className="sr-only">
                جستجو در شرکت‌ها
              </label>
              <Search
                aria-hidden
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              />
              <input
                id={searchId}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="جستجو در نام، صنعت و یادداشت"
                className={`${INPUT} ps-9`}
              />
            </div>
          </div>

          {visible.length > 0 ? (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((lead) => (
                <li key={lead.id}>
                  <InboxCard lead={lead} onOpen={onOpen} onApprove={setApproving} onReject={setRejecting} />
                </li>
              ))}
            </ul>
          ) : (
            <div className={CARD}>
              <EmptyState
                icon={Inbox}
                title={waiting.length > 0 ? 'شرکتی با این فیلترها پیدا نشد' : 'صندوق شرکت‌ها خالی است'}
                description={
                  waiting.length > 0
                    ? undefined
                    : 'هر شرکتی که اعضای تیم معرفی کنند تا تصمیم جلسه چهارشنبه اینجا می‌ماند.'
                }
                action={
                  waiting.length === 0 && (
                    <button type="button" onClick={onCreate} className={buttonClass('secondary', 'sm')}>
                      <Plus aria-hidden className="size-3.5" />
                      معرفی شرکت جدید
                    </button>
                  )
                }
              />
            </div>
          )}
        </>
      )}

      {approving && (
        <ApproveCompanyModal
          lead={approving}
          onCancel={() => setApproving(null)}
          onConfirm={async (input) => {
            const isDone = await decide(approving, 'approve', undefined, input)
            if (isDone) setApproving(null)
            return isDone
          }}
        />
      )}

      {rejecting && (
        <LostReasonModal
          title="رد کردن شرکت"
          subject={rejecting.companyName.trim() || 'بدون نام'}
          confirmLabel={`رد و انتقال به «${LOST_ARCHIVE_LABEL}»`}
          onCancel={() => setRejecting(null)}
          onConfirm={async (reason, note) => {
            const isDone = await decide(rejecting, 'reject', { reason, note })
            if (isDone) setRejecting(null)
            return isDone
          }}
        />
      )}
    </div>
  )
}

/**
 * One company waiting for a decision. The decision buttons show only to full sales access; everyone else sees
 * that the session will decide, and opens the proposal (theirs to edit while it waits, or read-only).
 */
function InboxCard({
  lead,
  onOpen,
  onApprove,
  onReject,
}: {
  lead: B2BLead
  onOpen: (lead: Lead) => void
  onApprove: (lead: B2BLead) => void
  onReject: (lead: B2BLead) => void
}) {
  const { canTriage, canMutateLead } = usePermissions()
  const suggester = findUser(lead.suggestedBy)
  const name = lead.companyName.trim() || 'بدون نام'

  return (
    <article className={`${CARD} flex h-full flex-col p-4`}>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100 ring-inset">
          <Building2 aria-hidden className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm leading-6 font-semibold break-words text-slate-900">
            <button type="button" onClick={() => onOpen(lead)} className="text-start hover:text-indigo-700">
              {name}
            </button>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {lead.industry.trim() && <StatusPill tone="slate">{lead.industry.trim()}</StatusPill>}
            <ContactChip value={lead.phone} />
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpen(lead)}
          aria-label={canMutateLead(lead) ? `ویرایش ${name}` : `مشاهده ${name}`}
          className="-me-1.5 -mt-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <Pencil aria-hidden className="size-4" />
        </button>
      </div>

      {(lead.request.trim() || lead.note.trim()) && (
        <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">{lead.request.trim() || lead.note.trim()}</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1">
          <CalendarDays aria-hidden className="size-3.5" />
          {formatJalali(lead.createdAt, 'long')}
        </span>
        {suggester && (
          <span className="inline-flex items-center gap-1.5">
            <UserAvatar user={suggester} size="sm" isDecorative />
            معرفی‌شده توسط: {suggester.name}
          </span>
        )}
      </div>

      <div className="mt-auto pt-4">
        {canTriage ? (
          <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => onApprove(lead)}
              className={`${buttonClass('primary', 'sm')} flex-1`}
            >
              <Check aria-hidden className="size-3.5" />
              {APPROVE_COMPANY_LABEL}
            </button>
            <button
              type="button"
              onClick={() => onReject(lead)}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium whitespace-nowrap text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50 sm:min-h-8"
            >
              <X aria-hidden className="size-3.5" />
              رد کردن
            </button>
          </div>
        ) : (
          <div className="flex items-center border-t border-slate-100 pt-3">
            <StatusPill tone="slate">
              <Hourglass aria-hidden className="size-3" />
              {AWAITING_DECISION_LABEL}
            </StatusPill>
          </div>
        )}
      </div>
    </article>
  )
}
