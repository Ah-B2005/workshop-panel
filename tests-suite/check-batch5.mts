import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const team = await import(`${src}constants/team.ts`)
const sw = await import(`${src}utils/salesWorkflow.ts`)
const lw = await import(`${src}utils/leadWorkflow.ts`)
const ld = await import(`${src}utils/leadDraft.ts`)
const fs = await import(`${src}utils/financeSelectors.ts`)
const { buildUrgentFeed, urgentItemsFor } = await import(`${src}utils/urgentFeed.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)
const J = await import(`${src}utils/jalali.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = J.todayISO()
const day = (offset: number) => J.addDaysISO(today, offset)
const month = J.jalaliMonthKeyOf(today)!
const now = new Date()
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString()
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(value: T): T => structuredClone(value)
const payloadOf = (db: unknown) => backup.serializeBackup(backup.createBackupPayload(db, now))

const beik = team.findUser('beik')!
const davari = team.findUser('davari')!
const jahangiri = team.findUser('jahangiri')!

let seq = 0
const makeLead = (overrides: Record<string, unknown> = {}): any => {
  seq += 1
  return {
    id: `b5-${seq}`,
    createdAt: hoursAgo(200),
    updatedAt: hoursAgo(1),
    createdBy: 'davari',
    deletedAt: null,
    activityLog: [],
    track: 'b2b',
    stage: 'call_queue',
    companyName: `شرکت تست ${seq}`,
    industry: 'صنعتی',
    suggestedBy: 'davari',
    source: 'corporate_call',
    contactName: 'رابط',
    phone: '09120000000',
    request: 'قطعه نمونه',
    assigneeId: 'davari',
    stageEnteredAt: hoursAgo(1),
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
    note: 'یادداشت فروش',
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// 1. Transition matrix & illegal jumps
// ---------------------------------------------------------------------------

check('transitions: illegal direct jumps (1→4, 2→4, 4→1, 4→2) are blocked for everyone', () => {
  const s1 = makeLead({ stage: 'call_queue', contactOwnerId: 'davari' })
  const s2 = makeLead({ stage: 'awaiting_workshop', assigneeId: 'beik', contactOwnerId: 'davari' })
  const s4 = makeLead({ stage: 'won', assigneeId: 'beik', contactOwnerId: 'davari', estimatedValue: 10_000_000, confirmedAt: today })
  for (const user of [beik, davari, jahangiri]) {
    assert.equal(perms.canTransitionLead(user, s1, 'won'), false)
    assert.equal(perms.canTransitionLead(user, s2, 'won'), false)
    assert.equal(perms.canTransitionLead(user, s4, 'call_queue'), false)
    assert.equal(perms.canTransitionLead(user, s4, 'awaiting_workshop'), false)
  }
  assert.equal(perms.isAllowedLeadTransition('call_queue', 'won'), false)
  assert.equal(perms.isAllowedLeadTransition('awaiting_workshop', 'won'), false)
  assert.equal(perms.isAllowedLeadTransition('pricing', 'won'), true)
  assert.equal(perms.isAllowedLeadTransition('won', 'pricing'), true)
})

check('transitions: Stage 2 exits (2→3, 2→1, 2→lost) are strictly beik only', () => {
  const s2 = makeLead({ stage: 'awaiting_workshop', assigneeId: 'beik', contactOwnerId: 'davari' })
  for (const to of ['pricing', 'call_queue', 'lost'] as const) {
    assert.equal(perms.canTransitionLead(beik, s2, to), true, `beik ${to}`)
    assert.equal(perms.canTransitionLead(davari, s2, to), false, `davari ${to}`)
    assert.equal(perms.canTransitionLead(jahangiri, s2, to), false, `jahangiri ${to}`)
  }
})

check('transitions: Stage 1 (1→2, 1→3, 1→lost) and Stage 3 (3→2, 3→4, 3→lost) respect contactOwnerId & block jahangiri', () => {
  const s1Davari = makeLead({ stage: 'call_queue', contactOwnerId: 'davari', assigneeId: 'davari' })
  const s1Beik = makeLead({ stage: 'call_queue', contactOwnerId: 'beik', assigneeId: 'beik' })
  const s3Davari = makeLead({ stage: 'pricing', contactOwnerId: 'davari', assigneeId: 'davari', estimatedValue: 5_000_000 })
  for (const to of ['awaiting_workshop', 'pricing', 'lost'] as const) {
    assert.equal(perms.canTransitionLead(davari, s1Davari, to), true)
    assert.equal(perms.canTransitionLead(beik, s1Davari, to), true)
    assert.equal(perms.canTransitionLead(jahangiri, s1Davari, to), false)
    assert.equal(perms.canTransitionLead(davari, s1Beik, to), false)
    assert.equal(perms.canTransitionLead(beik, s1Beik, to), true)
  }
  for (const to of ['awaiting_workshop', 'won', 'lost'] as const) {
    assert.equal(perms.canTransitionLead(davari, s3Davari, to), true)
    assert.equal(perms.canTransitionLead(beik, s3Davari, to), true)
    assert.equal(perms.canTransitionLead(jahangiri, s3Davari, to), false)
  }
})

check('transitions: direct quote (1→3) is allowed on non-urgent leads and preserves isUrgent when present', () => {
  const regular = makeLead({ track: 'b2c', isUrgent: false, stage: 'call_queue', contactOwnerId: 'davari' })
  assert.equal(perms.canTransitionLead(davari, regular, 'pricing'), true)
  assert.equal(perms.canTransitionLead(beik, regular, 'pricing'), true)
  const urgent = makeLead({ track: 'b2c', isUrgent: true, stage: 'call_queue', contactOwnerId: 'davari' })
  const patch = sw.quoteGatePatch(urgent, { printCategory: 'metal', amount: '۵٬۰۰۰٬۰۰۰', quoteNote: '۳ روزه', followUpDate: day(1) }, 5_000_000)
  assert.equal(patch.stage, 'pricing')
  assert.equal(patch.assigneeId, 'davari')
  assert.equal(patch.printCategory, 'metal')
  assert.equal(patch.commissionPercent, 6)
  assert.equal(patch.estimatedValue, 5_000_000)
  assert.equal(patch.quoteNote, '۳ روزه')
  assert.equal('isUrgent' in patch, false)
})

// ---------------------------------------------------------------------------
// 2. Full relay lifecycle + safe atomic Undo
// ---------------------------------------------------------------------------

check('relay lifecycle: inbox→1→2→1→2→3→2→3→4→lost→1 preserves history, notes, quote refs, and supports safe undo', () => {
  // inbox -> 1
  const inbox = makeLead({ stage: 'wednesday_review', suggestedBy: 'jahangiri', assigneeId: 'davari', followUpDate: null })
  const approvePatch = lw.approveCompanyPatch(inbox, today, { contactOwnerId: 'beik', followUpDate: day(2) })
  assert.deepEqual(approvePatch, { stage: 'call_queue', contactOwnerId: 'beik', assigneeId: 'beik', followUpDate: day(2) })
  const s1 = { ...inbox, ...approvePatch }

  // 1 -> 2 (hands to beik, sets hasWorkshopHistory = true)
  assert.equal(sw.validateToWorkshop({ workshopSummary: '  ', followUpDate: day(1) }).ok, false)
  assert.equal(sw.validateToWorkshop({ workshopSummary: 'ابعاد ۱۰×۲۰', followUpDate: null }).ok, false)
  const beforeToWorkshop = sw.leadStageSnapshot(s1)
  const toWsPatch = sw.toWorkshopPatch(s1, { workshopSummary: 'متریال ABS', followUpDate: day(3), referralCardSent: true })
  assert.equal(toWsPatch.stage, 'awaiting_workshop')
  assert.equal(toWsPatch.assigneeId, 'beik')
  assert.equal(toWsPatch.hasWorkshopHistory, true)
  assert.equal(toWsPatch.referralCardSent, true)
  const s2 = { ...s1, ...toWsPatch }

  // Direct undo of 1 -> 2 restores hasWorkshopHistory (undefined) and previous assignee
  const undoWs = sw.buildSafeLeadUndoPatch(s2, beforeToWorkshop, toWsPatch)
  assert.equal(undoWs.stage, 'call_queue')
  assert.equal(undoWs.hasWorkshopHistory, undefined)
  assert.equal(undoWs.assigneeId, 'beik')

  // Safe undo skips keys modified after the move
  const editedAfter = { ...s2, followUpDate: day(9) }
  const partialUndo = sw.buildSafeLeadUndoPatch(editedAfter, beforeToWorkshop, toWsPatch)
  assert.equal('followUpDate' in partialUndo, false)
  assert.equal(partialUndo.stage, 'call_queue')

  // 2 -> 1 (missingInfoNote stored separately, never overwrites sales `note`)
  assert.equal(sw.validateMissingInfo({ missingInfoNote: '', followUpDate: day(1) }).ok, false)
  const missPatch = sw.missingInfoPatch(s2, { missingInfoNote: 'فایل STL ارسال نشده', followUpDate: day(1) })
  assert.equal(missPatch.stage, 'call_queue')
  assert.equal(missPatch.assigneeId, 'beik')
  assert.equal(missPatch.missingInfoNote, 'فایل STL ارسال نشده')
  assert.equal('note' in missPatch, false)
  const s1AfterMiss = { ...s2, ...missPatch }
  assert.equal(s1AfterMiss.note, 'یادداشت فروش')
  assert.equal(s1AfterMiss.hasWorkshopHistory, true)

  // 2 -> 3 (Persian digits normalized, returns to contactOwnerId)
  const badQuote = sw.validateQuoteGate({ printCategory: 'metal', amount: '۰', quoteNote: '', followUpDate: day(1) })
  assert.ok(badQuote.errors.amount)
  const goodQuote = sw.validateQuoteGate({ printCategory: 'metal', amount: '۱۲٬۵۰۰٬۰۰۰', quoteNote: '۵ روز کاری', followUpDate: day(2) })
  assert.equal(goodQuote.amount, 12_500_000)
  const qPatch = sw.quoteGatePatch(s2, { printCategory: 'metal', amount: '۱۲٬۵۰۰٬۰۰۰', quoteNote: '۵ روز کاری', followUpDate: day(2) }, goodQuote.amount!)
  const s3 = { ...s2, ...qPatch }
  assert.equal(s3.stage, 'pricing')
  assert.equal(s3.assigneeId, 'beik')
  assert.equal(s3.estimatedValue, 12_500_000)
  assert.equal(s3.printCategory, 'metal')

  // 3 -> 2 (re-quote increments reQuoteCount and preserves previous printCategory & amount)
  assert.equal(sw.validateReQuote({ reQuoteReason: '', followUpDate: day(1) }).ok, false)
  const beforeReQuote = sw.leadStageSnapshot(s3)
  const rqPatch = sw.reQuotePatch(s3, { reQuoteReason: 'تیراژ دو برابر شد', followUpDate: day(4) })
  const s2Again = { ...s3, ...rqPatch }
  assert.equal(s2Again.stage, 'awaiting_workshop')
  assert.equal(s2Again.assigneeId, 'beik')
  assert.equal(s2Again.reQuoteCount, 1)
  assert.equal(s2Again.estimatedValue, 12_500_000)
  assert.equal(s2Again.printCategory, 'metal')
  const undoRq = sw.buildSafeLeadUndoPatch(s2Again, beforeReQuote, rqPatch)
  assert.equal(undoRq.reQuoteCount, undefined)
  assert.equal(undoRq.stage, 'pricing')

  // 3 -> 4 order gate pre-fills quoted amount & printCategory
  const orderDraft = sw.createOrderGateDraft(s3, today)
  assert.equal(orderDraft.printCategory, 'metal')
  assert.ok(orderDraft.amount.length > 0)

  // Archive -> reopen preserves hasWorkshopHistory
  const archived = { ...s2Again, ...sw.lostPatch(s2Again, 'beyond_capacity', 'دستگاه ندارد', today) }
  const reopened = { ...archived, ...sw.reopenFromLostPatch(archived, { contactOwnerId: 'davari', followUpDate: day(1) }) }
  assert.equal(reopened.stage, 'call_queue')
  assert.equal(reopened.contactOwnerId, 'davari')
  assert.equal(reopened.assigneeId, 'davari')
  assert.equal(reopened.hasWorkshopHistory, true)
  assert.equal(perms.canDeleteLead(beik, reopened), false)
  assert.equal(perms.canDeleteLead(davari, reopened), false)
})

// ---------------------------------------------------------------------------
// 3. `contactOwnerId` strictness & Stage 1/3 vs Stage 2 reassignment sync
// ---------------------------------------------------------------------------

check('contactOwnerId: strictly beik|davari, legacy fallback always davari, never jahangiri', () => {
  assert.equal(perms.isSalesContactOwnerId('beik'), true)
  assert.equal(perms.isSalesContactOwnerId('davari'), true)
  assert.equal(perms.isSalesContactOwnerId('jahangiri'), false)
  assert.equal(perms.resolveContactOwnerId({ contactOwnerId: undefined }), 'davari')
  assert.equal(perms.resolveContactOwnerId({ contactOwnerId: 'jahangiri' as any }), 'davari')
  assert.equal(sw.defaultContactOwnerIdForCreator('beik'), 'beik')
  assert.equal(sw.defaultContactOwnerIdForCreator('davari'), 'davari')
  assert.equal(sw.defaultContactOwnerIdForCreator('jahangiri'), 'davari')
  // Crafted referral lead
  const ref = sw.buildReferralLead({ name: 'تست', source: 'instagram', contact: '@x', request: 'قطعه', note: '' }, 'jahangiri', today)
  assert.equal(ref.contactOwnerId, 'davari')
  assert.equal(ref.assigneeId, 'davari')
  // Crafted approveCompanyPatch with jahangiri falls back to davari
  const approved = lw.approveCompanyPatch(makeLead({ stage: 'wednesday_review' }), today, { contactOwnerId: 'jahangiri' as any })
  assert.equal(approved.contactOwnerId, 'davari')
  assert.equal(approved.assigneeId, 'davari')
  // Reopen with jahangiri falls back to davari
  const reopened = sw.reopenFromLostPatch(makeLead({ stage: 'lost' }), { contactOwnerId: 'jahangiri' as any, followUpDate: day(1) })
  assert.equal(reopened.contactOwnerId, 'davari')
  assert.equal(reopened.assigneeId, 'davari')
})

check('contactOwnerId reassignment: syncs assigneeId in Stage 1 & 3, keeps beik in Stage 2, PM-only', () => {
  const s1 = makeLead({ stage: 'call_queue', contactOwnerId: 'davari', assigneeId: 'davari' })
  const d1 = ld.draftFromLead(s1)
  const p1 = ld.draftToLeadPatch(s1, { ...d1, contactOwnerId: 'beik' }, { amount: null, paidAmount: 0 }, 'corporate_call', {
    canSettle: true,
    canReassignOwner: true,
    saved: d1,
  })
  assert.deepEqual(p1, { contactOwnerId: 'beik', assigneeId: 'beik' })

  const s3 = makeLead({ stage: 'pricing', contactOwnerId: 'davari', assigneeId: 'davari', estimatedValue: 1_000_000 })
  const d3 = ld.draftFromLead(s3)
  const p3 = ld.draftToLeadPatch(s3, { ...d3, contactOwnerId: 'beik' }, { amount: 1_000_000, paidAmount: 0 }, 'corporate_call', {
    canSettle: true,
    canReassignOwner: true,
    saved: d3,
  })
  assert.deepEqual(p3, { contactOwnerId: 'beik', assigneeId: 'beik' })

  const s2 = makeLead({ stage: 'awaiting_workshop', contactOwnerId: 'beik', assigneeId: 'beik' })
  const d2 = ld.draftFromLead(s2)
  const p2 = ld.draftToLeadPatch(s2, { ...d2, contactOwnerId: 'davari' }, { amount: null, paidAmount: 0 }, 'corporate_call', {
    canSettle: true,
    canReassignOwner: true,
    saved: d2,
  })
  assert.deepEqual(p2, { contactOwnerId: 'davari', assigneeId: 'beik' })

  // Unrelated save leaves contactOwnerId & assigneeId untouched
  const unrelated = ld.draftToLeadPatch(s1, { ...d1, note: 'ویرایش' }, { amount: null, paidAmount: 0 }, 'corporate_call', {
    canSettle: true,
    canReassignOwner: true,
    saved: d1,
  })
  assert.deepEqual(unrelated, { note: 'ویرایش' })

  // Davari cannot reassign; nobody may assign jahangiri
  assert.equal(perms.leadPatchRefusal(davari, s1, { contactOwnerId: 'beik' }), 'contact_owner')
  assert.equal(perms.leadPatchRefusal(beik, s1, { contactOwnerId: 'jahangiri' }), 'contact_owner')
})

// ---------------------------------------------------------------------------
// 4. Strict delete vs archive separation
// ---------------------------------------------------------------------------

check('delete vs archive: only unapproved inbox and clean Stage 1 (beik/davari) may be hard-deleted', () => {
  const inboxDavari = makeLead({ stage: 'wednesday_review', suggestedBy: 'davari' })
  const inboxJahangiri = makeLead({ stage: 'wednesday_review', suggestedBy: 'jahangiri' })
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canDeleteLead(u, inboxDavari)), [true, true, false])
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canDeleteLead(u, inboxJahangiri)), [true, false, true])

  const cleanS1 = makeLead({ stage: 'call_queue', assigneeId: 'davari', contactOwnerId: 'davari', hasWorkshopHistory: false })
  assert.deepEqual([beik, davari, jahangiri].map((u) => perms.canDeleteLead(u, cleanS1)), [true, true, false])
  const craftedJahangiriS1 = makeLead({ stage: 'call_queue', assigneeId: 'jahangiri', createdBy: 'jahangiri' })
  assert.equal(perms.canDeleteLead(jahangiri, craftedJahangiriS1), false)

  for (const blocked of [
    makeLead({ stage: 'call_queue', hasWorkshopHistory: true }),
    makeLead({ stage: 'awaiting_workshop', assigneeId: 'beik' }),
    makeLead({ stage: 'pricing', assigneeId: 'davari' }),
    makeLead({ stage: 'won', assigneeId: 'davari', estimatedValue: 1_000_000, confirmedAt: today }),
    makeLead({ stage: 'lost', lostReason: 'high_price' }),
  ]) {
    for (const user of [beik, davari, jahangiri]) {
      assert.equal(perms.canDeleteLead(user, blocked), false, `${user.id} ${blocked.stage} hist=${blocked.hasWorkshopHistory}`)
    }
  }
})

