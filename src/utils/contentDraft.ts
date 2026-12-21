import type {
  ContentItem,
  ContentPlatform,
  ContentStage,
  ContentTrack,
  CoverStatus,
  EditorId,
  EntityPatch,
  ISODate,
  NewEntity,
  UserId,
} from '../types'
import {
  checkLinkInput,
  FINAL_LINK_LABEL,
  getContentPlatforms,
  isForwardMove,
  isReelsStage,
  isStoryPlatform,
  isTextStage,
  missingPublishLinksMessage,
  PLATFORM_ORDER,
  prunePublishLinks,
  publishLinkLabel,
  RAW_LINK_LABEL,
  REFERENCE_LINK_LABEL,
  requiresFinalLink,
  requiresRawLink,
  safeHref,
  syncOwnershipPatch,
  validateScheduleOrder,
  type ScheduleErrors,
} from './contentWorkflow'

/** Editable shape shared by the quick-add form and the content drawer, for both tracks. */
export interface ContentDraft {
  track: ContentTrack
  title: string
  platforms: ContentPlatform[]
  assigneeId: UserId
  editorId: EditorId | null
  stage: ContentStage
  stageDeadline: ISODate | null
  publishDate: ISODate | null
  coverStatus: CoverStatus
  /** Reels script, or the body of a text post. */
  script: string
  caption: string
  rawFileUrl: string
  finalFileUrl: string
  prePrintNote: string
  revisionNotes: string
  note: string
  /** Empty: no sample link. */
  referenceLink: string
  /** Per platform; only the ticked platforms' links are saved. */
  publishLinks: Partial<Record<ContentPlatform, string>>
  // Batch 4: the production plan (set by the gates, changed mid-flight by the project manager).
  shootAssigneeId: UserId | null
  shootDate: ISODate | null
  editDeadline: ISODate | null
  /** `محتوای ذخیره`: planned without a target day. */
  isReserveContent: boolean
  /** `تحویل دستی`: the raw link may stay empty. */
  rawFileHandedOffManually: boolean
  /** `تاریخ نهایی بارگذاری` of a published card. */
  publishedAt: ISODate | null
}

export const DEFAULT_PLATFORMS: Record<ContentTrack, readonly ContentPlatform[]> = {
  reels: ['instagram'],
  text: ['bale', 'telegram'],
}

/** Relative effort for workload balance: a full Reels is heavy, a text post is light. */
const DEFAULT_WEIGHT = { reels: 3, text: 1 } as const

export function createEmptyDraft(track: ContentTrack, assigneeId: UserId): ContentDraft {
  return {
    track,
    title: '',
    platforms: [...DEFAULT_PLATFORMS[track]],
    assigneeId,
    editorId: null,
    stage: 'idea',
    stageDeadline: null,
    publishDate: null,
    coverStatus: 'not_needed',
    script: '',
    caption: '',
    rawFileUrl: '',
    finalFileUrl: '',
    prePrintNote: '',
    revisionNotes: '',
    note: '',
    referenceLink: '',
    publishLinks: {},
    shootAssigneeId: null,
    shootDate: null,
    editDeadline: null,
    isReserveContent: false,
    rawFileHandedOffManually: false,
    publishedAt: null,
  }
}

export function draftFromItem(item: ContentItem): ContentDraft {
  const shared = {
    title: item.title,
    platforms: [...item.platforms],
    assigneeId: item.assigneeId,
    stage: item.stage,
    stageDeadline: item.stageDeadline,
    publishDate: item.publishDate,
    coverStatus: item.coverStatus,
    note: item.note,
    referenceLink: item.referenceLink ?? '',
    publishLinks: { ...item.publishLinks },
    isReserveContent: item.isReserveContent === true,
    publishedAt: item.publishedAt ?? null,
  }
  if (item.track === 'reels') {
    return {
      ...shared,
      track: 'reels',
      editorId: item.editorId,
      script: item.script,
      caption: item.caption,
      rawFileUrl: item.rawFileUrl,
      finalFileUrl: item.finalFileUrl,
      prePrintNote: item.prePrintNote,
      revisionNotes: item.revisionNotes,
      shootAssigneeId: item.shootAssigneeId ?? null,
      shootDate: item.shootDate ?? null,
      editDeadline: item.editDeadline ?? null,
      rawFileHandedOffManually: item.rawFileHandedOffManually === true,
    }
  }
  return {
    ...shared,
    track: 'text',
    editorId: null,
    script: item.body,
    caption: '',
    rawFileUrl: '',
    finalFileUrl: '',
    prePrintNote: '',
    revisionNotes: '',
    shootAssigneeId: null,
    shootDate: null,
    editDeadline: null,
    rawFileHandedOffManually: false,
  }
}

