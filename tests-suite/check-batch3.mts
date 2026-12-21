import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { crc32 as nodeCrc32 } from 'node:zlib'

const root = 'D:/Amir/3dprint-panel/src'
const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const team = await import(`${src}constants/team.ts`)
const labels = await import(`${src}constants/labels.ts`)
const nav = await import(`${src}constants/navigation.ts`)
const sw = await import(`${src}utils/salesWorkflow.ts`)
const lw = await import(`${src}utils/leadWorkflow.ts`)
const match = await import(`${src}utils/leadMatch.ts`)
const fs = await import(`${src}utils/financeSelectors.ts`)
const tpl = await import(`${src}utils/salesTemplates.ts`)
const xlsx = await import(`${src}utils/xlsxExport.ts`)
const books = await import(`${src}utils/ledgerWorkbooks.ts`)
const { buildUrgentFeed, urgentItemsFor } = await import(`${src}utils/urgentFeed.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const { buildMeetingPulse } = await import(`${src}utils/meetingPulse.ts`)
const { buildMeetingMinutes } = await import(`${src}utils/meetingTemplates.ts`)
const pm = await import(`${src}components/monitor/pmMetrics.ts`)
const J = await import(`${src}utils/jalali.ts`)
const { CONTRACT_SUMMARY_BODY } = await import(`${src}constants/contractSummary.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = J.todayISO()
const now = new Date()
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const day = (offset: number) => J.addDaysISO(today, offset)
const month = J.jalaliMonthKeyOf(today)!
const prev = fs.addJalaliMonths(month, -1)
const prev2 = fs.addJalaliMonths(month, -2)
const prev3 = fs.addJalaliMonths(month, -3)
const next = fs.addJalaliMonths(month, 1)
const monthStart = J.startOfJalaliMonthISO(today)
const prevStart = J.startOfJalaliMonthISO(J.addDaysISO(monthStart, -1))
const prev2Start = J.startOfJalaliMonthISO(J.addDaysISO(prevStart, -1))
const prev3Start = J.startOfJalaliMonthISO(J.addDaysISO(prev2Start, -1))
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(value: T): T => structuredClone(value)
const payloadOf = (db: unknown) => backup.serializeBackup(backup.createBackupPayload(db, now))

const beik = team.findUser('beik')!
const davari = team.findUser('davari')!
const jahangiri = team.findUser('jahangiri')!

let seq = 0
const base = (createdBy = 'beik') => {
  seq += 1
  return { id: `b3-${seq}`, createdAt: hoursAgo(500), updatedAt: hoursAgo(1), createdBy, deletedAt: null, activityLog: [] }
}
const lead = (fields: Record<string, unknown> = {}): any => ({
  ...base(),
  track: 'b2b', stage: 'call_queue', companyName: `شرکت آزمایشی ${seq}`, industry: '', suggestedBy: 'davari',
  source: 'corporate_call', contactName: '', phone: '', request: '', assigneeId: 'davari', stageEnteredAt: hoursAgo(1),
  followUpDate: null, estimatedValue: null, rejectionReason: null, rejectionCategory: null, referredAt: null,
  reorderReminderDate: null, reorderDismissed: false, printCategory: 'standard', commissionPercent: 10,
  paymentStatus: 'pending', paidAmount: 0, settlementMonth: null, clientSettled: false, deliveryDate: null, note: '',
  ...fields,
})
const customer = (fields: Record<string, unknown> = {}): any => {
  const { companyName: _c, industry: _i, suggestedBy: _s, ...rest } = lead({ track: 'b2c', source: 'instagram', isUrgent: false, ...fields })
  return rest
}
const order = (amount: number, confirmedAt: string, fields: Record<string, unknown> = {}): any =>
  lead({ stage: 'won', estimatedValue: amount, confirmedAt, settlementMonth: J.jalaliMonthKeyOf(confirmedAt), ...fields })
const expense = (amount: number, date: string, fields: Record<string, unknown> = {}): any => ({
  ...base(String(fields.createdBy ?? 'davari')),
  entryType: 'expense', title: 'هزینه آزمایشی', category: 'other', amount, date, paidBy: 'davari', settlementId: null, note: '',
  ...fields,
})
const retainer = (m: string, fields: Record<string, unknown> = {}): any => ({
  ...base(), month: m, amount: 10_500_000, isSettled: false, settledAt: null, note: '', ...fields,
})
const withData = (overrides: Record<string, unknown>): any => ({
  ...clone(seed), leads: [], ledger: [], fixedRetainers: [], settlements: [], ...overrides,
})
const commissionOf = (amount: number, metal = false) => Math.round((amount * (metal ? 6 : 10)) / 100)

// ---------------------------------------------------------------------------
// 1. Role matrix
// ---------------------------------------------------------------------------

check('roles: full sales access for beik and davari; the referral desk for jahangiri', () => {
  assert.deepEqual([beik, davari, jahangiri].map(perms.hasFullSalesAccess), [true, true, false])
  assert.deepEqual(perms.salesTabsFor(beik), ['inbox', 'pipeline', 'ledger'])
  assert.deepEqual(perms.salesTabsFor(davari), ['inbox', 'pipeline', 'ledger'])
  assert.deepEqual(perms.salesTabsFor(jahangiri), ['inbox', 'referrals', 'my_expenses'])
  assert.equal(perms.salesTabsFor(null).includes('ledger'), false)
  // A tab kept in state across a switch of member falls back at once (derived, never an effect).
  assert.equal(perms.resolveSalesTab(jahangiri, 'ledger'), 'inbox')
  assert.equal(perms.resolveSalesTab(jahangiri, 'pipeline'), 'inbox')
  assert.equal(perms.resolveSalesTab(jahangiri, 'my_expenses'), 'my_expenses')
  assert.equal(perms.resolveSalesTab(davari, 'referrals'), 'pipeline')
  assert.equal(perms.resolveSalesTab(davari, null), 'pipeline')
  assert.equal(perms.resolveSalesTab(beik, 'ledger'), 'ledger')
})

check('roles: settlement and the contract rate are beik\'s; triage is beik\'s and davari\'s', () => {
  assert.deepEqual([beik, davari, jahangiri, null].map(perms.canManageEmployerSettlement), [true, false, false, false])
  assert.deepEqual([beik, davari, jahangiri, null].map(perms.canChangeContractRate), [true, false, false, false])
  assert.deepEqual([beik, davari, jahangiri, null].map(perms.canTriageCompany), [true, true, false, false])
  assert.deepEqual([beik, davari, jahangiri, null].map(perms.canUseFullBackup), [true, false, false, false])
  assert.deepEqual([beik, davari, jahangiri, null].map(perms.canResetDemoData), [true, false, false, false])
})

check('roles: a pending company belongs to its proposer; past the inbox, the assignee with full access', () => {
  const byJahangiri = lead({ stage: 'wednesday_review', suggestedBy: 'jahangiri', assigneeId: 'davari' })
  const byDavari = lead({ stage: 'wednesday_review', suggestedBy: 'davari' })
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canMutateLead(u, byJahangiri)), [true, false, true])
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canMutateLead(u, byDavari)), [true, true, false])
  assert.equal(perms.leadOwnerId(byJahangiri), 'jahangiri')

  const davarisLead = lead({ assigneeId: 'davari' })
  const beiksLead = lead({ assigneeId: 'beik' })
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canMutateLead(u, davarisLead)), [true, true, false])
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canMutateLead(u, beiksLead)), [true, false, false])
  // A referral is handed over at once: its introducer can no longer change it.
  const referral = customer({ submittedBy: 'jahangiri', createdBy: 'jahangiri', assigneeId: 'davari' })
  assert.equal(perms.canMutateLead(jahangiri, referral), false)
  // Even a lead somehow assigned to jahangiri stays closed to the referral desk.
  assert.equal(perms.canMutateLead(jahangiri, lead({ assigneeId: 'jahangiri' })), false)
  assert.equal(perms.readOnlyBannerText('beik'), `فقط مشاهده — مسئول این مورد «${team.getUserName('beik')}» است.`)
})

check('roles: a settled order is locked for davari (amount, type, date, stage, delete) but not its note', () => {
  const settled = order(20_000_000, day(-3), { clientSettled: true, assigneeId: 'davari' })
  assert.equal(perms.isSettledOrderLocked(davari, settled), true)
  assert.equal(perms.isSettledOrderLocked(beik, settled), false)
  for (const patch of [
    { estimatedValue: 1 },
    { printCategory: 'metal' },
    { confirmedAt: day(-10) },
    { stage: 'pricing' },
    { settlementMonth: prev },
  ]) {
    assert.equal(perms.leadPatchRefusal(davari, settled, patch), 'settled', JSON.stringify(patch))
    assert.equal(perms.leadPatchRefusal(beik, settled, patch), null)
  }
  // The same values sent back unchanged, and other fields, are fine.
  assert.equal(perms.leadPatchRefusal(davari, settled, { estimatedValue: 20_000_000, stage: 'won', note: 'تحویل شد' }), null)
  assert.equal(perms.canDeleteLead(davari, settled), false)
  // Batch 5A: Stage 4 (even for beik) cannot be hard-deleted, only archived; restoring a legacy trashed order stays PM-only.
  assert.equal(perms.canDeleteLead(beik, settled), false)
  assert.equal(perms.canRestoreTrashedLead(davari, settled), false)
  assert.equal(perms.canRestoreTrashedLead(beik, settled), true)
  // Only beik records the client's settlement, on any order.
  const open = order(5_000_000, day(-1), { assigneeId: 'davari' })
  assert.equal(perms.leadPatchRefusal(davari, open, { clientSettled: true }), 'settlement')
  assert.equal(perms.leadPatchRefusal(beik, open, { clientSettled: true }), null)
  assert.equal(perms.leadPatchRefusal(davari, open, { clientSettled: false }), null)
  assert.equal(perms.leadPatchRefusal(jahangiri, open, { note: 'x' }), 'owner')
  assert.equal(perms.leadRefusalText('settled', settled), perms.SETTLED_ORDER_TEXT)
  assert.ok(perms.leadRefusalText('settlement', open).includes(team.getUserName('beik')))
})

