import assert from 'node:assert/strict'

// Sprint 3's sales checks, ported to Batch 3 (financeSelectors, the order gate, the .xlsx engine).
const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const { migrateToV4 } = await import(`${src}services/migrateToV4.ts`)
const finance = await import(`${src}utils/finance.ts`)
const fs = await import(`${src}utils/financeSelectors.ts`)
const { neutralizeFormula } = await import(`${src}utils/csvExport.ts`)
const { parseContact } = await import(`${src}utils/contactLink.ts`)
const { getDueReorders } = await import(`${src}utils/leadWorkflow.ts`)
const { validateLeadDraft, createLeadDraft } = await import(`${src}utils/leadDraft.ts`)
const { buildSettlementMessage, formatReferralCard } = await import(`${src}utils/salesTemplates.ts`)
const { todayISO, jalaliMonthKeyOf } = await import(`${src}utils/jalali.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

check('commission rounds; payments sync with their status', () => {
  assert.equal(fs.calculateCommission(35_000_000, 'standard'), 3_500_000)
  assert.equal(fs.calculateCommission(120_000_000, 'metal'), 7_200_000)
  assert.equal(fs.calculateCommission(333, 'standard'), 33)
  assert.equal(fs.calculateCommission(-5, 'standard'), 0)
  assert.equal(finance.syncPaidAmount('deposit', 100, 250), 100)
  assert.equal(finance.syncPaidAmount('pending', 100, 50), 0)
  assert.equal(finance.syncPaidAmount('settled', 100, 0), 100)
})

const today = todayISO()
const month = jalaliMonthKeyOf(today)!
const seed = createSeedDatabase(6)
const ledger = fs.buildMonthlyLedger(seed, month, month)

check('seed: current month totals', () => {
  assert.equal(ledger.retainerAmount, 10_500_000)
  assert.equal(ledger.orders.length, 3)
  assert.equal(ledger.commissionTotal, 3_500_000 + 7_200_000 + 280_000)
  assert.equal(ledger.expenseTotal, 1_200_000 + 2_500_000 + 450_000)
  assert.equal(ledger.net, ledger.revenueTotal - ledger.expenseTotal)
  assert.ok(ledger.orders.some((line: any) => line.printCategory === 'metal' && line.lead.paymentStatus === 'deposit'))
})

check('seed: inbox, pipeline, archive, reorder', () => {
  const live = seed.leads.filter((lead: any) => !lead.deletedAt)
  assert.ok(live.filter((lead: any) => lead.stage === 'wednesday_review').length >= 2)
  const open = live.filter((lead: any) => !['wednesday_review', 'won', 'lost'].includes(lead.stage))
  assert.ok(open.length >= 5 && open.length <= 8, `open pipeline ${open.length}`)
  assert.ok(live.some((lead: any) => lead.stage === 'lost' && lead.lostReason))
  assert.deepEqual(getDueReorders(seed.leads, today).map((lead: any) => lead.id), ['b2b-7'])
})

check('soft-deleted order leaves every total', () => {
  const deleted = { ...seed, leads: seed.leads.map((lead: any) => (lead.id === 'b2b-9' ? { ...lead, deletedAt: today } : lead)) }
  const after = fs.buildMonthlyLedger(deleted, month, month)
  assert.equal(after.commissionTotal, ledger.commissionTotal - 7_200_000)
  assert.equal(after.orders.length, 2)
})

check('range "all" includes the two earlier months, each with its fee', () => {
  const context = fs.buildLedgerContext(seed, month)
  const range = fs.resolveRangePreset('all', context)
  const report = fs.buildRangeReportFromContext(context, range.from, range.to)
  assert.equal(report.totals.retainer, 31_500_000)
  assert.equal(report.totals.orderCount, 6)
})

check('formula neutralization', () => {
  assert.equal(neutralizeFormula('-1'), "'-1")
  assert.equal(neutralizeFormula('@sum'), "'@sum")
  assert.equal(neutralizeFormula('=HYPERLINK("x")'), `'=HYPERLINK("x")`)
  assert.equal(neutralizeFormula('سلام'), 'سلام')
})

check('contact detection', () => {
  assert.deepEqual(parseContact('۰۹۱۲ ۰۰۰ ۰۰۰۰')?.kind, 'phone')
  assert.equal((parseContact('۰۹۱۲ ۰۰۰ ۰۰۰۰') as any).href, 'tel:09120000000')
  assert.equal(parseContact('@sample.customer')?.kind, 'handle')
  assert.equal(parseContact('example.com')?.kind, 'url')
  assert.equal(parseContact('واحد خرید')?.kind, 'text')
  assert.equal(parseContact(''), null)
})

