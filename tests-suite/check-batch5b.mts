import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crc32 as nodeCrc32 } from 'node:zlib'

const root = 'D:/Amir/3dprint-panel/src'
const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const fs = await import(`${src}utils/financeSelectors.ts`)
const sw = await import(`${src}utils/salesWorkflow.ts`)
const tpl = await import(`${src}utils/salesTemplates.ts`)
const xlsx = await import(`${src}utils/xlsxExport.ts`)
const books = await import(`${src}utils/ledgerWorkbooks.ts`)
const reports = await import(`${src}utils/reportWorkbooks.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const team = await import(`${src}constants/team.ts`)
const J = await import(`${src}utils/jalali.ts`)
const format = await import(`${src}utils/format.ts`)
const D = await import(`${src}utils/contentDraft.ts`)
const CW = await import(`${src}utils/contentWorkflow.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = J.todayISO()
const now = new Date()
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString()
const month = J.jalaliMonthKeyOf(today)!
const prevMonth = fs.addJalaliMonths(month, -1)
const prev2Month = fs.addJalaliMonths(month, -2)
const nextMonth = fs.addJalaliMonths(month, 1)
const monthStart = J.startOfJalaliMonthISO(today)
const prevStart = J.startOfJalaliMonthISO(J.addDaysISO(monthStart, -1))
const prev2Start = J.startOfJalaliMonthISO(J.addDaysISO(prevStart, -1))
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(v: T): T => structuredClone(v)
const decoder = new TextDecoder('utf-8', { fatal: true })

const beik = team.findUser('beik')!
const davari = team.findUser('davari')!
const jahangiri = team.findUser('jahangiri')!

// ---------------------------------------------------------------------------
// Minimal .xlsx reader (reuses check-b4-xlsx approach, zero extra packages)
// ---------------------------------------------------------------------------

function unzipXml(bytes: Uint8Array): Record<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = bytes.length - 22
  assert.equal(view.getUint32(eocd, true), 0x06054b50)
  const count = view.getUint16(eocd + 10, true)
  const centralStart = view.getUint32(eocd + 16, true)
  const parts: Record<string, string> = {}
  let at = centralStart
  for (let i = 0; i < count; i += 1) {
    const crc = view.getUint32(at + 16, true)
    const size = view.getUint32(at + 20, true)
    const nameLen = view.getUint16(at + 28, true)
    const offset = view.getUint32(at + 42, true)
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLen))
    const extra = view.getUint16(offset + 28, true)
    const data = bytes.subarray(offset + 30 + nameLen + extra, offset + 30 + nameLen + extra + size)
    assert.equal(nodeCrc32(data) >>> 0, crc, `CRC ${name}`)
    parts[name] = decoder.decode(data)
    at += 46 + nameLen
  }
  return parts
}

type Cell = { value: number | null; formula: string | null; text: string | null }
const unescapeXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

function cellsOf(xml: string): Map<string, Cell> {
  const map = new Map<string, Cell>()
  for (const m of xml.matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>(.*?)<\/c>)/gs)) {
    const inner = m[2] ?? ''
    const formula = inner.match(/<f>(.*?)<\/f>/)?.[1] ?? null
    const v = inner.match(/<v>(.*?)<\/v>/)?.[1]
    const t = inner.match(/<t[^>]*>(.*?)<\/t>/s)?.[1]
    map.set(m[1], {
      value: v === undefined ? null : Number(v),
      formula,
      text: t === undefined ? null : unescapeXml(t),
    })
  }
  return map
}

function assertSumCaches(xml: string, label: string) {
  const cells = cellsOf(xml)
  for (const [ref, cell] of cells) {
    if (!cell.formula) continue
    const m = cell.formula.match(/^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/)
    assert.ok(m, `${label} ${ref}: ${cell.formula}`)
    let total = 0
    for (let r = Number(m[2]); r <= Number(m[4]); r += 1) total += cells.get(`${m[1]}${r}`)?.value ?? 0
    assert.equal(cell.value, total, `${label} ${ref}: cached ${cell.value} vs sum ${total}`)
  }
  return cells
}

