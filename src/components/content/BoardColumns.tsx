import { ChevronsLeftRight, ChevronsRightLeft, Inbox, Undo2 } from 'lucide-react'
import { useState } from 'react'
import type { ContentItem, ContentStage, ContentTrack, ISODate } from '../../types'
import { getStageLabel, getTrackStages, type QuickAction } from '../../utils/contentWorkflow'
import { toPersianDigits } from '../../utils/format'
import { EmptyState } from '../ui'
import { ContentCard } from './ContentCard'
import { getStageStep, getStageTheme, type StageTheme } from './stageTheme'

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
 * Kanban board: one fixed-width column per stage, scrolling sideways on small screens. Each column uses a
 * calm neutral shell with a crisp 2px top stage accent bar, icon and step number (`stageTheme.ts`).
 */
export function BoardColumns({ track, items, today, onOpen, onQuickAction }: BoardColumnsProps) {
  const [isPublishedCollapsed, setIsPublishedCollapsed] = useState(false)
  const stages = getTrackStages(track)

  return (
    <div className="relative -mx-4 sm:-mx-6 lg:-mx-8">
      <div className="thin-scrollbar snap-x snap-proximity overflow-x-auto overscroll-x-contain scroll-smooth px-4 pb-3 sm:px-6 lg:px-8">
        <div className="flex items-start gap-3">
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
          const stepText = step === null ? 'مسیر برگشت: ' : `مرحله ${toPersianDigits(step)}: `
          const staggerStyle = index < 6 ? { animationDelay: `${index * 50}ms` } : undefined

          if (isCollapsed) {
            return (
              <section key={stage} aria-label={label} style={staggerStyle} className="shrink-0 snap-start motion-safe:animate-card-in">
                <button
                  type="button"
                  aria-expanded={false}
                  onClick={() => setIsPublishedCollapsed(false)}
                  className={`flex min-h-48 w-12 flex-col items-center gap-3 overflow-hidden rounded-xl border pb-3 transition-colors hover:bg-surface ${theme.body}`}
                >
                  <div aria-hidden className={`h-[2px] w-full ${theme.topBar}`} />
                  <StepBadge step={step} theme={theme} />
                  <Icon aria-hidden className={`size-4 ${theme.iconColor}`} />
                  <span className="text-xs font-semibold text-ink [writing-mode:vertical-rl]">{label}</span>
                  <span className={`rounded-full border px-1.5 text-xs tabular-nums ${theme.count}`}>
                    {toPersianDigits(columnItems.length)}
                  </span>
                  <ChevronsLeftRight aria-hidden className="size-4 text-ink-muted" />
                  <span className="sr-only">باز کردن ستون</span>
                </button>
              </section>
            )
          }

          return (
            <section
              key={stage}
              aria-label={label}
              style={staggerStyle}
              className={`flex w-72 shrink-0 snap-start flex-col overflow-hidden rounded-xl border motion-safe:animate-card-in ${theme.body}`}
            >
              <div aria-hidden className={`h-[2px] w-full ${theme.topBar}`} />
              <header className={`flex min-h-12 items-center gap-2 border-b px-3 py-2 ${theme.header}`}>
                <StepBadge step={step} theme={theme} />
                <Icon aria-hidden className={`size-4 shrink-0 ${theme.iconColor}`} />
                <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">
                  <span className="sr-only">{stepText}</span>
                  {label}
                </h3>
                <span className={`rounded-full border px-2 text-xs font-medium tabular-nums ${theme.count}`}>
                  {toPersianDigits(columnItems.length)}
                  <span className="sr-only"> کارت</span>
                </span>
                {isCollapsible && (
                  <button
                    type="button"
                    aria-expanded
                    aria-label="جمع کردن ستون"
                    onClick={() => setIsPublishedCollapsed(true)}
                    className="-me-1.5 flex size-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface/70 hover:text-ink"
                  >
                    <ChevronsRightLeft aria-hidden className="size-4" />
                  </button>
                )}
              </header>
              <div className="flex min-h-24 flex-col gap-2.5 px-2 pt-2.5 pb-2">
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
                  <div className="rounded-lg border border-dashed border-edge-strong/60">
                    <EmptyState icon={Inbox} title="کارتی در این مرحله نیست" />
                  </div>
                )}
              </div>
            </section>
          )
        })}
      </div>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 end-0 w-10 bg-gradient-to-r from-canvas to-transparent"
      />
    </div>
  )
}
