import { ArrowLeft, ArrowLeftRight, ChevronsLeftRight, ChevronsRightLeft, Undo2 } from 'lucide-react'
import { Fragment, useState } from 'react'
import type { ContentItem, ContentStage, ContentTrack, ISODate } from '../../types'
import { getStageLabel, getTrackStages, type QuickAction } from '../../utils/contentWorkflow'
import { toPersianDigits } from '../../utils/format'
import { ContentCard } from './ContentCard'
import { getStageConnector, getStageStep, getStageTheme, type StageConnector, type StageTheme } from './stageTheme'

/** Overdue and soonest first; published cards newest first. */
function sortColumn(stage: ContentStage, items: ContentItem[]): ContentItem[] {
  if (stage === 'published') {
    const publishedOf = (item: ContentItem) => item.publishedAt ?? item.publishDate ?? item.updatedAt
    return items.sort((a, b) => publishedOf(b).localeCompare(publishedOf(a)))
  }
  const dueOf = (item: ContentItem) => item.stageDeadline ?? item.publishDate ?? '9999'
  return items.sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || b.updatedAt.localeCompare(a.updatedAt))
}

interface BoardColumnsProps {
  track: ContentTrack
  items: readonly ContentItem[]
  today: ISODate
  onOpen: (item: ContentItem) => void
  onQuickAction: (item: ContentItem, action: QuickAction) => void
}

/** The step number, or the return mark of the side branch. Decorative: the heading says the same in words. */
function StepBadge({ step, theme }: { step: number | null; theme: StageTheme }) {
  return (
    <span
      aria-hidden
      className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${theme.badge}`}
    >
      {step === null ? <Undo2 className="size-3.5" strokeWidth={2.5} /> : toPersianDigits(step)}
    </span>
  )
}

/**
 * Between two headers: `←` along the main line (RTL, so the flow runs toward the end edge), a two-way mark
 * into `نیاز به اصلاح` (a card goes there from review and comes back), and an empty gap after it.
 */
function FlowConnector({ kind }: { kind: StageConnector }) {
  return (
    <div aria-hidden className="flex h-12 w-5 shrink-0 items-center justify-center">
      {kind === 'forward' && <ArrowLeft className="size-4 text-slate-400" />}
      {kind === 'return' && <ArrowLeftRight className="size-4 text-rose-400" />}
    </div>
  )
}

/**
 * Kanban board: one fixed-width column per stage, scrolling sideways on small screens. Each column wears its
 * stage's colour, icon and step number (`stageTheme.ts`) so the production line reads at a glance.
 */
export function BoardColumns({ track, items, today, onOpen, onQuickAction }: BoardColumnsProps) {
  const [isPublishedCollapsed, setIsPublishedCollapsed] = useState(false)
  const stages = getTrackStages(track)

  return (
    <div className="thin-scrollbar -mx-4 snap-x snap-proximity overflow-x-auto overscroll-x-contain scroll-smooth px-4 pb-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="flex items-start gap-1">
        {stages.map((stage, index) => {
          const columnItems = sortColumn(
            stage,
            items.filter((item) => item.stage === stage),
          )
          const label = getStageLabel(track, stage)
          const theme = getStageTheme(track, stage)
          const step = getStageStep(track, stage)
          const Icon = theme.icon
          const isCollapsible = stage === 'published'
          const isCollapsed = isCollapsible && isPublishedCollapsed
          const connector = index > 0 ? <FlowConnector kind={getStageConnector(stages[index - 1], stage)} /> : null
          const stepText = step === null ? 'مسیر برگشت: ' : `مرحله ${toPersianDigits(step)}: `

          if (isCollapsed) {
            return (
              <Fragment key={stage}>
                {connector}
                <section aria-label={label} className="shrink-0 snap-start">
                  <button
                    type="button"
                    aria-expanded={false}
                    onClick={() => setIsPublishedCollapsed(false)}
                    className={`flex min-h-48 w-12 flex-col items-center gap-3 rounded-xl border py-3 transition-colors hover:bg-white ${theme.body}`}
                  >
                    <StepBadge step={step} theme={theme} />
                    <Icon aria-hidden className={`size-4 ${theme.iconColor}`} />
                    <span className="text-xs font-semibold text-slate-800 [writing-mode:vertical-rl]">{label}</span>
                    <span className={`rounded-full px-1.5 text-xs ring-1 tabular-nums ${theme.count}`}>
                      {toPersianDigits(columnItems.length)}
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
                className={`flex w-72 shrink-0 snap-start flex-col overflow-hidden rounded-xl border ${theme.body}`}
              >
                <header className={`flex min-h-12 items-center gap-2 border-b px-3 py-2 ${theme.header}`}>
                  <StepBadge step={step} theme={theme} />
                  <Icon aria-hidden className={`size-4 shrink-0 ${theme.iconColor}`} />
                  <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">
                    <span className="sr-only">{stepText}</span>
                    {label}
                  </h3>
                  <span className={`rounded-full px-2 text-xs font-medium ring-1 tabular-nums ${theme.count}`}>
                    {toPersianDigits(columnItems.length)}
                    <span className="sr-only"> کارت</span>
                  </span>
                  {isCollapsible && (
                    <button
                      type="button"
                      aria-expanded
                      aria-label="جمع کردن ستون"
                      onClick={() => setIsPublishedCollapsed(true)}
                      className="-me-1.5 flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-white/70 hover:text-slate-800"
                    >
                      <ChevronsRightLeft aria-hidden className="size-4" />
                    </button>
                  )}
                </header>
                <div className="flex min-h-24 flex-col gap-2 p-2">
                  {columnItems.length > 0 ? (
                    columnItems.map((item) => (
                      <ContentCard
                        key={item.id}
                        item={item}
                        today={today}
                        onOpen={onOpen}
                        onQuickAction={onQuickAction}
                      />
                    ))
                  ) : (
                    <p className="rounded-lg border border-dashed border-slate-300/70 px-3 py-6 text-center text-xs text-slate-500">
                      کارتی در این مرحله نیست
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