let seq = 0
const base = (createdBy = 'davari') => {
  seq += 1
  return { id: `b5b-${seq}`, createdAt: hoursAgo(400), updatedAt: hoursAgo(2), createdBy, deletedAt: null, activityLog: [] }
}
const makeLead = (fields: Record<string, unknown> = {}): any => ({
  ...base(),
  track: 'b2b',
  stage: 'call_queue',
  companyName: `شرکت مالی ${seq}`,
  industry: 'صنعتی',
  suggestedBy: 'davari',
  source: 'corporate_call',
  contactName: 'رابط',
  phone: '09120000000',
  request: 'قطعه تست',
  assigneeId: 'davari',
  contactOwnerId: 'davari',
  stageEnteredAt: hoursAgo(10),
  followUpDate: today,
  estimatedValue: null,
  rejectionReason: null,
  rejectionCategory: null,
  referredAt: null,
  reorderReminderDate: null,
  reorderDismissed: false,
  printCategory: 'standard',
  commissionPercent: 10,
  paymentStatus: 'pending',
  paidAmount: 0,
  settlementMonth: null,
  clientSettled: false,
  deliveryDate: null,
  note: '',
  ...fields,
})
const makeExpense = (amount: number, date: string, fields: Record<string, unknown> = {}): any => ({
  ...base(String(fields.createdBy ?? 'davari')),
  entryType: 'expense',
  title: `هزینه ${seq}`,
  category: 'advertising',
  amount,
  date,
  paidBy: 'davari',
  settlementId: null,
  note: '',
  ...fields,
})
const makeRetainer = (m: string, fields: Record<string, unknown> = {}): any => ({
  ...base('beik'),
  month: m,
  amount: 500_000, // legacy corrupt mirror — MUST NEVER be read
  isSettled: false,
  settledAt: null,
  note: '',
  ...fields,
})
const emptyDb = (overrides: Record<string, unknown> = {}): any => ({
  ...clone(seed),
  leads: [],
  ledger: [],
  fixedRetainers: [],
  settlements: [],
  ...overrides,
})

// ---------------------------------------------------------------------------
// 1. Multi-surface Finance Parity Audit (7 surfaces)
// ---------------------------------------------------------------------------

