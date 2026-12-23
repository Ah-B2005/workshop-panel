import { Inbox } from 'lucide-react'
import { useState, type DragEvent } from 'react'
import { SALES_STAGE_STEP_LABELS, SALES_STAGES } from '../../constants/labels'
import { useCurrentUser } from '../../context/useApp'
import type { ISODate, Lead, SalesStage, UserId } from '../../types'
import { getOrderDay } from '../../utils/financeSelectors'
import { toPersianDigits } from '../../utils/format'
import { diffDaysISO } from '../../utils/jalali'
import { isAllowedLeadTransition } from '../../utils/permissions'
import { salesStageOf, salesStepOf } from '../../utils/salesWorkflow'
import { AccordionSection, EmptyState } from '../ui'
import { LeadCard, type LeadCardHandlers } from './LeadCard'
import { SALES_STAGE_THEMES } from './salesStageTheme'

/** Soonest follow-up first in the working columns; the newest order first in `سفارش قطعی`. */
function sortColumn(stage: SalesStage, leads: Lead[]): Lead[] {
  if (stage === 'won') {
    const dayOf = (lead: Lead) => getOrderDay(lead) ?? ''
    return leads.sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || b.updatedAt.localeCompare(a.updatedAt))
  }
  const dueOf = (lead: Lead) => lead.followUpDate ?? '9999'
  return leads.sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || b.updatedAt.localeCompare(a.updatedAt))
}

function isLeadOverdue(lead: Lead, stage: SalesStage, today: ISODate): boolean {
  if (stage === 'won') return false
  return Boolean(lead.followUpDate && diffDaysISO(today, lead.followUpDate) < 0)
}

function initialMobileOpenStages(
  leads: readonly Lead[],
  userId: UserId,
): Set<SalesStage> {
  const open = new Set<SalesStage>()
  for (const stage of SALES_STAGES) {
    if (stage === 'won') continue
    if (leads.some((lead) => salesStageOf(lead) === stage && lead.assigneeId === userId)) {
      open.add(stage)
    }
  }
  if (open.size === 0) {
    const fallback = SALES_STAGES.find(
      (stage) => stage !== 'won' && leads.some((lead) => salesStageOf(lead) === stage),
    )
    if (fallback) open.add(fallback)
  }
  return open
}

/**
 * The four sales stages:
 * - Mobile (`< md`): vertical multi-open collapsible `AccordionSection` stack with overdue/count summaries.
 * - Desktop (`>= md`): balanced full-width 3-column equal grid for active stages, plus `۴. سفارش قطعی` below
 *   as a full-width horizontal `AccordionSection` (collapsed by default). Zero horizontal scroll, zero vertical strips.
 */
