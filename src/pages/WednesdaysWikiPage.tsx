import { BookOpen, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { TabList, tabId, tabPanelId } from '../components/ui'
import { WednesdayMeetingTab } from '../components/wednesdays/WednesdayMeetingTab'
import { WikiTab } from '../components/wednesdays/WikiTab'
import { WEDNESDAYS_TAB_LABELS } from '../constants/labels'
import { useApp, useCurrentUser } from '../context/useApp'
import type { WednesdaysTab } from '../types'
import { isActive } from '../utils/entities'
import { canViewWikiNote } from '../utils/wikiAccess'

const ID_PREFIX = 'wednesdays'

function normalizeTab(value: string | null | undefined): WednesdaysTab {
  return value === 'wiki' ? 'wiki' : 'meeting'
}

/** چهارشنبه‌ها و دانش: the weekly session and the team's role-scoped knowledge base. */
export function WednesdaysWikiPage() {
  const { data, pendingWednesdaysTab, clearPendingWednesdaysTab } = useApp()
  const currentUser = useCurrentUser()
  const [tab, setTab] = useState<WednesdaysTab>(() => normalizeTab(pendingWednesdaysTab))

  // Consume and clear, so the request applies to this visit only (stale `phase0` normalizes to `meeting`).
  useEffect(() => {
    if (!pendingWednesdaysTab) return
    setTab(normalizeTab(pendingWednesdaysTab))
    clearPendingWednesdaysTab()
  }, [pendingWednesdaysTab, clearPendingWednesdaysTab])

  const waiting = data.leads.filter(
    (lead) => isActive(lead) && lead.track === 'b2b' && lead.stage === 'wednesday_review',
  ).length
  const visibleWikiCount = data.wiki.filter(
    (article) => isActive(article) && canViewWikiNote(currentUser, article),
  ).length
  const tabs = [
    { value: 'meeting', label: WEDNESDAYS_TAB_LABELS.meeting, icon: Users, count: waiting },
    { value: 'wiki', label: WEDNESDAYS_TAB_LABELS.wiki, icon: BookOpen, count: visibleWikiCount },
  ] as const

  return (
    <div className="space-y-5">
      <TabList label="بخش‌های چهارشنبه‌ها و دانش" idPrefix={ID_PREFIX} tabs={tabs} value={tab} onChange={setTab} />
      <div
        key={tab}
        role="tabpanel"
        id={tabPanelId(ID_PREFIX, tab)}
        aria-labelledby={tabId(ID_PREFIX, tab)}
        className="motion-safe:animate-view-in"
      >
        {tab === 'meeting' && <WednesdayMeetingTab />}
        {tab === 'wiki' && <WikiTab />}
      </div>
    </div>
  )
}