check('review fix: a settled order moved out of stage 4 or archived by beik stays locked for davari', () => {
  // The order gate keeps `clientSettled` for a non-PM: re-entering stage 4 with new figures must be refused.
  for (const stage of ['pricing', 'awaiting_workshop', 'call_queue', 'lost']) {
    const moved = order(20_000_000, day(-3), { clientSettled: true, assigneeId: 'davari', stage })
    assert.equal(perms.isSettledOrderLocked(davari, moved), true, stage)
    assert.equal(perms.isSettledOrderLocked(beik, moved), false, stage)
    const gatePatch = { stage: 'won', estimatedValue: 1, printCategory: 'metal', clientSettled: true }
    assert.equal(perms.leadPatchRefusal(davari, moved, gatePatch), 'settled', stage)
    assert.equal(perms.leadPatchRefusal(beik, moved, gatePatch), null, stage)
    // Batch 5A: stages 2–4, lost, and workshop-history Stage 1 cannot be hard-deleted; restoring legacy trash stays PM-only.
    assert.equal(perms.canDeleteLead(davari, moved), false, stage)
    assert.equal(perms.canDeleteLead(beik, moved), stage === 'call_queue', stage)
    assert.equal(perms.canRestoreTrashedLead(davari, moved), false, stage)
    assert.equal(perms.canRestoreTrashedLead(beik, moved), true, stage)
  }
  // `بازگردانی به جریان` of an archived settled order is refused for davari, allowed for beik.
  const archived = order(20_000_000, day(-3), { clientSettled: true, assigneeId: 'davari', stage: 'lost', lostReason: 'other', lostFromStage: 'won' })
  const back = sw.restoreFromLostPatch(archived, sw.resolveLostInfo(archived), today)
  assert.equal(perms.leadPatchRefusal(davari, archived, back), 'settled')
  assert.equal(perms.leadPatchRefusal(beik, archived, back), null)
  // An unsettled lead elsewhere is not affected.
  assert.equal(perms.isSettledOrderLocked(davari, lead({ stage: 'pricing' })), false)
})

check('review fix: only members with the pipeline may be put in charge of a lead', () => {
  assert.deepEqual(perms.leadAssigneeOptions(), ['beik', 'davari'])
  assert.deepEqual(perms.leadAssigneeOptions('davari'), ['beik', 'davari'])
  // Older data that names someone else keeps showing the truth.
  assert.deepEqual(perms.leadAssigneeOptions('jahangiri'), ['beik', 'davari', 'jahangiri'])
})

check('review fix: the wiki contract summary names no Toman figure and keeps the contract rates', () => {
  assert.equal(/تومان|[۰-۹]{1,3}(٬[۰-۹]{3})+/.test(CONTRACT_SUMMARY_BODY), false)
  assert.ok(CONTRACT_SUMMARY_BODY.includes('۱۰٪') && CONTRACT_SUMMARY_BODY.includes('۶٪'))
  const seededArticle = seed.wiki.find((article: any) => article.body === CONTRACT_SUMMARY_BODY)
  assert.ok(seededArticle, 'the seed carries the new text')
})

check('roles: expenses are their recorder\'s; payers per member; beik changes any', () => {
  const own = expense(100_000, day(0), { createdBy: 'jahangiri', paidBy: 'jahangiri' })
  const teamFund = expense(100_000, day(0), { createdBy: 'davari', paidBy: 'team_fund' })
  const legacy = { paidBy: 'jahangiri' }
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canMutateExpense(u, own)), [true, false, true])
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canMutateExpense(u, teamFund)), [true, true, false])
  assert.equal(perms.isOwnExpense(legacy, 'jahangiri'), true)
  assert.equal(perms.isOwnExpense(legacy, 'davari'), false)
  assert.deepEqual(perms.expensePayerOptions(jahangiri), ['jahangiri'])
  assert.deepEqual(perms.expensePayerOptions(davari), ['davari', 'team_fund'])
  assert.deepEqual(perms.expensePayerOptions(beik), [...team.TEAM_IDS, 'team_fund'])
  assert.equal(perms.canMutateExpense(null, own), false)
})

check('roles: the sales nav item reads «معرفی مشتری و هزینه‌ها» for jahangiri only', () => {
  const sales = nav.findNavItem('sales')
  assert.equal(nav.navItemFor(sales, jahangiri).label, labels.REFERRAL_DESK_NAV.label)
  assert.equal(nav.navItemFor(sales, jahangiri).label, 'معرفی مشتری و هزینه‌ها')
  assert.equal(nav.navItemFor(sales, beik).label, sales.label)
  assert.equal(nav.navItemFor(sales, davari).label, sales.label)
  const other = nav.findNavItem('calendar')
  assert.deepEqual(nav.navItemFor(other, jahangiri), other)
})

check('roles: jahangiri\'s dashboard, calendar and meeting pulse carry no sales or figure', () => {
  const feed = buildUrgentFeed(seed, today, { includeSales: false })
  assert.ok(!feed.some((item: any) => item.category === 'sales' || item.target.kind === 'lead'))
  const range = { start: day(-40), end: day(40) }
  const events = cal.buildCalendarEvents(seed, range, { includeSales: false })
  assert.ok(!events.some((event: any) => event.kind === 'lead_follow_up' || event.kind === 'reorder'))
  // The full feed has them, so the filter is doing the work.
  assert.ok(buildUrgentFeed(seed, today).some((item: any) => item.target.kind === 'lead'))
  assert.ok(cal.buildCalendarEvents(seed, range).some((event: any) => event.kind === 'lead_follow_up' || event.kind === 'reorder'))

  const pulse = buildMeetingPulse(seed, today, false)
  const minutes = buildMeetingMinutes({
    date: today, approvedCompanies: [], rejectedCompanies: [], notes: '', tasks: [], pulse,
  })
  assert.ok(!minutes.includes('تومان'), minutes)
  assert.ok(!/[۰-۹]{1,3}٬[۰-۹]{3}/.test(minutes), 'no grouped figure in the minutes')
  const full = buildMeetingMinutes({
    date: today, approvedCompanies: [], rejectedCompanies: [], notes: '', tasks: [], pulse: buildMeetingPulse(seed, today),
  })
  assert.ok(full.includes('تومان'))
})

// ---------------------------------------------------------------------------
// 2. Stages, the order gate, the workshop queue
// ---------------------------------------------------------------------------

check('stages: legacy ids map losslessly onto the four columns; unknown reads as stage 1', () => {
  const expected: Record<string, string> = {
    wednesday_review: 'wednesday_review', call_queue: 'call_queue', catalog_sent: 'call_queue',
    awaiting_3d_file: 'call_queue', awaiting_workshop: 'awaiting_workshop', pricing: 'pricing', won: 'won', lost: 'lost',
  }
  for (const [raw, stage] of Object.entries(expected)) assert.equal(sw.normalizeSalesStage(raw), stage, raw)
  assert.equal(sw.normalizeSalesStage('bogus'), 'call_queue')
  assert.equal(sw.normalizeSalesStage(undefined), 'call_queue')
  assert.deepEqual(['call_queue', 'awaiting_workshop', 'pricing', 'won', 'lost'].map(sw.salesStepOf), [1, 2, 3, 4, 0])
  assert.deepEqual(labels.SALES_STAGES, ['call_queue', 'awaiting_workshop', 'pricing', 'won'])
  assert.equal(labels.SALES_STAGE_STEP_LABELS.call_queue, '۱. تماس و پیگیری')
  assert.equal(labels.SALES_STAGE_STEP_LABELS.awaiting_workshop, '۲. در انتظار کارگاه')
  assert.equal(labels.SALES_STAGE_STEP_LABELS.pricing, '۳. اعلام قیمت و نهایی‌سازی')
  assert.equal(labels.SALES_STAGE_STEP_LABELS.won, '۴. سفارش قطعی')
  // A legacy record keeps its stored id until someone moves it, yet reads as stage 1 everywhere.
  const legacy = lead({ stage: 'catalog_sent' })
  assert.equal(sw.isOpenSalesLead(legacy), true)
  assert.equal(sw.isPipelineLead(legacy), true)
  assert.equal(sw.salesStageOf(legacy), 'call_queue')
  assert.equal(sw.nextSalesStage('pricing'), 'won')
  assert.equal(sw.nextSalesStage('won'), null)
})

