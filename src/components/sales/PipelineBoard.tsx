import { ArrowLeft, ChevronsLeftRight, ChevronsRightLeft } from 'lucide-react'
import { Fragment, useState, type DragEvent } from 'react'
import { SALES_STAGE_STEP_LABELS, SALES_STAGES } from '../../constants/labels'
import type { ISODate, Lead, SalesStage } from '../../types'
import { getOrderDay } from '../../utils/financeSelectors'
import { toPersianDigits } from '../../utils/format'
import { isAllowedLeadTransition } from '../../utils/permissions'
import { salesStageOf, salesStepOf } from '../../utils/salesWorkflow'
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

/**
 * The four sales stages as columns, styled like بورد تولید. A card can be dragged to another column by whoever
 * may change it; the drop goes through the same `onMove` as the buttons, so `۴. سفارش قطعی` always opens the
 * order gate first and a cancelled gate leaves the card where it was. Keyboard and touch use the buttons and
 * the drawer. `سفارش قطعی` can be folded away.
 */
export function PipelineBoard({
  leads,
  today,
  ...handlers
}: LeadCardHandlers & { leads: readonly Lead[]; today: ISODate }) {
  const [isWonCollapsed, setIsWonCollapsed] = useState(false)
  const [dragging, setDragging] = useState<{ id: string; from: SalesStage } | null>(null)
  const [overStage, setOverStage] = useState<SalesStage | null>(null)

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
    <div className="thin-scrollbar -mx-4 snap-x snap-proximity overflow-x-auto overscroll-x-contain px-4 pb-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="flex items-start gap-1">
        {SALES_STAGES.map((stage, index) => {
          const columnLeads = sortColumn(
            stage,
            leads.filter((lead) => salesStageOf(lead) === stage),
          )
          const label = SALES_STAGE_STEP_LABELS[stage]
          const theme = SALES_STAGE_THEMES[stage]
          const Icon = theme.icon
          const step = salesStepOf(stage)
          const isCollapsed = stage === 'won' && isWonCollapsed
          const isDropTarget = overStage === stage
          const dropRing = isDropTarget ? 'ring-2 ring-indigo-500/60 ring-offset-2 ring-offset-slate-100' : ''
          const connector =
            index > 0 ? (
              <div aria-hidden className="flex h-12 w-5 shrink-0 items-center justify-center">
                <ArrowLeft className="size-4 text-slate-400" />
              </div>
            ) : null

          if (isCollapsed) {
            return (
              <Fragment key={stage}>
                {connector}
                <section aria-label={label} className="shrink-0 snap-start" {...dropHandlers(stage)}>
                  <button
                    type="button"
                    aria-expanded={false}
                    onClick={() => setIsWonCollapsed(false)}
                    className={`flex min-h-48 w-12 flex-col items-center gap-3 rounded-xl border py-3 transition-colors hover:bg-white ${theme.body} ${dropRing}`}
                  >
                    <span
                      aria-hidden
                      className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${theme.badge}`}
                    >
                      {toPersianDigits(step)}
                    </span>
                    <Icon aria-hidden className={`size-4 ${theme.iconColor}`} />
                    <span className="text-xs font-semibold text-slate-800 [writing-mode:vertical-rl]">{label}</span>
                    <span className={`rounded-full px-1.5 text-xs ring-1 tabular-nums ${theme.count}`}>
                      {toPersianDigits(columnLeads.length)}
                    </span>
                    <ChevronsLeftRight aria-hidden className="size-4 text-slate-500" />
                    <span className="sr-only">باز کردن ستون</span>
                  </button>
                </section>
              </Fragment>
            )
          }

          return (
            <Fragment key={stage}>
              {connector}
              <section
                aria-label={label}
                className={`flex w-72 shrink-0 snap-start flex-col overflow-hidden rounded-xl border transition-shadow ${theme.body} ${dropRing}`}
                {...dropHandlers(stage)}
              >
                <header className={`flex min-h-12 items-center gap-2 border-b px-3 py-2 ${theme.header}`}>
                  <span
                    aria-hidden
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${theme.badge}`}
                  >
                    {toPersianDigits(step)}
                  </span>
                  <Icon aria-hidden className={`size-4 shrink-0 ${theme.iconColor}`} />
                  <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">{label}</h3>
                  <span className={`rounded-full px-2 text-xs font-medium ring-1 tabular-nums ${theme.count}`}>
                    {toPersianDigits(columnLeads.length)}
                    <span className="sr-only"> مورد</span>
                  </span>
                  {stage === 'won' && (
                    <button
                      type="button"
                      aria-expanded
                      aria-label="جمع کردن ستون"
                      onClick={() => setIsWonCollapsed(true)}
                      className="-me-1.5 flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-white/70 hover:text-slate-800"
                    >
                      <ChevronsRightLeft aria-hidden className="size-4" />
                    </button>
                  )}
                </header>
                <div className="flex min-h-24 flex-col gap-2 p-2">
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
                    <p className="rounded-lg border border-dashed border-slate-300/70 px-3 py-6 text-center text-xs text-slate-500">
                      موردی در این مرحله نیست
                    </p>
                  )}
                </div>
              </section>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
