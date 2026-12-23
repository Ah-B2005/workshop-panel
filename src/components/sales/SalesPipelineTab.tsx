import { Archive, Columns3, List, Plus, Search, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { GLOSSARY, LEAD_SOURCE_LABELS, LEAD_TRACK_LABELS, LOST_ARCHIVE_LABEL } from '../../constants/labels'
import { TEAM } from '../../constants/team'
import { useApp } from '../../context/useApp'
import { useReferralCopy } from '../../hooks/useReferralCopy'
import { useToday } from '../../hooks/useToday'
import type { Lead, LeadSource, LeadTrack, LostReason, UserId } from '../../types'
import { isActive } from '../../utils/entities'
import { normalizeSearchText, toPersianDigits } from '../../utils/format'
import { getDueReorders, searchableLeadText } from '../../utils/leadWorkflow'
import { isLostLead, isPipelineLead } from '../../utils/salesWorkflow'
import { buttonClass, ChipToggle, INPUT, SegmentedControl, SELECT_AUTO } from '../ui'
import { UserAvatar } from '../UserAvatar'
import { LeadTable } from './LeadTable'
import { LeadTrash } from './LeadTrash'
import { LostArchive } from './LostArchive'
import { PipelineBoard } from './PipelineBoard'
import { ReorderBanner } from './ReorderBanner'
import { useLeadMove } from './useLeadMove'

type TrackFilter = LeadTrack | 'all'
type ViewMode = 'board' | 'list' | 'archive'

const SOURCES = Object.keys(LEAD_SOURCE_LABELS) as LeadSource[]

interface SalesPipelineTabProps {
  onOpen: (lead: Lead) => void
  onCreate: (track: LeadTrack) => void
}

/**
 * میز پیگیری و فروش: every lead past the Wednesday review, companies and urgent customers alike, on four
 * columns or a list; `بایگانی ناموفق` keeps what did not work out, apart from the trash. Moves from the cards
 * and drag and drop go through `useLeadMove`, so stage 4 always opens the order gate.
 */
export function SalesPipelineTab({ onOpen, onCreate }: SalesPipelineTabProps) {
  const { data } = useApp()
  const today = useToday()
  const copyReferral = useReferralCopy()
  const move = useLeadMove()
  const searchId = useId()
  const sourceId = useId()
  const [track, setTrack] = useState<TrackFilter>('all')
  const [view, setView] = useState<ViewMode>('board')
  const [source, setSource] = useState<LeadSource | 'all'>('all')
  const [assignee, setAssignee] = useState<UserId | 'all'>('all')
  const [query, setQuery] = useState('')
  const [isTrashOpen, setIsTrashOpen] = useState(false)

  const deleted = data.leads.filter((lead) => !isActive(lead))
  const archived = data.leads.filter(isLostLead)
  const dueReorders = getDueReorders(data.leads, today)
  const normalizedQuery = normalizeSearchText(query)
  const leads = data.leads.filter(
    (lead) =>
      isPipelineLead(lead) &&
      (track === 'all' || lead.track === track) &&
      (source === 'all' || lead.source === source) &&
      (assignee === 'all' || lead.assigneeId === assignee) &&
      (!normalizedQuery || searchableLeadText(lead).includes(normalizedQuery)),
  )

  const handlers = {
    onOpen,
    onMove: (lead: Lead, stage: Parameters<typeof move.requestMove>[1]) => move.requestMove(lead, stage),
    onArchive: (lead: Lead, defaultLostReason?: LostReason) => move.requestArchive(lead, { defaultLostReason }),
    onCopyReferral: (lead: Lead) => void copyReferral(lead),
  }

  return (
    <div className="space-y-4">
      {move.overlay}
      <ReorderBanner leads={dueReorders} onOpen={onOpen} />

      {/* Guaranteed 2-row studio desktop toolbar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 xl:flex-nowrap">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 xl:flex-nowrap">
            <div className="max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <SegmentedControl
                label="نوع نمایش"
                value={isTrashOpen ? 'board' : view}
                onChange={(value) => {
                  setView(value)
                  setIsTrashOpen(false)
                }}
                options={[
                  { value: 'board', label: 'نمای بورد', icon: Columns3 },
                  { value: 'list', label: 'نمای فهرستی', icon: List },
                  { value: 'archive', label: LOST_ARCHIVE_LABEL, icon: Archive, count: archived.length },
                ]}
              />
            </div>
            {view !== 'archive' && !isTrashOpen && (
              <>
                <span aria-hidden className="hidden h-5 w-px bg-edge xl:inline-block" />
                <div className="max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <SegmentedControl
                    label="نوع سرنخ"
                    value={track}
                    onChange={setTrack}
                    options={[
                      { value: 'all', label: 'همه' },
                      { value: 'b2b', label: LEAD_TRACK_LABELS.b2b },
                      { value: 'b2c', label: LEAD_TRACK_LABELS.b2c },
                    ]}
                  />
                </div>
              </>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 xl:flex-nowrap">
            <button
              type="button"
              aria-pressed={isTrashOpen}
              onClick={() => setIsTrashOpen((current) => !current)}
              className={
                isTrashOpen
                  ? 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-edge-strong bg-elevated px-3 text-xs font-semibold whitespace-nowrap text-ink shadow-card transition-[background-color,border-color,color] duration-150 sm:min-h-8'
                  : buttonClass('secondary', 'sm')
              }
            >
              <Trash2 aria-hidden className="size-3.5" />
              {toPersianDigits(`${GLOSSARY.trash} (${deleted.length})`)}
            </button>
            <button
              type="button"
              onClick={() => onCreate(track === 'b2b' ? 'b2b' : 'b2c')}
              className={buttonClass('primary')}
            >
              <Plus aria-hidden className="size-4" />
              {`${GLOSSARY.lead} جدید`}
            </button>
          </div>
        </div>

        {!isTrashOpen && view !== 'archive' && (
          <div className="flex flex-wrap items-center justify-between gap-2 xl:flex-nowrap">
            <div className="flex min-w-0 flex-wrap items-center gap-2 xl:flex-nowrap">
              <div role="group" aria-label="فیلتر مسئول" className="flex flex-wrap items-center gap-1.5 xl:flex-nowrap">
                <ChipToggle isSelected={assignee === 'all'} onClick={() => setAssignee('all')}>
                  <span className="shrink-0 whitespace-nowrap">همه تیم</span>
                </ChipToggle>
                {TEAM.map((user) => (
                  <ChipToggle
                    key={user.id}
                    isSelected={assignee === user.id}
                    onClick={() => setAssignee(assignee === user.id ? 'all' : user.id)}
                  >
                    <UserAvatar user={user} size="sm" isDecorative />
                    <span className="shrink-0 whitespace-nowrap">{user.name}</span>
                  </ChipToggle>
                ))}
              </div>
              <span aria-hidden className="hidden h-5 w-px bg-edge xl:inline-block" />
              <label htmlFor={sourceId} className="sr-only">
                فیلتر منبع فروش
              </label>
              <select
                id={sourceId}
                value={source}
                onChange={(event) => {
                  const val = event.target.value
                  setSource(val === 'all' ? 'all' : (val as LeadSource))
                }}
                className={`${SELECT_AUTO} w-[136px] shrink-0 sm:min-h-9 sm:text-xs`}
              >
                <option value="all">همه منابع</option>
                {SOURCES.map((option) => (
                  <option key={option} value={option}>
                    {LEAD_SOURCE_LABELS[option]}
                  </option>
                ))}
              </select>
            </div>
            <div className="relative w-full shrink-0 sm:w-64 xl:w-56">
              <label htmlFor={searchId} className="sr-only">
                جستجو در سرنخ‌ها
              </label>
              <Search
                aria-hidden
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
              />
              <input
                id={searchId}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="جستجو در نام و تماس"
                className={`${INPUT} ps-9`}
              />
            </div>
          </div>
        )}
      </div>

      <div key={isTrashOpen ? 'trash' : view} className="panel-enter">
        {isTrashOpen ? (
          <LeadTrash leads={deleted} />
        ) : view === 'archive' ? (
          <LostArchive leads={archived} onOpen={onOpen} />
        ) : view === 'board' ? (
          <PipelineBoard leads={leads} today={today} {...handlers} />
        ) : (
          <LeadTable leads={leads} today={today} onOpen={onOpen} />
        )}
      </div>
    </div>
  )
}