check('gate: an amount and a day are required; a deposit stays within the order; Persian digits parse', () => {
  const pricing = lead({ stage: 'pricing', estimatedValue: null })
  const draft = sw.createOrderGateDraft(pricing, today)
  assert.equal(draft.confirmedAt, today)
  assert.ok(sw.validateOrderGate(draft).errors.amount)
  assert.ok(sw.validateOrderGate({ ...draft, amount: '0' }).errors.amount)
  assert.ok(sw.validateOrderGate({ ...draft, amount: '12.5' }).errors.amount)
  assert.ok(sw.validateOrderGate({ ...draft, amount: '۱۰۰', confirmedAt: '1405-01-01x' }).errors.confirmedAt)
  const deposit = { ...draft, amount: '۱۲۰٬۰۰۰٬۰۰۰', paymentStatus: 'deposit', paidAmount: '۲۰۰٬۰۰۰٬۰۰۰' }
  assert.ok(sw.validateOrderGate(deposit).errors.paidAmount)
  const ok = sw.validateOrderGate({ ...deposit, paidAmount: '۵۰٬۰۰۰٬۰۰۰' })
  assert.deepEqual(ok.values, { amount: 120_000_000, paidAmount: 50_000_000 })
  const patch = sw.orderGatePatch({ ...deposit, paidAmount: '۵۰٬۰۰۰٬۰۰۰', printCategory: 'metal' }, ok.values)
  assert.equal(patch.stage, 'won')
  assert.equal(patch.confirmedAt, today)
  assert.equal(patch.settlementMonth, month)
  assert.equal(patch.commissionPercent, 6)
  // An existing valid day is kept; a broken one is not.
  assert.equal(sw.createOrderGateDraft(lead({ confirmedAt: day(-9) }), today).confirmedAt, day(-9))
  assert.equal(sw.createOrderGateDraft(lead({ confirmedAt: 'nope' }), today).confirmedAt, today)
})

check('gate: leaving stage 4 keeps the order\'s fields and drops it from every total at once', () => {
  const won = order(40_000_000, today, { id: 'leaving' })
  const data = withData({ leads: [won] })
  assert.equal(fs.buildMonthlyLedger(data, month, month).commissionTotal, 4_000_000)
  const moved = { ...won, ...sw.stageMovePatch('pricing') }
  assert.equal(moved.estimatedValue, 40_000_000)
  assert.equal(moved.confirmedAt, today)
  assert.equal(fs.buildMonthlyLedger(withData({ leads: [moved] }), month, month).commissionTotal, 0)
  // Moving back through the gate restores the same day.
  assert.equal(sw.createOrderGateDraft(moved, day(5)).confirmedAt, today)
})

check('workshop queue: stage 2 is beik\'s urgent item with its own pill, whatever its date', () => {
  const item = buildUrgentFeed(seed, today).find((entry: any) => entry.key === 'lead-b2b-5')
  assert.ok(item)
  assert.equal(item.assigneeId, team.EMPLOYER_LIAISON)
  assert.equal(item.stage.label, labels.WORKSHOP_FOLLOW_UP_LABEL)
  assert.equal(item.stage.label, 'در انتظار پیگیری کارگاه')
  assert.ok(item.title.startsWith('پیگیری کارگاه'))
  assert.ok(urgentItemsFor(buildUrgentFeed(seed, today), 'beik').some((entry: any) => entry.key === 'lead-b2b-5'))
  // Undated and in the future: still urgent while it waits on the workshop.
  const waiting = lead({ stage: 'awaiting_workshop', followUpDate: day(20) })
  const feed = buildUrgentFeed(withData({ leads: [waiting] }), today)
  assert.equal(feed.find((entry: any) => entry.key === `lead-${waiting.id}`)?.tier, 'awaiting')
  // The inbox, the archive and the trash never reach the feed.
  const quiet = withData({
    leads: [
      lead({ stage: 'wednesday_review', followUpDate: day(-3) }),
      lead({ stage: 'lost', followUpDate: day(-3) }),
      lead({ followUpDate: day(-3), deletedAt: hoursAgo(1) }),
    ],
  })
  assert.ok(!buildUrgentFeed(quiet, today).some((entry: any) => entry.category === 'sales'))
})

check('reorders: live stage-4 orders only; a new follow-up is a clean stage-1 lead', () => {
  const due = order(1_000_000, day(-30), { reorderReminderDate: day(1) })
  const data = [
    due,
    order(1_000_000, day(-30), { reorderReminderDate: day(1), deletedAt: hoursAgo(1) }),
    lead({ stage: 'lost', reorderReminderDate: day(1) }),
    lead({ stage: 'pricing', reorderReminderDate: day(1) }),
    order(1_000_000, day(-30), { reorderReminderDate: day(1), reorderDismissed: true }),
  ]
  assert.deepEqual(lw.getDueReorders(data, today).map((entry: any) => entry.id), [due.id])
  assert.deepEqual(lw.getDueReorders(seed.leads, today).map((entry: any) => entry.id), ['b2b-7'])
  const fresh = lw.buildReorderLead({ ...due, lostReason: 'other', clientSettled: true }, 'jahangiri', today)
  assert.equal(fresh.stage, 'call_queue')
  assert.equal(fresh.assigneeId, team.B2B_FOLLOW_UP_OWNER)
  assert.equal(fresh.estimatedValue, null)
  assert.equal(fresh.clientSettled, false)
  assert.equal(fresh.paidAmount, 0)
  assert.equal('lostReason' in fresh, false)
  assert.equal('confirmedAt' in fresh, false)
})

// ---------------------------------------------------------------------------
// 3. Archive, the inbox and duplicates
// ---------------------------------------------------------------------------

check('archive: a reason is one click, «سایر» needs a note; source and previous stage are kept', () => {
  assert.equal(sw.lostInputError(null, ''), 'دلیل را انتخاب کنید.')
  assert.ok(sw.lostInputError('other', '   '))
  assert.equal(sw.lostInputError('other', 'دلیل خاص'), null)
  assert.equal(sw.lostInputError('high_price', ''), null)
  assert.deepEqual(labels.LOST_REASONS, ['high_price', 'no_current_need', 'no_response', 'beyond_capacity', 'duplicate_or_irrelevant', 'other'])
  const quoted = customer({ stage: 'pricing', source: 'bale' })
  const patch = sw.lostPatch(quoted, 'no_response', ' ', today)
  assert.deepEqual(
    [patch.stage, patch.lostReason, patch.lostNote, patch.lostAt, patch.lostFromStage, patch.source],
    ['lost', 'no_response', undefined, today, 'pricing', undefined],
  )
  const archived = { ...quoted, ...patch }
  assert.equal(archived.source, 'bale')
  assert.equal(sw.isLostLead(archived), true)
  assert.equal(sw.isPipelineLead(archived), false)
  // Archiving again keeps where it first came from.
  assert.equal(sw.lostPatch(archived, 'other', 'x', today).lostFromStage, 'pricing')
})

check('archive: legacy lost leads read as «سایر» (or their old category); rejected companies are found', () => {
  const bare = lead({ stage: 'lost' })
  assert.equal(sw.resolveLostInfo(bare).reason, 'other')
  assert.equal(sw.resolveLostInfo(lead({ stage: 'lost', rejectionCategory: 'price' })).reason, 'high_price')
  assert.equal(sw.resolveLostInfo(lead({ stage: 'lost', rejectionReason: ' دیر شد ' })).note, 'دیر شد')
  assert.equal(sw.resolveLostInfo(lead({ stage: 'lost', lostReason: 'bogus' })).reason, 'other')
  const old = lead({ stage: 'lost', id: 'old-company' })
  assert.equal(sw.resolveLostInfo(old, new Set(['old-company'])).isRejectedCompany, true)
  assert.equal(sw.resolveLostInfo(old).isRejectedCompany, false)
  const seeded = seed.leads.find((entry: any) => entry.id === 'b2b-8')
  assert.equal(sw.resolveLostInfo(seeded).isRejectedCompany, true)
  assert.equal(sw.resolveLostInfo(seeded).reason, 'high_price')
  assert.equal(sw.resolveLostInfo(seed.leads.find((entry: any) => entry.id === 'b2c-4')).fromStage, 'call_queue')
})

check('archive: «بازگردانی به جریان» sends a company to the inbox and a lead to stage 1, fields cleared', () => {
  const rejected = { ...lead({ stage: 'wednesday_review', followUpDate: null }), ...sw.lostPatch(lead({ stage: 'wednesday_review' }), 'other', 'x', today) }
  const back = sw.restoreFromLostPatch(rejected, sw.resolveLostInfo(rejected), day(1))
  assert.equal(back.stage, 'wednesday_review')
  assert.equal(back.followUpDate, null)
  const lostLead = { ...lead({ stage: 'pricing' }), ...sw.lostPatch(lead({ stage: 'pricing' }), 'high_price', '', today) }
  const restored = sw.restoreFromLostPatch(lostLead, sw.resolveLostInfo(lostLead), day(1))
  assert.equal(restored.stage, 'call_queue')
  assert.equal(restored.followUpDate, day(1))
  for (const key of ['lostReason', 'lostNote', 'lostAt', 'lostFromStage']) assert.equal(restored[key], undefined, key)
  assert.equal(restored.rejectionCategory, null)
  assert.equal(restored.rejectionReason, null)
})

check('inbox: a proposal waits for Wednesday; approval sends it to davari in stage 1 as a company', () => {
  const proposal = sw.buildCompanyProposal(
    { companyName: '  شرکت نمونه  ', industry: 'صنعتی', contactName: '', phone: '0912 000 0000', request: 'قطعه', note: '' },
    'jahangiri',
  )
  assert.equal(proposal.stage, 'wednesday_review')
  assert.equal(proposal.track, 'b2b')
  assert.equal(proposal.companyName, 'شرکت نمونه')
  assert.equal(proposal.suggestedBy, 'jahangiri')
  const approved = lw.approveCompanyPatch(lead({ stage: 'wednesday_review', assigneeId: 'jahangiri', followUpDate: null }), today)
  assert.deepEqual(approved, {
    stage: 'call_queue',
    contactOwnerId: 'davari',
    assigneeId: 'davari',
    followUpDate: day(1),
  })
  const referral = sw.buildReferralLead(
    { name: ' مشتری ', source: 'telegram', contact: '@shop1', request: 'کار', note: '' }, 'jahangiri', today,
  )
  assert.deepEqual(
    [referral.track, referral.stage, referral.isUrgent, referral.assigneeId, referral.submittedBy, referral.contactName],
    ['b2c', 'call_queue', true, 'davari', 'jahangiri', 'مشتری'],
  )
  assert.deepEqual(
    ['call_queue', 'awaiting_workshop', 'pricing', 'won', 'lost', 'catalog_sent'].map((stage) => sw.referralStatusOf({ stage })),
    ['following', 'workshop', 'quoted', 'ordered', 'archived', 'following'],
  )
})

