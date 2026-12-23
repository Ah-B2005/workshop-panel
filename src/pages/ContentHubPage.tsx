import { BarChart3, Camera, KanbanSquare } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ContentDrawer, type ContentDrawerState } from '../components/ContentDrawer'
import { ProductionTab } from '../components/content/ProductionTab'
import { PublicationScheduleExport } from '../components/content/PublicationScheduleExport'
import { MonthlyAnalyticsTab } from '../components/MonthlyAnalyticsTab'
import { ShootingDayTab } from '../components/ShootingDayTab'
import { TabList, tabId, tabPanelId } from '../components/ui'
import { GLOSSARY } from '../constants/labels'
import { useApp } from '../context/useApp'
import type { ContentHubTab, ContentItem, ContentStage, ContentTrack } from '../types'
import { isActive } from '../utils/entities'

const TABS = [
  { value: 'board', label: GLOSSARY.kanban, icon: KanbanSquare },
  { value: 'shooting', label: GLOSSARY.shootingDay, icon: Camera },
  { value: 'analytics', label: 'آنالیز ماهانه', icon: BarChart3 },
] as const

const ID_PREFIX = 'content-hub'

/** مرکز محتوا: production board, shooting day and monthly analytics. */
export function ContentHubPage() {
  const {
    data,
    pendingOpenContentId,
    clearPendingOpenContent,
    pendingContentTab,
    clearPendingContentTab,
  } = useApp()
  // A sub-tab asked for from elsewhere (dashboard) shows on arrival; otherwise every visit starts on the board.
  const [tab, setTab] = useState<ContentHubTab>(() => pendingContentTab ?? 'board')
  const [track, setTrack] = useState<ContentTrack>('reels')
  const [drawer, setDrawer] = useState<ContentDrawerState | null>(null)
  // Bumped by every deep link: the tab remounts, so an open trash view or filter never hides the target.
  const [linkVisit, setLinkVisit] = useState(0)
  // Remember the deep-linked card's stage for this visit so mobile accordions auto-open it.
  const [deepLinkFocus, setDeepLinkFocus] = useState<{ visit: number; track: ContentTrack; stage: ContentStage } | null>(
    null,
  )

  // Consume and clear, so the request applies to this visit only. Whatever was open closes first.
  useEffect(() => {
    if (!pendingContentTab) return
    setTab(pendingContentTab)
    setDrawer(null)
    setDeepLinkFocus(null)
    setLinkVisit((current) => current + 1)
    clearPendingContentTab()
  }, [pendingContentTab, clearPendingContentTab])

  // A card clicked elsewhere (dashboard, toast) opens here in its own drawer, on its own track.
  useEffect(() => {
    if (!pendingOpenContentId) return
    const item = data.content.find(
      (candidate) => candidate.id === pendingOpenContentId && isActive(candidate),
    )
    if (item) {
      const nextVisit = linkVisit + 1
      setTab('board')
      setTrack(item.track)
      setDrawer({ mode: 'edit', contentId: item.id })
      setDeepLinkFocus({ visit: nextVisit, track: item.track, stage: item.stage })
      setLinkVisit(nextVisit)
    }
    clearPendingOpenContent()
  }, [pendingOpenContentId, data.content, linkVisit, clearPendingOpenContent])

  const openItem = (item: ContentItem) => setDrawer({ mode: 'edit', contentId: item.id })

  return (
    <div className="space-y-5">
      <TabList label="بخش‌های مرکز محتوا" idPrefix={ID_PREFIX} tabs={TABS} value={tab} onChange={setTab} />

      <div
        key={tab}
        role="tabpanel"
        id={tabPanelId(ID_PREFIX, tab)}
        aria-labelledby={tabId(ID_PREFIX, tab)}
        className="motion-safe:animate-view-in"
      >
        {tab === 'board' && (
          <ProductionTab
            key={linkVisit}
            track={track}
            onTrackChange={setTrack}
            onOpen={openItem}
            onCreate={() => setDrawer({ mode: 'create', track })}
            expandedStage={deepLinkFocus && deepLinkFocus.visit === linkVisit && deepLinkFocus.track === track ? deepLinkFocus.stage : null}
            expandedVisit={deepLinkFocus && deepLinkFocus.visit === linkVisit && deepLinkFocus.track === track ? deepLinkFocus.visit : 0}
            toolbarExtra={<PublicationScheduleExport />}
          />
        )}
        {tab === 'shooting' && <ShootingDayTab key={linkVisit} onOpen={openItem} />}
        {tab === 'analytics' && <MonthlyAnalyticsTab key={linkVisit} />}
      </div>

      {drawer && <ContentDrawer key={linkVisit} state={drawer} onClose={() => setDrawer(null)} />}
    </div>
  )
}
