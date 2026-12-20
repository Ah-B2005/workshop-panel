import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = 'D:/Amir/3dprint-panel/src'
const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const backup = await import(`${src}utils/backup.ts`)
const wf = await import(`${src}utils/contentWorkflow.ts`)
const draftLib = await import(`${src}utils/contentDraft.ts`)
const url = await import(`${src}utils/url.ts`)
const messages = await import(`${src}utils/messages.ts`)
const perms = await import(`${src}utils/permissions.ts`)
const theme = await import(`${src}components/content/stageTheme.ts`)
const labels = await import(`${src}constants/labels.ts`)
const { ANALYTICS_METRIC_LABELS } = await import(`${src}constants/analyticsLabels.ts`)
const { containsPasswordLikeText } = await import(`${src}utils/passwordGuard.ts`)
const { getUserName } = await import(`${src}constants/team.ts`)
const J = await import(`${src}utils/jalali.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = J.todayISO()
const now = new Date()
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(value: T): T => structuredClone(value)
const currentMonth = J.jalaliMonthOf(today)!
const previousMonthKey = J.addMonthsToKey(J.toJalaliMonthKey(currentMonth), -1)

let seq = 0
const base = () => {
  seq += 1
  return { id: `b2-${seq}`, createdAt: hoursAgo(500), updatedAt: hoursAgo(1), createdBy: 'beik', deletedAt: null, activityLog: [] }
}
const reels = (fields: Record<string, unknown> = {}): any => ({
  ...base(),
  track: 'reels', title: `ریلز ${seq}`, platforms: ['instagram'], assigneeId: 'davari', stage: 'idea',
  stageDeadline: null, stageEnteredAt: hoursAgo(1), publishDate: null, coverStatus: 'not_needed', revisionCount: 0,
  weight: 3, note: '', script: '', caption: '', rawFileUrl: '', finalFileUrl: '', prePrintNote: '',
  shootingDayId: null, editorId: 'davari', revisionNotes: '', shotRecorded: false, ...fields,
})
const text = (fields: Record<string, unknown> = {}): any => ({
  ...base(),
  track: 'text', title: `پست ${seq}`, platforms: ['bale', 'telegram'], assigneeId: 'jahangiri', stage: 'idea',
  stageDeadline: null, stageEnteredAt: hoursAgo(1), publishDate: null, coverStatus: 'not_needed', revisionCount: 0,
  weight: 1, note: '', body: '', ...fields,
})
const RAW = 'https://drive.google.com/file/d/1AbC_x-9/view?usp=sharing'
const FINAL = 'https://drive.google.com/file/d/2XyZ/view?usp=drive_link'
const IG = 'https://www.instagram.com/reel/C1x2Y3z/?igsh=MWQ1ZGUx'
const TG = 'https://t.me/workshop3d/128'
const BALE = 'https://ble.ir/workshop3d/42'

// ---------------------------------------------------------------------------
// URL validator and password guard
// ---------------------------------------------------------------------------

check('url: empty means "no link"; bare domains get https; http(s) only', () => {
  assert.deepEqual(url.normalizeAndValidateUrl(''), { ok: true, url: undefined })
  assert.deepEqual(url.normalizeAndValidateUrl('   '), { ok: true, url: undefined })
  assert.deepEqual(url.normalizeAndValidateUrl(undefined), { ok: true, url: undefined })
  assert.deepEqual(url.normalizeAndValidateUrl('instagram.com/p/abc'), { ok: true, url: 'https://instagram.com/p/abc' })
  assert.deepEqual(url.normalizeAndValidateUrl('  http://example.ir/x  '), { ok: true, url: 'http://example.ir/x' })
  assert.deepEqual(url.normalizeAndValidateUrl('instagram.com:443/p/x'), { ok: true, url: 'https://instagram.com/p/x' })
  assert.equal(url.normalizeAndValidateUrl('https://www.youtube.com/@workshop').ok, true)
  assert.equal(url.normalizeAndValidateUrl('https://نمونه.ایران/صفحه').ok, true)
  // The workflow re-exports the same validator.
  assert.equal(wf.normalizeAndValidateUrl, url.normalizeAndValidateUrl)
})

check('url: refuses other schemes, spaces, logins, dotless hosts, IPs and hidden scheme characters', () => {
  for (const bad of [
    'javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,<b>x</b>', 'mailto:a@b.com', 'ftp://files.example.com/x',
    'java\u200Bscript:alert(1)', 'java\tscript:alert(1)', 'vbscript:msgbox', 'file:///C:/x',
    'https://exa mple.com', 'فایل خام.com', 'https://user:secret@example.com/x', 'https://user@example.com',
    'https://@example.com/x', 'localhost:5173', 'https://localhost/x', 'instagram', 'https://intranet/x',
    'https://192.168.1.10/x', 'https://example.c/x', 'https://example..com', 'https://',
  ]) {
    const result = url.normalizeAndValidateUrl(bad)
    assert.equal(result.ok, false, bad)
    assert.ok(!result.ok && /[\u0600-\u06FF]/.test(result.error), `Persian error for ${bad}`)
  }
  assert.equal(url.safeHref('javascript:alert(1)'), null)
  assert.equal(url.safeHref(RAW), RAW)
})

check('password guard: real Drive, Instagram, YouTube, Telegram and Bale links pass; logins do not', () => {
  for (const link of [
    RAW, FINAL, IG, TG, BALE,
    'https://youtu.be/dQw4w9WgXcQ?si=Xy-Z_1', 'https://www.youtube.com/watch?v=abc&t=42s&list=PL1',
    'https://drive.google.com/drive/folders/1a2B?resourcekey=0-abc&usp=sharing', 'https://t.me/+AbCdEf123',
  ]) {
    assert.equal(containsPasswordLikeText(link), false, link)
    assert.equal(wf.checkLinkInput(link, true, 'لینک').ok, true, link)
  }
  assert.equal(containsPasswordLikeText('https://user:pass1234@example.com'), true)
  assert.equal(wf.checkLinkInput('https://example.com/?password=1', false, 'لینک').ok, false)
})

// ---------------------------------------------------------------------------
// Platforms
// ---------------------------------------------------------------------------

check('platforms: valid, deduplicated, in one order, never empty', () => {
  assert.deepEqual(wf.getContentPlatforms({ track: 'text', platforms: ['bale', 'telegram', 'bale', 'instagram'] }), ['instagram', 'telegram', 'bale'])
  assert.deepEqual(wf.getContentPlatforms({ track: 'reels', platforms: ['tiktok'] }), ['instagram'])
  assert.deepEqual(wf.getContentPlatforms({ track: 'text', platforms: [] }), ['bale'])
  assert.deepEqual(wf.getContentPlatforms({ track: 'text', platforms: undefined as any }), ['bale'])
})

check('platforms: a story is Instagram on the light track; its link alone is optional', () => {
  assert.equal(wf.isStoryContent(text({ platforms: ['instagram'] })), true)
  assert.equal(wf.isStoryContent(text({ platforms: ['instagram', 'telegram'] })), false)
  assert.equal(wf.hasStoryPlatform(text({ platforms: ['instagram', 'telegram'] })), true)
  assert.equal(wf.isStoryContent(reels({ platforms: ['instagram'] })), false)
  assert.equal(wf.isStoryPlatform({ track: 'reels' }, 'instagram'), false)
})

// ---------------------------------------------------------------------------
// Stage gates
// ---------------------------------------------------------------------------

const keysOf = (item: any, target: string) => wf.getStageGateFields(item, target).map((field: any) => `${field.key}${field.isRequired ? '*' : ''}`)

check('gates (reels): raw from editing, final from review, every platform link on publishing', () => {
  assert.deepEqual(keysOf(reels({ stage: 'idea' }), 'script_approval'), [])
  assert.deepEqual(keysOf(reels({ stage: 'script_approval' }), 'ready_to_shoot'), [])
  assert.deepEqual(keysOf(reels({ stage: 'ready_to_shoot' }), 'editing'), ['rawFileUrl*'])
  assert.deepEqual(keysOf(reels({ stage: 'editing', rawFileUrl: RAW }), 'team_review'), ['rawFileUrl*', 'finalFileUrl*'])
  assert.deepEqual(keysOf(reels({ stage: 'needs_revision' }), 'team_review'), ['rawFileUrl*', 'finalFileUrl*'])
  assert.deepEqual(
    keysOf(reels({ stage: 'ready_to_upload', platforms: ['instagram', 'telegram', 'bale'] }), 'published'),
    ['rawFileUrl*', 'finalFileUrl*', 'instagram*', 'telegram*', 'bale*'],
  )
})

check('gates (reels): the dialog opens only when a required link is missing or unsafe', () => {
  assert.equal(wf.needsStageGate(reels({ stage: 'ready_to_shoot' }), 'editing'), true)
  assert.equal(wf.needsStageGate(reels({ stage: 'ready_to_shoot', rawFileUrl: RAW }), 'editing'), false)
  assert.equal(wf.needsStageGate(reels({ stage: 'ready_to_shoot', rawFileUrl: 'javascript:alert(1)' }), 'editing'), true)
  assert.equal(wf.needsStageGate(reels({ stage: 'editing', rawFileUrl: RAW }), 'team_review'), true)
  // A raw link skipped earlier (older card) is asked for on the next forward move.
  assert.equal(wf.needsStageGate(reels({ stage: 'editing', finalFileUrl: FINAL }), 'team_review'), true)
  assert.equal(wf.needsStageGate(reels({ stage: 'team_review', rawFileUrl: RAW, finalFileUrl: FINAL }), 'ready_to_upload'), false)
  assert.equal(wf.needsStageGate(reels({ stage: 'ready_to_upload', rawFileUrl: RAW, finalFileUrl: FINAL }), 'published'), true)
  assert.equal(
    wf.needsStageGate(reels({ stage: 'ready_to_upload', rawFileUrl: RAW, finalFileUrl: FINAL, publishLinks: { instagram: IG } }), 'published'),
    false,
  )
})

check('gates: moving back and sending back for revision never ask; the light track asks only on publishing', () => {
  const done = reels({ stage: 'published' })
  for (const target of ['ready_to_upload', 'team_review', 'editing', 'idea']) assert.deepEqual(keysOf(done, target), [])
  assert.deepEqual(keysOf(reels({ stage: 'team_review' }), 'needs_revision'), [])
  assert.deepEqual(keysOf(text({ stage: 'idea' }), 'team_review'), [])
  assert.deepEqual(keysOf(text({ stage: 'team_review' }), 'published'), ['telegram*', 'bale*'])
  assert.deepEqual(keysOf(text({ stage: 'team_review', platforms: ['instagram', 'telegram'] }), 'published'), ['instagram', 'telegram*'])
  // A story needs no link, so it publishes straight away.
  assert.equal(wf.needsStageGate(text({ stage: 'team_review', platforms: ['instagram'] }), 'published'), false)
})

check('gates: validation names every missing platform and refuses unsafe or password-like input', () => {
  const item = reels({ stage: 'ready_to_upload', platforms: ['instagram', 'telegram', 'bale'], rawFileUrl: RAW, finalFileUrl: FINAL })
  const fields = wf.getStageGateFields(item, 'published')
  const missing = wf.validateStageGate(fields, { rawFileUrl: RAW, finalFileUrl: FINAL, instagram: '', telegram: ' ', bale: BALE })
  assert.deepEqual(missing.missingPlatforms, ['instagram', 'telegram'])
  assert.equal(wf.missingPublishLinksMessage(missing.missingPlatforms), 'لینک انتشار اینستاگرام، تلگرام را وارد کنید.')
  assert.ok(missing.errors.instagram && missing.errors.telegram && !missing.errors.bale)
  const unsafe = wf.validateStageGate(fields, { rawFileUrl: RAW, finalFileUrl: 'javascript:alert(1)', instagram: IG, telegram: TG, bale: 'https://u:p@ble.ir/x' })
  assert.ok(unsafe.errors.finalFileUrl && unsafe.errors.bale)
  const fine = wf.validateStageGate(fields, { rawFileUrl: RAW, finalFileUrl: FINAL, instagram: 'instagram.com/p/x', telegram: TG, bale: BALE })
  assert.deepEqual(fine.errors, {})
  assert.equal(fine.links.instagram, 'https://instagram.com/p/x')
  const story = text({ stage: 'team_review', platforms: ['instagram'] })
  assert.deepEqual(wf.validateStageGate(wf.getStageGateFields(story, 'published'), { instagram: '' }).errors, {})
  assert.ok(wf.validateStageGate(wf.getStageGateFields(story, 'published'), { instagram: 'not a link' }).errors.instagram)
})

check('gates: one write saves stage, links and publish day; undo puts every field back', () => {
  const item = reels({
    stage: 'ready_to_upload', platforms: ['instagram', 'telegram'], assigneeId: 'jahangiri', rawFileUrl: RAW,
    finalFileUrl: FINAL, publishDate: '2020-01-01', publishLinks: { bale: BALE },
  })
  const patch = wf.buildStageMovePatch(item, 'published', today, { rawFileUrl: RAW, finalFileUrl: FINAL, instagram: IG, telegram: TG })
  assert.equal(patch.stage, 'published')
  assert.equal(patch.publishedAt, today)
  assert.equal(patch.publishDate, today)
  // Only ticked platforms keep a link: the stale Bale one is pruned.
  assert.deepEqual(patch.publishLinks, { instagram: IG, telegram: TG })
  const moved = JSON.parse(JSON.stringify({ ...item, ...patch }))
  const undone = JSON.parse(JSON.stringify({ ...moved, ...wf.buildStageRestorePatch(item) }))
  for (const key of ['stage', 'assigneeId', 'stageDeadline', 'publishDate', 'publishLinks', 'rawFileUrl', 'finalFileUrl']) {
    assert.deepEqual(undone[key], item[key], key)
  }
  assert.equal('publishedAt' in undone, false)
})

check('gates: leaving «منتشر شده» clears the publish day and keeps the links', () => {
  const published = reels({ stage: 'published', publishedAt: today, publishLinks: { instagram: IG }, rawFileUrl: RAW, finalFileUrl: FINAL })
  const back = JSON.parse(JSON.stringify({ ...published, ...wf.buildStageMovePatch(published, 'ready_to_upload', today) }))
  assert.equal(back.stage, 'ready_to_upload')
  assert.equal('publishedAt' in back, false)
  assert.deepEqual(back.publishLinks, { instagram: IG })
  assert.equal(back.finalFileUrl, FINAL)
})

// ---------------------------------------------------------------------------
// Drawer: creation, progressive links, clearing
// ---------------------------------------------------------------------------

check('creation: a new card always starts at stage 1, whatever the draft says', () => {
  for (const track of ['reels', 'text']) {
    const draft = { ...draftLib.createEmptyDraft(track, 'davari'), title: 'تازه', stage: 'published' }
    assert.equal(draftLib.draftToNewContent(draft).stage, 'idea')
  }
  // Batch 4 renamed the reels' first stage.
  assert.equal(labels.REELS_STAGE_LABELS.idea, 'ایده و سناریو')
  assert.equal(labels.TEXT_STAGE_LABELS.idea, 'ایده و متن')
})

check('drawer: raw and final links show from their stages (or when already filled) and are required on the way in', () => {
  const ready = reels({ stage: 'ready_to_shoot' })
  const atIdea = draftLib.getDraftLinkRules(ready, draftLib.draftFromItem(ready))
  assert.equal(atIdea.showRaw, false)
  assert.equal(atIdea.showFinal, false)
  const toEditing = draftLib.getDraftLinkRules(ready, { ...draftLib.draftFromItem(ready), stage: 'editing' })
  assert.equal(toEditing.showRaw && toEditing.rawRequired, true)
  const errors = draftLib.validateDraftLinks(ready, { ...draftLib.draftFromItem(ready), stage: 'editing' }).errors
  assert.ok(errors.rawFileUrl)
  const prefilled = reels({ stage: 'idea', rawFileUrl: RAW })
  assert.equal(draftLib.getDraftLinkRules(prefilled, draftLib.draftFromItem(prefilled)).showRaw, true)
  assert.equal(draftLib.getDraftLinkRules(null, draftLib.createEmptyDraft('text', 'beik')).showRaw, false)
})

check('drawer: a link the stage needs cannot be cleared; an older card without one may still be saved', () => {
  const editing = reels({ stage: 'editing', rawFileUrl: RAW })
  const cleared = draftLib.validateDraftLinks(editing, { ...draftLib.draftFromItem(editing), rawFileUrl: '' })
  assert.ok(cleared.errors.rawFileUrl)
  const legacy = reels({ stage: 'editing', rawFileUrl: '' })
  assert.deepEqual(draftLib.validateDraftLinks(legacy, { ...draftLib.draftFromItem(legacy), note: 'یادداشت' }).errors, {})
  // Moving back never asks.
  const review = reels({ stage: 'team_review' })
  assert.deepEqual(draftLib.validateDraftLinks(review, { ...draftLib.draftFromItem(review), stage: 'ready_to_shoot' }).errors, {})
})

check('drawer: a newly ticked platform on a published card needs its link; a story link never does', () => {
  const live = text({ stage: 'published', platforms: ['telegram'], publishedAt: today, publishLinks: { telegram: TG } })
  const draft = { ...draftLib.draftFromItem(live), platforms: ['telegram', 'bale'] }
  const result = draftLib.validateDraftLinks(live, draft)
  assert.ok(result.errors.bale)
  assert.equal(result.errors.publishLinks, 'لینک انتشار بله را وارد کنید.')
  const withStory = { ...draftLib.draftFromItem(live), platforms: ['telegram', 'instagram'] }
  assert.deepEqual(draftLib.validateDraftLinks(live, withStory).errors, {})
  // The stored link cannot be cleared either.
  const clearedTelegram = { ...draftLib.draftFromItem(live), publishLinks: { telegram: '' } }
  assert.ok(draftLib.validateDraftLinks(live, clearedTelegram).errors.telegram)
  // An older published card that never had links can still be edited.
  const legacy = text({ stage: 'published', platforms: ['telegram'] })
  assert.deepEqual(draftLib.validateDraftLinks(legacy, { ...draftLib.draftFromItem(legacy), note: 'x' }).errors, {})
})

check('drawer: clearing the reference link stores nothing; unticked platforms lose their link', () => {
  const item = text({ referenceLink: 'https://example.com/ref', platforms: ['telegram', 'bale'], stage: 'published', publishLinks: { telegram: TG, bale: BALE } })
  const draft = { ...draftLib.draftFromItem(item), referenceLink: '   ', platforms: ['telegram'] }
  const links = draftLib.validateDraftLinks(item, draft)
  assert.deepEqual(links.errors, {})
  const patch = draftLib.draftToPatch({ ...draft, referenceLink: links.referenceLink ?? '', publishLinks: links.publishLinks }, 0, item.publishedAt)
  assert.ok('referenceLink' in patch)
  const saved = JSON.parse(JSON.stringify({ ...item, ...patch }))
  assert.equal('referenceLink' in saved, false)
  assert.deepEqual(saved.publishLinks, { telegram: TG })
  assert.deepEqual(saved.platforms, ['telegram'])
  const bad = draftLib.validateDraftLinks(item, { ...draftLib.draftFromItem(item), referenceLink: 'javascript:alert(1)' })
  assert.ok(bad.errors.referenceLink)
})

// ---------------------------------------------------------------------------
// Archive month and quota
// ---------------------------------------------------------------------------

check('archive: publishedAt, then publishDate, then the local day of updatedAt decide the month', () => {
  const farvardin = J.jalaliMonthStartISO({ jy: 1404, jm: 1 })
  const lastEsfand = J.addDaysISO(farvardin, -1)
  assert.equal(J.jalaliMonthKeyOf(lastEsfand), '1403-12')
  const item = reels({ stage: 'published', publishedAt: lastEsfand, publishDate: farvardin })
  assert.equal(wf.getPublishedMonthKey(item), '1403-12')
  assert.equal(wf.getPublishedMonthKey(reels({ stage: 'published', publishDate: farvardin })), '1404-01')
  // Ten past midnight local time on 1 Farvardin is still the evening before in UTC east of Greenwich.
  const [y, m, d] = farvardin.split('-').map(Number)
  const justAfterMidnight = new Date(y, m - 1, d, 0, 10).toISOString()
  const fallback = reels({ stage: 'published', publishDate: null, updatedAt: justAfterMidnight })
  assert.equal(wf.getPublishedDay(fallback), farvardin)
  assert.equal(wf.getPublishedMonthKey(fallback), '1404-01')
  // A damaged publishedAt is skipped, not trusted.
  assert.equal(wf.getPublishedMonthKey(reels({ stage: 'published', publishedAt: 'دیروز', publishDate: farvardin })), '1404-01')
})

check('archive: Esfand → Farvardin rolls the last month off the board at local midnight', () => {
  const farvardin = J.jalaliMonthStartISO({ jy: 1404, jm: 1 })
  const lastEsfand = J.addDaysISO(farvardin, -1)
  const item = reels({ stage: 'published', publishedAt: lastEsfand })
  assert.equal(wf.isArchivedContent(item, lastEsfand), false)
  assert.equal(wf.isArchivedContent(item, farvardin), true)
  assert.equal(wf.isArchivedContent({ ...item, stage: 'ready_to_upload' }, farvardin), false)
  // Leap Esfand 1403 has 30 days; 1404's has 29.
  assert.equal(J.jalaliMonthKeyOf(J.addDaysISO(J.jalaliMonthStartISO({ jy: 1403, jm: 12 }), 29)), '1403-12')
  assert.equal(J.jalaliMonthKeyOf(J.addDaysISO(J.jalaliMonthStartISO({ jy: 1404, jm: 12 }), 29)), '1405-01')
})

check('quota: a reel out on three platforms counts once; last month and the trash do not count', () => {
  const multi = reels({ stage: 'published', platforms: ['instagram', 'telegram', 'bale'], publishedAt: today })
  const single = reels({ stage: 'published', publishedAt: today })
  const lastMonth = reels({ stage: 'published', publishedAt: J.addDaysISO(J.jalaliMonthStartISO(currentMonth), -1) })
  const trashed = { ...reels({ stage: 'published', publishedAt: today }), deletedAt: hoursAgo(1) }
  const quota = wf.getReelsQuota([multi, single, lastMonth, trashed], currentMonth, today)
  assert.equal(quota.published, 2)
  const ofMonth = wf.getPublishedContentOfMonth([multi, single, lastMonth, trashed], currentMonth)
  assert.deepEqual(new Set(ofMonth.map((item: any) => item.id)), new Set([multi.id, single.id]))
})

check('seed: two earlier-month items open the archive; every published seed has its day and safe links', () => {
  assert.ok(schema.isCurrentDatabase(seed))
  const archived = seed.content.filter((item: any) => wf.isArchivedContent(item, today))
  assert.equal(archived.length, 2)
  assert.ok(archived.every((item: any) => wf.getPublishedMonthKey(item) === previousMonthKey))
  const multi = archived.find((item: any) => item.track === 'reels')
  assert.deepEqual(wf.getContentPlatforms(multi), ['instagram', 'telegram', 'bale'])
  assert.equal(wf.getPublishLinks(multi).length, 3)
  assert.ok(url.safeHref(multi.referenceLink))
  const story = archived.find((item: any) => item.track === 'text')
  assert.ok(wf.isStoryContent(story) && wf.getPublishLinks(story).length === 0)
  for (const item of seed.content.filter((candidate: any) => candidate.stage === 'published')) {
    assert.ok(J.isISODate(item.publishedAt), item.id)
  }
  // The board still has this month's published cards.
  assert.ok(seed.content.some((item: any) => item.stage === 'published' && !wf.isArchivedContent(item, today)))
})

// ---------------------------------------------------------------------------
// Backups
// ---------------------------------------------------------------------------

const restore = (mutate: (db: any) => void) => {
  const db = clone(seed)
  mutate(db)
  return backup.parseBackup(backup.serializeBackup(backup.createBackupPayload(db, now)))
}
const cardOf = (result: any, id: string) => result.database.content.find((item: any) => item.id === id)

check('backup: a v6 card without the new fields restores unchanged', () => {
  const result = restore((db) => {
    for (const item of db.content) {
      delete item.referenceLink
      delete item.publishLinks
      delete item.publishedAt
    }
  })
  assert.ok(result.ok)
  const card = cardOf(result, 'reels-8')
  assert.equal('publishLinks' in card || 'publishedAt' in card || 'referenceLink' in card, false)
})

check('backup: blanks and nulls are dropped, bare links get https, duplicate platforms collapse', () => {
  const result = restore((db) => {
    const card = db.content.find((item: any) => item.id === 'text-3')
    card.referenceLink = '   '
    card.publishedAt = ''
    card.publishLinks = { telegram: 't.me/workshop3d/5', bale: '  ', instagram: null }
    card.platforms = ['telegram', 'bale', 'telegram']
    db.content.find((item: any) => item.id === 'reels-1').publishLinks = null
  })
  assert.ok(result.ok)
  const card = cardOf(result, 'text-3')
  assert.equal('referenceLink' in card, false)
  assert.equal('publishedAt' in card, false)
  assert.deepEqual(card.publishLinks, { telegram: 'https://t.me/workshop3d/5' })
  assert.deepEqual(card.platforms, ['telegram', 'bale'])
  assert.equal('publishLinks' in cardOf(result, 'reels-1'), false)
})

check('backup: wrong types, unknown platforms, unsafe links and broken days are refused', () => {
  const cases: [string, (card: any) => void][] = [
    ['javascript reference', (card) => { card.referenceLink = 'javascript:alert(1)' }],
    ['numeric reference', (card) => { card.referenceLink = 42 }],
    ['login in a publish link', (card) => { card.publishLinks = { instagram: 'https://me:pw@instagram.com/p/x' } }],
    ['data publish link', (card) => { card.publishLinks = { telegram: 'data:text/html,x' } }],
    ['unknown platform key', (card) => { card.publishLinks = { tiktok: 'https://tiktok.com/@x' } }],
    ['publish links as text', (card) => { card.publishLinks = 'https://instagram.com/p/x' }],
    ['publish links as a list', (card) => { card.publishLinks = ['https://instagram.com/p/x'] }],
    ['non-text link', (card) => { card.publishLinks = { instagram: 7 } }],
    ['unknown platform', (card) => { card.platforms = ['instagram', 'tiktok'] }],
    ['platform not text', (card) => { card.platforms = [1] }],
    ['impossible day', (card) => { card.publishedAt = '1405-13-40' }],
    ['timestamp day', (card) => { card.publishedAt = '2026-01-01T00:00:00.000Z' }],
    ['numeric day', (card) => { card.publishedAt = 20260101 }],
  ]
  for (const [name, mutate] of cases) {
    const result = restore((db) => mutate(db.content.find((item: any) => item.id === 'reels-8')))
    assert.equal(result.ok, false, name)
  }
})

// ---------------------------------------------------------------------------
// Client report
// ---------------------------------------------------------------------------

check('report: lists every card of the month with its links in platform order; a story reads «(استوری)»', () => {
  const multi = reels({ title: 'ریلز سه‌پلتفرمی', stage: 'published', platforms: ['bale', 'instagram', 'telegram'], publishedAt: today, publishLinks: { instagram: IG, telegram: TG, bale: BALE } })
  const story = text({ title: 'استوری نظرسنجی', stage: 'published', platforms: ['instagram'], publishedAt: today })
  const unticked = text({ title: 'پست تلگرام', stage: 'published', platforms: ['telegram'], publishedAt: today, publishLinks: { telegram: TG, bale: BALE } })
  const damaged = reels({ title: 'لینک خراب', stage: 'published', publishedAt: today, publishLinks: { instagram: 'javascript:alert(1)' } })
  const summary = messages.buildAnalyticsSummary(currentMonth, [], [], () => null, [multi, story, unticked, damaged])
  assert.ok(summary.includes('محتواهای منتشرشده این ماه:'))
  assert.ok(summary.includes(`• ریلز سه‌پلتفرمی — اینستاگرام: ${IG} | تلگرام: ${TG} | بله: ${BALE}`))
  assert.ok(summary.includes('• استوری نظرسنجی (استوری)'))
  assert.ok(summary.includes(`• پست تلگرام — تلگرام: ${TG}`) && !summary.includes(`پست تلگرام — تلگرام: ${TG} | بله`))
  assert.ok(summary.includes('• لینک خراب') && !summary.includes('javascript'))
  assert.ok(summary.trimEnd().endsWith('با سپاس از همراهی شما.'))
  const empty = messages.buildAnalyticsSummary(currentMonth, [], [], () => null, [])
  assert.equal(empty.includes('محتواهای منتشرشده'), false)
})

check('report: built from the board and the archive alike (the seed’s previous month)', () => {
  const previous = J.parseJalaliMonthKey(previousMonthKey)!
  const items = wf.getPublishedContentOfMonth(seed.content, previous)
  const summary = messages.buildAnalyticsSummary(previous, [], [], () => null, items)
  assert.ok(summary.includes('https://example.com/instagram/repair-uses'))
  assert.ok(summary.includes('(استوری)'))
  // Persian throughout: the English metric names stay on the analytics screen.
  assert.equal(Object.values(ANALYTICS_METRIC_LABELS).some((label) => summary.includes(label as string)), false)
})

// ---------------------------------------------------------------------------
// Copy, stage names, board columns, emblem and discretion
// ---------------------------------------------------------------------------

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(tsx?|css)$/.test(name) ? [path] : []
  })
}
const files = sourceFiles(root).map((path) => ({ path: path.replace(/\\/g, '/'), text: readFileSync(path, 'utf8') }))

check('copy: no «مدیر پروژه» anywhere in the source; owner-only texts', () => {
  assert.deepEqual(files.filter((file) => file.text.includes('مدیر پروژه')).map((file) => file.path), [])
  assert.equal(perms.readOnlyBannerText('davari'), `فقط مشاهده — مسئول این مورد «${getUserName('davari')}» است.`)
  assert.equal(perms.readOnlyTaskTitle('jahangiri'), `مسئول این کار «${getUserName('jahangiri')}» است`)
  assert.equal(perms.readOnlyErrorText('beik'), `مسئول این مورد «${getUserName('beik')}» است`)
})

check('copy: «حجم کار» is left out of a read-only task form', () => {
  const form = files.find((file) => file.path.endsWith('components/calendar/GeneralTaskForm.tsx'))!.text
  assert.match(form, /\{!isReadOnly && \(\s*<div>\s*<p[^>]*>حجم کار<\/p>/)
})

check('stage rename: «نهایی‌سازی سناریو» everywhere, same id, new buttons; the client copy button stays', () => {
  assert.equal(labels.REELS_STAGE_LABELS.script_approval, 'نهایی‌سازی سناریو')
  // Batch 4: a stage-1 idea also has `حذف` (its creator or the team lead).
  assert.deepEqual(wf.getQuickActions(reels({ stage: 'idea' })).map((action: any) => action.label), ['ارسال به نهایی‌سازی سناریو', 'حذف'])
  assert.deepEqual(wf.getQuickActions(reels({ stage: 'script_approval' })).map((action: any) => [action.label, action.target]), [['نهایی شد ← آماده آفیش', 'ready_to_shoot']])
  assert.deepEqual(files.filter((file) => file.text.includes('سناریو و تایید کارفرما')).map((file) => file.path), [])
  assert.ok(files.some((file) => file.text.includes('کپی سناریو برای کارفرما')))
})

check('board: step numbers on the main line, a return mark for «نیاز به اصلاح» and no arrow out of it', () => {
  const steps = wf.REELS_STAGES.map((stage: string) => theme.getStageStep('reels', stage))
  assert.deepEqual(steps, [1, 2, 3, 4, 5, null, 6, 7])
  // Batch 4: the light track has four stages (`آماده انتشار` joined it).
  assert.deepEqual(wf.TEXT_STAGES.map((stage: string) => theme.getStageStep('text', stage)), [1, 2, 3, 4])
  assert.equal(theme.getStageConnector('team_review', 'needs_revision'), 'return')
  assert.equal(theme.getStageConnector('needs_revision', 'ready_to_upload'), 'none')
  assert.equal(theme.getStageConnector('idea', 'script_approval'), 'forward')
  const icons = new Set(wf.REELS_STAGES.map((stage: string) => theme.getStageTheme('reels', stage).icon))
  assert.equal(icons.size, wf.REELS_STAGES.length)
  assert.match(theme.getStageTheme('reels', 'needs_revision').body, /rose/)
})

check('emblem: بیک‌محمدلو is a sphere (circle, equator, meridian); cube and prism unchanged; all tones sky', () => {
  const avatar = files.find((file) => file.path.endsWith('components/UserAvatar.tsx'))!.text
  const beik = avatar.slice(avatar.indexOf('beik: ('), avatar.indexOf('davari: ('))
  assert.match(beik, /<circle cx="12" cy="12" r="8\.75" \/>/)
  assert.match(beik, /<ellipse cx="12" cy="12" rx="8\.75" ry="3\.25" \/>/)
  assert.match(beik, /<ellipse cx="12" cy="12" rx="3\.75" ry="8\.75" \/>/)
  assert.equal(/diamond|M7 4\.5h10/.test(avatar), false)
  assert.match(avatar, /Isometric cube|cube/i)
  assert.match(avatar, /prism/i)
  const tones = avatar.slice(avatar.indexOf('TONES'), avatar.indexOf('EMBLEMS'))
  assert.ok((tones.match(/beik: '[^']*sky/g) ?? []).length >= 3)
})

check('analytics: English metric names live in one constant and nowhere else; Persian report untouched', () => {
  assert.deepEqual(Object.values(ANALYTICS_METRIC_LABELS), [
    'Total Views', 'Total Reach', 'Total Engagement', 'Net Growth', 'Views', 'Reach', 'Engagement', 'Followers',
    'Members', 'DMs & Orders', 'Top Content', 'Key Insight',
  ])
  const holders = files.filter((file) => /'(Total Views|Net Growth|DMs & Orders|Key Insight)'/.test(file.text))
  assert.deepEqual(holders.map((file) => file.path.split('/src/')[1]), ['constants/analyticsLabels.ts'])
  const tab = files.find((file) => file.path.endsWith('components/MonthlyAnalyticsTab.tsx'))!.text
  assert.match(tab, /<bdi dir="ltr">/)
})

console.log(results.join('\n'))
console.log(`\n${results.length} checks passed (TZ=${process.env.TZ ?? 'system'})`)