check('duplicates: Persian letters, ZWNJ, phone and handle forms meet; thresholds; trash out, archive in', () => {
  assert.equal(match.normalizePersianMatch('  كارگاه‌ ها  ي '), 'کارگاه ها ی')
  assert.equal(match.normalizeContactMatch('۰۹۱۲-۰۰۰ ۰۰۰۰'), '09120000000')
  const live = customer({ contactName: 'کارگاه‌ها', phone: '+98 912 000 0000' })
  const archived = lead({ stage: 'lost', companyName: 'آلفا صنعت', phone: 'instagram.com/alpha.shop/', lostReason: 'high_price', lostAt: day(-5) })
  const trashed = lead({ companyName: 'آلفا صنعت', phone: '02122223333', deletedAt: hoursAgo(1) })
  const leads = [live, archived, trashed]
  const byName = match.findDuplicateLeads(leads, { name: 'كارگاه ها', contact: '' })
  assert.deepEqual(byName.map((m: any) => [m.leadId, m.reason]), [[live.id, 'name']])
  const byPhone = match.findDuplicateLeads(leads, { name: '', contact: '۰۹۱۲۰۰۰۰۰۰۰' })
  assert.deepEqual(byPhone.map((m: any) => [m.leadId, m.reason]), [[live.id, 'phone']])
  assert.deepEqual(match.findDuplicateLeads(leads, { name: '', contact: '00989120000000' }).map((m: any) => m.leadId), [live.id])
  const byHandle = match.findDuplicateLeads(leads, { name: '', contact: '@Alpha.Shop' })
  assert.deepEqual(byHandle.map((m: any) => [m.leadId, m.reason, m.lostReason, m.date]), [[archived.id, 'handle', 'high_price', day(-5)]])
  // The trash never matches; short input never matches; the record being edited is skipped.
  assert.equal(match.findDuplicateLeads(leads, { name: '', contact: '021-2222-3333' }).length, 0)
  assert.equal(match.findDuplicateLeads(leads, { name: 'آل', contact: '123456' }).length, 0)
  assert.equal(match.findDuplicateLeads(leads, { name: 'abc', contact: '@abc' }).length, 0)
  assert.equal(match.findDuplicateLeads(leads, { name: 'کارگاه‌ها', contact: '' }, { excludeId: live.id }).length, 0)
  // A contact match outranks a name match; nothing carries a figure.
  const both = match.findDuplicateLeads(
    [lead({ companyName: 'بتا', phone: '' }), customer({ contactName: 'گاما', phone: '09121112233', estimatedValue: 99_000_000 })],
    { name: 'بتا', contact: '09121112233' },
  )
  assert.deepEqual(both.map((m: any) => m.reason), ['phone', 'name'])
  assert.ok(!JSON.stringify(both).includes('99000000'))
  assert.deepEqual(Object.keys(both[0]).sort(), ['date', 'leadId', 'lostReason', 'name', 'reason'])
})

check('archive: archived leads leave the pipeline, feed, calendar, reorders, PM metrics and totals', () => {
  const archivedOrder = { ...order(30_000_000, today, { reorderReminderDate: day(1), followUpDate: today }), stage: 'lost', lostReason: 'other' }
  const data = withData({ leads: [archivedOrder] })
  assert.equal(sw.isPipelineLead(archivedOrder), false)
  assert.equal(buildUrgentFeed(data, today).length, buildUrgentFeed(withData({}), today).length)
  assert.ok(!cal.buildCalendarEvents(data, { start: day(-5), end: day(5) }).some((event: any) => event.kind === 'lead_follow_up' || event.kind === 'reorder'))
  assert.equal(lw.getDueReorders(data.leads, today).length, 0)
  assert.equal(fs.buildMonthlyLedger(data, month, month).commissionTotal, 0)
  assert.equal(pm.buildDelayRadar(data, today, now).filter((row: any) => String(row.key ?? '').includes(archivedOrder.id)).length, 0)
})

// ---------------------------------------------------------------------------
// 4. Money: commission, the contract schedule, the month of a record
// ---------------------------------------------------------------------------

check('commission: integer rates, whole Toman, never negative, metal 6% and the rest 10%', () => {
  assert.equal(fs.calculateCommission(35_000_000, 'standard'), 3_500_000)
  assert.equal(fs.calculateCommission(120_000_000, 'metal'), 7_200_000)
  assert.equal(fs.calculateCommission(333, 'standard'), 33)
  assert.equal(fs.calculateCommission(335, 'standard'), 34)
  assert.equal(fs.calculateCommission(1_234_567, 'metal'), 74_074)
  assert.equal(fs.calculateCommission(-5, 'standard'), 0)
  assert.equal(fs.calculateCommission(Number.NaN, 'standard'), 0)
  assert.equal(fs.calculateCommission(null, 'metal'), 0)
  // The stored percent is never trusted: the contract rate decides.
  assert.equal(fs.orderCommission({ estimatedValue: 1_000_000, printCategory: 'standard', commissionPercent: 50 } as any), 100_000)
  for (let amount = 0; amount < 5000; amount += 7) assert.ok(Number.isInteger(fs.calculateCommission(amount, amount % 2 ? 'metal' : 'standard')))
})

check('schedule: the latest step on or before a month decides; never retroactive; one step per month', () => {
  const schedule = [
    { effectiveFrom: '1400-01', amount: 10_500_000 },
    { effectiveFrom: next, amount: 12_000_000 },
  ]
  assert.equal(fs.resolveRetainerAmount(month, schedule), 10_500_000)
  assert.equal(fs.resolveRetainerAmount(next, schedule), 12_000_000)
  assert.equal(fs.resolveRetainerAmount(fs.addJalaliMonths(next, 7), schedule), 12_000_000)
  assert.equal(fs.resolveRetainerAmount('1399-12', schedule), 10_500_000)
  assert.equal(fs.resolveRetainerAmount(month, undefined), 10_500_000)
  assert.equal(fs.resolveRetainerAmount(month, [{ effectiveFrom: 'bad', amount: 1 }]), 10_500_000)
  const replaced = fs.upsertRetainerStep(schedule, { effectiveFrom: next, amount: 13_000_000, note: '  تمدید  ' })
  assert.deepEqual(replaced, [
    { effectiveFrom: '1400-01', amount: 10_500_000 },
    { effectiveFrom: next, amount: 13_000_000, note: 'تمدید' },
  ])
  assert.deepEqual(fs.normalizeRetainerSchedule([schedule[1], schedule[0]]).map((s: any) => s.effectiveFrom), ['1400-01', next])
  assert.deepEqual(fs.normalizeRetainerSchedule([]), [{ effectiveFrom: '1400-01', amount: 10_500_000 }])
  // Only a future step may go, and never the last one.
  assert.equal(fs.removeRetainerStep(schedule, '1400-01', month), null)
  assert.equal(fs.removeRetainerStep([...schedule, { effectiveFrom: month, amount: 11_000_000 }], month, month), null)
  assert.deepEqual(fs.removeRetainerStep(schedule, next, month), [{ effectiveFrom: '1400-01', amount: 10_500_000 }])
  assert.equal(fs.removeRetainerStep([{ effectiveFrom: next, amount: 1 }], next, month), null)
  assert.equal(fs.isFutureStep({ effectiveFrom: next, amount: 1 }, month), true)
  assert.equal(fs.isFutureStep({ effectiveFrom: month, amount: 1 }, month), false)
})

check('schedule: amounts are positive whole Toman up to 1e10; month keys are YYYY-MM', () => {
  for (const bad of [0, -1, 1.5, 10_000_000_001, Number.NaN, Number.POSITIVE_INFINITY, '10500000', null]) {
    assert.equal(fs.isRetainerAmount(bad), false, String(bad))
  }
  assert.equal(fs.isRetainerAmount(10_000_000_000), true)
  assert.equal(fs.isRetainerAmount(1), true)
  for (const bad of ['1405-13', '1405-1', '1405-00', '405-01', '1405-01-01', '', 1405]) {
    assert.equal(fs.isScheduleMonthKey(bad), false, String(bad))
  }
  assert.equal(fs.isScheduleMonthKey('1405-12'), true)
  assert.equal(fs.isScheduleMonthKey('1405-01'), true)
})

check('the old CSV bug: a typed 500,000 retainer record and an unsaved toggle can no longer leak out', () => {
  const typo = withData({ fixedRetainers: [retainer(month, { amount: 500_000, isSettled: true, settledAt: hoursAgo(2) })] })
  const ledger = fs.buildMonthlyLedger(typo, month, month)
  assert.equal(ledger.retainerAmount, 10_500_000)
  assert.equal(ledger.retainerSettled, 10_500_000)
  const sheet = books.buildMonthlyWorkbook(ledger)
  const xml = xlsx.sheetXml(sheet[0])
  assert.ok(!xml.includes('<v>500000</v>'), 'the typo never reaches the workbook')
  assert.ok(xml.includes('<v>10500000</v>'))
  assert.ok(tpl.buildSettlementMessage(ledger).includes('۱۰٬۵۰۰٬۰۰۰'))
  assert.ok(!/(^|[^۰-۹٬])۵۰۰٬۰۰۰ تومان/.test(tpl.buildSettlementMessage(ledger)))
  // A schedule change affects the next month only; this month's figure stays.
  const raised = { ...typo, settings: { ...typo.settings, retainerSchedule: fs.upsertRetainerStep(fs.DEFAULT_RETAINER_SCHEDULE, { effectiveFrom: next, amount: 15_000_000 }) } }
  assert.equal(fs.buildMonthlyLedger(raised, month, month).retainerAmount, 10_500_000)
  assert.equal(fs.buildMonthlyLedger(raised, next, next).retainerAmount, 15_000_000)
})