check('finance parity: monthly ledger, arrears, range report, copied statements, and all 3 .xlsx workbooks match integer-for-integer', () => {
  const schedule = [
    { effectiveFrom: '1400-01', amount: 10_500_000 },
    { effectiveFrom: month, amount: 14_000_000, note: 'افزایش نرخ' },
  ]
  const db = emptyDb({
    settings: { ...clone(seed.settings), retainerSchedule: schedule },
    leads: [
      // Earlier months (arrears + range + multi-month retainer)
      makeLead({ stage: 'won', estimatedValue: 33_333_333, printCategory: 'standard', confirmedAt: prev2Start, clientSettled: false }),
      makeLead({ stage: 'won', estimatedValue: 17_777_777, printCategory: 'metal', confirmedAt: prevStart, clientSettled: true }),
      // Current month: standard + metal + unsettled + settled
      makeLead({ stage: 'won', estimatedValue: 12_345_679, printCategory: 'standard', confirmedAt: monthStart, clientSettled: false }),
      makeLead({ stage: 'won', estimatedValue: 8_888_889, printCategory: 'metal', confirmedAt: J.addDaysISO(monthStart, 1), clientSettled: true }),
      // Excluded: Stage 2/3 quoted, re-quoted, lost, trashed
      makeLead({ stage: 'awaiting_workshop', estimatedValue: 200_000_000, printCategory: 'metal', assigneeId: 'beik' }),
      makeLead({ stage: 'pricing', estimatedValue: 300_000_000, reQuoteCount: 2 }),
      makeLead({ stage: 'lost', estimatedValue: 400_000_000, lostReason: 'high_price' }),
      makeLead({ stage: 'won', estimatedValue: 500_000_000, confirmedAt: monthStart, deletedAt: hoursAgo(1) }),
    ],
    ledger: [
      makeExpense(1_250_000, prevStart, { createdBy: 'jahangiri', paidBy: 'jahangiri' }),
      makeExpense(750_000, monthStart, { createdBy: 'davari', paidBy: 'team_fund' }),
      makeExpense(999_000, monthStart, { createdBy: 'jahangiri', paidBy: 'jahangiri' }),
      makeExpense(100_000, monthStart, { deletedAt: hoursAgo(1) }),
    ],
    // Corrupt stored amounts — schedule MUST win everywhere
    fixedRetainers: [
      makeRetainer(prev2Month, { isSettled: false, amount: 111 }),
      makeRetainer(prevMonth, { isSettled: true, amount: 222 }),
      makeRetainer(month, { isSettled: false, amount: 333 }),
    ],
  })

  const ctx = fs.buildLedgerContext(db, month)
  const monthly = fs.monthlyLedgerOf(ctx, month)
  const arrears = fs.buildArrearsFromContext(ctx)
  const range = fs.buildRangeReportFromContext(ctx, prev2Month, month)

  // Check exact schedule amounts & zero legacy amount leakage
  assert.equal(monthly.retainerAmount, 14_000_000)
  assert.equal(fs.monthlyLedgerOf(ctx, prevMonth).retainerAmount, 10_500_000)
  assert.equal(fs.monthlyLedgerOf(ctx, prev2Month).retainerAmount, 10_500_000)
  assert.equal(monthly.orders.length, 2)
  assert.equal(monthly.commissionTotal, Math.round((12_345_679 * 10) / 100) + Math.round((8_888_889 * 6) / 100))
  assert.equal(monthly.expenseTotal, 750_000 + 999_000, 'jahangiri live expense flows into team total')
  assert.equal(monthly.revenueTotal, 14_000_000 + monthly.commissionTotal)
  assert.equal(monthly.remaining, monthly.revenueTotal - monthly.settledTotal)
  assert.equal(monthly.net, monthly.revenueTotal - monthly.expenseTotal)

  // Arrears: prev2 retainer (10,500,000) + prev2 order commission
  assert.equal(arrears.count, 2)
  assert.equal(arrears.total, 10_500_000 + Math.round((33_333_333 * 10) / 100))

  // Copied statements match selectors
  const stmtText = tpl.buildSettlementMessage(monthly)
  assert.ok(stmtText.includes(format.formatToman(monthly.retainerAmount)))
  assert.ok(stmtText.includes(format.formatToman(monthly.commissionTotal)))
  assert.ok(stmtText.includes(format.formatToman(monthly.revenueTotal)))
  assert.ok(stmtText.includes(format.formatToman(monthly.settledTotal)))
  assert.ok(stmtText.includes(format.formatToman(monthly.remaining)))
  assert.ok(!stmtText.includes(format.formatToman(200_000_000)))
  assert.ok(!stmtText.includes(format.formatToman(300_000_000)))
  const arrearsText = tpl.buildArrearsMessage(arrears)
  assert.ok(arrearsText.includes(format.formatToman(arrears.total)))

  // Monthly .xlsx
  const mParts = unzipXml(xlsx.buildXlsx(books.buildMonthlyWorkbook(monthly)))
  const mSummary = assertSumCaches(mParts['xl/worksheets/sheet1.xml'], 'monthly summary')
  assert.equal(mSummary.get('B3')!.value, monthly.retainerAmount)
  assert.equal(mSummary.get('B4')!.value, monthly.commissionTotal)
  assert.equal(mSummary.get('B5')!.value, monthly.revenueTotal)
  assert.equal(mSummary.get('B6')!.value, monthly.settledTotal)
  assert.equal(mSummary.get('B7')!.value, monthly.remaining)
  assert.equal(mSummary.get('B8')!.value, monthly.orderValueTotal)
  assert.equal(mSummary.get('B9')!.value, monthly.expenseTotal)
  assert.equal(mSummary.get('B10')!.value, monthly.net)
  assertSumCaches(mParts['xl/worksheets/sheet2.xml'], 'monthly income')
  assertSumCaches(mParts['xl/worksheets/sheet3.xml'], 'monthly expenses')

  // Range .xlsx
  const rParts = unzipXml(xlsx.buildXlsx(reports.buildRangeWorkbook ? reports.buildRangeWorkbook(range) : books.buildRangeWorkbook(range)))
  const rSummary = assertSumCaches(rParts['xl/worksheets/sheet1.xml'], 'range summary')
  assert.equal(rSummary.get('D6')!.value, range.totals.retainer)
  assert.equal(rSummary.get('E6')!.value, range.totals.commission)
  assert.equal(rSummary.get('F6')!.value, range.totals.income)
  assert.equal(rSummary.get('G6')!.value, range.totals.expenses)
  assert.equal(rSummary.get('H6')!.value, range.totals.net)
  assert.equal(rSummary.get('I6')!.value, range.totals.unsettled)
  assertSumCaches(rParts['xl/worksheets/sheet2.xml'], 'range breakdown')
  const rDetails = assertSumCaches(rParts['xl/worksheets/sheet3.xml'], 'range details')
  const detailTotals = [...rDetails.values()].filter((c) => c.formula)
  assert.deepEqual(
    detailTotals.map((c) => c.value),
    [range.totals.orderValue, range.totals.income, range.totals.expenses],
  )

  // 3-sheet Client Package .xlsx
  const pkgParts = unzipXml(
    xlsx.buildXlsx(reports.buildClientPackageWorkbook({ ledger: monthly, contents: [], settings: db.settings, analytics: [] })),
  )
  const pStmt = assertSumCaches(pkgParts['xl/worksheets/sheet1.xml'], 'client statement')
  assert.equal(pStmt.get('B3')!.value, monthly.retainerAmount)
  assert.equal(pStmt.get('B4')!.value, monthly.commissionTotal)
  assert.equal(pStmt.get('B5')!.value, monthly.revenueTotal)
  assert.equal(pStmt.get('B6')!.value, monthly.settledTotal)
  assert.equal(pStmt.get('B7')!.value, monthly.remaining)
})

