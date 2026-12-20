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
import { buttonClass, ChipToggle, INPUT, SegmentedControl } from '../ui'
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
  const assigneeId = useId()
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

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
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
          {view !== 'archive' && !isTrashOpen && (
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
          )}
        </div>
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

      {isTrashOpen ? (
        <LeadTrash leads={deleted} />
      ) : view === 'archive' ? (
        <LostArchive leads={archived} onOpen={onOpen} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="فیلتر منبع فروش" className="flex flex-wrap gap-1.5">
                <ChipToggle isSelected={source === 'all'} onClick={() => setSource('all')}>
                  همه منابع
                </ChipToggle>
                {SOURCES.map((option) => (
                  <ChipToggle
                    key={option}
                    isSelected={source === option}
                    onClick={() => setSource(source === option ? 'all' : option)}
                  >
                    {LEAD_SOURCE_LABELS[option]}
                  </ChipToggle>
                ))}
              </div>
              <label htmlFor={assigneeId} className="sr-only">
                فیلتر مسئول
              </label>
              <select
                id={assigneeId}
                value={assignee}
                onChange={(event) => {
                  const value = event.target.value
                  setAssignee(TEAM.find((user) => user.id === value)?.id ?? 'all')
                }}
                className={`${INPUT} w-auto min-w-36`}
              >
                <option value="all">همه مسئولان</option>
                {TEAM.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="relative w-full sm:w-72">
              <label htmlFor={searchId} className="sr-only">
                جستجو در سرنخ‌ها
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
                placeholder="جستجو در نام، تماس و درخواست"
                className={`${INPUT} ps-9`}
              />
            </div>
          </div>

          {view === 'board' ? (
            <PipelineBoard leads={leads} today={today} {...handlers} />
          ) : (
            <LeadTable leads={leads} today={today} onOpen={onOpen} />
          )}
        </>
      )}
    </div>
  )
}