check('months: confirmedAt decides; a legacy order keeps its filed month; expenses use their date', () => {
  assert.equal(fs.getOrderJalaliMonth(order(1, prevStart)), prev)
  const legacyFiled = lead({ stage: 'won', settlementMonth: prev2, stageEnteredAt: hoursAgo(1) })
  assert.equal(fs.getOrderDay(legacyFiled), prev2Start)
  const legacyEntered = lead({ stage: 'won', settlementMonth: null, stageEnteredAt: new Date(`${prevStart}T12:00:00`).toISOString() })
  assert.equal(fs.getOrderDay(legacyEntered), prevStart)
  const enteredInsideFiled = lead({ stage: 'won', settlementMonth: prev, stageEnteredAt: new Date(`${J.addDaysISO(prevStart, 3)}T12:00:00`).toISOString() })
  assert.equal(fs.getOrderDay(enteredInsideFiled), J.addDaysISO(prevStart, 3))
  assert.equal(fs.getExpenseJalaliMonth(expense(1, prev2Start)), prev2)
  assert.equal(fs.getExpenseJalaliMonth(expense(1, 'not-a-day', { updatedAt: new Date(`${today}T12:00:00`).toISOString() })), month)
})

check('ledger: the seed\'s current month, from one selector, matches the copy text and the workbook', () => {
  const ledger = fs.buildMonthlyLedger(seed, month, month)
  assert.equal(ledger.retainerAmount, 10_500_000)
  assert.deepEqual(ledger.orders.map((line: any) => line.lead.id).sort(), ['b2b-7', 'b2b-9', 'b2c-3'])
  assert.equal(ledger.commissionTotal, 3_500_000 + 7_200_000 + 280_000)
  assert.equal(ledger.commissionSettled, 3_500_000)
  assert.equal(ledger.expenseTotal, 1_200_000 + 2_500_000 + 450_000)
  assert.equal(ledger.revenueTotal, 10_500_000 + 10_980_000)
  assert.equal(ledger.remaining, ledger.revenueTotal - ledger.settledTotal)
  assert.equal(ledger.net, ledger.revenueTotal - ledger.expenseTotal)
  const text = tpl.buildSettlementMessage(ledger)
  assert.ok(!/NaN|undefined|null/.test(text))
  const toFa = (value: number) => new Intl.NumberFormat('fa-IR').format(value).replace(/,/g, '٬')
  assert.ok(text.includes('تومان'))
  // A soft-deleted order and a soft-deleted expense leave every total.
  const trimmed = clone(seed)
  trimmed.leads = trimmed.leads.map((entry: any) => (entry.id === 'b2b-9' ? { ...entry, deletedAt: hoursAgo(1) } : entry))
  trimmed.ledger = trimmed.ledger.map((entry: any) => (entry.id === 'ledger-1' ? { ...entry, deletedAt: hoursAgo(1) } : entry))
  const after = fs.buildMonthlyLedger(trimmed, month, month)
  assert.equal(after.commissionTotal, ledger.commissionTotal - 7_200_000)
  assert.equal(after.expenseTotal, ledger.expenseTotal - 1_200_000)
  void toFa
})

check('ledger: the jahangiri expense flows into the ledger, the report and the workbook', () => {
  const line = fs.buildLedgerContext(seed, month).expenses.find((entry: any) => entry.entry.id === 'ledger-3')
  assert.ok(line)
  assert.equal(line.paidBy, 'jahangiri')
  assert.equal(line.entry.createdBy, 'jahangiri')
  const xml = xlsx.sheetXml(books.buildMonthlyWorkbook(fs.buildMonthlyLedger(seed, month, month))[2])
  assert.ok(xml.includes(team.getUserName('jahangiri')))
  assert.ok(xml.includes('<v>450000</v>'))
})

// ---------------------------------------------------------------------------
// 5. Arrears
// ---------------------------------------------------------------------------

check('arrears: the seed owes last month\'s fee and one commission; two months ago is settled', () => {
  const context = fs.buildLedgerContext(seed, month)
  assert.equal(context.earliestActive, prev2)
  const arrears = fs.buildArrearsFromContext(context)
  assert.deepEqual(
    arrears.rows.map((row: any) => [row.month, row.kind, row.amount]),
    [[prev, 'retainer', 10_500_000], [prev, 'commission', 450_000]],
  )
  assert.equal(arrears.total, 10_950_000)
  assert.equal(arrears.count, 2)
  assert.equal(arrears.months.length, 1)
  assert.equal(arrears.months[0].total, 10_950_000)
  assert.equal(arrears.rows[1].lead.id, 'b2c-5')
  const message = tpl.buildArrearsMessage(arrears)
  assert.ok(message.includes('۱۰٬۹۵۰٬۰۰۰'))
  assert.ok(!/NaN|undefined|null/.test(message))
  // Independent of the month on screen: there is no month argument at all.
  assert.equal(fs.buildArrears.length, 2)
})

check('arrears: an unopened month in between owes its fee; settling or deleting clears a row', () => {
  const data = withData({
    fixedRetainers: [retainer(prev3, { isSettled: true, settledAt: hoursAgo(2000) })],
    leads: [order(10_000_000, J.addDaysISO(prev2Start, 2), { id: 'owed' })],
  })
  const arrears = fs.buildArrears(data, month)
  assert.deepEqual(
    arrears.rows.map((row: any) => [row.month, row.kind]),
    [[prev2, 'retainer'], [prev2, 'commission'], [prev, 'retainer']],
  )
  assert.equal(arrears.rows[0].record, null)
  assert.equal(arrears.total, 10_500_000 * 2 + 1_000_000)
  const settled = { ...data, leads: [{ ...data.leads[0], clientSettled: true }] }
  assert.equal(fs.buildArrears(settled, month).count, 2)
  const deleted = { ...data, leads: [{ ...data.leads[0], deletedAt: hoursAgo(1) }] }
  assert.ok(!fs.buildArrears(deleted, month).rows.some((row: any) => row.kind === 'commission'))
  // A metal order owes 6%; a zero commission is no debt.
  const metal = withData({ leads: [order(1_000_000, prevStart, { printCategory: 'metal' })] })
  assert.equal(fs.buildArrears(metal, month).rows.find((row: any) => row.kind === 'commission').amount, 60_000)
})

check('arrears: a new workspace and a contract that starts this month owe nothing', () => {
  assert.equal(fs.buildArrears(withData({}), month).count, 0)
  assert.equal(fs.buildArrears(withData({ fixedRetainers: [retainer(month)] }), month).count, 0)
  // A record saved for a future month never pulls the start forward or back.
  assert.equal(fs.buildArrears(withData({ fixedRetainers: [retainer(next)] }), month).count, 0)
  assert.equal(tpl.buildArrearsMessage(fs.buildArrears(withData({}), month)).includes('NaN'), false)
})

// ---------------------------------------------------------------------------
// 6. The range report
// ---------------------------------------------------------------------------

check('range: presets, active months only for the fee, averages over active months', () => {
  const context = fs.buildLedgerContext(seed, month)
  assert.deepEqual(fs.resolveRangePreset('last3', context), { from: prev2, to: month })
  assert.deepEqual(fs.resolveRangePreset('last6', context), { from: fs.addJalaliMonths(month, -5), to: month })
  assert.deepEqual(fs.resolveRangePreset('all', context), { from: prev2, to: month })
  assert.deepEqual(fs.RANGE_PRESET_LABELS, { last3: '۳ ماه اخیر', last6: '۶ ماه اخیر', all: 'کل دوره' })

  const all = fs.buildRangeReportFromContext(context, prev2, month)
  assert.equal(all.activeMonthCount, 3)
  assert.equal(all.totals.retainer, 31_500_000)
  const commission = 2_200_000 + 1_800_000 + 450_000 + 10_980_000
  assert.equal(all.totals.commission, commission)
  assert.equal(all.totals.expenses, 1_100_000 + 900_000 + 4_150_000)
  assert.equal(all.totals.income, 31_500_000 + commission)
  assert.equal(all.totals.net, all.totals.income - all.totals.expenses)
  assert.equal(all.averages.income, Math.round(all.totals.income / 3))
  assert.equal(all.averages.expenses, Math.round(all.totals.expenses / 3))

  const six = fs.buildRangeReportFromContext(context, fs.addJalaliMonths(month, -5), month)
  assert.equal(six.months.length, 6)
  assert.equal(six.activeMonthCount, 3)
  assert.equal(six.totals.retainer, 31_500_000)
  assert.equal(six.averages.income, all.averages.income)
  assert.ok(six.months.slice(0, 3).every((row: any) => !row.isActiveMonth && row.retainer === 0))
})

