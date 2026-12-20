import { BookOpen, ListChecks, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { TabList, tabId, tabPanelId } from '../components/ui'
import { PhaseZeroTab } from '../components/wednesdays/PhaseZeroTab'
import { WednesdayMeetingTab } from '../components/wednesdays/WednesdayMeetingTab'
import { WikiTab } from '../components/wednesdays/WikiTab'
import { WEDNESDAYS_TAB_LABELS } from '../constants/labels'
import { useApp } from '../context/useApp'
import type { WednesdaysTab } from '../types'
import { isActive } from '../utils/entities'

const ID_PREFIX = 'wednesdays'

/** چهارشنبه‌ها و دانش: the weekly session, the Phase 0 checklist and the team's knowledge base. */
export function WednesdaysWikiPage() {
  const { data, pendingWednesdaysTab, clearPendingWednesdaysTab } = useApp()
  // A sub-tab asked for from elsewhere (calendar) shows on arrival; otherwise visits start on the meeting.
  const [tab, setTab] = useState<WednesdaysTab>(() => pendingWednesdaysTab ?? 'meeting')

  // Consume and clear, so the request applies to this visit only.
  useEffect(() => {
    if (!pendingWednesdaysTab) return
    setTab(pendingWednesdaysTab)
    clearPendingWednesdaysTab()
  }, [pendingWednesdaysTab, clearPendingWednesdaysTab])

  const waiting = data.leads.filter(
    (lead) => isActive(lead) && lead.track === 'b2b' && lead.stage === 'wednesday_review',
  ).length
  const tabs = [
    { value: 'meeting', label: WEDNESDAYS_TAB_LABELS.meeting, icon: Users, count: waiting },
    {
      value: 'phase0',
      label: WEDNESDAYS_TAB_LABELS.phase0,
      icon: ListChecks,
      count: data.phaseZero.filter((item) => isActive(item) && !item.isDone).length,
    },
    { value: 'wiki', label: WEDNESDAYS_TAB_LABELS.wiki, icon: BookOpen, count: data.wiki.filter(isActive).length },
  ] as const

  return (
    <div className="space-y-5">
      <TabList label="بخش‌های چهارشنبه‌ها و دانش" idPrefix={ID_PREFIX} tabs={tabs} value={tab} onChange={setTab} />
      <div role="tabpanel" id={tabPanelId(ID_PREFIX, tab)} aria-labelledby={tabId(ID_PREFIX, tab)}>
        {tab === 'meeting' && <WednesdayMeetingTab />}
        {tab === 'phase0' && <PhaseZeroTab />}
        {tab === 'wiki' && <WikiTab />}
      </div>
    </div>
  )
}