// ---------------------------------------------------------------------------
// 5. Financial isolation & Dashboard / Calendar / jahangiri isolation
// ---------------------------------------------------------------------------

check('finance isolation: Stage 2/3 quoted amounts NEVER enter revenue, commission, or arrears', () => {
  const baseData = { ...clone(seed), leads: [], ledger: [], fixedRetainers: [], settlements: [] }
  const withQuotes = {
    ...baseData,
    leads: [
      makeLead({ stage: 'call_queue', estimatedValue: 99_000_000 }),
      makeLead({ stage: 'awaiting_workshop', assigneeId: 'beik', estimatedValue: 250_000_000, printCategory: 'metal' }),
      makeLead({ stage: 'pricing', assigneeId: 'davari', estimatedValue: 500_000_000, printCategory: 'standard' }),
    ],
  }
  const ledger = fs.buildMonthlyLedger(withQuotes, month, month)
  assert.equal(ledger.orders.length, 0)
  assert.equal(ledger.orderValueTotal, 0)
  assert.equal(ledger.commissionTotal, 0)
  assert.equal(fs.buildArrears(withQuotes, month).total, 0)
  assert.equal(fs.buildRangeReport(withQuotes, month, month, month).totals.orderCount, 0)
})

check('dashboard, calendar & jahangiri: all active Stage 2 leads stay visible to beik; zero leak to jahangiri', () => {
  const futureWs = makeLead({
    id: 'ws-future',
    companyName: 'کارگاه آینده',
    stage: 'awaiting_workshop',
    assigneeId: 'beik',
    contactOwnerId: 'davari',
    followUpDate: day(10),
    reQuoteCount: 2,
    estimatedValue: 77_000_000,
    quoteNote: 'محرمانه',
    workshopSummary: 'مشخصات محرمانه',
    reQuoteReason: 'دلیل محرمانه',
  })
  const overdueWs = makeLead({
    id: 'ws-late',
    companyName: 'کارگاه معوق',
    stage: 'awaiting_workshop',
    assigneeId: 'beik',
    followUpDate: day(-2),
  })
  const data = { ...clone(seed), leads: [futureWs, overdueWs] }

  const beikFeed = urgentItemsFor(buildUrgentFeed(data, today, { includeSales: true }), 'beik')
  const futureRow = beikFeed.find((item: any) => item.key === 'lead-ws-future')
  const lateRow = beikFeed.find((item: any) => item.key === 'lead-ws-late')
  assert.ok(futureRow, 'future Stage 2 lead stays visible on beik dashboard')
  assert.equal(futureRow.tier, 'awaiting')
  assert.ok(futureRow.badge?.label.includes('استعلام مجدد'))
  assert.ok(lateRow, 'overdue Stage 2 lead visible')
  assert.equal(lateRow.tier, 'overdue')

  // Calendar: Stage 2 shows workshop deadline assigned to beik
  const events = cal.buildCalendarEvents(data, { start: day(-5), end: day(15) }, { includeSales: true, today })
  const calWs = events.find((e: any) => e.key === 'lead-ws-future')
  assert.ok(calWs?.title.includes('ددلاین پاسخ کارگاه'))
  assert.deepEqual(calWs.assigneeIds, ['beik'])

  // Zero leak to jahangiri
  assert.equal(buildUrgentFeed(data, today, { includeSales: false }).some((item: any) => item.category === 'sales'), false)
  assert.equal(cal.buildCalendarEvents(data, { start: day(-5), end: day(15) }, { includeSales: false, today }).some((e: any) => e.category === 'sales'), false)
  assert.equal(sw.referralStatusOf(futureWs), 'workshop')
  const drawerSrc = readFileSync('D:/Amir/3dprint-panel/src/components/sales/LeadDrawer.tsx', 'utf8')
  assert.match(drawerSrc, /if \(!hasSalesAccess\) return null/)
})