function sharedFields(draft: ContentDraft) {
  // Each platform once, in the one order every view uses.
  const platforms = PLATFORM_ORDER.filter((platform) => draft.platforms.includes(platform))
  return {
    title: draft.title.trim(),
    platforms,
    assigneeId: draft.assigneeId,
    stageDeadline: draft.stageDeadline,
    publishDate: draft.publishDate,
    coverStatus: draft.coverStatus,
    note: draft.note.trim(),
    // Cleared links are saved as absent, never as an empty string.
    referenceLink: draft.referenceLink.trim() || undefined,
    publishLinks: prunePublishLinks(draft.publishLinks, platforms),
  }
}

function reelsFields(draft: ContentDraft) {
  return {
    editorId: draft.editorId,
    script: draft.script.trim(),
    caption: draft.caption.trim(),
    rawFileUrl: draft.rawFileUrl,
    finalFileUrl: draft.finalFileUrl,
    prePrintNote: draft.prePrintNote.trim(),
    revisionNotes: draft.revisionNotes.trim(),
  }
}

/**
 * A new card always starts at the first stage of its track (`ایده و ترند` / `ایده و متن`), whatever the draft
 * says: no form can create a card past the stage gates.
 */
export function draftToNewContent(draft: ContentDraft, revisionCount = 0): NewEntity<'content'> {
  const stage = 'idea'
  if (draft.track === 'reels') {
    return {
      ...sharedFields(draft),
      ...reelsFields(draft),
      track: 'reels',
      stage,
      revisionCount,
      weight: DEFAULT_WEIGHT.reels,
      shootingDayId: null,
      shotRecorded: false,
    }
  }
  return {
    ...sharedFields(draft),
    track: 'text',
    stage,
    body: draft.script.trim(),
    revisionCount,
    weight: DEFAULT_WEIGHT.text,
  }
}

/**
 * Fields the drawer edits. Workflow-only fields such as `shotRecorded` are left untouched. `publishedAt` is
 * the day the card entered `منتشر شده` (`undefined` once it is no longer published).
 */
export function draftToPatch(
  draft: ContentDraft,
  revisionCount: number,
  publishedAt: ISODate | undefined,
): EntityPatch<'content'> {
  const { stage } = draft
  if (draft.track === 'reels') {
    if (!isReelsStage(stage)) throw new Error(`Not a reels stage: ${stage}`)
    return { ...sharedFields(draft), ...reelsFields(draft), stage, revisionCount, publishedAt }
  }
  if (!isTextStage(stage)) throw new Error(`Not a text stage: ${stage}`)
  return { ...sharedFields(draft), stage, body: draft.script.trim(), revisionCount, publishedAt }
}

/**
 * Stages whose deadline nobody plans ahead (`getStageOwnership` gives none): the drawer lets the card's owner
 * set one by hand. Every other stage's deadline comes from the plan (shoot day, edit deadline, target day).
 */
export const FREE_DEADLINE_STAGES: ReadonlySet<ContentStage> = new Set<ContentStage>([
  'idea',
  'script_approval',
  'team_review',
  'needs_revision',
])

/** The plan section of the drawer is on screen: Reels from `آماده آفیش` on (or already planned), the light track in `آماده انتشار`. */
export function showsPlanSection(item: ContentItem): boolean {
  if (item.stage === 'published') return false
  if (item.track === 'text') return item.stage === 'ready_to_upload'
  return (
    STAGE_RANKS_FOR_PLAN.has(item.stage) ||
    Boolean(item.shootAssigneeId || item.shootDate || item.editDeadline || item.isReserveContent)
  )
}