check('finance batch 5A handoff: 1→3→4 and 2→3→4 produce identical ledger fields; 4→3 & 4→lost remove cleanly', () => {
  const baseLead = makeLead({ stage: 'call_queue', contactOwnerId: 'davari', assigneeId: 'davari' })
  // Path A: 1 → 3 → 4
  const qA = sw.quoteGatePatch(baseLead, { printCategory: 'metal', amount: '۱۰٬۰۰۰٬۰۰۰', quoteNote: 'A', followUpDate: today }, 10_000_000)
  const wA = sw.orderGatePatch({ amount: '10000000', printCategory: 'metal', confirmedAt: monthStart, paymentStatus: 'settled', paidAmount: '', clientSettled: false }, { amount: 10_000_000, paidAmount: 10_000_000 })
  const orderA = { ...baseLead, ...qA, ...wA, id: 'order-a' }

  // Path B: 1 → 2 → 3 → 4
  const wsB = sw.toWorkshopPatch(baseLead, { workshopSummary: 'قطعه B', followUpDate: today, referralCardSent: false })
  const s2B = { ...baseLead, ...wsB }
  const qB = sw.quoteGatePatch(s2B, { printCategory: 'metal', amount: '۱۰٬۰۰۰٬۰۰۰', quoteNote: 'B', followUpDate: today }, 10_000_000)
  const wB = sw.orderGatePatch({ amount: '10000000', printCategory: 'metal', confirmedAt: monthStart, paymentStatus: 'settled', paidAmount: '', clientSettled: false }, { amount: 10_000_000, paidAmount: 10_000_000 })
  const orderB = { ...s2B, ...qB, ...wB, id: 'order-b' }

  const lA = fs.monthlyLedgerOf(fs.buildLedgerContext(emptyDb({ leads: [orderA] }), month), month)
  const lB = fs.monthlyLedgerOf(fs.buildLedgerContext(emptyDb({ leads: [orderB] }), month), month)
  assert.equal(lA.orderValueTotal, lB.orderValueTotal)
  assert.equal(lA.commissionTotal, lB.commissionTotal)
  assert.equal(lA.orders[0].day, lB.orders[0].day)
  assert.equal(lA.orders[0].month, lB.orders[0].month)

  // Reversal: 4 → 3 and 4 → lost leave zero phantom/negative balances
  const backToPricing = { ...orderA, ...sw.stageMovePatch('pricing') }
  const backToLost = { ...orderB, ...sw.lostPatch(orderB, 'high_price', '', today) }
  const reversed = fs.buildMonthlyLedger(emptyDb({ leads: [backToPricing, backToLost] }), month, month)
  assert.equal(reversed.orders.length, 0)
  assert.equal(reversed.orderValueTotal, 0)
  assert.equal(reversed.commissionTotal, 0)
  assert.equal(reversed.remaining, reversed.retainerAmount) // only the active monthly retainer remains
  assert.equal(fs.buildArrears(emptyDb({ leads: [backToPricing, backToLost] }), month).total, 0)
})