// ---------------------------------------------------------------------------
// 6. Schema, Backup validation & backward compatibility
// ---------------------------------------------------------------------------

check('backup: strict Batch 5A field validation & pre-Batch-5 compatibility', () => {
  const valid = clone(seed)
  valid.leads.push(
    makeLead({
      contactOwnerId: 'davari',
      workshopSummary: 'خلاصه',
      quoteNote: 'زمان تحویل',
      missingInfoNote: 'نیاز به فایل',
      reQuoteCount: 2,
      reQuoteReason: 'تیراژ جدید',
      hasWorkshopHistory: true,
      referralCardSent: true,
    }),
  )
  assert.equal(backup.parseBackup(payloadOf(valid)).ok, true)

  // Backward compatibility: pre-Batch-5 lead without any new optional fields restores cleanly
  const legacy = clone(seed)
  legacy.leads = [makeLead()]
  assert.equal(backup.parseBackup(payloadOf(legacy)).ok, true)

  // Invalid values refused
  for (const bad of [
    { contactOwnerId: 'jahangiri' },
    { contactOwnerId: '' },
    { contactOwnerId: 'unknown' },
    { reQuoteCount: -1 },
    { reQuoteCount: 1.5 },
    { reQuoteCount: '2' },
    { hasWorkshopHistory: 'true' },
    { referralCardSent: 1 },
  ]) {
    const broken = clone(seed)
    broken.leads = [makeLead(bad)]
    const res = backup.parseBackup(payloadOf(broken))
    assert.equal(res.ok, false, `expected failure for ${JSON.stringify(bad)}`)
  }
})