const STAGE_RANKS_FOR_PLAN: ReadonlySet<ContentStage> = new Set<ContentStage>([
  'ready_to_shoot',
  'editing',
  'team_review',
  'needs_revision',
  'ready_to_upload',
])

/**
 * The drawer's save, without a stage change (a stage change goes through the gate, which saves this same
 * patch with the move): everything the drawer edits, the plan only when `canPlan` (the project manager), the
 * free deadline only where the stage has no planned one, `تاریخ نهایی بارگذاری` on a published card. The
 * relay then re-syncs the current stage's owner and deadline when the plan changed (`syncOwnershipPatch`).
 * The stage, the owner and the revision count are never taken from the form.
 *
 * `saved`: the draft as the drawer opened it. Given, the patch keeps only the fields the member changed since:
 * a field changed meanwhile elsewhere (another tab, a toast's undo) and left alone here keeps its newer stored
 * value instead of being written back from the stale draft.
 */
export function draftToEditPatch(
  item: ContentItem,
  draft: ContentDraft,
  links: Pick<DraftLinkCheck, 'referenceLink' | 'rawFileUrl' | 'finalFileUrl' | 'publishLinks'>,
  canPlan: boolean,
  saved?: ContentDraft,
): EntityPatch<'content'> {
  const patch = editFields(item, draft, links, canPlan)
  if (saved) {
    // The same fields built from the opening draft: whatever reads the same was not touched here.
    const base = editFields(item, saved, validateDraftLinks(item, { ...saved, stage: item.stage }), canPlan)
    for (const key of Object.keys(patch)) {
      if (JSON.stringify(patch[key]) === JSON.stringify(base[key])) delete patch[key]
    }
  }
  return syncOwnershipPatch(item, patch as EntityPatch<'content'>)
}

/** Every field the drawer writes, from one draft (before the relay's owner and deadline sync). */
function editFields(
  item: ContentItem,
  draft: ContentDraft,
  links: Pick<DraftLinkCheck, 'referenceLink' | 'rawFileUrl' | 'finalFileUrl' | 'publishLinks'>,
  canPlan: boolean,
): Record<string, unknown> {
  const platforms = PLATFORM_ORDER.filter((platform) => draft.platforms.includes(platform))
  const patch: Record<string, unknown> = {
    title: draft.title.trim(),
    platforms,
    coverStatus: draft.coverStatus,
    note: draft.note.trim(),
    referenceLink: links.referenceLink || undefined,
    publishLinks: prunePublishLinks(links.publishLinks, platforms),
  }
  if (FREE_DEADLINE_STAGES.has(item.stage)) patch.stageDeadline = draft.stageDeadline
  if (canPlan && showsPlanSection(item)) {
    patch.isReserveContent = draft.isReserveContent || undefined
    patch.publishDate = draft.isReserveContent ? null : draft.publishDate
    if (item.track === 'reels') {
      patch.shootAssigneeId = draft.shootAssigneeId ?? undefined
      patch.editorId = draft.editorId
      patch.shootDate = draft.shootDate ?? undefined
      patch.editDeadline = draft.editDeadline ?? undefined
    }
  }
  if (item.stage === 'published' && draft.publishedAt) {
    patch.publishedAt = draft.publishedAt
    patch.publishDate = draft.publishedAt
  }
  if (item.track === 'reels') {
    patch.script = draft.script.trim()
    patch.caption = draft.caption.trim()
    patch.prePrintNote = draft.prePrintNote.trim()
    patch.revisionNotes = draft.revisionNotes.trim()
    patch.rawFileUrl = links.rawFileUrl
    patch.finalFileUrl = links.finalFileUrl
    patch.rawFileHandedOffManually = draft.rawFileHandedOffManually || undefined
  } else {
    patch.body = draft.script.trim()
  }
  return patch
}

/** The plan's dates in order (`shootDate ≤ editDeadline ≤ target`), checked when the project manager edits them. */
export function validateDraftPlan(draft: ContentDraft): ScheduleErrors {
  return validateScheduleOrder({
    shootDate: draft.track === 'reels' ? draft.shootDate : null,
    editDeadline: draft.track === 'reels' ? draft.editDeadline : null,
    publishDate: draft.publishDate,
    isReserve: draft.isReserveContent,
  })
}

