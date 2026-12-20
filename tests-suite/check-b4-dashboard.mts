import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Batch 4, area 2: داشبورد امروز. The urgent feed per member (کارهای من, همه تیم, KPIs), the in-place drawers
// and their guards, the commit of unsaved drawer edits with a step, follow-up pills and the sales assignee picker.

const root = 'D:/Amir/3dprint-panel/src/'
const src = 'file:///D:/Amir/3dprint-panel/src/'
const J = await import(`${src}utils/jalali.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const team = await import(`${src}constants/team.ts`)
const schema = await import(`${src}services/schema.ts`)
const { buildUrgentFeed, urgentItemsFor, summarizeUrgent } = await import(`${src}utils/urgentFeed.ts`)
const { createSeedDatabase } = await import(`${src}services/seed.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}
const read = (path: string) => readFileSync(`${root}${path}`, 'utf8')

const today = J.todayISO()
const seed = createSeedDatabase(schema.DB_VERSION)
const beik = team.findUser('beik')!
const davari = team.findUser('davari')!
const jahangiri = team.findUser('jahangiri')!

/** The feed each member's dashboard builds: the same options the page passes. */
const feedOf = (user: any) =>
  buildUrgentFeed(seed, today, { includeSales: perms.hasFullSalesAccess(user), includeSite: perms.canAccessSiteSupport(user) })
// Ticket rows only: the seed's `سایت` tasks fall later this week, so whether they are urgent depends on the weekday.
const siteKeys = (items: any[]) => items.filter((item) => item.key.startsWith('site-')).map((item) => item.key).sort()

check('کارهای من: each member gets his own site rows; stage 3 is بیک‌محمدلو\'s, never overdue', () => {
  assert.deepEqual(siteKeys(urgentItemsFor(feedOf(beik), 'beik')), ['site-site-6', 'site-site-7'])
  assert.deepEqual(siteKeys(urgentItemsFor(feedOf(jahangiri), 'jahangiri')), ['site-site-1', 'site-site-4'])
  assert.deepEqual(siteKeys(urgentItemsFor(feedOf(davari), 'davari')), [])
  assert.equal(feedOf(davari).some((item: any) => item.category === 'website'), false, 'no سایت task either')
  for (const item of feedOf(beik).filter((row: any) => row.key === 'site-site-6' || row.key === 'site-site-7')) {
    assert.equal(item.tier, 'awaiting')
  }
})

check('همه تیم and KPIs: داوری\'s team view holds no site row, and his counts none', () => {
  const full = feedOf(beik)
  const davariFeed = feedOf(davari)
  assert.deepEqual(siteKeys(davariFeed), [])
  assert.ok(siteKeys(full).length >= 4)
  // The KPI counts the rows the member sees: what the site adds for others is not in his.
  const siteRows = full.filter((item: any) => item.category === 'website' && item.key.startsWith('site-')).length
  assert.ok(siteRows > 0)
  assert.equal(summarizeUrgent(davariFeed).total, davariFeed.length)
  assert.equal(davariFeed.some((item: any) => item.target.kind === 'website'), false)
  // جهانگیری has no sales rows (Batch 3), but his site rows.
  const jahangiriFeed = feedOf(jahangiri)
  assert.equal(jahangiriFeed.some((item: any) => item.category === 'sales'), false)
  assert.ok(jahangiriFeed.some((item: any) => item.target.kind === 'website'))
})

check('site rows: stage pill, فوری first, and the revision round as a rose pill', () => {
  const rows = feedOf(beik)
  const urgent = rows.find((item: any) => item.key === 'site-site-1')
  assert.deepEqual(urgent.stage, { label: 'فوری · ثبت درخواست', tone: 'amber' })
  assert.equal(urgent.title, 'پشتیبانی سایت: خطای ارسال فرم تماس در موبایل')
  assert.deepEqual(urgent.target, { kind: 'website', tab: 'board', ticketId: 'site-1' })
  const late = rows.find((item: any) => item.key === 'site-site-4')
  assert.deepEqual([late.tier, late.stage.label, late.badge], ['overdue', 'در حال انجام', undefined])
})