// ---------------------------------------------------------------------------
// 7. Dirty-field merge & Seed coverage
// ---------------------------------------------------------------------------

check('mergeDirtyIntoMovePatch & seed cover all Batch 5A states', () => {
  const merged = sw.mergeDirtyIntoMovePatch(
    { note: 'جدید', stage: 'won', contactOwnerId: 'beik' } as any,
    { stage: 'awaiting_workshop', contactOwnerId: 'davari', assigneeId: 'beik', hasWorkshopHistory: true },
  )
  assert.equal(merged.note, 'جدید')
  assert.equal(merged.stage, 'awaiting_workshop')
  assert.equal(merged.contactOwnerId, 'beik')
  assert.equal(merged.assigneeId, 'beik')
  assert.equal(merged.hasWorkshopHistory, true)

  const mergedToS3 = sw.mergeDirtyIntoMovePatch(
    { contactOwnerId: 'beik' } as any,
    { stage: 'pricing', contactOwnerId: 'davari', assigneeId: 'davari' },
  )
  assert.equal(mergedToS3.contactOwnerId, 'beik')
  assert.equal(mergedToS3.assigneeId, 'beik')

  assert.ok(seed.leads.some((l: any) => l.stage === 'wednesday_review'))
  assert.ok(seed.leads.some((l: any) => l.stage === 'call_queue' && !l.hasWorkshopHistory))
  assert.ok(seed.leads.some((l: any) => l.stage === 'awaiting_workshop' && l.assigneeId === 'beik' && l.hasWorkshopHistory))
  assert.ok(seed.leads.some((l: any) => l.stage === 'pricing' && l.estimatedValue !== null))
  assert.ok(seed.leads.some((l: any) => (l.reQuoteCount ?? 0) >= 1))
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'local'})`)