// ---------------------------------------------------------------------------
// Links in the drawer: what shows, what is required, and the checked values
// ---------------------------------------------------------------------------

export type DraftLinkKey = 'referenceLink' | 'rawFileUrl' | 'finalFileUrl' | ContentPlatform

export interface DraftLinkRules {
  showRaw: boolean
  rawRequired: boolean
  /** `تحویل دستی` is on screen: Reels from `در حال تدوین` on. */
  showManualHandoff: boolean
  showFinal: boolean
  finalRequired: boolean
  /** The publish link inputs on screen (only while the draft is published), each with whether it is required. */
  publish: { platform: ContentPlatform; isRequired: boolean }[]
}

/**
 * Progressive links of the drawer. The raw link shows from `در حال تدوین` on, the final link from
 * `تایید بیک‌محمدلو` on (Reels only), either one earlier when the card already has it; publish links show per
 * ticked platform while the card is published.
 *
 * Required: what the draft's stage needs when the card moves forward into it, and anything that stage needs
 * that the card already holds as a valid link (it cannot be cleared). A newly ticked platform on a published
 * card needs its link too. A story link is never required. An older card that never had a link may still
 * be saved at its stage without one: only a forward move asks.
 */
export function getDraftLinkRules(item: ContentItem | null, draft: ContentDraft): DraftLinkRules {
  const isAdvancing = item !== null && isForwardMove(item.stage, draft.stage)
  const stored = item?.track === 'reels' ? item : null
  const holds = (value: string | null | undefined) => Boolean(safeHref(value))
  const rawByStage = requiresRawLink(draft.track, draft.stage)
  const finalByStage = requiresFinalLink(draft.track, draft.stage)
  const isReels = draft.track === 'reels'
  const platforms = PLATFORM_ORDER.filter((platform) => draft.platforms.includes(platform))
  const wasPublished = item !== null && item.stage === 'published'
  const storedPlatforms = item ? getContentPlatforms(item) : []

  return {
    showRaw: isReels && (rawByStage || Boolean(stored?.rawFileUrl?.trim())),
    // Footage handed over by hand needs no link (a link typed anyway is still checked).
    rawRequired: rawByStage && !draft.rawFileHandedOffManually && (isAdvancing || holds(stored?.rawFileUrl)),
    showManualHandoff: isReels && rawByStage,
    showFinal: isReels && (finalByStage || Boolean(stored?.finalFileUrl?.trim())),
    finalRequired: finalByStage && (isAdvancing || holds(stored?.finalFileUrl)),
    publish:
      draft.stage !== 'published'
        ? []
        : platforms.map((platform) => ({
            platform,
            isRequired:
              !isStoryPlatform(draft, platform) &&
              (!wasPublished || !storedPlatforms.includes(platform) || holds(item?.publishLinks?.[platform])),
          })),
  }
}

export interface DraftLinkCheck {
  /** Per input, plus `publishLinks`: one sentence naming every platform whose required link is missing. */
  errors: Partial<Record<DraftLinkKey | 'publishLinks', string>>
  referenceLink: string | undefined
  rawFileUrl: string
  finalFileUrl: string
  publishLinks: Partial<Record<ContentPlatform, string>>
}