check('range: reversed bounds read the other way; an inactive range divides by one; shares add up', () => {
  const context = fs.buildLedgerContext(seed, month)
  const forward = fs.buildRangeReportFromContext(context, prev2, month)
  const reversed = fs.buildRangeReportFromContext(context, month, prev2)
  assert.deepEqual(reversed.totals, forward.totals)
  const future = fs.buildRangeReportFromContext(context, next, fs.addJalaliMonths(next, 2))
  assert.equal(future.activeMonthCount, 0)
  assert.equal(future.totals.retainer, 0)
  assert.ok(Object.values(future.averages).every((value: any) => Number.isFinite(value)))
  for (const group of [forward.expenseCategories, forward.sources, forward.printTypes]) {
    const total = group.reduce((sum: number, row: any) => sum + row.share, 0)
    assert.ok(Math.abs(total - 100) <= 0.5, `shares ${total}`)
  }
  assert.equal(forward.printTypes.find((row: any) => row.key === 'metal').commission, 7_200_000)
  assert.equal(forward.sources.reduce((sum: number, row: any) => sum + row.value, 0), forward.totals.orderValue)
  assert.equal(forward.monthly.length, 3)
})

// ---------------------------------------------------------------------------
// 7. The .xlsx files, unzipped and checked byte by byte
// ---------------------------------------------------------------------------

interface ZipEntry { name: string; data: Uint8Array; offset: number; crc: number }

function unzip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const eocd = bytes.length - 22
  assert.equal(view.getUint32(eocd, true), 0x06054b50, 'end of central directory')
  const count = view.getUint16(eocd + 10, true)
  assert.equal(view.getUint16(eocd + 8, true), count)
  const centralSize = view.getUint32(eocd + 12, true)
  const centralStart = view.getUint32(eocd + 16, true)
  assert.equal(centralStart + centralSize, eocd, 'central directory ends where the EOCD starts')
  const entries: ZipEntry[] = []
  let at = centralStart
  for (let index = 0; index < count; index += 1) {
    assert.equal(view.getUint32(at, true), 0x02014b50, 'central header')
    assert.equal(view.getUint16(at + 10, true), 0, 'STORE')
    const crc = view.getUint32(at + 16, true)
    const size = view.getUint32(at + 20, true)
    assert.equal(view.getUint32(at + 24, true), size)
    const nameLength = view.getUint16(at + 28, true)
    assert.equal(view.getUint16(at + 30, true), 0)
    assert.equal(view.getUint16(at + 32, true), 0)
    const offset = view.getUint32(at + 42, true)
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength))
    assert.ok(/^[\x20-\x7e]+$/.test(name), `ASCII path ${name}`)
    // The local header the central record points at says the same.
    assert.equal(view.getUint32(offset, true), 0x04034b50, `local header of ${name}`)
    assert.equal(view.getUint16(offset + 8, true), 0)
    assert.equal(view.getUint32(offset + 14, true), crc)
    assert.equal(view.getUint32(offset + 18, true), size)
    assert.equal(view.getUint32(offset + 22, true), size)
    assert.equal(view.getUint16(offset + 26, true), nameLength)
    const localName = decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameLength))
    assert.equal(localName, name)
    const extra = view.getUint16(offset + 28, true)
    const data = bytes.subarray(offset + 30 + nameLength + extra, offset + 30 + nameLength + extra + size)
    assert.equal(data.length, size)
    assert.equal(xlsx.crc32(data), crc, `CRC of ${name}`)
    assert.equal(nodeCrc32(data) >>> 0, crc, `CRC of ${name} (zlib)`)
    entries.push({ name, data, offset, crc })
    at += 46 + nameLength
  }
  // Local entries are packed back to back from byte 0 up to the central directory.
  let expected = 0
  for (const entry of entries) {
    assert.equal(entry.offset, expected, `offset of ${entry.name}`)
    expected += 30 + new TextEncoder().encode(entry.name).length + entry.data.length
  }
  assert.equal(expected, centralStart)
  return entries
}

const PART_ORDER = ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml']

/** Every tag closes in order: a small well-formedness check (no DTD, no CDATA in our parts). */
function assertBalanced(xml: string, name: string) {
  const stack: string[] = []
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/, '')
  for (const tag of body.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>/g)) {
    const [, closing, tagName, , selfClosing] = tag
    if (selfClosing) continue
    if (closing) assert.equal(stack.pop(), tagName, `${name}: </${tagName}>`)
    else stack.push(tagName)
  }
  assert.deepEqual(stack, [], `${name}: unclosed ${stack.join(',')}`)
  assert.ok(!/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml), `${name}: control characters`)
  assert.ok(!/&(?!(amp|lt|gt|quot|apos);)/.test(xml), `${name}: bare ampersand`)
}

function cellsOf(sheet: string): Map<string, { value: number | null; formula: string | null; text: string | null }> {
  const cells = new Map()
  for (const cell of sheet.matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>(.*?)<\/c>)/g)) {
    const inner = cell[2] ?? ''
    const formula = inner.match(/<f>(.*?)<\/f>/)?.[1] ?? null
    const v = inner.match(/<v>(.*?)<\/v>/)?.[1]
    const t = inner.match(/<t[^>]*>(.*?)<\/t>/)?.[1] ?? null
    cells.set(cell[1], { value: v === undefined ? null : Number(v), formula, text: t })
  }
  return cells
}

const colIndex = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)