check('in-place drawers: content, lead and site open on the dashboard; each closes while rendering', () => {
  const page = read('pages/DashboardPage.tsx')
  assert.match(page, /type OpenRecord = \{ type: 'content' \| 'lead' \| 'site'; id: string \}/)
  // The live lookup decides during render, with the member's access, and the reset is not in an effect.
  assert.match(page, /if \(openRecord && !isOpenRecordLive\(data, openRecord, \{ hasSalesAccess, canAccessSite \}\)\) setOpenRecord\(null\)/)
  assert.match(page, /if \(record\.type === 'site'\) return access\.canAccessSite && findLiveSiteTicket\(data, record\.id\) !== null/)
  assert.match(page, /return access\.hasSalesAccess && data\.leads\.some/)
  assert.match(page, /openRecord\?\.type === 'lead' && hasSalesAccess && \(/)
  assert.match(page, /openRecord\?\.type === 'site' && canAccessSite && <SiteSupportDrawer/)
  // And again inside each drawer.
  assert.match(read('components/sales/LeadDrawer.tsx'), /const \{ hasSalesAccess \} = usePermissions\(\)\s+if \(!hasSalesAccess\) return null/)
  assert.match(read('components/siteSupport/SiteSupportDrawer.tsx'), /if \(!canAccessSite\) return null\s+const ticket = findLiveSiteTicket\(data, ticketId\)\s+if \(!ticket\) return null/)
  assert.equal(/useEffect\([^)]*setOpenRecord/.test(page), false)
})

check('unsaved drawer edits: committed with a step in one write, kept on screen when invalid or cancelled', () => {
  const site = read('components/siteSupport/SiteSupportDrawer.tsx')
  assert.match(site, /const patch = collectEdits\(\)\s+if \(!patch\) return\s+step\(ticket, \{ draftPatch:/)
  assert.match(site, /siteTicketDraftPatch\(\{ \.\.\.ticket, \.\.\.savedDraft \}, draft\)/)
  const actions = read('components/siteSupport/useSiteTicketActions.tsx')
  assert.match(actions, /\.\.\.draftPatch, \.\.\.stagePatch|\.\.\.options\.draftPatch/)
  const content = read('components/ContentDrawer.tsx')
  assert.match(content, /move\(item, draft\.stage, \{ draftPatch: edit\.patch, onDone: onClose \}\)/)
  // A dirty drawer asks before closing instead of dropping the edits.
  for (const text of [site, content]) assert.match(text, /if \(isDirty && !isSaving\) setIsConfirmingClose\(true\)/)
})

check('follow-up pills: فردا, ۳ روز دیگر, هفته آینده from the local day', () => {
  const drawer = read('components/sales/LeadDrawer.tsx')
  const labelsSrc = readFileSync('D:/Amir/3dprint-panel/src/constants/labels.ts', 'utf8')
  assert.match(labelsSrc, /\{ label: 'فردا', days: 1 \},\s+\{ label: '۲ روز دیگر', days: 2 \},\s+\{ label: '۳ روز دیگر', days: 3 \},/)
  assert.match(drawer, /SALES_DEADLINE_SHORTCUTS/)
  assert.match(drawer, /const date = addDaysISO\(today, days\)/)
})

check('sales assignee picker: بیک‌محمدلو and داوری only; a legacy جهانگیری lead keeps showing its owner', () => {
  assert.deepEqual(perms.leadAssigneeOptions(), ['beik', 'davari'])
  assert.deepEqual(perms.leadAssigneeOptions('beik'), ['beik', 'davari'])
  assert.deepEqual([...perms.leadAssigneeOptions('jahangiri')].sort(), ['beik', 'davari', 'jahangiri'])
})

for (const line of results) console.log(line)
console.log(`${results.length} checks passed`)