/** Checks every link the drawer shows and returns the normalised values to save. */
export function validateDraftLinks(item: ContentItem | null, draft: ContentDraft): DraftLinkCheck {
  const rules = getDraftLinkRules(item, draft)
  const errors: DraftLinkCheck['errors'] = {}
  const take = (key: DraftLinkKey, raw: string, isRequired: boolean, label: string): string | undefined => {
    const check = checkLinkInput(raw, isRequired, label)
    if (check.ok) return check.url
    errors[key] = check.error
    return undefined
  }

  const referenceLink = take('referenceLink', draft.referenceLink, false, REFERENCE_LINK_LABEL)
  const isReels = draft.track === 'reels'
  const rawFileUrl = isReels ? (take('rawFileUrl', draft.rawFileUrl, rules.rawRequired, RAW_LINK_LABEL) ?? '') : ''
  const finalFileUrl = isReels
    ? (take('finalFileUrl', draft.finalFileUrl, rules.finalRequired, FINAL_LINK_LABEL) ?? '')
    : ''

  // Off screen (the card is not published), the publish links stay as stored; on screen, each one is checked.
  let publishLinks: Partial<Record<ContentPlatform, string>> = { ...item?.publishLinks }
  if (rules.publish.length > 0) {
    publishLinks = {}
    const missing: ContentPlatform[] = []
    for (const { platform, isRequired } of rules.publish) {
      const raw = draft.publishLinks[platform] ?? ''
      const url = take(platform, raw, isRequired, publishLinkLabel(platform))
      if (url) publishLinks[platform] = url
      if (isRequired && !raw.trim()) missing.push(platform)
    }
    if (missing.length > 0) errors.publishLinks = missingPublishLinksMessage(missing)
  }

  return { errors, referenceLink, rawFileUrl, finalFileUrl, publishLinks }
}

// ---------------------------------------------------------------------------
// Two-tab concurrent sync (Batch 5B, Open Item 2) — pure, zero effects
// ---------------------------------------------------------------------------

const DRAFT_SCALAR_KEYS = [
  'title',
  'platforms',
  'assigneeId',
  'editorId',
  'stage',
  'stageDeadline',
  'publishDate',
  'coverStatus',
  'script',
  'caption',
  'rawFileUrl',
  'finalFileUrl',
  'prePrintNote',
  'revisionNotes',
  'note',
  'referenceLink',
  'shootAssigneeId',
  'shootDate',
  'editDeadline',
  'isReserveContent',
  'rawFileHandedOffManually',
  'publishedAt',
] as const satisfies readonly (keyof ContentDraft)[]

type DraftScalarKey = (typeof DRAFT_SCALAR_KEYS)[number]
export type DraftSyncKey = DraftScalarKey | `publishLinks.${ContentPlatform}`

function sameDraftValue(key: DraftScalarKey, a: ContentDraft, b: ContentDraft): boolean {
  if (key === 'platforms') {
    const norm = (list: readonly ContentPlatform[]) => PLATFORM_ORDER.filter((p) => list.includes(p))
    return JSON.stringify(norm(a.platforms)) === JSON.stringify(norm(b.platforms))
  }
  return JSON.stringify(a[key]) === JSON.stringify(b[key])
}

function samePublishLink(platform: ContentPlatform, a: ContentDraft, b: ContentDraft): boolean {
  return (a.publishLinks[platform] ?? '') === (b.publishLinks[platform] ?? '')
}

/** Keys where `draftA` and `draftB` differ (tracking `publishLinks` per platform). */
export function diffContentDraftKeys(draftA: ContentDraft, draftB: ContentDraft): DraftSyncKey[] {
  const keys: DraftSyncKey[] = []
  for (const key of DRAFT_SCALAR_KEYS) {
    if (!sameDraftValue(key, draftA, draftB)) keys.push(key)
  }
  for (const platform of PLATFORM_ORDER) {
    if (!samePublishLink(platform, draftA, draftB)) keys.push(`publishLinks.${platform}`)
  }
  return keys
}

export interface ContentDraftSyncState {
  effectiveDraft: ContentDraft
  dirtyKeys: DraftSyncKey[]
  externalKeys: DraftSyncKey[]
  conflictedKeys: DraftSyncKey[]
  hasExternalChanges: boolean
  hasConflicts: boolean
}

/**
 * Pure merge of the live stored record with the user's open drawer draft:
 * - Untouched fields follow the live stored record (so links, stage, `rawFileHandedOffManually`,
 *   `isReserveContent` or dates updated in Tab B appear live and never cause false validation blocks).
 * - Dirty (user-edited) fields keep the user's local value (never clobbering active typing mid-keystroke).
 *
 * Pass `touchedKeys` from the drawer so that clearing a field back to its opening snapshot AFTER Tab B
 * filled it still counts as an explicit local edit.
 */