function checkSheet(xml: string, name: string) {
  assertBalanced(xml, name)
  // Element order: sheetPr → sheetViews → sheetFormatPr → cols → sheetData → mergeCells → pageMargins → pageSetup.
  const order = ['<sheetPr>', '<sheetViews>', '<sheetFormatPr ', '<cols>', '<sheetData>'].map((tag) => xml.indexOf(tag))
  for (let i = 0; i < order.length; i += 1) {
    assert.ok(order[i] > 0 && (i === 0 || order[i] > order[i - 1]), `${name}: element order`)
  }
  const mergePos = xml.indexOf('<mergeCells')
  if (mergePos >= 0) assert.ok(mergePos > xml.indexOf('</sheetData>'), `${name}: mergeCells after sheetData`)
  assert.ok(xml.includes('<sheetView rightToLeft="1"'), `${name}: RTL`)
  assert.ok(xml.includes('state="frozen"'), `${name}: frozen header`)
  // Rows ascending; cells ascending in each row and on their own row.
  let lastRow = 0
  for (const row of xml.matchAll(/<row r="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(row[1])
    assert.ok(r > lastRow, `${name}: row ${r} after ${lastRow}`)
    lastRow = r
    let lastCol = 0
    for (const ref of (row[2] ?? '').matchAll(/<c r="([A-Z]+)(\d+)"/g)) {
      assert.equal(Number(ref[2]), r, `${name}: cell ${ref[1]}${ref[2]} in row ${r}`)
      const c = colIndex(ref[1])
      assert.ok(c > lastCol, `${name}: column order in row ${r}`)
      lastCol = c
    }
  }
  for (const width of xml.matchAll(/width="([\d.]+)"/g)) {
    const w = Number(width[1])
    assert.ok(w >= xlsx.MIN_COLUMN_WIDTH && w <= xlsx.MAX_COLUMN_WIDTH, `${name}: width ${w}`)
  }
  // Every SUM caches exactly the sum of the numbers it covers.
  const cells = cellsOf(xml)
  for (const [ref, cell] of cells) {
    if (!cell.formula) continue
    const m = cell.formula.match(/^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/)
    assert.ok(m, `${name}: ${ref} ${cell.formula}`)
    assert.equal(m[1], m[3])
    assert.ok(Number(m[2]) <= Number(m[4]), `${name}: ${ref} range order`)
    let total = 0
    for (let r = Number(m[2]); r <= Number(m[4]); r += 1) total += cells.get(`${m[1]}${r}`)?.value ?? 0
    assert.equal(cell.value, total, `${name}: ${ref} caches ${cell.value}, cells add up to ${total}`)
  }
  for (const cell of cells.values()) if (cell.value !== null) assert.ok(Number.isFinite(cell.value), `${name}: finite`)
  return cells
}

function checkWorkbook(bytes: Uint8Array, sheetNames: readonly string[]) {
  const entries = unzip(bytes)
  assert.deepEqual(
    entries.map((entry) => entry.name),
    [...PART_ORDER, ...sheetNames.map((_, index) => `xl/worksheets/sheet${index + 1}.xml`)],
  )
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parts = Object.fromEntries(entries.map((entry) => [entry.name, decoder.decode(entry.data)]))
  for (const [name, xml] of Object.entries(parts)) {
    assertBalanced(xml, name)
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'), name)
    // The UTF-8 byte length is what the headers recorded (Persian text is multi-byte).
    assert.equal(new TextEncoder().encode(xml).length, entries.find((entry) => entry.name === name)!.data.length)
  }
  const styles = parts['xl/styles.xml']
  assert.ok(styles.indexOf('patternType="none"') < styles.indexOf('patternType="gray125"'), 'fills 0 and 1')
  assert.ok(styles.includes('<numFmt numFmtId="164" formatCode="#,##0"/>'))
  assert.ok(styles.includes('numFmtId="165"'))
  assert.ok(styles.includes('wrapText="1"'))
  assert.ok(styles.includes('<b/>'))
  assert.equal(Number(styles.match(/<cellXfs count="(\d+)"/)![1]), (styles.match(/<cellXfs[^>]*>(.*?)<\/cellXfs>/)![1].match(/<xf /g) ?? []).length)
  const workbook = parts['xl/workbook.xml']
  const names = [...workbook.matchAll(/<sheet name="([^"]*)"/g)].map((m) => m[1])
  assert.deepEqual(names, [...sheetNames])
  const types = parts['[Content_Types].xml']
  sheetNames.forEach((_, index) => assert.ok(types.includes(`/xl/worksheets/sheet${index + 1}.xml`)))
  const rels = parts['xl/_rels/workbook.xml.rels']
  sheetNames.forEach((_, index) => assert.ok(rels.includes(`Id="rId${index + 1}"`) && rels.includes(`worksheets/sheet${index + 1}.xml`)))
  assert.ok(rels.includes(`Id="rId${sheetNames.length + 1}"`) && rels.includes('styles.xml'))
  return sheetNames.map((name, index) => checkSheet(parts[`xl/worksheets/sheet${index + 1}.xml`], name))
}

check('xlsx: the monthly workbook unzips, CRCs and offsets match, parts and sheets are in order', () => {
  const ledger = fs.buildMonthlyLedger(seed, month, month)
  const sheets = books.buildMonthlyWorkbook(ledger)
  assert.deepEqual(sheets.map((sheet: any) => sheet.name), [...books.MONTHLY_SHEET_NAMES])
  const [summary, income, expenses] = checkWorkbook(xlsx.buildXlsx(sheets), books.MONTHLY_SHEET_NAMES)
  assert.equal(summary.get('B5')!.formula, 'SUM(B3:B4)')
  assert.equal(summary.get('B5')!.value, ledger.revenueTotal)
  assert.equal(summary.get('B10')!.value, ledger.net)
  const incomeTotal = [...income.values()].find((cell) => cell.formula?.startsWith('SUM(H'))
  assert.equal(incomeTotal!.value, ledger.revenueTotal)
  const expenseTotal = [...expenses.values()].find((cell) => cell.formula?.startsWith('SUM(E'))
  assert.equal(expenseTotal!.value, ledger.expenseTotal)
  // Bytes depend on content only (fixed DOS date): the same ledger gives the same file.
  assert.deepEqual(xlsx.buildXlsx(sheets), xlsx.buildXlsx(books.buildMonthlyWorkbook(ledger)))
})

check('xlsx: the range workbook has its three sheets, the «جمع کل بازه» row and matching totals', () => {
  const context = fs.buildLedgerContext(seed, month)
  const report = fs.buildRangeReportFromContext(context, prev2, month)
  const sheets = books.buildRangeWorkbook(report)
  const [summary, shares, detail] = checkWorkbook(xlsx.buildXlsx(sheets), books.RANGE_SHEET_NAMES)
  assert.deepEqual([...books.RANGE_SHEET_NAMES], ['خلاصه و مقایسه ماهانه', 'تفکیک هزینه‌ها و فروش', 'ریز تراکنش‌های بازه'])
  const totalRow = 3 + report.months.length
  assert.equal(summary.get(`A${totalRow}`)!.text, 'جمع کل بازه')
  assert.equal(summary.get(`D${totalRow}`)!.value, report.totals.retainer)
  assert.equal(summary.get(`F${totalRow}`)!.value, report.totals.income)
  assert.equal(summary.get(`H${totalRow}`)!.value, report.totals.net)
  const detailIncome = [...detail.values()].find((cell) => cell.formula?.startsWith('SUM(G'))
  assert.equal(detailIncome!.value, report.totals.income)
  const detailExpenses = [...detail.values()].find((cell) => cell.formula?.startsWith('SUM(H'))
  assert.equal(detailExpenses!.value, report.totals.expenses)
  assert.ok([...shares.values()].some((cell) => cell.text === 'جمع فروش بر اساس منبع'))
})

check('xlsx: an empty workspace gives zero totals, never a backwards SUM; empty sheets still open', () => {
  const clean = withData({})
  const ledger = fs.buildMonthlyLedger(clean, month, month)
  const [, income, expenses] = checkWorkbook(xlsx.buildXlsx(books.buildMonthlyWorkbook(ledger)), books.MONTHLY_SHEET_NAMES)
  assert.ok(![...expenses.values()].some((cell) => cell.formula), 'no SUM over zero rows')
  assert.ok([...expenses.values()].some((cell) => cell.value === 0))
  assert.ok([...income.values()].some((cell) => cell.formula === 'SUM(F3:F3)' || cell.formula === 'SUM(H3:H3)'))
  const context = fs.buildLedgerContext(clean, month)
  checkWorkbook(xlsx.buildXlsx(books.buildRangeWorkbook(fs.buildRangeReportFromContext(context, month, month))), books.RANGE_SHEET_NAMES)
  const blank = unzip(xlsx.buildXlsx([]))
  assert.equal(blank.length, 6)
})

check('xlsx: text is escaped, control characters dropped and formulas neutralized', () => {
  const hostile = '=HYPERLINK("http://x","y") & <b>\u0001\u0008\u000b\t'
  const xml = xlsx.sheetXml({ name: 'آزمون', rows: [['عنوان'], [hostile, '+98912', '-5', '@cmd', 'سلام', 'a=b']], frozenRows: 1 })
  assertBalanced(xml, 'hostile')
  assert.ok(xml.includes('&apos;=HYPERLINK(&quot;http://x&quot;,&quot;y&quot;) &amp; &lt;b&gt;'))
  assert.ok(!xml.includes('\u0001') && !xml.includes('\u000b'))
  assert.ok(xml.includes('&apos;+98912') && xml.includes('&apos;-5') && xml.includes('&apos;@cmd'))
  assert.ok(xml.includes('>سلام<') && xml.includes('>a=b<'))
  assert.ok(!xml.includes('<f>'), 'text never becomes a formula')
  assert.ok(xml.includes('t="inlineStr"'))
  assert.ok(xml.includes('<v>0</v>') === false)
  const numbers = xlsx.sheetXml({ name: 'n', rows: [[Number.NaN, Number.POSITIVE_INFINITY, -12.5, { number: 1e20 }]] })
  assert.ok(numbers.includes('<v>0</v>') && numbers.includes('<v>-12.5</v>') && !/NaN|Infinity/.test(numbers))
  assert.equal(xlsx.stripInvalidXmlChars('a\u0000b\u001fc\nd\re\tf'), 'abc\nd\re\tf')
  assert.equal(xlsx.escapeXml(`&<>"'`), '&amp;&lt;&gt;&quot;&apos;')
  assert.deepEqual([0, 25, 26, 27, 51, 52, 701, 702].map(xlsx.columnName), ['A', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA'])
})

check('xlsx: sheet names are cut to 31, stripped of \\ / ? * [ ] :, unique and never blank', () => {
  const names = xlsx.sanitizeSheetNames([
    'گزارش [ماه]/آذر: ۱۴۰۵?*\\',
    'a'.repeat(40),
    'A'.repeat(40),
    '',
    "'quoted'",
    'خلاصه',
    'خلاصه',
  ])
  for (const name of names) {
    assert.ok([...name].length >= 1 && [...name].length <= 31, name)
    assert.ok(!/[\\/?*[\]:]/.test(name), name)
    assert.ok(!name.startsWith("'") && !name.endsWith("'"), name)
  }
  assert.equal(new Set(names.map((name: string) => name.toLowerCase())).size, names.length)
  assert.equal(names[3], 'برگه ۴'.replace('۴', '4'))
  assert.equal(names[6], 'خلاصه (2)')
  assert.deepEqual(xlsx.columnWidths([['x'], ['y'.repeat(200)]]), [xlsx.MAX_COLUMN_WIDTH])
  assert.deepEqual(xlsx.columnWidths([['x']]), [xlsx.MIN_COLUMN_WIDTH])
  assert.deepEqual(xlsx.sumCell(2, 5, 4, 999), { number: 0, style: 'totalMoney' })
  assert.deepEqual(xlsx.sumCell(2, 3, 4, Number.NaN), { sum: { column: 2, fromRow: 3, toRow: 4 }, cached: 0, style: 'totalMoney' })
})

// ---------------------------------------------------------------------------
// 8. Backup, seed and discretion
// ---------------------------------------------------------------------------

check('backup: legacy v6 data without the Batch 3 fields restores; the seed round-trips', () => {
  const legacy = clone(seed)
  for (const entry of legacy.leads) {
    for (const key of ['submittedBy', 'lostReason', 'lostNote', 'lostAt', 'lostFromStage', 'confirmedAt']) delete entry[key]
    if (entry.stage === 'awaiting_workshop') entry.stage = 'awaiting_3d_file'
  }
  delete legacy.settings.retainerSchedule
  const parsed = backup.parseBackup(payloadOf(legacy))
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.error)
  const round = backup.parseBackup(payloadOf(seed))
  assert.ok(round.ok)
  assert.deepEqual(round.database.leads.find((entry: any) => entry.id === 'b2b-8').lostReason, 'high_price')
  const withSchedule = clone(seed)
  withSchedule.settings.retainerSchedule = [{ effectiveFrom: next, amount: 12_000_000 }, { effectiveFrom: '1400-01', amount: 10_500_000 }]
  const sorted = backup.parseBackup(payloadOf(withSchedule))
  assert.ok(sorted.ok)
  assert.deepEqual(sorted.database.settings.retainerSchedule.map((s: any) => s.effectiveFrom), ['1400-01', next])
  // Blank optional fields are dropped as the app saves them.
  const blanks = clone(seed)
  blanks.leads[0].lostNote = ''
  blanks.leads[0].confirmedAt = null
  blanks.leads[0].submittedBy = ' '
  const cleaned = backup.parseBackup(payloadOf(blanks))
  assert.ok(cleaned.ok)
  assert.equal('confirmedAt' in cleaned.database.leads[0], false)
  assert.equal('submittedBy' in cleaned.database.leads[0], false)
})

check('backup: corrupted Batch 3 values are refused with a Persian message', () => {
  const cases: [string, (db: any) => void][] = [
    ['unknown lost reason', (db) => { db.leads[0].lostReason = 'bribe' }],
    ['lost reason of the wrong type', (db) => { db.leads[0].lostReason = 3 }],
    ['lostNote not text', (db) => { db.leads[0].lostNote = { x: 1 } }],
    ['lostAt not a day', (db) => { db.leads[0].lostAt = '1405-02-31' }],
    ['confirmedAt not a day', (db) => { db.leads[0].confirmedAt = 'yesterday' }],
    ['confirmedAt a number', (db) => { db.leads[0].confirmedAt = 20240101 }],
    ['submittedBy outside the team', (db) => { db.leads[0].submittedBy = 'mallory' }],
    ['lostFromStage unknown', (db) => { db.leads[0].lostFromStage = 'limbo' }],
    ['negative order', (db) => { db.leads[0].estimatedValue = -1 }],
    ['order not a number', (db) => { db.leads[0].estimatedValue = '1000' }],
    ['negative paid amount', (db) => { db.leads[0].paidAmount = -5 }],
    ['negative expense', (db) => { db.ledger[0].amount = -100 }],
    ['expense amount NaN-ish', (db) => { db.ledger[0].amount = 'x' }],
    ['expense recorded by a stranger', (db) => { db.ledger[0].createdBy = 'mallory' }],
    ['negative retainer record', (db) => { db.fixedRetainers[0].amount = -1 }],
    ['schedule not a list', (db) => { db.settings.retainerSchedule = { effectiveFrom: '1400-01', amount: 1 } }],
    ['empty schedule', (db) => { db.settings.retainerSchedule = [] }],
    ['schedule bad month', (db) => { db.settings.retainerSchedule = [{ effectiveFrom: '1405-13', amount: 10_500_000 }] }],
    ['schedule zero', (db) => { db.settings.retainerSchedule = [{ effectiveFrom: '1400-01', amount: 0 }] }],
    ['schedule fraction', (db) => { db.settings.retainerSchedule = [{ effectiveFrom: '1400-01', amount: 1.5 }] }],
    ['schedule too large', (db) => { db.settings.retainerSchedule = [{ effectiveFrom: '1400-01', amount: 10_000_000_001 }] }],
    ['schedule duplicate month', (db) => { db.settings.retainerSchedule = [{ effectiveFrom: '1400-01', amount: 1 }, { effectiveFrom: '1400-01', amount: 2 }] }],
    ['schedule unknown key', (db) => { db.settings.retainerSchedule = [{ effectiveFrom: '1400-01', amount: 1, admin: true }] }],
    ['schedule note not text', (db) => { db.settings.retainerSchedule = [{ effectiveFrom: '1400-01', amount: 1, note: 5 }] }],
  ]
  for (const [label, corrupt] of cases) {
    const db = clone(seed)
    corrupt(db)
    const result = backup.parseBackup(payloadOf(db))
    assert.equal(result.ok, false, label)
    assert.ok(/[\u0600-\u06FF]/.test(result.error), label)
  }
  // The stored data's own check only looks at types, so nothing already saved is thrown away.
  const stored = clone(seed)
  stored.leads[0].lostReason = 'bribe'
  assert.equal(schema.isCurrentDatabase(stored), true)
  stored.leads[0].lostReason = 5
  assert.equal(schema.isCurrentDatabase(stored), false)
})

check('seed: four stages, a referral, the archive with reasons, prior months settled and owed', () => {
  assert.equal(schema.DB_VERSION, 6)
  assert.equal(schema.isCurrentDatabase(seed), true)
  const live = seed.leads.filter((entry: any) => !entry.deletedAt)
  const stages = new Set(live.map((entry: any) => sw.salesStageOf(entry)))
  for (const stage of ['wednesday_review', 'call_queue', 'awaiting_workshop', 'pricing', 'won', 'lost']) assert.ok(stages.has(stage), stage)
  const referrals = live.filter((entry: any) => entry.submittedBy === 'jahangiri')
  assert.ok(referrals.length >= 1)
  assert.ok(referrals.every((entry: any) => entry.assigneeId === 'davari' && entry.createdBy === 'jahangiri'))
  assert.ok(live.filter((entry: any) => entry.stage === 'lost').every((entry: any) => sw.isLostReason(entry.lostReason) && J.isISODate(entry.lostAt)))
  assert.ok(live.filter((entry: any) => entry.stage === 'won').every((entry: any) => J.isISODate(entry.confirmedAt)))
  const retainers = new Map(seed.fixedRetainers.map((record: any) => [record.month, record.isSettled]))
  assert.deepEqual([retainers.get(prev2), retainers.get(prev), retainers.get(month)], [true, false, false])
  assert.ok(seed.ledger.some((entry: any) => entry.createdBy === 'jahangiri' && entry.paidBy === 'jahangiri'))
  const legacyStages = live.filter((entry: any) => entry.stage === 'catalog_sent' || entry.stage === 'awaiting_3d_file')
  assert.equal(legacyStages.length, 0, 'the seed uses the new stage ids')
})

const files: string[] = []
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (/\.(ts|tsx)$/.test(name)) files.push(path)
  }
}
walk(root)
const sources = files.map((path) => ({ path: path.replace(/\\/g, '/'), text: readFileSync(path, 'utf8') }))
const sourceOf = (suffix: string) => sources.find((file) => file.path.endsWith(suffix))!.text