check('finance boundaries: Jalali month edges (Shahrivar 31 / Mehr 1, Esfand 29-30 / Farvardin 1) stay TZ-invariant', () => {
  const edges: [string, string][] = [
    [J.jalaliToISO(1403, 6, 31)!, '1403-06'],
    [J.jalaliToISO(1403, 7, 1)!, '1403-07'],
    [J.jalaliToISO(1403, 12, 30)!, '1403-12'], // 1403 is leap year
    [J.jalaliToISO(1404, 1, 1)!, '1404-01'],
    [J.jalaliToISO(1404, 12, 29)!, '1404-12'],
    [J.jalaliToISO(1405, 1, 1)!, '1405-01'],
  ]
  for (const [iso, expectedMonth] of edges) {
    const o = makeLead({ stage: 'won', estimatedValue: 1_000_000, confirmedAt: iso, settlementMonth: expectedMonth })
    const e = makeExpense(50_000, iso)
    assert.equal(fs.getOrderJalaliMonth(o), expectedMonth, `order ${iso}`)
    assert.equal(fs.getExpenseJalaliMonth(e), expectedMonth, `expense ${iso}`)
  }
})

check('finance unlock/re-edit, empty zero-order month, and jahangiri export guards', () => {
  // Settled order locked for davari, unlocked for beik; editing recalculates cleanly
  const settled = makeLead({ stage: 'won', estimatedValue: 10_000_000, printCategory: 'standard', confirmedAt: prevStart, clientSettled: true })
  assert.equal(perms.isSettledOrderLocked(davari, settled), true)
  assert.equal(perms.isSettledOrderLocked(beik, settled), false)
  const edited = { ...settled, estimatedValue: 15_000_000, clientSettled: false }
  const after = fs.buildMonthlyLedger(emptyDb({ leads: [edited] }), prevMonth, month)
  assert.equal(after.commissionTotal, 1_500_000)
  assert.equal(after.commissionSettled, 0)
  assert.equal(fs.buildArrears(emptyDb({ leads: [edited] }), month).total, 10_500_000 + 1_500_000)

  // Zero-order active month: retainer still bills, .xlsx valid, zero NaN
  const zeroOrderDb = emptyDb({ fixedRetainers: [makeRetainer(month)] })
  const zeroLedger = fs.buildMonthlyLedger(zeroOrderDb, month, month)
  assert.equal(zeroLedger.orders.length, 0)
  assert.equal(zeroLedger.retainerAmount, 10_500_000)
  assert.equal(zeroLedger.revenueTotal, 10_500_000)
  const zeroParts = unzipXml(xlsx.buildXlsx(books.buildMonthlyWorkbook(zeroLedger)))
  assertSumCaches(zeroParts['xl/worksheets/sheet1.xml'], 'zero order summary')
  assertSumCaches(zeroParts['xl/worksheets/sheet2.xml'], 'zero order income')
  assertSumCaches(zeroParts['xl/worksheets/sheet3.xml'], 'zero order expenses')

  // Future inactive month: zero retainer
  const futureLedger = fs.buildMonthlyLedger(zeroOrderDb, nextMonth, month)
  assert.equal(futureLedger.retainerAmount, 0)
  assert.equal(futureLedger.revenueTotal, 0)

  // Defense-in-depth guards on copy & export handlers
  assert.equal(perms.hasFullSalesAccess(jahangiri), false)
  const ledgerTabSrc = readFileSync(`${root}/components/sales/FinanceLedgerTab.tsx`, 'utf8')
  const arrearsSrc = readFileSync(`${root}/components/sales/ArrearsPanel.tsx`, 'utf8')
  assert.match(ledgerTabSrc, /const handleCopyStatement = async \(\) => \{\s*if \(!hasSalesAccessNow\(\)\) return/)
  assert.match(arrearsSrc, /const handleCopy = async \(\) => \{\s*if \(!hasSalesAccessNow\(\)\) return/)
})

// ---------------------------------------------------------------------------
// 2. ContentDrawer Two-Tab Concurrent Sync (Open Item 2) — pure helpers
// ---------------------------------------------------------------------------

const reelsTemplate = clone(seed.content.find((c: any) => c.track === 'reels' && c.stage === 'ready_to_shoot')!)

check('contentDraft two-tab sync: Tab B advances stage & fills required link while Tab A edits title', () => {
  const opened: any = { ...reelsTemplate, title: 'عنوان اولیه', stage: 'ready_to_shoot', rawFileUrl: '', finalFileUrl: '', publishLinks: {} }
  const openingDraft = D.draftFromItem(opened)
  const localDraft = { ...openingDraft, title: 'عنوان جدید از تب الف' }
  const touched = new Set(['title'])

  // Tab B advances to `published` and fills raw, final, and telegram publish link
  const liveFromTabB: any = {
    ...opened,
    stage: 'published',
    platforms: ['instagram', 'telegram'],
    rawFileUrl: 'https://example.com/raw/1',
    finalFileUrl: 'https://example.com/final/1',
    publishLinks: { instagram: 'https://instagram.com/p/1', telegram: 'https://t.me/s/1' },
  }

  const sync = D.mergeContentDraftWithLive(liveFromTabB, openingDraft, localDraft, touched)
  assert.equal(sync.hasExternalChanges, true)
  assert.equal(sync.hasConflicts, false)
  assert.equal(sync.effectiveDraft.title, 'عنوان جدید از تب الف')
  assert.equal(sync.effectiveDraft.stage, 'published')
  assert.equal(sync.effectiveDraft.rawFileUrl, 'https://example.com/raw/1')
  assert.equal(sync.effectiveDraft.finalFileUrl, 'https://example.com/final/1')
  assert.equal(sync.effectiveDraft.publishLinks.telegram, 'https://t.me/s/1')

  // Validation uses merged effectiveDraft + live stage -> zero errors!
  const links = D.validateDraftLinks(liveFromTabB, { ...sync.effectiveDraft, stage: liveFromTabB.stage })
  assert.deepEqual(links.errors, {})

  // Patch keeps ONLY dirty field (`title`); Tab B's stage and links stay untouched!
  const rawPatch = D.draftToEditPatch(liveFromTabB, sync.effectiveDraft, links, true, openingDraft)
  const patch = D.filterContentPatchToDirtyKeys(liveFromTabB, openingDraft, localDraft, rawPatch, touched)
  assert.deepEqual(patch, { title: 'عنوان جدید از تب الف' })
})

check('contentDraft two-tab sync: Tab B ticks rawFileHandedOffManually or isReserveContent', () => {
  const opened: any = { ...reelsTemplate, stage: 'ready_to_shoot', rawFileUrl: '', rawFileHandedOffManually: false, isReserveContent: false }
  const openingDraft = D.draftFromItem(opened)
  const localDraft = { ...openingDraft, note: 'یادداشت جدید' }
  const touched = new Set(['note'])

  const tabBManual: any = { ...opened, stage: 'editing', rawFileHandedOffManually: true }
  const sync1 = D.mergeContentDraftWithLive(tabBManual, openingDraft, localDraft, touched)
  assert.equal(sync1.effectiveDraft.rawFileHandedOffManually, true)
  assert.deepEqual(D.validateDraftLinks(tabBManual, { ...sync1.effectiveDraft, stage: tabBManual.stage }).errors, {})
  assert.equal(CW.isParkedReserve({ ...opened, stage: 'ready_to_upload', isReserveContent: true, publishDate: null }), true)

  const tabBReserve: any = { ...opened, stage: 'ready_to_upload', isReserveContent: true, publishDate: null }
  const sync2 = D.mergeContentDraftWithLive(tabBReserve, openingDraft, localDraft, touched)
  assert.equal(sync2.effectiveDraft.isReserveContent, true)
  assert.equal(sync2.effectiveDraft.publishDate, null)
})

check('contentDraft two-tab sync: Tab A clearing a required link Tab B filled is still blocked', () => {
  const opened: any = { ...reelsTemplate, stage: 'ready_to_shoot', rawFileUrl: '' }
  const openingDraft = D.draftFromItem(opened)
  const tabB: any = { ...opened, stage: 'editing', rawFileUrl: 'https://example.com/raw/from-b' }
  const localDraft = { ...openingDraft, rawFileUrl: '' }
  const touched = new Set(['rawFileUrl'])

  const sync = D.mergeContentDraftWithLive(tabB, openingDraft, localDraft, touched)
  assert.equal(sync.hasConflicts, true)
  assert.ok(sync.conflictedKeys.includes('rawFileUrl'))
  assert.equal(sync.effectiveDraft.rawFileUrl, '')
  const links = D.validateDraftLinks(tabB, { ...sync.effectiveDraft, stage: tabB.stage })
  assert.ok(links.errors.rawFileUrl, 'clearing required link must still block saving')
})

check('contentDraft two-tab sync: concurrent edit of same field preserves Tab A input & no-op writes nothing', () => {
  const opened: any = { ...reelsTemplate, title: 'قدیمی', note: 'قدیمی' }
  const openingDraft = D.draftFromItem(opened)
  const tabB: any = { ...opened, title: 'ویرایش تب ب', note: 'یادداشت تب ب' }

  // Same field edited in both tabs: Tab A wins locally and conflict is flagged
  const localConflict = { ...openingDraft, title: 'ویرایش تب الف' }
  const syncConflict = D.mergeContentDraftWithLive(tabB, openingDraft, localConflict, new Set(['title']))
  assert.equal(syncConflict.hasExternalChanges, true)
  assert.equal(syncConflict.hasConflicts, true)
  assert.deepEqual(syncConflict.conflictedKeys, ['title'])
  assert.equal(syncConflict.effectiveDraft.title, 'ویرایش تب الف')
  assert.equal(syncConflict.effectiveDraft.note, 'یادداشت تب ب')

  // No-op save after Tab B edited: patch is completely empty
  const syncNoop = D.mergeContentDraftWithLive(tabB, openingDraft, openingDraft, new Set())
  const linksNoop = D.validateDraftLinks(tabB, { ...syncNoop.effectiveDraft, stage: tabB.stage })
  const rawNoop = D.draftToEditPatch(tabB, syncNoop.effectiveDraft, linksNoop, true, openingDraft)
  const patchNoop = D.filterContentPatchToDirtyKeys(tabB, openingDraft, openingDraft, rawNoop, new Set())
  assert.deepEqual(patchNoop, {})
})

check('ContentDrawer source uses pure two-tab merge & filter helpers with zero setState in useEffect', () => {
  const drawerSrc = readFileSync(`${root}/components/ContentDrawer.tsx`, 'utf8')
  assert.match(drawerSrc, /mergeContentDraftWithLive\(/)
  assert.match(drawerSrc, /filterContentPatchToDirtyKeys\(/)
  assert.ok(!/useEffect\s*\(/.test(drawerSrc), 'no useEffect in ContentDrawer')
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'local'})`)