check('an order draft needs an amount and a day; deposit <= amount; Persian digits', () => {
  const draft = { ...createLeadDraft('b2c', 'beik', today), stage: 'won', name: 'مشتری', source: 'instagram' }
  assert.ok(validateLeadDraft(draft).errors.amount)
  assert.ok(validateLeadDraft(draft).errors.confirmedAt)
  const deposit = { ...draft, confirmedAt: today, amount: '۱۲۰٬۰۰۰٬۰۰۰', paymentStatus: 'deposit', paidAmount: '۲۰۰٬۰۰۰٬۰۰۰' }
  assert.ok(validateLeadDraft(deposit).errors.paidAmount)
  const ok = validateLeadDraft({ ...deposit, paidAmount: '۵۰٬۰۰۰٬۰۰۰' })
  assert.deepEqual(ok.values, { amount: 120_000_000, paidAmount: 50_000_000 })
})

check('v3 -> v4 migration keeps records and backfills', () => {
  const v3 = {
    leads: [
      { id: 'a', track: 'b2c', stage: 'new', estimatedValue: null, stageEnteredAt: today },
      { id: 'b', track: 'b2b', stage: 'won', estimatedValue: null, stageEnteredAt: today },
      { id: 'c', track: 'b2c', stage: 'in_conversation', estimatedValue: 5, stageEnteredAt: today },
    ],
    ledger: [
      { id: 'r', entryType: 'revenue', kind: 'commission', leadId: 'b', orderValue: 40_000_000, commissionPercent: 10, paymentStage: 'settled', settlementId: 's', date: today },
      { id: 'e', entryType: 'expense', amount: 1 },
    ],
    settlements: [{ id: 's', status: 'settled' }],
  }
  const v4 = migrateToV4(v3) as any
  assert.equal(v4.leads[0].stage, 'call_queue')
  assert.equal(v4.leads[2].stage, 'catalog_sent')
  const won = v4.leads[1]
  assert.equal(won.estimatedValue, 40_000_000)
  assert.equal(won.paymentStatus, 'settled')
  assert.equal(won.clientSettled, true)
  assert.equal(won.settlementMonth, month)
  assert.equal(v4.ledger.length, 2)
  assert.deepEqual(v4.fixedRetainers, [])
})

check('statement and referral card', () => {
  const text = buildSettlementMessage(ledger)
  assert.ok(text.includes('تومان') && !/NaN|undefined/.test(text))
  const card = formatReferralCard(seed.leads.find((lead: any) => lead.id === 'b2b-6'))
  assert.ok(card.startsWith('کارت ارجاع مشتری') && card.includes('کد پیگیری'))
  assert.ok(!card.includes('تومان'))
})

// --- LeadDrawer stale draft: only what was edited since opening is written ---------------------------------
const LD = await import(`${src}utils/leadDraft.ts`)
const { readFileSync } = await import('node:fs')
const wonLead: any = seed.leads.find((lead: any) => lead.stage === 'won' && !lead.deletedAt)
const leadSave = (stored: any, draft: any, saved?: any) =>
  LD.draftToLeadPatch(stored, draft, LD.validateLeadDraft(draft, true).values, draft.source, { canSettle: true, saved })

check('lead drawer: settlement and note changed in another tab survive an edit here', () => {
  const saved = LD.draftFromLead(wonLead)
  const stored = { ...wonLead, clientSettled: !wonLead.clientSettled, note: 'از تب دیگر', followUpDate: null }
  const patch = leadSave(stored, { ...saved, request: 'درخواست تازه' }, saved)
  assert.deepEqual(Object.keys(patch), ['request'])
  const after = { ...stored, ...patch }
  assert.equal(after.clientSettled, !wonLead.clientSettled)
  assert.equal(after.note, 'از تب دیگر')
  // Without the opening draft (the old behaviour) the stale copy reverted the settlement.
  assert.equal(leadSave(stored, { ...saved, request: 'درخواست تازه' }).clientSettled, wonLead.clientSettled)
})

check('lead drawer: nothing changed is an empty patch; an edited amount is written with its derived fields', () => {
  const saved = LD.draftFromLead(wonLead)
  assert.deepEqual(leadSave(wonLead, saved, saved), {})
  const bigger = leadSave(wonLead, { ...saved, amount: String(Number(wonLead.estimatedValue) + 1000) }, saved)
  assert.equal(bigger.estimatedValue, Number(wonLead.estimatedValue) + 1000)
  assert.equal('note' in bigger, false)
  assert.equal('clientSettled' in bigger, false)
})

check('lead drawer: saves against its opening draft and skips an empty write', () => {
  const source = readFileSync('D:/Amir/3dprint-panel/src/components/sales/LeadDrawer.tsx', 'utf8')
  assert.match(source, /canSettle: permissions\.canSettle,\s*canReassignOwner: permissions\.canReassignContactOwner,\s*saved: savedDraft/)
  assert.match(source, /if \(Object\.keys\(patch\)\.length === 0\) \{\s*onClose\(\)\s*return/)
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'local'})`)
console.log('\n--- statement preview ---\n' + buildSettlementMessage(ledger))