export function mergeContentDraftWithLive(
  liveItem: ContentItem,
  openingDraft: ContentDraft,
  localDraft: ContentDraft,
  touchedKeys?: ReadonlySet<string>,
): ContentDraftSyncState {
  const liveDraft = draftFromItem(liveItem)
  const diffDirty = diffContentDraftKeys(localDraft, openingDraft)
  const dirtySet = new Set<DraftSyncKey>(diffDirty)
  if (touchedKeys) {
    for (const key of touchedKeys) dirtySet.add(key as DraftSyncKey)
  }
  const dirtyKeys = [...dirtySet]
  const externalKeys = diffContentDraftKeys(liveDraft, openingDraft)
  const externalSet = new Set<DraftSyncKey>(externalKeys)
  const conflictedKeys = dirtyKeys.filter((key) => externalSet.has(key))

  const effectiveDraft: ContentDraft = {
    ...liveDraft,
    publishLinks: { ...liveDraft.publishLinks },
  }
  const target = effectiveDraft as unknown as Record<string, unknown>
  const local = localDraft as unknown as Record<string, unknown>
  for (const key of dirtyKeys) {
    if (key.startsWith('publishLinks.')) {
      const platform = key.slice('publishLinks.'.length) as ContentPlatform
      const value = localDraft.publishLinks[platform]
      if (value === undefined) delete effectiveDraft.publishLinks[platform]
      else effectiveDraft.publishLinks[platform] = value
    } else if (DRAFT_SCALAR_KEYS.includes(key as DraftScalarKey)) {
      target[key] = local[key]
    }
  }

  return {
    effectiveDraft,
    dirtyKeys,
    externalKeys,
    conflictedKeys,
    hasExternalChanges: externalKeys.length > 0,
    hasConflicts: conflictedKeys.length > 0,
  }
}

/**
 * Keeps ONLY keys the user actually edited in `localDraft` (or `touchedKeys`), preserving untouched
 * fields updated in another tab (`publishLinks` merged per platform against `liveItem.publishLinks`).
 */
export function filterContentPatchToDirtyKeys(
  liveItem: ContentItem,
  openingDraft: ContentDraft,
  localDraft: ContentDraft,
  rawPatch: EntityPatch<'content'>,
  touchedKeys?: ReadonlySet<string>,
): EntityPatch<'content'> {
  const diffDirty = diffContentDraftKeys(localDraft, openingDraft)
  const dirtySet = new Set<string>(diffDirty)
  if (touchedKeys) for (const key of touchedKeys) dirtySet.add(key)

  const patch = rawPatch as Record<string, unknown>
  const filtered: Record<string, unknown> = {}

  const dirtyLinkPlatforms = PLATFORM_ORDER.filter((p) => dirtySet.has(`publishLinks.${p}`))
  const platformsDirty = dirtySet.has('platforms')

  for (const key of Object.keys(patch)) {
    if (key === 'body' && dirtySet.has('script')) {
      filtered.body = patch.body
      continue
    }
    if (key === 'publishLinks') {
      if (dirtyLinkPlatforms.length > 0 || platformsDirty) {
        const nextPlatforms = platformsDirty
          ? PLATFORM_ORDER.filter((p) => localDraft.platforms.includes(p))
          : getContentPlatforms(liveItem)
        const rawLinks = (patch.publishLinks ?? {}) as Partial<Record<ContentPlatform, string>>
        const merged: Partial<Record<ContentPlatform, string>> = { ...liveItem.publishLinks }
        for (const platform of dirtyLinkPlatforms) {
          const val = rawLinks[platform]
          if (val) merged[platform] = val
          else delete merged[platform]
        }
        filtered.publishLinks = prunePublishLinks(merged, nextPlatforms)
      }
      continue
    }
    // `publishDate` may be derived from `isReserveContent` or `publishedAt`
    if (key === 'publishDate' && (dirtySet.has('publishDate') || dirtySet.has('isReserveContent') || dirtySet.has('publishedAt'))) {
      filtered.publishDate = patch.publishDate
      continue
    }
    if (dirtySet.has(key)) filtered[key] = patch[key]
  }

  if (Object.keys(filtered).length === 0) return {}
  return syncOwnershipPatch(liveItem, filtered as EntityPatch<'content'>)
}