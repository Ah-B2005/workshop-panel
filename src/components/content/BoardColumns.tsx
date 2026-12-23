import { Eye, EyeOff, FileSearch, Inbox, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useCurrentUser } from '../../context/useApp'
import type { ContentItem, ContentStage, ContentTrack, ISODate, UserId } from '../../types'
import { getStageLabel, getTrackStages, type QuickAction } from '../../utils/contentWorkflow'
import { toPersianDigits } from '../../utils/format'
import { diffDaysISO } from '../../utils/jalali'
import { AccordionSection, buttonClass, CARD, EmptyState } from '../ui'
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

function isCardOverdue(item: ContentItem, today: ISODate): boolean {
  if (item.stage === 'published') return false
  if (item.stageDeadline && diffDaysISO(today, item.stageDeadline) < 0) return true
  if (!item.isReserveContent && item.publishDate && diffDaysISO(today, item.publishDate) < 0) return true
  return false
}

/**
 * Mobile default (Option A): open stages with actionable work assigned to the signed-in member;
 * collapse `published` and empty stages. Falls back to the first non-empty non-`published` stage
 * so the board never starts completely shut. Always includes a deep-linked `expandedStage`.
 */
function initialMobileOpenStages(
  stages: readonly ContentStage[],
  items: readonly ContentItem[],
  userId: UserId,
  expandedStage: ContentStage | null,
): Set<ContentStage> {
  const open = new Set<ContentStage>()
  for (const stage of stages) {
    if (stage === 'published') continue
    const stageItems = items.filter((item) => item.stage === stage)
    if (stageItems.some((item) => item.assigneeId === userId)) open.add(stage)
  }
  if (open.size === 0) {
    const fallback = stages.find(
      (stage) => stage !== 'published' && items.some((item) => item.stage === stage),
    )
    if (fallback) open.add(fallback)
  }
  if (expandedStage && stages.includes(expandedStage)) open.add(expandedStage)
  return open
}

interface BoardColumnsProps {
  track: ContentTrack
  items: readonly ContentItem[]
  /** Active items in this track (current month, excluding reserves) before member/search filters. */
  totalTrackCount?: number
  /** Whether a member filter or search query is narrowing `items`. */
  hasActiveFilters?: boolean
  today: ISODate
  /** Optional stage forced open on mobile and visible on desktop when arriving from a card deep link. */
  expandedStage?: ContentStage | null
  onOpen: (item: ContentItem) => void
  onQuickAction: (item: ContentItem, action: QuickAction) => void
}