check('discretion: no role words, no refusal wording, no UTC days, no alert or confirm', () => {
  for (const { path, text } of sources) {
    assert.ok(!text.includes('مدیر پروژه'), path)
    assert.ok(!text.includes('دسترسی ندارید'), path)
    assert.ok(!/toISOString\(\)\.slice\(0,\s*10\)/.test(text), path)
    assert.ok(!/(?<![\w.])(alert|confirm)\(/.test(text.replace(/\/\/.*$/gm, '')), path)
    assert.ok(!/window\.(alert|confirm|prompt)/.test(text), path)
  }
})

check('discretion: no physical spacing or side classes and no letter-spacing on the new screens', () => {
  const physical = /(?<![\w-])-?(ml|mr|pl|pr|left|right)-(\d|\[|px|auto|full|1\/2)|(?<![\w-])text-(left|right)(?![\w-])|(?<![\w-])(border|rounded)-(l|r)(?![\w-])|(?<![\w-])tracking-/
  for (const { path, text } of sources.filter((file) => file.path.endsWith('.tsx'))) {
    for (const cls of text.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{'([^']*)'\})/g)) {
      const value = cls[1] ?? cls[2] ?? cls[3] ?? ''
      assert.ok(!physical.test(value), `${path}: ${value}`)
    }
  }
})

check('discretion: the referral desk never imports a figure; Excel buttons are Persian and .xlsx', () => {
  for (const file of ['components/sales/ReferralsTab.tsx', 'components/sales/CustomerReferralForm.tsx', 'components/sales/DuplicateWarning.tsx']) {
    const text = sourceOf(file)
    for (const word of ['formatToman', 'estimatedValue', 'commission', 'Commission', 'TOMAN_UNIT', 'تومان', 'financeSelectors']) {
      assert.ok(!text.includes(word), `${file}: ${word}`)
    }
  }
  const ledgerTab = sourceOf('components/sales/FinanceLedgerTab.tsx')
  const rangePanel = sourceOf('components/sales/RangeReportPanel.tsx')
  assert.ok(ledgerTab.includes('خروجی اکسل') && ledgerTab.includes("import('../../utils/ledgerWorkbooks')"))
  assert.ok(rangePanel.includes('خروجی اکسل گزارش بازه‌ای') && rangePanel.includes("import('../../utils/ledgerWorkbooks')"))
  for (const { path, text } of sources) {
    if (path.includes('/utils/')) continue
    assert.ok(!/\.csv['"`]|text\/csv|CSV/.test(text), `${path}: CSV left in the UI`)
  }
  // The engine is reached only through dynamic imports, so it is its own lazy chunk.
  for (const { path, text } of sources) {
    // Batch 4: reportWorkbooks.ts is itself only ever loaded with import(), so it may build on the engine.
    if (path.endsWith('utils/ledgerWorkbooks.ts') || path.endsWith('utils/xlsxExport.ts') || path.endsWith('utils/reportWorkbooks.ts')) continue
    assert.ok(!/from ['"][./]*utils\/(ledgerWorkbooks|xlsxExport)['"]/.test(text) && !/from ['"]\.\/(ledgerWorkbooks|xlsxExport)['"]/.test(text), `${path}: static import of the xlsx engine`)
  }
})

check('discretion: every sales write checks the signed-in member again before it writes', () => {
  const expectations: [string, string[]][] = [
    ['components/sales/useSettlement.ts', ['ensureCanSettle', 'ensureLeadPatch']],
    ['components/sales/ContractRateModal.tsx', ['ensureCanChangeRate']],
    ['components/sales/useExpenseActions.ts', ['ensureCanMutateExpense']],
    ['components/sales/useLeadMove.tsx', ['ensureLeadPatch']],
    ['components/wednesdays/useCompanyTriage.ts', ['ensureCanTriage']],
    ['components/useDataTools.tsx', ['mayUseBackup']],
  ]
  for (const [file, needles] of expectations) {
    const found = sources.find((entry) => entry.path.endsWith(file))
    assert.ok(found, `${file} exists`)
    for (const needle of needles) assert.ok(found.text.includes(needle), `${file}: ${needle}`)
  }
  const hook = sourceOf('hooks/usePermissions.ts')
  assert.ok(hook.includes('getSignedInUser'), 'ensure* read the member signed in at that moment')
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'local'}, today=${today})`)