export function PipelineBoard({
  leads,
  today,
  ...handlers
}: LeadCardHandlers & { leads: readonly Lead[]; today: ISODate }) {
  const currentUser = useCurrentUser()
  const [isWonOpen, setIsWonOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState<ReadonlySet<SalesStage>>(() =>
    initialMobileOpenStages(leads, currentUser.id),
  )
  const [dragging, setDragging] = useState<{ id: string; from: SalesStage } | null>(null)
  const [overStage, setOverStage] = useState<SalesStage | null>(null)

  const stageData = SALES_STAGES.map((stage) => {
    const columnLeads = sortColumn(
      stage,
      leads.filter((lead) => salesStageOf(lead) === stage),
    )
    const overdueCount = columnLeads.filter((lead) => isLeadOverdue(lead, stage, today)).length
    return {
      stage,
      columnLeads,
      overdueCount,
      label: SALES_STAGE_STEP_LABELS[stage],
      theme: SALES_STAGE_THEMES[stage],
      step: salesStepOf(stage),
    }
  })

  const activeStages = stageData.filter((entry) => entry.stage !== 'won')
  const wonStage = stageData.find((entry) => entry.stage === 'won')

  const toggleMobile = (stage: SalesStage) => {
    setMobileOpen((current) => {
      const next = new Set(current)
      if (next.has(stage)) next.delete(stage)
      else next.add(stage)
      return next
    })
  }

  const allMobileOpen = SALES_STAGES.every((stage) => mobileOpen.has(stage))
  const openMobileCount = SALES_STAGES.filter((stage) => mobileOpen.has(stage)).length
  const toggleAllMobile = () => {
    setMobileOpen(allMobileOpen ? new Set<SalesStage>() : new Set<SalesStage>(SALES_STAGES))
  }

  const endDrag = () => {
    setDragging(null)
    setOverStage(null)
  }

  const canDropOn = (stage: SalesStage) =>
    dragging !== null && dragging.from !== stage && isAllowedLeadTransition(dragging.from, stage)

  const dropHandlers = (stage: SalesStage) => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!canDropOn(stage)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      if (overStage !== stage) setOverStage(stage)
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOverStage(null)
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      const id = dragging?.id ?? event.dataTransfer.getData('text/plain')
      const lead = leads.find((candidate) => candidate.id === id)
      endDrag()
      if (lead && salesStageOf(lead) !== stage) handlers.onMove(lead, stage)
    },
  })

  return (
    <>
      {/* Mobile (< md): vertical stack of collapsible stage accordions */}
      <div className="space-y-2.5 md:hidden">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <p className="text-xs font-medium text-ink-muted tabular-nums">
            {toPersianDigits(`${openMobileCount} از ${SALES_STAGES.length} مرحله باز`)}
          </p>
          <button
            type="button"
            onClick={toggleAllMobile}
            className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-medium text-accent-text transition-[background-color,color] duration-150 hover:bg-accent-soft"
          >
            {allMobileOpen ? 'بستن همه' : 'باز کردن همه'}
          </button>
        </div>

        {stageData.map(({ stage, columnLeads, overdueCount, label, theme, step }, index) => {
          const Icon = theme.icon
          const isOpen = mobileOpen.has(stage)
          const staggerStyle = index < 6 ? { animationDelay: `${index * 45}ms` } : undefined

          return (
            <div key={stage} style={staggerStyle} className="motion-safe:animate-card-in">
              <AccordionSection
                isOpen={isOpen}
                onToggle={() => toggleMobile(stage)}
                headerMinHeightClass="min-h-12"
                className={theme.body}
                headerClassName={theme.header}
                bodyClassName="px-2 pt-2.5 pb-2"
                topBar={<div aria-hidden className={`h-[2px] w-full ${theme.topBar}`} />}
                leading={
                  <>
                    <span
                      aria-hidden
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${theme.badge}`}
                    >
                      {toPersianDigits(step)}
                    </span>
                    <Icon aria-hidden className={`size-4 shrink-0 ${theme.iconColor}`} />
                  </>
                }
                title={label}
                summary={
                  <>
                    {overdueCount > 0 && (
                      <span
                        title={toPersianDigits(`${overdueCount} پیگیری معوق`)}
                        className="inline-flex items-center gap-1 rounded-full border border-tone-crimson-border bg-tone-crimson-bg px-2 py-0.5 text-[11px] leading-4 font-medium text-tone-crimson-text tabular-nums"
                      >
                        <span aria-hidden className="size-1.5 rounded-full bg-tone-crimson-dot" />
                        {toPersianDigits(overdueCount)}
                        <span className="sr-only"> معوق</span>
                      </span>
                    )}
                    <span className={`rounded-full border px-2 text-xs font-medium tabular-nums ${theme.count}`}>
                      {toPersianDigits(columnLeads.length)}
                      <span className="sr-only"> مورد</span>
                    </span>
                  </>
                }
              >
                <div className="flex flex-col gap-2.5">
                  {columnLeads.length > 0 ? (
                    columnLeads.map((lead) => (
                      <LeadCard key={lead.id} lead={lead} today={today} {...handlers} />
                    ))
                  ) : (
                    <div className="rounded-lg border border-dashed border-edge-strong/60">
                      <EmptyState icon={Inbox} title="موردی در این مرحله نیست" />
                    </div>
                  )}
                </div>
              </AccordionSection>
            </div>
          )
        })}
      </div>

      {/* Desktop (>= md): balanced 3-column active grid + full-width collapsible `سفارش قطعی` below */}
      <div className="hidden space-y-4 md:block">
        <div className="grid grid-cols-3 items-stretch gap-4">
          {activeStages.map(({ stage, columnLeads, overdueCount, label, theme, step }, index) => {
            const Icon = theme.icon
            const isDropTarget = overStage === stage
            const dropRing = isDropTarget ? 'ring-2 ring-accent-ring ring-offset-2 ring-offset-canvas' : ''
            const staggerStyle = index < 6 ? { animationDelay: `${index * 50}ms` } : undefined

            return (
              <section
                key={stage}
                aria-label={label}
                style={staggerStyle}
                className={`flex min-w-0 flex-col overflow-hidden rounded-xl border transition-shadow motion-safe:animate-card-in ${theme.body} ${dropRing}`}
                {...dropHandlers(stage)}
              >
                <div aria-hidden className={`h-[2px] w-full ${theme.topBar}`} />
                <header className={`flex min-h-12 items-center gap-2 border-b px-3 py-2 ${theme.header}`}>
                  <span
                    aria-hidden
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${theme.badge}`}
                  >
                    {toPersianDigits(step)}
                  </span>
                  <Icon aria-hidden className={`size-4 shrink-0 ${theme.iconColor}`} />
                  <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">{label}</h3>
                  {overdueCount > 0 && (
                    <span
                      title={toPersianDigits(`${overdueCount} پیگیری معوق`)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-tone-crimson-border bg-tone-crimson-bg px-1.5 py-0.5 text-[11px] leading-4 font-medium text-tone-crimson-text tabular-nums"
                    >
                      <span aria-hidden className="size-1.5 rounded-full bg-tone-crimson-dot" />
                      {toPersianDigits(overdueCount)}
                      <span className="sr-only"> معوق</span>
                    </span>
                  )}
                  <span className={`shrink-0 rounded-full border px-2 text-xs font-medium tabular-nums ${theme.count}`}>
                    {toPersianDigits(columnLeads.length)}
                    <span className="sr-only"> مورد</span>
                  </span>
                </header>
                <div className="flex min-h-24 flex-1 flex-col gap-2.5 px-2.5 pt-2.5 pb-2.5">
                  {columnLeads.length > 0 ? (
                    columnLeads.map((lead) => (
                      <LeadCard
                        key={lead.id}
                        lead={lead}
                        today={today}
                        {...handlers}
                        onDragStart={(dragged) => setDragging({ id: dragged.id, from: salesStageOf(dragged) as SalesStage })}
                        onDragEnd={endDrag}
                      />
                    ))
                  ) : (
                    <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-edge-strong/60">
                      <EmptyState icon={Inbox} title="موردی در این مرحله نیست" />
                    </div>
                  )}
                </div>
              </section>
            )
          })}
        </div>

        {wonStage && (
          <div
            {...dropHandlers('won')}
            className={
              overStage === 'won'
                ? 'rounded-xl ring-2 ring-accent-ring ring-offset-2 ring-offset-canvas'
                : undefined
            }
          >
            <AccordionSection
              isOpen={isWonOpen}
              onToggle={() => setIsWonOpen((current) => !current)}
              headerMinHeightClass="min-h-12"
              className={`shadow-card ${wonStage.theme.body}`}
              headerClassName={`px-4 ${wonStage.theme.header}`}
              bodyClassName="p-3"
              topBar={<div aria-hidden className={`h-[2px] w-full ${wonStage.theme.topBar}`} />}
              leading={
                <>
                  <span
                    aria-hidden
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${wonStage.theme.badge}`}
                  >
                    {toPersianDigits(wonStage.step)}
                  </span>
                  <wonStage.theme.icon aria-hidden className={`size-4 shrink-0 ${wonStage.theme.iconColor}`} />
                </>
              }
              title={wonStage.label}
              summary={
                <span className={`rounded-full border px-2 text-xs font-medium tabular-nums ${wonStage.theme.count}`}>
                  {toPersianDigits(wonStage.columnLeads.length)}
                  <span className="sr-only"> مورد</span>
                </span>
              }
            >
              {wonStage.columnLeads.length > 0 ? (
                <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {wonStage.columnLeads.map((lead) => (
                    <LeadCard
                      key={lead.id}
                      lead={lead}
                      today={today}
                      {...handlers}
                      onDragStart={(dragged) => setDragging({ id: dragged.id, from: salesStageOf(dragged) as SalesStage })}
                      onDragEnd={endDrag}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-edge-strong/60 px-4 py-6 text-center text-xs text-ink-muted">
                  هنوز سفارش قطعی در این بازه ثبت نشده است.
                </div>
              )}
            </AccordionSection>
          </div>
        )}
      </div>
    </>
  )
}
