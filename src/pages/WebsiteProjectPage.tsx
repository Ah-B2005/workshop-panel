import { CheckCircle2, ClipboardCopy, Globe, Plus, Trash2, Wrench } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { DialogHeader, Modal } from '../components/Dialog'
import { SiteHealthBar } from '../components/siteSupport/SiteHealthBar'
import { SiteSupportDrawer } from '../components/siteSupport/SiteSupportDrawer'
import { SiteTicketCreateForm } from '../components/siteSupport/SiteTicketCreateForm'
import { SiteArchiveList, SiteTicketBoard, SiteTrashList } from '../components/siteSupport/SiteTicketBoard'
import { useSiteTicketActions } from '../components/siteSupport/useSiteTicketActions'
import { buttonClass, CARD, EmptyState, TabList, tabId, tabPanelId } from '../components/ui'
import { SITE_SUPPORT_TITLE, WEBSITE_TAB_LABELS } from '../constants/labels'
import { useApp } from '../context/useApp'
import { usePermissions } from '../hooks/usePermissions'
import { useToast } from '../hooks/useToast'
import { useToday } from '../hooks/useToday'
import type { WebsiteTab } from '../types'
import { copyText } from '../utils/clipboard'
import { allSiteTickets, archivedSiteTickets, boardSiteTickets, trashedSiteTickets } from '../utils/siteSupport'
import { buildSiteMonthlyReport } from '../utils/websiteTemplates'
import { getWebsiteProject } from '../utils/websiteProject'

const ID_PREFIX = 'website'

/**
 * The newest link already applied (`WebsiteLink.nonce` is never reused). A page that mounts again later (the
 * member went elsewhere and came back) starts from it, so an old link never applies twice.
 */
let appliedLinkNonce = 0

/**
 * پشتیبانی سایت: the employer's requests, fixes and upkeep of the live site. The health bar, the four-stage
 * board, `آرشیو سایت` (done tickets of earlier months) and the trash. No figure in Toman anywhere.
 * The route itself is clamped in `AppContext` for a member who may not see the module.
 */
export function WebsiteProjectPage() {
  const { data, pendingWebsiteLink: link } = useApp()
  const { canAccessSite } = usePermissions()
  const today = useToday()
  const actions = useSiteTicketActions()
  const toast = useToast()
  const [tab, setTab] = useState<WebsiteTab>('board')
  const [openTicketId, setOpenTicketId] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [seenNonce, setSeenNonce] = useState(() => appliedLinkNonce)

  // A link from the dashboard, the calendar or a toast: applied once, while rendering. Whatever was open closes.
  if (link && link.nonce > seenNonce) {
    setSeenNonce(link.nonce)
    setTab(link.tab)
    setOpenTicketId(link.ticketId)
    setIsCreating(false)
  }
  useEffect(() => {
    if (link) appliedLinkNonce = Math.max(appliedLinkNonce, link.nonce)
  }, [link])

  if (!canAccessSite) return null
  const project = getWebsiteProject(data)
  if (!project) return <NoSite />

  const all = allSiteTickets(data)
  const live = all.filter((ticket) => !ticket.deletedAt)
  const board = boardSiteTickets(live, today)
  const archive = archivedSiteTickets(live, today)
  const trash = trashedSiteTickets(all)

  const tabs = [
    { value: 'board', label: WEBSITE_TAB_LABELS.board, icon: Wrench, count: board.filter((t) => t.stage !== 'done').length },
    { value: 'archive', label: WEBSITE_TAB_LABELS.archive, icon: CheckCircle2, count: archive.length },
    { value: 'trash', label: WEBSITE_TAB_LABELS.trash, icon: Trash2, count: trash.length },
  ] as const

  const copyReport = async () => {
    const isCopied = await copyText(buildSiteMonthlyReport(live, today))
    if (isCopied) toast.success('گزارش پشتیبانی این ماه کپی شد.')
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  return (
    <div className="space-y-5">
      <SiteHealthBar />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge-subtle pb-2.5">
        <div className="min-w-0 flex-1">
          <TabList label={`بخش‌های ${SITE_SUPPORT_TITLE}`} idPrefix={ID_PREFIX} tabs={tabs} value={tab} onChange={setTab} />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {tab === 'board' && (
            <button type="button" onClick={copyReport} className={buttonClass('secondary', 'sm')}>
              <ClipboardCopy aria-hidden className="size-3.5" />
              کپی گزارش پشتیبانی این ماه
            </button>
          )}
          <button type="button" onClick={() => setIsCreating(true)} className={`${buttonClass('primary', 'sm')} shrink-0`}>
            <Plus aria-hidden className="size-3.5" />
            درخواست جدید
          </button>
        </div>
      </div>

      <div
        key={tab}
        role="tabpanel"
        id={tabPanelId(ID_PREFIX, tab)}
        aria-labelledby={tabId(ID_PREFIX, tab)}
        className="motion-safe:animate-view-in"
      >
        {tab === 'board' && (
          <SiteTicketBoard tickets={board} today={today} actions={actions} onOpen={setOpenTicketId} />
        )}
        {tab === 'archive' && <SiteArchiveList tickets={archive} onOpen={setOpenTicketId} />}
        {tab === 'trash' && <SiteTrashList tickets={trash} actions={actions} />}
      </div>

      {openTicketId && <SiteSupportDrawer ticketId={openTicketId} onClose={() => setOpenTicketId(null)} />}
      {isCreating && <CreateTicketModal onClose={() => setIsCreating(false)} />}
      {actions.overlay}
    </div>
  )
}

function CreateTicketModal({ onClose }: { onClose: () => void }) {
  const titleId = useId()
  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader
        titleId={titleId}
        title="درخواست جدید سایت"
        subtitle="در «۱. ثبت درخواست» ثبت می‌شود."
        onClose={onClose}
      />
      <SiteTicketCreateForm onDone={onClose} />
    </Modal>
  )
}

/** Only when the site record itself is missing (a clean start): offer a fresh one. */
function NoSite() {
  const { create } = useApp()
  const toast = useToast()
  const start = async () => {
    try {
      await create('websiteProjects', {
        title: 'سایت کارگاه پرینت سه‌بعدی',
        status: 'active',
        archivedAt: null,
        launchedAt: null,
        pages: [],
        deliverables: [],
        revisions: [],
      })
      toast.success(`${SITE_SUPPORT_TITLE} آماده شد.`)
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
    }
  }
  return (
    <div className={CARD}>
      <EmptyState
        icon={Globe}
        title="سایتی ثبت نشده است"
        description="سایت را ثبت کنید تا درخواست‌های کارفرما، اصلاحات و نگهداری آن را پیگیری کنید."
        action={
          <button type="button" onClick={start} className={buttonClass('primary', 'sm')}>
            <Plus aria-hidden className="size-3.5" />
            ثبت سایت
          </button>
        }
      />
    </div>
  )
}
