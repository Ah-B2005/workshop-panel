// Batch 4, test 1 and part of 2: content creation, the relay, gates, reserve bank, manual hand-off, publish day.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const team = await import(`${src}constants/team.ts`)
const W = await import(`${src}utils/contentWorkflow.ts`)
const D = await import(`${src}utils/contentDraft.ts`)
const J = await import(`${src}utils/jalali.ts`)
const { buildUrgentFeed, urgentItemsFor } = await import(`${src}utils/urgentFeed.ts`)
const cal = await import(`${src}components/calendar/calendarEvents.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = J.todayISO()
const now = new Date()
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const day = (offset: number) => J.addDaysISO(today, offset)
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(value: T): T => structuredClone(value)
// What the repository stores: `undefined` keys vanish, exactly as `db.update` + JSON does.
const apply = (item: any, patch: any) => JSON.parse(JSON.stringify({ ...item, ...patch }))
const beik = team.findUser('beik')!
const davari = team.findUser('davari')!
const jahangiri = team.findUser('jahangiri')!

let seq = 0
const reel = (fields: Record<string, unknown> = {}): any => {
  seq += 1
  return {
    id: `b4c-${seq}`,
    createdAt: hoursAgo(100),
    updatedAt: hoursAgo(1),
    createdBy: 'davari',
    deletedAt: null,
    activityLog: [],
    track: 'reels',
    title: `ریلز ${seq}`,
    platforms: ['instagram'],
    stage: 'idea',
    stageEnteredAt: hoursAgo(1),
    assigneeId: 'davari',
    stageDeadline: null,
    publishDate: null,
    coverStatus: 'not_needed',
    revisionCount: 0,
    weight: 3,
    note: '',
    script: '',
    caption: '',
    rawFileUrl: '',
    finalFileUrl: '',
    prePrintNote: '',
    shootingDayId: null,
    editorId: null,
    revisionNotes: '',
    shotRecorded: false,
    ...fields,
  }
}
const post = (fields: Record<string, unknown> = {}): any => {
  seq += 1
  return {
    id: `b4t-${seq}`,
    createdAt: hoursAgo(100),
    updatedAt: hoursAgo(1),
    createdBy: 'jahangiri',
    deletedAt: null,
    activityLog: [],
    track: 'text',
    title: `پست ${seq}`,
    platforms: ['instagram', 'telegram', 'bale'],
    stage: 'idea',
    stageEnteredAt: hoursAgo(1),
    assigneeId: 'jahangiri',
    stageDeadline: null,
    publishDate: null,
    coverStatus: 'not_needed',
    revisionCount: 0,
    weight: 1,
    note: '',
    body: '',
    ...fields,
  }
}
const move = (item: any, target: string, input: any = {}, onDay = today) =>
  apply(item, W.buildTransitionPatch(item, target, input, onDay))

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------

check('a new card starts at stage 1 with its creator, without a deadline or a publish day', () => {
  for (const track of ['reels', 'text'] as const) {
    const draft = { ...D.createEmptyDraft(track, 'jahangiri'), title: 'ایده تازه' }
    const created = D.draftToNewContent({ ...draft, stage: 'published', stageDeadline: day(-3), publishDate: day(2) } as any)
    assert.equal(created.stage, 'idea')
    const empty = D.draftToNewContent(draft)
    assert.equal(empty.assigneeId, 'jahangiri')
    assert.equal(empty.stageDeadline, null)
    assert.equal(empty.publishDate, null)
    assert.ok(!('isReserveContent' in empty) || empty.isReserveContent === undefined)
  }
})

check('an undated card is never overdue and never in the urgent feed by date', () => {
  const idea = reel()
  assert.equal(W.isStageDeadlineOverdue(idea), false)
  assert.equal(W.isPublishDateOverdue(idea), false)
  const data = { ...clone(seed), content: [idea] }
  assert.equal(buildUrgentFeed(data, today).filter((row: any) => row.key === `content-${idea.id}`).length, 0)
  const events = cal.buildCalendarEvents(data, { start: day(-40), end: day(40) })
  assert.equal(events.filter((event: any) => event.key.includes(idea.id)).length, 0)
})

check('stage 1 delete: the creator or the team lead, nobody else; later stages follow the assignee', () => {
  const idea = reel({ createdBy: 'davari', assigneeId: 'davari' })
  assert.equal(perms.contentDeleteOwnerId(idea), 'davari')
  assert.equal(perms.canDeleteContent(davari, idea), true)
  assert.equal(perms.canDeleteContent(beik, idea), true)
  assert.equal(perms.canDeleteContent(jahangiri, idea), false)
  assert.equal(perms.canDeleteContent(null, idea), false)
  // An older idea without a usable creator: its assignee decides.
  const legacy = reel({ createdBy: 'system', assigneeId: 'jahangiri' })
  assert.equal(perms.contentDeleteOwnerId(legacy), 'jahangiri')
  assert.equal(perms.canDeleteContent(jahangiri, legacy), true)
  // Only stage 1 offers `حذف` at all.
  assert.ok(W.getQuickActions(idea).some((action: any) => action.kind === 'delete'))
  assert.ok(!W.getQuickActions(reel({ stage: 'script_approval' })).some((action: any) => action.kind === 'delete'))
  assert.ok(W.getQuickActions(post()).some((action: any) => action.kind === 'delete' && action.label === 'حذف'))
})

check('mid-flight plan changes and the reserve release are the team lead\'s alone', () => {
  assert.equal(perms.canManageContentSchedule(beik), true)
  assert.equal(perms.canManageContentSchedule(davari), false)
  assert.equal(perms.canManageContentSchedule(jahangiri), false)
  assert.equal(perms.canManageContentSchedule(null), false)
})

// ---------------------------------------------------------------------------
// The Reels relay
// ---------------------------------------------------------------------------

check('relay 1→2: the idea goes to the team lead, no deadline', () => {
  const next = move(reel(), 'script_approval')
  assert.equal(next.assigneeId, 'beik')
  assert.equal(next.stageDeadline, null)
  assert.equal(W.needsTransitionGate(W.getTransitionGateSpec(reel(), 'script_approval')), false)
})

check('relay 2→3: the production gate is mandatory and fills every role and date', () => {
  const card = reel({ stage: 'script_approval', assigneeId: 'beik' })
  const spec = W.getTransitionGateSpec(card, 'ready_to_shoot')
  assert.equal(spec.production, true)
  assert.equal(W.needsTransitionGate(spec), true)
  // Every field required; an editor is only davari or jahangiri; dates in order.
  const empty = W.validateProductionSchedule({ shootAssigneeId: null, editorId: null, shootDate: null, editDeadline: null, isReserve: false, publishDate: null })
  assert.deepEqual(Object.keys(empty.errors).sort(), ['editDeadline', 'editorId', 'publishDate', 'shootAssigneeId', 'shootDate'])
  assert.ok(W.validateProductionSchedule({ shootAssigneeId: 'beik', editorId: 'beik', shootDate: day(1), editDeadline: day(2), isReserve: true, publishDate: null }).errors.editorId)
  const backwards = W.validateProductionSchedule({ shootAssigneeId: 'beik', editorId: 'davari', shootDate: day(3), editDeadline: day(2), isReserve: false, publishDate: day(5) })
  assert.equal(backwards.errors.editDeadline, W.SCHEDULE_ERRORS.editBeforeShoot)
  const early = W.validateProductionSchedule({ shootAssigneeId: 'beik', editorId: 'davari', shootDate: day(1), editDeadline: day(4), isReserve: false, publishDate: day(3) })
  assert.equal(early.errors.publishDate, W.SCHEDULE_ERRORS.publishBeforeEdit)
  const ok = W.validateProductionSchedule({ shootAssigneeId: 'jahangiri', editorId: 'davari', shootDate: day(1), editDeadline: day(4), isReserve: false, publishDate: day(4) })
  assert.deepEqual(ok.errors, {})
  const next = move(card, 'ready_to_shoot', { schedule: ok.schedule, plan: ok.plan })
  assert.equal(next.assigneeId, 'jahangiri')
  assert.equal(next.stageDeadline, day(1))
  assert.equal(next.editorId, 'davari')
  assert.equal(next.editDeadline, day(4))
  assert.equal(next.publishDate, day(4))
  assert.equal(next.isReserveContent, undefined)
  // A reserve plan saves no target day.
  const reserve = W.validateProductionSchedule({ shootAssigneeId: 'davari', editorId: 'jahangiri', shootDate: day(1), editDeadline: day(2), isReserve: true, publishDate: day(-30) })
  assert.deepEqual(reserve.errors, {})
  const parkedPlan = move(card, 'ready_to_shoot', { schedule: reserve.schedule, plan: reserve.plan })
  assert.equal(parkedPlan.isReserveContent, true)
  assert.equal(parkedPlan.publishDate, null)
  // Back to the script and forward again: the gate asks again (from rank < ready_to_shoot only).
  assert.equal(W.getTransitionGateSpec(reel({ stage: 'editing' }), 'ready_to_shoot').production, false)
})

check('the shoot day defaults to the next shooting day still to come, else today', () => {
  const days = [
    { id: 's1', deletedAt: null, isCompleted: false, date: day(5) },
    { id: 's2', deletedAt: null, isCompleted: false, date: day(2) },
    { id: 's3', deletedAt: null, isCompleted: true, date: day(1) },
    { id: 's4', deletedAt: hoursAgo(1), isCompleted: false, date: day(1) },
    { id: 's5', deletedAt: null, isCompleted: false, date: day(-1) },
    { id: 's6', deletedAt: null, isCompleted: false, date: null },
  ]
  assert.equal(W.getDefaultShootDate(days as any, today), day(2))
  assert.equal(W.getDefaultShootDate([] as any, today), today)
})

const planned = () =>
  reel({
    stage: 'ready_to_shoot',
    assigneeId: 'jahangiri',
    stageDeadline: day(1),
    shootAssigneeId: 'jahangiri',
    editorId: 'davari',
    shootDate: day(1),
    editDeadline: day(4),
    publishDate: day(6),
  })

check('relay 3→4: raw link or `تحویل دستی`; the editor takes it with the edit deadline', () => {
  const card = planned()
  const spec = W.getTransitionGateSpec(card, 'editing')
  assert.equal(spec.manualHandoff, true)
  assert.equal(spec.pickEditor, false)
  assert.ok(W.needsTransitionGate(spec))
  const rawField = spec.links.find((field: any) => field.key === 'rawFileUrl')
  assert.ok(rawField?.isRequired)
  // Unticked: a real link is required; ticked: none needed, but a typed one is still checked.
  assert.ok(W.validateStageGate(spec.links, {}, { manualHandoff: false }).errors.rawFileUrl)
  assert.deepEqual(W.validateStageGate(spec.links, {}, { manualHandoff: true }).errors, {})
  assert.ok(W.validateStageGate(spec.links, { rawFileUrl: 'javascript:alert(1)' }, { manualHandoff: true }).errors.rawFileUrl)
  const manual = move(card, 'editing', { manualHandoff: true, links: {} })
  assert.equal(manual.rawFileHandedOffManually, true)
  assert.equal(manual.assigneeId, 'davari')
  assert.equal(manual.stageDeadline, day(4))
  const linked = move(card, 'editing', { manualHandoff: false, links: { rawFileUrl: 'https://example.com/raw/x' } })
  assert.equal(linked.rawFileUrl, 'https://example.com/raw/x')
  assert.equal('rawFileHandedOffManually' in linked, false)
  // A card already handed over by hand needs no gate at all for its raw link.
  assert.equal(W.getStageGateFields({ ...card, rawFileHandedOffManually: true }, 'editing')[0].isRequired, false)
})

check('relay 3→4 on an older card without an editor: the gate picks one', () => {
  const legacy = reel({ stage: 'ready_to_shoot', assigneeId: 'beik', rawFileUrl: 'https://example.com/raw/old' })
  const spec = W.getTransitionGateSpec(legacy, 'editing')
  assert.equal(spec.pickEditor, true)
  assert.ok(W.needsTransitionGate(spec))
  const next = move(legacy, 'editing', { editorId: 'jahangiri', links: { rawFileUrl: 'https://example.com/raw/old' } })
  assert.equal(next.editorId, 'jahangiri')
  assert.equal(next.assigneeId, 'jahangiri')
  assert.equal(next.stageDeadline, null)
})

check('relay 4→5: the final link is required; the team lead reviews without a deadline', () => {
  const editing = move(planned(), 'editing', { manualHandoff: true })
  const spec = W.getTransitionGateSpec(editing, 'team_review')
  assert.ok(spec.links.some((field: any) => field.key === 'finalFileUrl' && field.isRequired))
  assert.ok(W.validateStageGate(spec.links, {}).errors.finalFileUrl)
  const review = move(editing, 'team_review', { links: { finalFileUrl: 'https://example.com/final/x' } })
  assert.equal(review.assigneeId, 'beik')
  assert.equal(review.stageDeadline, null)
  // The raw link is not asked again: the footage was handed over by hand.
  assert.ok(!spec.links.some((field: any) => field.key === 'rawFileUrl'))
})

const inReview = () =>
  move(move(planned(), 'editing', { manualHandoff: true }), 'team_review', { links: { finalFileUrl: 'https://example.com/final/y' } })

check('relay 5→revision: back to the editor with notes and an optional deadline; back to 5 → team lead', () => {
  const card = inReview()
  const spec = W.getTransitionGateSpec(card, 'needs_revision')
  assert.equal(spec.revision, true)
  const fix = move(card, 'needs_revision', { revision: { notes: '  زیرنویس اصلاح شود ', deadline: day(2) } })
  assert.equal(fix.assigneeId, 'davari')
  assert.equal(fix.stageDeadline, day(2))
  assert.equal(fix.revisionNotes, 'زیرنویس اصلاح شود')
  assert.equal(fix.revisionCount, 1)
  const undated = move(card, 'needs_revision', { revision: { notes: 'رنگ', deadline: null } })
  assert.equal(undated.stageDeadline, null)
  const back = move(fix, 'team_review', { links: { finalFileUrl: 'https://example.com/final/y2' } })
  assert.equal(back.assigneeId, 'beik')
  assert.equal(back.stageDeadline, null)
  assert.equal(back.revisionCount, 1)
})

check('relay 5→6: a planned card goes straight to the uploader with its target day', () => {
  const card = inReview()
  const spec = W.getTransitionGateSpec(card, 'ready_to_upload')
  assert.equal(spec.plan, 'none')
  assert.equal(W.needsTransitionGate(spec), false)
  const ready = move(card, 'ready_to_upload')
  assert.equal(ready.assigneeId, 'jahangiri')
  assert.equal(ready.stageDeadline, day(6))
  assert.equal(W.isParkedReserve(ready), false)
})

check('relay 5→6 without a plan: target day or `محتوای ذخیره`; the reserve is parked with the team lead', () => {
  const card = { ...inReview(), publishDate: null }
  const spec = W.getTransitionGateSpec(card, 'ready_to_upload')
  assert.equal(spec.plan, 'choose')
  assert.equal(W.validatePublishPlan(card, { isReserve: false, publishDate: null }, 'choose').error, W.SCHEDULE_ERRORS.publishDate)
  // Before the edit deadline is refused.
  assert.ok(W.validatePublishPlan(card, { isReserve: false, publishDate: day(2) }, 'choose').error)
  const reserve = W.validatePublishPlan(card, { isReserve: true, publishDate: null }, 'choose').plan
  const parked = move(card, 'ready_to_upload', { plan: reserve })
  assert.equal(W.isParkedReserve(parked), true)
  assert.equal(parked.assigneeId, 'beik')
  assert.equal(parked.stageDeadline, null)
  assert.equal(parked.publishDate, null)
  // Parked: no next stage, never `ثبت انتشار`; only the release, on the board and on the dashboard.
  assert.equal(W.getNextStage(parked), null)
  assert.deepEqual(W.getQuickActions(parked).map((action: any) => action.kind), ['release'])
  assert.ok(!W.getAllowedStageTargets(parked).includes('published'))
  assert.equal(W.getDashboardContentAction(parked)?.kind, 'release')
  // A release asks for a day only (never the reserve again) and goes to the uploader.
  assert.ok(W.validatePublishPlan(parked, { isReserve: true, publishDate: null }, 'date').error)
  const plan = W.validatePublishPlan(parked, { isReserve: false, publishDate: day(7) }, 'date').plan
  const released = apply(parked, W.buildReleasePatch(plan.publishDate))
  assert.equal(released.isReserveContent, undefined)
  assert.equal(released.assigneeId, 'jahangiri')
  assert.equal(released.stageDeadline, day(7))
  assert.equal(released.publishDate, day(7))
  assert.equal(W.getNextStage(released), 'published')
})

check('relay 6→7: `تاریخ نهایی بارگذاری` defaults to local today, may be set back, never forward', () => {
  const ready = move(inReview(), 'ready_to_upload')
  const spec = W.getTransitionGateSpec(ready, 'published')
  assert.equal(spec.publishedAt, true)
  const published = move(ready, 'published', { links: { instagram: 'https://example.com/ig/1' } })
  assert.equal(published.publishedAt, today)
  assert.equal(published.publishDate, today)
  assert.deepEqual(published.publishLinks, { instagram: 'https://example.com/ig/1' })
  const late = move(ready, 'published', { links: { instagram: 'https://example.com/ig/1' }, publishedAt: day(-2) })
  assert.equal(late.publishedAt, day(-2))
  assert.equal(W.getPublishedDay(late), day(-2))
  assert.equal(W.validatePublishedAt(day(1), today), `${W.PUBLISHED_AT_LABEL} نمی‌تواند بعد از امروز باشد.`)
  assert.equal(W.validatePublishedAt(today, today), null)
  assert.ok(W.validatePublishedAt(null, today))
  // Back from published: the upload day is cleared.
  const reopened = move(late, 'ready_to_upload')
  assert.equal('publishedAt' in reopened, false)
})

check('backward moves hand the card to the target stage\'s owner', () => {
  const card = inReview()
  assert.equal(move(card, 'editing').assigneeId, 'davari')
  assert.equal(move(card, 'editing').stageDeadline, day(4))
  assert.equal(move(card, 'ready_to_shoot').assigneeId, 'jahangiri')
  assert.equal(move(card, 'ready_to_shoot').stageDeadline, day(1))
  assert.equal(move(card, 'script_approval').assigneeId, 'beik')
  assert.equal(move(card, 'idea').assigneeId, 'davari')
  assert.equal(move(card, 'idea').stageDeadline, null)
})

check('the drawer never skips a stage forward; the revision branch only from review', () => {
  const card = planned()
  const targets = W.getAllowedStageTargets(card)
  assert.ok(targets.includes('editing'))
  assert.ok(!targets.includes('team_review'))
  assert.ok(!targets.includes('needs_revision'))
  assert.ok(targets.includes('idea'))
  assert.ok(W.getAllowedStageTargets(inReview()).includes('needs_revision'))
  assert.throws(() => W.buildTransitionPatch(post(), 'editing', {}, today))
})

check('one undo restores every field of the move, including the edits saved with it', () => {
  const card = { ...inReview(), publishDate: null, note: 'قبلی' }
  const patch = { note: 'تازه', ...W.buildTransitionPatch(card, 'ready_to_upload', { plan: { isReserve: true } }, today) }
  const moved = apply(card, patch)
  const restored = apply(moved, W.buildRestorePatchFor(card, patch))
  for (const key of Object.keys(patch)) {
    assert.deepEqual(restored[key], JSON.parse(JSON.stringify(card))[key], key)
  }
  assert.equal(W.isParkedReserve(restored), false)
  // A release is undone the same way: parked again, the team lead's, undated.
  const parked = apply(card, W.buildTransitionPatch(card, 'ready_to_upload', { plan: { isReserve: true } }, today))
  const releasePatch = W.buildReleasePatch(day(3))
  const back = apply(apply(parked, releasePatch), W.buildRestorePatchFor(parked, releasePatch))
  assert.equal(W.isParkedReserve(back), true)
  assert.equal(back.assigneeId, 'beik')
  assert.equal(back.stageDeadline, null)
})

check('the relay runs only on a real stage change', () => {
  const card = planned()
  // The drawer saves without a move: no owner change unless the plan changed.
  const patch = D.draftToEditPatch(card, { ...D.draftFromItem(card), note: 'یادداشت' }, D.validateDraftLinks(card, D.draftFromItem(card)), true)
  assert.equal('assigneeId' in patch, false)
  assert.equal('stage' in patch, false)
})

// ---------------------------------------------------------------------------
// Mid-flight plan edits (the team lead in the drawer)
// ---------------------------------------------------------------------------

check('the team lead edits roles and dates mid-flight: owner and deadline follow the current stage', () => {
  const editing = move(planned(), 'editing', { manualHandoff: true })
  const draft = { ...D.draftFromItem(editing), editorId: 'jahangiri', editDeadline: day(5) }
  const patch = D.draftToEditPatch(editing, draft, D.validateDraftLinks(editing, draft), true)
  assert.equal(patch.assigneeId, 'jahangiri')
  assert.equal(patch.stageDeadline, day(5))
  // Without the right (canPlan false) the plan is not even in the patch.
  const plain = D.draftToEditPatch(editing, draft, D.validateDraftLinks(editing, draft), false)
  assert.equal('editorId' in plain, false)
  assert.equal('assigneeId' in plain, false)
  // Order is enforced: shoot ≤ edit ≤ target.
  assert.ok(D.validateDraftPlan({ ...draft, editDeadline: day(0) }).editDeadline)
  assert.ok(D.validateDraftPlan({ ...draft, publishDate: day(4) }).publishDate)
  assert.deepEqual(D.validateDraftPlan({ ...draft, isReserveContent: true, publishDate: day(-9) }), {})
})

check('parking or releasing in the drawer works like the bank', () => {
  const ready = move(inReview(), 'ready_to_upload')
  const park = D.draftToEditPatch(ready, { ...D.draftFromItem(ready), isReserveContent: true }, D.validateDraftLinks(ready, D.draftFromItem(ready)), true)
  const parked = apply(ready, park)
  assert.equal(W.isParkedReserve(parked), true)
  assert.equal(parked.assigneeId, 'beik')
  assert.equal(parked.stageDeadline, null)
  assert.equal(parked.publishDate, null)
  const release = D.draftToEditPatch(parked, { ...D.draftFromItem(parked), isReserveContent: false, publishDate: day(9) }, D.validateDraftLinks(parked, D.draftFromItem(parked)), true)
  const released = apply(parked, release)
  assert.equal(released.assigneeId, 'jahangiri')
  assert.equal(released.stageDeadline, day(9))
  // In review, a plan change leaves the team lead in charge.
  const review = inReview()
  const change = W.syncOwnershipPatch(review, { publishDate: day(8) })
  assert.equal('assigneeId' in change, false)
  // A revision keeps its own deadline when the editor changes.
  const fix = move(review, 'needs_revision', { revision: { notes: 'x', deadline: day(2) } })
  const swapped = W.syncOwnershipPatch(fix, { editorId: 'jahangiri' })
  assert.equal(swapped.assigneeId, 'jahangiri')
  assert.equal(swapped.stageDeadline, day(2))
})

check('`تحویل دستی` in the drawer: shown from editing on, it lifts the raw link requirement', () => {
  const editing = move(planned(), 'editing', { links: { rawFileUrl: 'https://example.com/raw/z' }, manualHandoff: false })
  const draft = D.draftFromItem(editing)
  assert.equal(D.getDraftLinkRules(editing, draft).showManualHandoff, true)
  assert.equal(D.getDraftLinkRules(editing, draft).rawRequired, true)
  const manual = { ...draft, rawFileUrl: '', rawFileHandedOffManually: true }
  assert.equal(D.getDraftLinkRules(editing, manual).rawRequired, false)
  assert.deepEqual(D.validateDraftLinks(editing, manual).errors, {})
  assert.equal(D.draftToEditPatch(editing, manual, D.validateDraftLinks(editing, manual), false).rawFileHandedOffManually, true)
  assert.equal(D.getDraftLinkRules(planned(), D.draftFromItem(planned())).showManualHandoff, false)
})

check('the plan section shows from production on, the light track only in `آماده انتشار`', () => {
  assert.equal(D.showsPlanSection(reel()), false)
  assert.equal(D.showsPlanSection(planned()), true)
  assert.equal(D.showsPlanSection(post({ stage: 'team_review' })), false)
  assert.equal(D.showsPlanSection(post({ stage: 'ready_to_upload' })), true)
  assert.equal(D.showsPlanSection(post({ stage: 'published' })), false)
  // A free deadline only where the plan sets none.
  const idea = reel()
  const draft = { ...D.draftFromItem(idea), stageDeadline: day(3) }
  assert.equal(D.draftToEditPatch(idea, draft, D.validateDraftLinks(idea, draft), false).stageDeadline, day(3))
  const shoot = planned()
  const shootDraft = { ...D.draftFromItem(shoot), stageDeadline: day(30) }
  assert.equal('stageDeadline' in D.draftToEditPatch(shoot, shootDraft, D.validateDraftLinks(shoot, shootDraft), false), false)
})

// ---------------------------------------------------------------------------
// The drawer writes only what the member changed since opening (stale draft)
// ---------------------------------------------------------------------------

/** The drawer's save as ContentDrawer builds it: links checked at the stored stage, the opening draft as base. */
const drawerPatch = (stored: any, draft: any, saved: any, canPlan: boolean) =>
  D.draftToEditPatch(stored, draft, D.validateDraftLinks(stored, { ...draft, stage: stored.stage }), canPlan, saved)

check('stale draft: fields changed in another tab and left alone here keep their newer value', () => {
  const opened = planned()
  const saved = D.draftFromItem(opened)
  // Meanwhile, another tab: a new note and script, and the team lead hands the edit to جهانگیری.
  const stored = apply(opened, {
    note: 'از تب دیگر',
    script: 'سناریوی تازه',
    referenceLink: 'https://example.com/ref/new',
    ...W.syncOwnershipPatch(opened, { editorId: 'jahangiri' }),
  })
  // Here only the title changes.
  const patch = drawerPatch(stored, { ...saved, title: 'عنوان تازه' }, saved, true)
  assert.deepEqual(Object.keys(patch), ['title'])
  const after = apply(stored, patch)
  assert.equal(after.title, 'عنوان تازه')
  assert.equal(after.note, 'از تب دیگر')
  assert.equal(after.script, 'سناریوی تازه')
  assert.equal(after.referenceLink, 'https://example.com/ref/new')
  assert.equal(after.editorId, 'jahangiri')
  // Without the base (the old behaviour) the stale draft would have reverted all of it.
  const stale = apply(stored, D.draftToEditPatch(stored, { ...saved, title: 'عنوان تازه' }, D.validateDraftLinks(stored, saved), true))
  assert.equal(stale.note, opened.note)
  assert.equal(stale.editorId, 'davari')
})

check('stale draft: nothing changed is an empty patch; a real change still runs the relay sync', () => {
  const editing = move(planned(), 'editing', { manualHandoff: true })
  const saved = D.draftFromItem(editing)
  assert.deepEqual(drawerPatch(editing, saved, saved, true), {})
  assert.deepEqual(drawerPatch(editing, { ...saved, title: `  ${saved.title}  ` }, saved, false), {})
  const swap = drawerPatch(editing, { ...saved, editorId: 'jahangiri', editDeadline: day(5) }, saved, true)
  assert.equal(swap.editorId, 'jahangiri')
  assert.equal(swap.assigneeId, 'jahangiri')
  assert.equal(swap.stageDeadline, day(5))
  // A plan field moved elsewhere and untouched here does not trigger a resync from the stale draft.
  const movedElsewhere = apply(editing, { editDeadline: day(3), stageDeadline: day(3) })
  const noteOnly = drawerPatch(movedElsewhere, { ...saved, note: 'فقط یادداشت' }, saved, true)
  assert.deepEqual(Object.keys(noteOnly), ['note'])
})

check('stale draft: free deadline, upload day, links and reserve are written only when edited here', () => {
  // An idea's free deadline set in another tab survives a title edit here.
  const idea = reel()
  const ideaSaved = D.draftFromItem(idea)
  const ideaStored = apply(idea, { stageDeadline: day(4) })
  assert.equal('stageDeadline' in drawerPatch(ideaStored, { ...ideaSaved, title: 'تازه' }, ideaSaved, false), false)
  assert.equal(drawerPatch(ideaStored, { ...ideaSaved, stageDeadline: day(2) }, ideaSaved, false).stageDeadline, day(2))
  // A published card: the upload day corrected elsewhere survives a note edit here.
  const published = move(move(inReview(), 'ready_to_upload'), 'published', { links: { instagram: 'https://example.com/ig/1' } })
  const pubSaved = D.draftFromItem(published)
  const pubStored = apply(published, { publishedAt: day(-3), publishDate: day(-3) })
  const pubPatch = drawerPatch(pubStored, { ...pubSaved, note: 'تازه' }, pubSaved, true)
  assert.deepEqual(Object.keys(pubPatch), ['note'])
  assert.equal(apply(pubStored, pubPatch).publishedAt, day(-3))
  // Editing the upload day here writes it, with the month day.
  const dayPatch = drawerPatch(pubStored, { ...pubSaved, publishedAt: day(-1) }, pubSaved, true)
  assert.equal(dayPatch.publishedAt, day(-1))
  assert.equal(dayPatch.publishDate, day(-1))
  // A publish link edited here is written whole; the raw link stays as stored.
  const linkPatch = drawerPatch(pubStored, { ...pubSaved, publishLinks: { instagram: 'example.com/ig/2' } }, pubSaved, true)
  assert.deepEqual(linkPatch.publishLinks, { instagram: 'https://example.com/ig/2' })
  assert.equal('rawFileUrl' in linkPatch, false)
  // Parking in the drawer still writes the reserve and clears the day.
  const ready = move(inReview(), 'ready_to_upload')
  const readySaved = D.draftFromItem(ready)
  const park = apply(ready, drawerPatch(ready, { ...readySaved, isReserveContent: true }, readySaved, true))
  assert.equal(W.isParkedReserve(park), true)
  assert.equal(park.publishDate, null)
})

check('the content drawer saves against its opening draft and skips an empty write', () => {
  const source = readFileSync('D:/Amir/3dprint-panel/src/components/ContentDrawer.tsx', 'utf8')
  assert.match(source, /draftToEditPatch\(stored, draft, links, canPlan, savedDraft\)/)
  assert.match(source, /if \(Object\.keys\(edit\.patch\)\.length === 0\) \{\s*onClose\(\)\s*return/)
})

// ---------------------------------------------------------------------------
// The light track
// ---------------------------------------------------------------------------

check('light track: four stages, ready-to-publish on both tracks', () => {
  assert.deepEqual([...W.TEXT_STAGES], ['idea', 'team_review', 'ready_to_upload', 'published'])
  assert.equal(W.getStageLabel('text', 'ready_to_upload'), W.getStageLabel('reels', 'ready_to_upload'))
  assert.match(W.getStageLabel('text', 'ready_to_upload'), /آماده انتشار/)
  assert.deepEqual(W.getQuickActions(post()).map((action: any) => action.label), ['ارسال به تایید بیک‌محمدلو', 'حذف'])
  assert.deepEqual(
    W.getQuickActions(post({ stage: 'team_review' })).map((action: any) => action.label),
    ['تایید ← آماده انتشار', 'بازگشت به ایده و متن'],
  )
  assert.deepEqual(W.getQuickActions(post({ stage: 'ready_to_upload' })).map((action: any) => action.label), ['ثبت انتشار'])
})

check('light track relay: lead review, back to the creator, approval with a day or reserve', () => {
  const idea = post({ createdBy: 'davari', assigneeId: 'davari' })
  const review = move(idea, 'team_review')
  assert.equal(review.assigneeId, 'beik')
  assert.equal(move(review, 'idea').assigneeId, 'davari')
  const spec = W.getTransitionGateSpec(review, 'ready_to_upload')
  assert.equal(spec.plan, 'choose')
  const dated = move(review, 'ready_to_upload', { plan: { isReserve: false, publishDate: day(2) } })
  assert.equal(dated.assigneeId, 'jahangiri')
  assert.equal(dated.stageDeadline, day(2))
  const parked = move(review, 'ready_to_upload', { plan: { isReserve: true } })
  assert.equal(W.isParkedReserve(parked), true)
  assert.equal(parked.assigneeId, 'beik')
  // Even with a day already set, the light track chooses again on approval.
  assert.equal(W.getTransitionGateSpec({ ...review, publishDate: day(4) }, 'ready_to_upload').plan, 'choose')
})

check('light track publish gate: the Instagram story link is optional, Telegram and Bale required', () => {
  const ready = post({ stage: 'ready_to_upload', assigneeId: 'jahangiri', publishDate: today, stageDeadline: today })
  const fields = W.getTransitionGateSpec(ready, 'published').links
  const required = Object.fromEntries(fields.map((field: any) => [field.key, field.isRequired]))
  assert.deepEqual(required, { instagram: false, telegram: true, bale: true })
  const missing = W.validateStageGate(fields, { instagram: '' })
  assert.deepEqual(missing.missingPlatforms.sort(), ['bale', 'telegram'])
  const ok = W.validateStageGate(fields, { telegram: 'https://t.me/x/1', bale: 'https://ble.ir/x/1' })
  assert.deepEqual(ok.errors, {})
  const published = move(ready, 'published', { links: ok.links })
  assert.deepEqual(Object.keys(published.publishLinks).sort(), ['bale', 'telegram'])
})

// ---------------------------------------------------------------------------
// Reserve bank, quota, feed, calendar, dashboard
// ---------------------------------------------------------------------------

check('a parked reserve stays out of the quota, the urgent feed and the calendar', () => {
  const parked = reel({
    stage: 'ready_to_upload', assigneeId: 'beik', isReserveContent: true, stageDeadline: day(-5), publishDate: null,
  })
  const month = J.jalaliMonthOf(today)!
  assert.equal(W.getReelsQuota([parked], month, today).inProgress, 0)
  assert.equal(W.getReelsQuota([{ ...parked, isReserveContent: undefined, publishDate: today }], month, today).inProgress, 1)
  // A reel planned as reserve at the production gate is not counted either.
  assert.equal(W.getReelsQuota([{ ...planned(), isReserveContent: true, publishDate: null }], month, today).inProgress, 0)
  const data = { ...clone(seed), content: [parked] }
  assert.equal(buildUrgentFeed(data, today).filter((row: any) => row.category === 'content').length, 0)
  assert.equal(cal.buildCalendarEvents(data, { start: day(-40), end: day(40) }).filter((e: any) => e.key.includes(parked.id)).length, 0)
})

check('calendar: one event on the target day in `آماده انتشار`; a published card on its upload day', () => {
  const ready = reel({ stage: 'ready_to_upload', assigneeId: 'jahangiri', stageDeadline: day(2), publishDate: day(2) })
  const published = reel({ stage: 'published', publishDate: day(-3), publishedAt: day(-4) })
  const data = { ...clone(seed), content: [ready, published] }
  const events = cal.buildCalendarEvents(data, { start: day(-40), end: day(40) })
  const of = (id: string) => events.filter((event: any) => event.key.includes(id))
  assert.equal(of(ready.id).length, 1)
  assert.equal(of(ready.id)[0].date, day(2))
  assert.equal(of(published.id).length, 1)
  assert.equal(of(published.id)[0].date, day(-4))
})

check('dashboard: one stage-aware label per content stage', () => {
  const label = (item: any) => W.getDashboardContentAction(item)?.label ?? null
  assert.equal(label(reel({ stage: 'script_approval' })), 'تایید و تعیین تیم')
  assert.equal(label(reel({ stage: 'ready_to_shoot' })), 'ثبت فایل خام')
  assert.equal(label(reel({ stage: 'editing' })), 'ارسال خروجی')
  assert.equal(label(reel({ stage: 'needs_revision' })), 'ارسال خروجی')
  assert.equal(label(reel({ stage: 'team_review' })), 'بررسی و تایید')
  assert.equal(W.getDashboardContentAction(reel({ stage: 'team_review' }))?.kind, 'review')
  assert.equal(label(post({ stage: 'team_review' })), 'بررسی و تایید')
  assert.equal(label(reel({ stage: 'ready_to_upload', publishDate: today })), 'ثبت انتشار')
  assert.equal(label(post({ stage: 'ready_to_upload', publishDate: today })), 'ثبت انتشار')
  assert.equal(label(reel({ stage: 'published' })), null)
  // Each move target is the stage's real next step, through the same gate as the board.
  assert.equal((W.getDashboardContentAction(reel({ stage: 'script_approval' })) as any).target, 'ready_to_shoot')
  assert.equal((W.getDashboardContentAction(reel({ stage: 'needs_revision' })) as any).target, 'team_review')
})

// ---------------------------------------------------------------------------
// Seed and backups
// ---------------------------------------------------------------------------

check('seed: relay demo data is consistent with the relay table', () => {
  const byId = (id: string) => seed.content.find((item: any) => item.id === id)
  const parked = byId('reels-12')
  assert.equal(W.isParkedReserve(parked), true)
  assert.equal(parked.assigneeId, 'beik')
  assert.equal(parked.stageDeadline, null)
  const manual = byId('reels-4')
  assert.equal(manual.rawFileHandedOffManually, true)
  assert.equal(manual.assigneeId, manual.editorId)
  assert.equal(manual.stageDeadline, manual.editDeadline)
  const plannedSeed = byId('reels-3')
  assert.equal(plannedSeed.assigneeId, plannedSeed.shootAssigneeId)
  assert.equal(plannedSeed.stageDeadline, plannedSeed.shootDate)
  assert.ok(plannedSeed.shootDate <= plannedSeed.editDeadline && plannedSeed.editDeadline <= plannedSeed.publishDate)
  const light = byId('text-6')
  assert.equal(light.stage, 'ready_to_upload')
  assert.equal(light.assigneeId, 'jahangiri')
  assert.equal(light.stageDeadline, light.publishDate)
  for (const id of ['reels-1', 'text-1']) {
    const idea = byId(id)
    assert.equal(idea.assigneeId, W.getContentCreator(idea), id)
    assert.equal(idea.stageDeadline, null, id)
  }
  // Every live card's owner matches the relay for its stage (older seed rows without a role keep theirs).
  for (const item of seed.content) {
    if (item.stage === 'published' || item.stage === 'idea' || item.stage === 'needs_revision') continue
    assert.equal(W.getStageOwnership(item, item.stage).assigneeId, item.assigneeId, item.id)
  }
})

check('seed: the light-track card due today is the uploader\'s `ثبت انتشار` on the dashboard', () => {
  const feed = urgentItemsFor(buildUrgentFeed(seed, today, { includeSales: false }), 'jahangiri')
  const row = feed.find((item: any) => item.key === 'content-text-6')
  assert.ok(row)
  assert.equal(row.tier, 'today')
  assert.ok(!buildUrgentFeed(seed, today).some((item: any) => item.key === 'content-reels-12'))
})

check('backups: every relay field is checked strictly; a v6 backup without them still loads', () => {
  const payloadOf = (db: unknown) => backup.serializeBackup(backup.createBackupPayload(db, now))
  assert.equal(backup.parseBackup(payloadOf(seed)).ok, true)
  const legacy = clone(seed)
  for (const item of legacy.content) {
    for (const key of ['shootAssigneeId', 'shootDate', 'editDeadline', 'isReserveContent', 'rawFileHandedOffManually']) delete item[key]
    if (item.track === 'text' && item.stage === 'ready_to_upload') item.stage = 'team_review'
  }
  assert.equal(backup.parseBackup(payloadOf(legacy)).ok, true)
  const bad = (mutate: (item: any) => void, id = 'reels-3') => {
    const db = clone(seed)
    mutate(db.content.find((item: any) => item.id === id))
    return backup.parseBackup(payloadOf(db)).ok
  }
  assert.equal(bad((item) => (item.shootAssigneeId = 'stranger')), false)
  assert.equal(bad((item) => (item.editorId = 'beik')), false)
  assert.equal(bad((item) => (item.shootDate = '1403-01-01x')), false)
  assert.equal(bad((item) => (item.editDeadline = 20)), false)
  assert.equal(bad((item) => (item.isReserveContent = 'yes')), false)
  assert.equal(bad((item) => (item.rawFileHandedOffManually = 1)), false)
  assert.equal(bad((item) => (item.stage = 'shooting')), false)
  assert.equal(bad((item) => (item.stage = 'editing'), 'text-6'), false)
  assert.equal(bad((item) => (item.stageDeadline = null)), true)
  assert.equal(bad((item) => (item.publishDate = null)), true)
})

for (const line of results) console.log(line)
console.log(`${results.length} checks passed`)