/** The step number, or the return mark of the side branch. Decorative: the heading says the same in words. */
function StepBadge({ step, theme, compact = false }: { step: number | null; theme: StageTheme; compact?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums ${
        compact ? 'size-[18px] text-[10px]' : 'size-6 text-xs'
      } ${theme.badge}`}
    >
      {step === null ? (
        <Undo2 className={compact ? 'size-2.5' : 'size-3.5'} strokeWidth={2.5} />
      ) : (
        toPersianDigits(step)
      )}
    </span>
  )
}

/**
 * Production board:
 * - Mobile (`< md`): vertical stack of multi-open collapsible stage accordions with count/overdue summaries.
 * - Desktop (`>= md`): slim horizontal Stage Rail above adaptive equal-height Kanban columns (no vertical strips).
 */
export function BoardColumns({
  track,
  items,
  totalTrackCount = items.length,
  hasActiveFilters = false,
  today,
  expandedStage = null,
  onOpen,
  onQuickAction,
}: BoardColumnsProps) {
  const currentUser = useCurrentUser()
  const stages = getTrackStages(track)

  // Session-only manual override map: `true` = visible, `false` = hidden.
  // Deep-linked `expandedStage` seeds as explicitly visible so consecutive deep links always reveal it.
  const [manualVisible, setManualVisible] = useState<ReadonlyMap<ContentStage, boolean>>(() => {
    const initial = new Map<ContentStage, boolean>()
    if (expandedStage && stages.includes(expandedStage)) initial.set(expandedStage, true)
    return initial
  })
  const [mobileOpen, setMobileOpen] = useState<ReadonlySet<ContentStage>>(() =>
    initialMobileOpenStages(stages, items, currentUser.id, expandedStage),
  )

  const stageData = stages.map((stage) => {
    const columnItems = sortColumn(
      stage,
      items.filter((item) => item.stage === stage),
    )
    const overdueCount = columnItems.filter((item) => isCardOverdue(item, today)).length
    return {
      stage,
      columnItems,
      overdueCount,
      label: getStageLabel(track, stage),
      theme: getStageTheme(track, stage),
      step: getStageStep(track, stage),
    }
  })

  // Desktop smart visibility: manual override wins; otherwise show non-`published` stages that have cards.
  const isDesktopVisible = (stage: ContentStage, count: number): boolean => {
    const override = manualVisible.get(stage)
    if (override !== undefined) return override
    return stage !== 'published' && count > 0
  }

  const visibleStages = stageData.filter((entry) => isDesktopVisible(entry.stage, entry.columnItems.length))
  const allDesktopVisible = visibleStages.length === stageData.length
  const useScrollLayout = visibleStages.length >= 5

  const toggleDesktop = (stage: ContentStage, currentlyVisible: boolean) => {
    setManualVisible((current) => {
      const next = new Map(current)
      next.set(stage, !currentlyVisible)
      return next
    })
  }

  const toggleAllDesktop = () => {
    if (allDesktopVisible) {
      setManualVisible(new Map())
    } else {
      setManualVisible(new Map(stages.map((stage) => [stage, true])))
    }
  }

  const showStagesWithCards = () => {
    const hasActiveNonPublished = stageData.some(
      (entry) => entry.stage !== 'published' && entry.columnItems.length > 0,
    )
    if (hasActiveNonPublished) {
      setManualVisible(new Map())
      return
    }
    const next = new Map<ContentStage, boolean>()
    for (const entry of stageData) {
      if (entry.columnItems.length > 0) next.set(entry.stage, true)
    }
    setManualVisible(next)
  }

  const toggleMobile = (stage: ContentStage) => {
    setMobileOpen((current) => {
      const next = new Set(current)
      if (next.has(stage)) next.delete(stage)
      else next.add(stage)
      return next
    })
  }

  const allMobileOpen = stages.every((stage) => mobileOpen.has(stage))
  const openMobileCount = stages.filter((stage) => mobileOpen.has(stage)).length
  const toggleAllMobile = () => {
    setMobileOpen(allMobileOpen ? new Set<ContentStage>() : new Set<ContentStage>(stages))
  }

  return (
    <>
      {/* Mobile (< md): vertical stack of collapsible stage accordions */}
      <div className="space-y-2.5 md:hidden">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <p className="text-xs font-medium text-ink-muted tabular-nums">
            {toPersianDigits(`${openMobileCount} از ${stages.length} مرحله باز`)}
          </p>
          <button
            type="button"
            onClick={toggleAllMobile}
            className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-medium text-accent-text transition-[background-color,color] duration-150 hover:bg-accent-soft"
          >
            {allMobileOpen ? 'بستن همه' : 'باز کردن همه'}
          </button>
        </div>

        {stageData.map(({ stage, columnItems, overdueCount, label, theme, step }, index) => {
          const Icon = theme.icon
          const isOpen = mobileOpen.has(stage)
          const stepText = step === null ? 'مسیر برگشت: ' : `مرحله ${toPersianDigits(step)}: `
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
                    <StepBadge step={step} theme={theme} />
                    <Icon aria-hidden className={`size-4 shrink-0 ${theme.iconColor}`} />
                  </>
                }
                title={
                  <>
                    <span className="sr-only">{stepText}</span>
                    {label}
                  </>
                }
                summary={
                  <>
                    {overdueCount > 0 && (
                      <span
                        title={toPersianDigits(`${overdueCount} مورد گذشته از ددلاین`)}
                        className="inline-flex items-center gap-1 rounded-full border border-tone-crimson-border bg-tone-crimson-bg px-2 py-0.5 text-[11px] leading-4 font-medium text-tone-crimson-text tabular-nums"
                      >
                        <span aria-hidden className="size-1.5 rounded-full bg-tone-crimson-dot" />
                        {toPersianDigits(overdueCount)}
                        <span className="sr-only"> معوقه</span>
                      </span>
                    )}
                    <span className={`rounded-full border px-2 text-xs font-medium tabular-nums ${theme.count}`}>
                      {toPersianDigits(columnItems.length)}
                      <span className="sr-only"> کارت</span>
                    </span>
                  </>
                }
              >
                <div className="flex flex-col gap-2.5">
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
              </AccordionSection>
            </div>
          )
        })}
      </div>

      {/* Desktop (>= md): slim horizontal Stage Rail + adaptive equal-height Kanban row */}
      <div className="hidden space-y-3 md:block">
        <div
          role="group"
          aria-label="نمایش و پنهان کردن مراحل بورد"
          className="thin-scrollbar flex flex-nowrap items-center justify-start gap-1 overflow-x-auto rounded-xl border border-edge bg-surface/40 p-1"
        >
          {stageData.map(({ stage, columnItems, overdueCount, label, theme, step }) => {
            const isVisible = isDesktopVisible(stage, columnItems.length)
            const hasCards = columnItems.length > 0
            return (
              <button
                key={stage}
                type="button"
                aria-pressed={isVisible}
                onClick={() => toggleDesktop(stage, isVisible)}
                className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-xs whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                  isVisible
                    ? 'border-edge-strong bg-elevated font-semibold text-ink shadow-card'
                    : hasCards
                      ? 'border-edge bg-surface/50 font-medium text-ink-secondary hover:border-edge-strong hover:bg-surface hover:text-ink'
                      : 'border-transparent bg-transparent font-medium text-ink-muted/75 hover:border-edge hover:bg-surface/40 hover:text-ink-secondary'
                }`}
              >
                <StepBadge step={step} theme={theme} compact />
                <span>{label}</span>
                {overdueCount > 0 && (
                  <span
                    title={toPersianDigits(`${overdueCount} مورد گذشته از ددلاین`)}
                    className="inline-flex size-1.5 shrink-0 rounded-full bg-tone-crimson-dot"
                  >
                    <span className="sr-only">{toPersianDigits(`${overdueCount} معوقه`)}</span>
                  </span>
                )}
                <span
                  className={`rounded-full px-1 text-[11px] leading-4 tabular-nums ${
                    isVisible
                      ? 'bg-subtle text-ink-secondary'
                      : hasCards
                        ? 'bg-subtle/60 text-ink-muted'
                        : 'text-ink-muted/70'
                  }`}
                >
                  {toPersianDigits(columnItems.length)}
                </span>
              </button>
            )
          })}
          <button
            type="button"
            onClick={toggleAllDesktop}
            className="ms-auto inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-xs font-medium whitespace-nowrap text-accent-text transition-[background-color,border-color,color,transform] duration-150 hover:border-accent-border hover:bg-accent-soft active:scale-[0.97]"
          >
            <Eye aria-hidden className="size-3.5" />
            {allDesktopVisible ? 'فقط مراحل فعال' : 'نمایش همه'}
          </button>
        </div>

        {visibleStages.length === 0 ? (
          <div className={`${CARD} stage-col-enter`}>
            {totalTrackCount === 0 ? (
              <EmptyState
                icon={Inbox}
                title="در این ماه هنوز محتوایی ثبت نشده"
                description="برای شروع از دکمه «+ محتوای جدید» استفاده کنید یا یکی از مراحل نوار بالا را روشن کنید."
              />
            ) : hasActiveFilters && items.length === 0 ? (
              <EmptyState
                icon={FileSearch}
                title="با فیلتر یا جستجوی فعلی موردی پیدا نشد"
                description="فیلتر مسئول یا عبارت جستجو را تغییر دهید."
              />
            ) : (
              <EmptyState
                icon={EyeOff}
                title="همه ستون‌های دارای کارت پنهان شده‌اند"
                description="برای دیدن کارت‌ها، مراحل فعال را دوباره نمایش دهید."
                action={
                  <button type="button" onClick={showStagesWithCards} className={buttonClass('secondary', 'sm')}>
                    <Eye aria-hidden className="size-3.5" />
                    نمایش مراحل دارای کارت
                  </button>
                }
              />
            )}
          </div>
        ) : (
          <div className={useScrollLayout ? 'relative -mx-4 sm:-mx-6 lg:-mx-8' : ''}>
            <div
              className={
                useScrollLayout
                  ? 'thin-scrollbar snap-x snap-proximity overflow-x-auto overscroll-x-contain scroll-smooth px-4 pb-3 sm:px-6 lg:px-8'
                  : ''
              }
            >
              <div className="flex items-stretch gap-3">
                {visibleStages.map(({ stage, columnItems, overdueCount, label, theme, step }, index) => {
                  const Icon = theme.icon
                  const stepText = step === null ? 'مسیر برگشت: ' : `مرحله ${toPersianDigits(step)}: `
                  const staggerStyle = index < 6 ? { animationDelay: `${index * 45}ms` } : undefined

                  return (
                    <section
                      key={stage}
                      aria-label={label}
                      style={staggerStyle}
                      className={`stage-col-enter flex flex-col overflow-hidden rounded-xl border ${
                        useScrollLayout ? 'w-72 shrink-0 snap-start' : 'min-w-[17rem] max-w-[26rem] flex-1'
                      } ${theme.body}`}
                    >
                      <div aria-hidden className={`h-[2px] w-full ${theme.topBar}`} />
                      <header className={`flex min-h-12 items-center gap-2 border-b px-3 py-2 ${theme.header}`}>
                        <StepBadge step={step} theme={theme} />
                        <Icon aria-hidden className={`size-4 shrink-0 ${theme.iconColor}`} />
                        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">
                          <span className="sr-only">{stepText}</span>
                          {label}
                        </h3>
                        {overdueCount > 0 && (
                          <span
                            title={toPersianDigits(`${overdueCount} مورد گذشته از ددلاین`)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-tone-crimson-border bg-tone-crimson-bg px-1.5 py-0.5 text-[11px] leading-4 font-medium text-tone-crimson-text tabular-nums"
                          >
                            <span aria-hidden className="size-1.5 rounded-full bg-tone-crimson-dot" />
                            {toPersianDigits(overdueCount)}
                            <span className="sr-only"> معوقه</span>
                          </span>
                        )}
                        <span className={`shrink-0 rounded-full border px-2 text-xs font-medium tabular-nums ${theme.count}`}>
                          {toPersianDigits(columnItems.length)}
                          <span className="sr-only"> کارت</span>
                        </span>
                        <button
                          type="button"
                          aria-label={stage === 'published' ? 'جمع کردن ستون' : `پنهان کردن ستون ${label}`}
                          title="پنهان کردن ستون"
                          onClick={() => toggleDesktop(stage, true)}
                          className="-me-1.5 flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface/70 hover:text-ink"
                        >
                          <EyeOff aria-hidden className="size-3.5" />
                        </button>
                      </header>
                      <div className="flex min-h-24 flex-1 flex-col gap-2.5 px-2 pt-2.5 pb-2">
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
            {useScrollLayout && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 end-0 w-10 bg-gradient-to-r from-canvas to-transparent"
              />
            )}
          </div>
        )}
      </div>
    </>
  )
}
