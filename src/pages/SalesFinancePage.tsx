import { Handshake, Inbox, Landmark, MessagesSquare, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { B2BInboxTab } from '../components/sales/B2BInboxTab'
import { CompanyProposalModal, type CompanyProposalState } from '../components/sales/CompanyProposalModal'
import { FinanceLedgerTab } from '../components/sales/FinanceLedgerTab'
import { LeadDrawer, type LeadDrawerState } from '../components/sales/LeadDrawer'
import { MyExpensesTab } from '../components/sales/MyExpensesTab'
import { ReferralsTab } from '../components/sales/ReferralsTab'
import { SalesPipelineTab } from '../components/sales/SalesPipelineTab'
import { TabList, tabId, tabPanelId } from '../components/ui'
import { SALES_TAB_LABELS } from '../constants/labels'
import { useApp, useCurrentUser } from '../context/useApp'
import type { Lead, SalesTab } from '../types'
import { isActive } from '../utils/entities'
import { hasFullSalesAccess, resolveSalesTab, salesTabsFor } from '../utils/permissions'

const ID_PREFIX = 'sales'

const TAB_ICONS = {
  inbox: Inbox,
  pipeline: Handshake,
  ledger: Landmark,
  referrals: MessagesSquare,
  my_expenses: Wallet,
} as const

/**
 * فروش و مالی. Full sales access (`hasFullSalesAccess`) gets the B2B inbox, the follow-up desk and the ledger;
 * everyone else gets the referral desk (`معرفی مشتری و هزینه‌ها`): the inbox, their introduced customers and
 * their own expenses, with no figure of the team anywhere. The sub-tab on screen is derived while rendering
 * (`resolveSalesTab`), so after a switch of member not one frame of a tab they may not open is drawn.
 */
export function SalesFinancePage() {
  const { data, pendingOpenLeadId, clearPendingOpenLead, pendingSalesTab, clearPendingSalesTab } = useApp()
  const currentUser = useCurrentUser()
  const hasSalesAccess = hasFullSalesAccess(currentUser)
  // A tab asked for from elsewhere (dashboard) shows on arrival; otherwise every visit starts on the desk.
  const [requestedTab, setRequestedTab] = useState<SalesTab | null>(() => pendingSalesTab)
  const [drawer, setDrawer] = useState<LeadDrawerState | null>(null)
  const [proposal, setProposal] = useState<CompanyProposalState | null>(null)
  // Bumped by every deep link: the tab remounts, so a trash view or a filter left open never hides the target.
  const [linkVisit, setLinkVisit] = useState(0)
  const tab = resolveSalesTab(currentUser, requestedTab)

  useEffect(() => {
    if (!pendingSalesTab) return
    setRequestedTab(pendingSalesTab)
    setDrawer(null)
    setProposal(null)
    setLinkVisit((current) => current + 1)
    clearPendingSalesTab()
  }, [pendingSalesTab, clearPendingSalesTab])

  // A lead clicked elsewhere opens here, on the tab where it lives, in place of any drawer already open. A
  // waiting company opens in its proposal form for everyone; any other lead only for full sales access.
  useEffect(() => {
    if (!pendingOpenLeadId) return
    const lead = data.leads.find((candidate) => candidate.id === pendingOpenLeadId && isActive(candidate))
    if (lead && lead.stage === 'wednesday_review') {
      setRequestedTab('inbox')
      setDrawer(null)
      setProposal({ mode: 'edit', leadId: lead.id })
      setLinkVisit((current) => current + 1)
    } else if (lead && hasSalesAccess) {
      setRequestedTab('pipeline')
      setProposal(null)
      setDrawer({ mode: 'edit', leadId: lead.id })
      setLinkVisit((current) => current + 1)
    }
    clearPendingOpenLead()
  }, [pendingOpenLeadId, data.leads, clearPendingOpenLead, hasSalesAccess])

  const waitingCount = data.leads.filter(
    (lead) => isActive(lead) && lead.track === 'b2b' && lead.stage === 'wednesday_review',
  ).length

  const tabs = salesTabsFor(currentUser).map((value) => ({
    value,
    label: SALES_TAB_LABELS[value],
    icon: TAB_ICONS[value],
    ...(value === 'inbox' ? { count: waitingCount } : {}),
  }))

  const openLead = (lead: Lead) => {
    if (lead.stage === 'wednesday_review') setProposal({ mode: 'edit', leadId: lead.id })
    else if (hasSalesAccess) setDrawer({ mode: 'edit', leadId: lead.id })
  }

  return (
    <div className="space-y-5">
      <TabList
        label={hasSalesAccess ? 'بخش‌های فروش و مالی' : 'بخش‌های معرفی مشتری و هزینه‌ها'}
        idPrefix={ID_PREFIX}
        tabs={tabs}
        value={tab}
        onChange={setRequestedTab}
      />

      <div
        key={tab}
        role="tabpanel"
        id={tabPanelId(ID_PREFIX, tab)}
        aria-labelledby={tabId(ID_PREFIX, tab)}
        className="motion-safe:animate-view-in"
      >
        {tab === 'inbox' && (
          <B2BInboxTab key={linkVisit} onOpen={openLead} onCreate={() => setProposal({ mode: 'create' })} />
        )}
        {tab === 'pipeline' && hasSalesAccess && (
          <SalesPipelineTab
            key={linkVisit}
            onOpen={openLead}
            onCreate={(track) => setDrawer({ mode: 'create', track })}
          />
        )}
        {tab === 'ledger' && hasSalesAccess && <FinanceLedgerTab key={linkVisit} onOpenLead={openLead} />}
        {tab === 'referrals' && <ReferralsTab key={linkVisit} />}
        {tab === 'my_expenses' && <MyExpensesTab key={linkVisit} />}
      </div>

      {/* Keyed by the link too: a deep link to the lead already open still starts from a fresh form. */}
      {drawer && hasSalesAccess && <LeadDrawer key={linkVisit} state={drawer} onClose={() => setDrawer(null)} />}
      {proposal && (
        <CompanyProposalModal key={`proposal-${linkVisit}`} state={proposal} onClose={() => setProposal(null)} />
      )}
    </div>
  )
}
