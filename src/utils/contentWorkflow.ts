import type { PillTone } from '../components/StatusPill'
import { PLATFORM_LABELS, REELS_STAGE_LABELS, TEXT_STAGE_LABELS } from '../constants/labels'
import { EDITOR_IDS, SCRIPT_AND_REVIEW_OWNER, TEAM_IDS, UPLOAD_OWNER } from '../constants/team'
import type {
  ContentItem,
  ContentPlatform,
  ContentStage,
  ContentTrack,
  EditorId,
  EntityPatch,
  ISODate,
  JalaliMonthKey,
  ReelsStage,
  ShootingDay,
  TextStage,
  UserId,
} from '../types'
import { isActive } from './entities'
import {
  isInJalaliMonth,
  isISODate,
  isOverdue,
  jalaliMonthKeyOf,
  parseISO,
  todayISO,
  toISODate,
  toJalaliMonthKey,
  type JalaliMonth,
} from './jalali'
import { containsPasswordLikeText, PASSWORD_GUARD_ERROR } from './passwordGuard'
import { normalizeAndValidateUrl, safeHref } from './url'

export { normalizeAndValidateUrl, safeHref }

/**
 * The content production state machine (SPEC.md, section 3.3).
 * `needs_revision` is a side branch: a card only enters it when the team lead sends it back, and it can only
 * leave it by going back to `team_review`. It is never the next step after `team_review`.
 */

export const REELS_STAGES: readonly ReelsStage[] = [
  'idea',
  'script_approval',
  'ready_to_shoot',
  'editing',
  'team_review',
  'needs_revision',
  'ready_to_upload',
  'published',
]

/** The light track: `۱. ایده و متن`, `۲. تایید بیک‌محمدلو`, `۳. آماده انتشار`, `۴. منتشر شده` (no revision branch). */
export const TEXT_STAGES: readonly TextStage[] = ['idea', 'team_review', 'ready_to_upload', 'published']

export function getTrackStages(track: ContentTrack): readonly ContentStage[] {
  return track === 'reels' ? REELS_STAGES : TEXT_STAGES
}

export function isReelsStage(stage: string): stage is ReelsStage {
  return REELS_STAGES.some((candidate) => candidate === stage)
}

export function isTextStage(stage: string): stage is TextStage {
  return TEXT_STAGES.some((candidate) => candidate === stage)
}

export function getStageLabel(track: ContentTrack, stage: ContentStage): string {
  if (track === 'text' && isTextStage(stage)) return TEXT_STAGE_LABELS[stage]
  return isReelsStage(stage) ? REELS_STAGE_LABELS[stage] : stage
}

const STAGE_TONES: Record<ContentStage, PillTone> = {
  idea: 'slate',
  script_approval: 'sky',
  ready_to_shoot: 'indigo',
  editing: 'indigo',
  team_review: 'amber',
  needs_revision: 'rose',
  ready_to_upload: 'emerald',
  published: 'emerald',
}

export function getStageTone(stage: ContentStage): PillTone {
  return STAGE_TONES[stage]
}

/**
 * Who takes over a card when it enters `stage` on its own, or `null` when the card itself decides (its creator,
 * filmer, editor or plan: `getStageOwnership`). Kept for the simple callers; the relay uses `getStageOwnership`.
 */
export function getHandoffAssignee(
  track: ContentTrack,
  stage: ContentStage,
  editorId: EditorId | null,
): UserId | null {
  if (stage === 'team_review' || stage === 'script_approval') return SCRIPT_AND_REVIEW_OWNER
  if (stage === 'ready_to_upload') return UPLOAD_OWNER
  if (track === 'reels' && (stage === 'editing' || stage === 'needs_revision')) return editorId
  return null
}

// ---------------------------------------------------------------------------
// The relay (Batch 4): who owns a card in each stage and what each move asks for
// ---------------------------------------------------------------------------

/**
 * A parked `محتوای ذخیره`: approved, in `آماده انتشار`, with no target day. It waits in `ذخیره‌ها` (the project
 * manager's), off the active column, the urgent feed, the calendar and the reels quota, until it is released
 * with `ارسال به صف انتشار`. Never published straight from the bank.
 */
export function isParkedReserve(item: Pick<ContentItem, 'stage' | 'isReserveContent'>): boolean {
  return item.stage === 'ready_to_upload' && item.isReserveContent === true
}

/** Who created the card: a stage-1 idea is theirs. Older records without a usable creator keep their assignee. */
export function getContentCreator(item: Pick<ContentItem, 'createdBy' | 'assigneeId'>): UserId {
  return TEAM_IDS.includes(item.createdBy) ? item.createdBy : item.assigneeId
}

export interface StageOwnership {
  assigneeId: UserId
  /** The owner's deadline in that stage; `null` when the stage has none (never overdue). */
  stageDeadline: ISODate | null
}

/**
 * The relay table: who owns a card in `stage`, and their deadline, read from the card's own plan.
 *
 * | Stage | Owner | Deadline |
 * | --- | --- | --- |
 * | ۱. ایده | the creator | none |
 * | ۲. نهایی‌سازی سناریو / تایید بیک‌محمدلو | بیک‌محمدلو | none |
 * | ۳. آماده آفیش | the filmer (`shootAssigneeId`) | the shoot day |
 * | ۴. در حال تدوین / نیاز به اصلاح | the editor | the edit deadline / the revision deadline |
 * | آماده انتشار | جهانگیری with the target day; a reserve: بیک‌محمدلو, none | the target day |
 * | منتشر شده | unchanged | none |
 *
 * A card missing a role (older data) keeps its current owner rather than guessing.
 */
export function getStageOwnership(item: ContentItem, stage: ContentStage): StageOwnership {
  const keep = { assigneeId: item.assigneeId, stageDeadline: null }
  switch (stage) {
    case 'idea':
      return { assigneeId: getContentCreator(item), stageDeadline: null }
    case 'script_approval':
    case 'team_review':
      return { assigneeId: SCRIPT_AND_REVIEW_OWNER, stageDeadline: null }
    case 'ready_to_upload':
      return item.isReserveContent
        ? { assigneeId: SCRIPT_AND_REVIEW_OWNER, stageDeadline: null }
        : { assigneeId: UPLOAD_OWNER, stageDeadline: item.publishDate ?? null }
    case 'published':
      return keep
  }
  if (item.track !== 'reels') return keep
  switch (stage) {
    case 'ready_to_shoot':
      return { assigneeId: item.shootAssigneeId ?? item.assigneeId, stageDeadline: item.shootDate ?? null }
    case 'editing':
      return { assigneeId: item.editorId ?? item.assigneeId, stageDeadline: item.editDeadline ?? null }
    case 'needs_revision':
      return { assigneeId: item.editorId ?? item.assigneeId, stageDeadline: null }
  }
  return keep
}

const NEXT_REELS_STAGE: Partial<Record<ReelsStage, ReelsStage>> = {
  idea: 'script_approval',
  script_approval: 'ready_to_shoot',
  ready_to_shoot: 'editing',
  editing: 'team_review',
  team_review: 'ready_to_upload',
  needs_revision: 'team_review',
  ready_to_upload: 'published',
}

const NEXT_TEXT_STAGE: Partial<Record<TextStage, TextStage>> = {
  idea: 'team_review',
  team_review: 'ready_to_upload',
  ready_to_upload: 'published',
}

/** The next stage on the main line, or `null` once published (and for a parked reserve: it must be released). */
export function getNextStage(item: ContentItem): ContentStage | null {
  if (isParkedReserve(item)) return null
  return (item.track === 'reels' ? NEXT_REELS_STAGE[item.stage] : NEXT_TEXT_STAGE[item.stage]) ?? null
}

/**
 * The stages the drawer's stage list offers: the current one, the next step, every earlier main-line stage
 * (going back hands the card to that stage's owner) and, from review, the revision branch. A move never skips
 * a stage forward, so every forward move meets exactly its own gate.
 */
export function getAllowedStageTargets(item: ContentItem): ContentStage[] {
  const next = getNextStage(item)
  return getTrackStages(item.track).filter((stage) => {
    if (stage === item.stage || stage === next) return true
    if (stage === 'needs_revision') return item.stage === 'team_review'
    return STAGE_RANKS[stage] < STAGE_RANKS[item.stage]
  })
}

export type QuickAction =
  | { kind: 'move'; label: string; target: ContentStage }
  /** Stage 1 only: to the trash, for the creator or the project manager. */
  | { kind: 'delete'; label: string }
  /** A parked reserve: `ارسال به صف انتشار`, the project manager's. */
  | { kind: 'release'; label: string }

export const RELEASE_RESERVE_LABEL = 'ارسال به صف انتشار'
export const DELETE_IDEA_LABEL = 'حذف'

/** The buttons a card shows for its current stage. Who may press each one is checked by the caller. */
export function getQuickActions(item: ContentItem): QuickAction[] {
  if (isParkedReserve(item)) return [{ kind: 'release', label: RELEASE_RESERVE_LABEL }]
  if (item.track === 'text') {
    switch (item.stage) {
      case 'idea':
        return [
          { kind: 'move', label: 'ارسال به تایید بیک‌محمدلو', target: 'team_review' },
          { kind: 'delete', label: DELETE_IDEA_LABEL },
        ]
      case 'team_review':
        return [
          { kind: 'move', label: 'تایید ← آماده انتشار', target: 'ready_to_upload' },
          { kind: 'move', label: 'بازگشت به ایده و متن', target: 'idea' },
        ]
      case 'ready_to_upload':
        return [{ kind: 'move', label: 'ثبت انتشار', target: 'published' }]
      case 'published':
        return []
    }
  }

  switch (item.stage) {
    case 'idea':
      return [
        { kind: 'move', label: 'ارسال به نهایی‌سازی سناریو', target: 'script_approval' },
        { kind: 'delete', label: DELETE_IDEA_LABEL },
      ]
    case 'script_approval':
      return [{ kind: 'move', label: 'نهایی شد ← آماده آفیش', target: 'ready_to_shoot' }]
    case 'ready_to_shoot':
      return [{ kind: 'move', label: 'انتقال به تدوین', target: 'editing' }]
    case 'editing':
      return [{ kind: 'move', label: 'ارسال به تایید بیک‌محمدلو', target: 'team_review' }]
    case 'team_review':
      return [
        { kind: 'move', label: 'تایید ← آماده انتشار', target: 'ready_to_upload' },
        { kind: 'move', label: 'برگشت اصلاح', target: 'needs_revision' },
      ]
    case 'needs_revision':
      return [{ kind: 'move', label: 'ارسال مجدد به تایید', target: 'team_review' }]
    case 'ready_to_upload':
      return [{ kind: 'move', label: 'ثبت انتشار', target: 'published' }]
    case 'published':
      return []
  }
}

/** What the dashboard's `کارهای فوری و امروز` row offers for a card: its stage's one next step. */
export type DashboardContentAction =
  | { kind: 'move'; label: string; target: ContentStage }
  | { kind: 'review'; label: string }
  | { kind: 'release'; label: string }

export function getDashboardContentAction(item: ContentItem): DashboardContentAction | null {
  if (isParkedReserve(item)) return { kind: 'release', label: RELEASE_RESERVE_LABEL }
  switch (item.stage) {
    case 'script_approval':
      return { kind: 'move', label: 'تایید و تعیین تیم', target: 'ready_to_shoot' }
    case 'ready_to_shoot':
      return { kind: 'move', label: 'ثبت فایل خام', target: 'editing' }
    case 'editing':
    case 'needs_revision':
      return { kind: 'move', label: 'ارسال خروجی', target: 'team_review' }
    case 'team_review':
      return { kind: 'review', label: 'بررسی و تایید' }
    case 'ready_to_upload':
      return { kind: 'move', label: 'ثبت انتشار', target: 'published' }
    case 'idea': {
      const next = getQuickActions(item).find((action) => action.kind === 'move')
      return next && next.kind === 'move' ? next : null
    }
    case 'published':
      return null
  }
}

// ---------------------------------------------------------------------------
// Platforms and stories
// ---------------------------------------------------------------------------

/** The one order a card's platforms are listed, copied and exported in. */
export const PLATFORM_ORDER: readonly ContentPlatform[] = ['instagram', 'telegram', 'bale']

/** What a card with no usable platform falls back to: its track's first default. */
const FALLBACK_PLATFORM: Record<ContentTrack, ContentPlatform> = { reels: 'instagram', text: 'bale' }

export function isContentPlatform(value: unknown): value is ContentPlatform {
  return PLATFORM_ORDER.some((platform) => platform === value)
}

/**
 * A card's platforms as every view shows them: valid ones only, each once, in `PLATFORM_ORDER`. Never empty:
 * a damaged list falls back to the track's default, so a card always has somewhere to be published.
 */
export function getContentPlatforms(item: Pick<ContentItem, 'track' | 'platforms'>): ContentPlatform[] {
  const stored: readonly unknown[] = Array.isArray(item.platforms) ? item.platforms : []
  const platforms = PLATFORM_ORDER.filter((platform) => stored.includes(platform))
  return platforms.length > 0 ? platforms : [FALLBACK_PLATFORM[item.track] ?? 'instagram']
}

/**
 * On the light track, Instagram means a story (`مسیر سبک (بله، تلگرام و استوری)`): its publish link is
 * optional, because a story is gone in a day. Every other publish link is required.
 */
export function isStoryPlatform(item: Pick<ContentItem, 'track'>, platform: ContentPlatform): boolean {
  return item.track === 'text' && platform === 'instagram'
}

/** A light-track card planned for Instagram only: a story and nothing else. */
export function isStoryContent(item: Pick<ContentItem, 'track' | 'platforms'>): boolean {
  const platforms = getContentPlatforms(item)
  return item.track === 'text' && platforms.length === 1 && platforms[0] === 'instagram'
}

/** A light-track card that goes out as an Instagram story (alone or beside Bale/Telegram posts). */
export function hasStoryPlatform(item: Pick<ContentItem, 'track' | 'platforms'>): boolean {
  return getContentPlatforms(item).some((platform) => isStoryPlatform(item, platform))
}

export interface PublishLink {
  platform: ContentPlatform
  url: string
}

/** The publish links that count: the card's current platforms only, safe addresses only, in platform order. */
export function getPublishLinks(item: ContentItem): PublishLink[] {
  return getContentPlatforms(item).flatMap((platform) => {
    const url = safeHref(item.publishLinks?.[platform])
    return url ? [{ platform, url }] : []
  })
}

/** Keeps the links of `platforms` that are filled in; `undefined` when none is left, so the field is absent. */
export function prunePublishLinks(
  links: Partial<Record<ContentPlatform, string | undefined>> | undefined,
  platforms: readonly ContentPlatform[],
): Partial<Record<ContentPlatform, string>> | undefined {
  const kept: Partial<Record<ContentPlatform, string>> = {}
  for (const platform of PLATFORM_ORDER) {
    const value = links?.[platform]?.trim()
    if (platforms.includes(platform) && value) kept[platform] = value
  }
  return Object.keys(kept).length > 0 ? kept : undefined
}

// ---------------------------------------------------------------------------
// Links and stage gates
// ---------------------------------------------------------------------------

export const REFERENCE_LINK_LABEL = 'لینک نمونه / مرجع'
export const RAW_LINK_LABEL = 'لینک فایل خام'
export const FINAL_LINK_LABEL = 'لینک خروجی نهایی'

export function publishLinkLabel(platform: ContentPlatform): string {
  return `لینک انتشار ${PLATFORM_LABELS[platform]}`
}

/**
 * How far along the production line a stage is. `needs_revision` shares review's rank: it is a side branch
 * of `تایید بیک‌محمدلو`, not a step past it.
 */
const STAGE_RANKS: Record<ContentStage, number> = {
  idea: 0,
  script_approval: 1,
  ready_to_shoot: 2,
  editing: 3,
  team_review: 4,
  needs_revision: 4,
  ready_to_upload: 5,
  published: 6,
}

/**
 * A move that has to meet the next stage's requirements. Moving back never does, and neither does a card
 * sent back for revision: the links it already has stay as they are.
 */
export function isForwardMove(from: ContentStage, to: ContentStage): boolean {
  return to !== from && to !== 'needs_revision' && STAGE_RANKS[to] >= STAGE_RANKS[from]
}

/** Reels from `در حال تدوین` on work from the raw footage. */
export function requiresRawLink(track: ContentTrack, stage: ContentStage): boolean {
  return track === 'reels' && STAGE_RANKS[stage] >= STAGE_RANKS.editing
}

/** Reels from `تایید بیک‌محمدلو` on are judged on the final cut. */
export function requiresFinalLink(track: ContentTrack, stage: ContentStage): boolean {
  return track === 'reels' && STAGE_RANKS[stage] >= STAGE_RANKS.team_review
}

export type GateFieldKey = 'rawFileUrl' | 'finalFileUrl' | ContentPlatform

export interface GateField {
  key: GateFieldKey
  label: string
  /** `false` for a story link: checked only when it is filled in. */
  isRequired: boolean
  /** What the card holds now; the gate's input starts from it. */
  stored: string
}

/**
 * Every link a forward move into `target` asks for: the raw and final links a Reels needs from editing and
 * review on (a skipped earlier link is asked for too), and one publish link per platform on publishing.
 * Raw footage handed over by hand (`تحویل دستی`) makes the raw link optional.
 */
export function getStageGateFields(item: ContentItem, target: ContentStage): GateField[] {
  if (!isForwardMove(item.stage, target)) return []
  const fields: GateField[] = []
  if (item.track === 'reels') {
    if (requiresRawLink('reels', target)) {
      fields.push({
        key: 'rawFileUrl',
        label: RAW_LINK_LABEL,
        isRequired: item.rawFileHandedOffManually !== true,
        stored: item.rawFileUrl ?? '',
      })
    }
    if (requiresFinalLink('reels', target)) {
      fields.push({ key: 'finalFileUrl', label: FINAL_LINK_LABEL, isRequired: true, stored: item.finalFileUrl ?? '' })
    }
  }
  if (target === 'published') {
    for (const platform of getContentPlatforms(item)) {
      fields.push({
        key: platform,
        label: publishLinkLabel(platform),
        isRequired: !isStoryPlatform(item, platform),
        stored: item.publishLinks?.[platform] ?? '',
      })
    }
  }
  return fields
}

/** True when the move must ask first: a required link is missing or is not a safe address. */
export function needsStageGate(item: ContentItem, target: ContentStage): boolean {
  return getStageGateFields(item, target).some((field) => field.isRequired && !safeHref(field.stored))
}

export type LinkCheck = { ok: true; url: string | undefined } | { ok: false; error: string }

/** One link input: no login or password text, a safe address when filled in, and present when required. */
export function checkLinkInput(raw: string | null | undefined, isRequired: boolean, label: string): LinkCheck {
  if (containsPasswordLikeText(raw)) return { ok: false, error: PASSWORD_GUARD_ERROR }
  const check = normalizeAndValidateUrl(raw)
  if (!check.ok) return check
  if (isRequired && !check.url) return { ok: false, error: `${label} لازم است.` }
  return check
}

/** One sentence naming every platform whose publish link is still missing. */
export function missingPublishLinksMessage(platforms: readonly ContentPlatform[]): string {
  return `لینک انتشار ${platforms.map((platform) => PLATFORM_LABELS[platform]).join('، ')} را وارد کنید.`
}

export type GateLinks = Partial<Record<GateFieldKey, string | undefined>>

export interface GateCheck {
  errors: Partial<Record<GateFieldKey, string>>
  /** Normalised addresses (`undefined`: left empty), ready for `buildStageMovePatch`. */
  links: GateLinks
  /** Required publish links still empty, for the inline summary. */
  missingPlatforms: ContentPlatform[]
}

/**
 * `manualHandoff`, when given, decides the raw link instead of the stored card: ticked `تحویل دستی`, the raw
 * link is optional (still checked when filled in); unticked, a valid http(s) raw link is required.
 */
export function validateStageGate(
  fields: readonly GateField[],
  values: GateLinks,
  { manualHandoff }: { manualHandoff?: boolean } = {},
): GateCheck {
  const result: GateCheck = { errors: {}, links: {}, missingPlatforms: [] }
  for (const field of fields) {
    const raw = values[field.key] ?? ''
    const isRequired = field.key === 'rawFileUrl' && manualHandoff !== undefined ? !manualHandoff : field.isRequired
    const check = checkLinkInput(raw, isRequired, field.label)
    if (check.ok) {
      result.links[field.key] = check.url
    } else {
      result.errors[field.key] = check.error
      if (isContentPlatform(field.key) && !raw.trim()) result.missingPlatforms.push(field.key)
    }
  }
  return result
}

// ---------------------------------------------------------------------------
// Transition gates (Batch 4): one spec, one input, one patch for every move
// ---------------------------------------------------------------------------

/**
 * The publish plan a gate asks for: `choose` offers a target day or `محتوای ذخیره (بدون تاریخ انتشار)`
 * (approving into `آماده انتشار`); `date` asks for a day only (`ارسال به صف انتشار`); `none` asks nothing.
 */
export type PlanChoice = 'none' | 'choose' | 'date'

export interface TransitionGateSpec {
  target: ContentStage
  /** `نهایی‌سازی سناریو → آماده آفیش`: filmer, editor, shoot day, edit deadline and the publish plan. */
  production: boolean
  plan: PlanChoice
  /** The link inputs on screen: the target's own link(s) and any required one still missing. */
  links: GateField[]
  /** The raw link is on screen: `تحویل دستی` may replace it. */
  manualHandoff: boolean
  /** Into editing without an editor (older cards): the editor is chosen in the same gate. */
  pickEditor: boolean
  /** Publishing: `تاریخ نهایی بارگذاری`, editable, local today by default. */
  publishedAt: boolean
  /** Into `نیاز به اصلاح`: what to fix (required) and an optional `ددلاین اصلاح`. */
  revision: boolean
}

const PRIMARY_GATE_LINKS: Partial<Record<ContentStage, readonly GateFieldKey[]>> = {
  editing: ['rawFileUrl'],
  team_review: ['finalFileUrl'],
  published: PLATFORM_ORDER,
}

export function getTransitionGateSpec(item: ContentItem, target: ContentStage): TransitionGateSpec {
  const isReels = item.track === 'reels'
  const isForward = isForwardMove(item.stage, target)
  const primary = PRIMARY_GATE_LINKS[target] ?? []
  const links = getStageGateFields(item, target).filter(
    (field) => primary.includes(field.key) || (field.isRequired && !safeHref(field.stored)),
  )
  const isApproving = isForward && target === 'ready_to_upload' && item.stage !== 'ready_to_upload'
  const hasPlan = item.isReserveContent === true || Boolean(item.publishDate)
  return {
    target,
    production: isReels && target === 'ready_to_shoot' && STAGE_RANKS[item.stage] < STAGE_RANKS.ready_to_shoot,
    // The light track always chooses on approval; a Reels planned at the production gate keeps its plan.
    plan: isApproving && (item.track === 'text' || !hasPlan) ? 'choose' : 'none',
    links,
    manualHandoff: links.some((field) => field.key === 'rawFileUrl'),
    pickEditor: isReels && isForward && target === 'editing' && !item.editorId,
    publishedAt: target === 'published' && item.stage !== 'published',
    revision: target === 'needs_revision' && item.stage !== 'needs_revision',
  }
}

/** True when the move opens its gate; otherwise it is saved at once. */
export function needsTransitionGate(spec: TransitionGateSpec): boolean {
  return (
    spec.production ||
    spec.plan !== 'none' ||
    spec.pickEditor ||
    spec.publishedAt ||
    spec.revision ||
    spec.links.some((field) => field.isRequired && !safeHref(field.stored))
  )
}

export interface ProductionSchedule {
  shootAssigneeId: UserId
  editorId: EditorId
  shootDate: ISODate
  editDeadline: ISODate
}

export type PublishPlan = { isReserve: true } | { isReserve: false; publishDate: ISODate }

/** What a gate collected, already checked; `buildTransitionPatch` saves it with the stage in one write. */
export interface TransitionInput {
  links?: GateLinks
  /** `تحویل دستی` as ticked in the gate. */
  manualHandoff?: boolean
  editorId?: EditorId
  schedule?: ProductionSchedule
  plan?: PublishPlan
  publishedAt?: ISODate
  revision?: { notes: string; deadline: ISODate | null }
}

/**
 * The one patch of a move: the gate's input, the stage, and the relay's new owner and deadline
 * (`getStageOwnership`, read from the card as it will be). Publishing records `تاریخ نهایی بارگذاری`
 * (`publishedAt`, also the card's publish day) and the links; leaving `منتشر شده` clears `publishedAt`; a
 * revision counts a round and keeps its notes and optional deadline.
 */
export function buildTransitionPatch(
  item: ContentItem,
  target: ContentStage,
  input: TransitionInput,
  today: ISODate,
): EntityPatch<'content'> {
  if (!getTrackStages(item.track).includes(target)) {
    throw new Error(`Not a stage of the ${item.track} track: ${target}`)
  }
  const fields: Record<string, unknown> = { stage: target }
  const links = input.links ?? {}

  if (item.track === 'reels') {
    if (input.schedule) {
      fields.shootAssigneeId = input.schedule.shootAssigneeId
      fields.editorId = input.schedule.editorId
      fields.shootDate = input.schedule.shootDate
      fields.editDeadline = input.schedule.editDeadline
    }
    if (input.editorId) fields.editorId = input.editorId
    if (input.manualHandoff !== undefined) fields.rawFileHandedOffManually = input.manualHandoff || undefined
    if ('rawFileUrl' in links) fields.rawFileUrl = links.rawFileUrl ?? ''
    if ('finalFileUrl' in links) fields.finalFileUrl = links.finalFileUrl ?? ''
  }
  if (input.plan) {
    fields.isReserveContent = input.plan.isReserve || undefined
    fields.publishDate = input.plan.isReserve ? null : input.plan.publishDate
  }

  if (target === 'published' && item.stage !== 'published') {
    const day = input.publishedAt ?? today
    const platforms = getContentPlatforms(item)
    fields.publishedAt = day
    fields.publishDate = day
    fields.publishLinks = prunePublishLinks(
      { ...item.publishLinks, ...Object.fromEntries(platforms.filter((p) => p in links).map((p) => [p, links[p]])) },
      platforms,
    )
  } else if (target !== 'published' && item.stage === 'published') {
    fields.publishedAt = undefined
  }

  const next = { ...item, ...fields } as ContentItem
  const ownership = getStageOwnership(next, target)
  fields.assigneeId = ownership.assigneeId
  fields.stageDeadline = ownership.stageDeadline

  if (target === 'needs_revision' && item.track === 'reels' && item.stage !== 'needs_revision') {
    fields.revisionNotes = input.revision ? input.revision.notes.trim() : item.revisionNotes
    fields.stageDeadline = input.revision?.deadline ?? null
    fields.revisionCount = item.revisionCount + 1
  }
  return fields as EntityPatch<'content'>
}

/** A move with only links collected (or none): the board's and older callers' entry point. */
export function buildStageMovePatch(
  item: ContentItem,
  target: ContentStage,
  today: ISODate,
  links: GateLinks = {},
): EntityPatch<'content'> {
  return buildTransitionPatch(item, target, { links }, today)
}

/**
 * `ارسال به صف انتشار`: a parked reserve gets its target day and goes to the uploader, with that day as their
 * deadline. Its approval stays as it was; only the plan changes.
 */
export function buildReleasePatch(publishDate: ISODate): EntityPatch<'content'> {
  return { isReserveContent: undefined, publishDate, stageDeadline: publishDate, assigneeId: UPLOAD_OWNER }
}

/**
 * Puts back every field `patch` changed, from the card as it was before: one undo restores stage, owner,
 * filmer, editor, every date, the reserve flag, the links, the manual hand-off and any edit saved with it.
 */
export function buildRestorePatchFor(item: ContentItem, patch: EntityPatch<'content'>): EntityPatch<'content'> {
  const before = item as unknown as Record<string, unknown>
  return Object.fromEntries(Object.keys(patch).map((key) => [key, before[key]])) as EntityPatch<'content'>
}

/** Patch that puts back everything a plain move changes (stage, owner, dates and links), for "undo". */
export function buildStageRestorePatch(item: ContentItem): EntityPatch<'content'> {
  const { assigneeId, stageDeadline, publishDate, publishedAt, publishLinks, isReserveContent } = item
  const shared = { assigneeId, stageDeadline, publishDate, publishedAt, publishLinks, isReserveContent }
  return item.track === 'reels'
    ? {
        stage: item.stage,
        ...shared,
        rawFileUrl: item.rawFileUrl,
        finalFileUrl: item.finalFileUrl,
        editorId: item.editorId,
        shootAssigneeId: item.shootAssigneeId,
        shootDate: item.shootDate,
        editDeadline: item.editDeadline,
        rawFileHandedOffManually: item.rawFileHandedOffManually,
        revisionNotes: item.revisionNotes,
        revisionCount: item.revisionCount,
      }
    : { stage: item.stage, ...shared }
}

// ---------------------------------------------------------------------------
// Gate checks (pure, shared by the gates and the drawer)
// ---------------------------------------------------------------------------

export type ScheduleField = 'shootAssigneeId' | 'editorId' | 'shootDate' | 'editDeadline' | 'publishDate'
export type ScheduleErrors = Partial<Record<ScheduleField, string>>

export const SCHEDULE_ERRORS = {
  shootAssignee: 'مسئول روز آفیش را انتخاب کنید.',
  editor: 'تدوینگر را انتخاب کنید.',
  shootDate: 'تاریخ روز آفیش را انتخاب کنید.',
  editDeadline: 'ددلاین تدوین را انتخاب کنید.',
  publishDate: 'تاریخ انتشار هدف را انتخاب کنید.',
  editBeforeShoot: 'ددلاین تدوین نمی‌تواند پیش از روز آفیش باشد.',
  publishBeforeEdit: 'تاریخ انتشار هدف نمی‌تواند پیش از ددلاین تدوین باشد.',
  publishBeforeShoot: 'تاریخ انتشار هدف نمی‌تواند پیش از روز آفیش باشد.',
} as const

export interface ScheduleOrderInput {
  shootDate?: ISODate | null
  editDeadline?: ISODate | null
  publishDate?: ISODate | null
  isReserve: boolean
}

/** `shootDate ≤ editDeadline ≤ target` (the target only when it is not a reserve); each pair only when both set. */
export function validateScheduleOrder({ shootDate, editDeadline, publishDate, isReserve }: ScheduleOrderInput): ScheduleErrors {
  const errors: ScheduleErrors = {}
  if (shootDate && editDeadline && editDeadline < shootDate) errors.editDeadline = SCHEDULE_ERRORS.editBeforeShoot
  if (!isReserve && publishDate) {
    if (editDeadline && publishDate < editDeadline) errors.publishDate = SCHEDULE_ERRORS.publishBeforeEdit
    else if (!editDeadline && shootDate && publishDate < shootDate) errors.publishDate = SCHEDULE_ERRORS.publishBeforeShoot
  }
  return errors
}

export interface ScheduleDraft {
  shootAssigneeId: UserId | null
  editorId: EditorId | null
  shootDate: ISODate | null
  editDeadline: ISODate | null
  isReserve: boolean
  publishDate: ISODate | null
}

/** The production gate: every field required, a real member for each role, the dates in order. */
export function validateProductionSchedule(draft: ScheduleDraft): {
  errors: ScheduleErrors
  schedule?: ProductionSchedule
  plan?: PublishPlan
} {
  const { shootAssigneeId, editorId, shootDate, editDeadline, isReserve, publishDate } = draft
  const errors: ScheduleErrors = {
    ...(!shootAssigneeId || !TEAM_IDS.includes(shootAssigneeId) ? { shootAssigneeId: SCHEDULE_ERRORS.shootAssignee } : {}),
    ...(!editorId || !EDITOR_IDS.includes(editorId) ? { editorId: SCHEDULE_ERRORS.editor } : {}),
    ...(!shootDate || !isISODate(shootDate) ? { shootDate: SCHEDULE_ERRORS.shootDate } : {}),
    ...(!editDeadline || !isISODate(editDeadline) ? { editDeadline: SCHEDULE_ERRORS.editDeadline } : {}),
    ...(!isReserve && (!publishDate || !isISODate(publishDate)) ? { publishDate: SCHEDULE_ERRORS.publishDate } : {}),
  }
  const order = validateScheduleOrder({ shootDate, editDeadline, publishDate, isReserve })
  const merged: ScheduleErrors = { ...order, ...errors }
  if (Object.values(merged).some(Boolean) || !shootAssigneeId || !editorId || !shootDate || !editDeadline) {
    return { errors: merged }
  }
  return {
    errors: {},
    schedule: { shootAssigneeId, editorId, shootDate, editDeadline },
    plan: isReserve || !publishDate ? { isReserve: true } : { isReserve: false, publishDate },
  }
}

/**
 * The target/reserve gate: a day (after the card's edit deadline or shoot day, when it has them) or, where the
 * gate offers it, `محتوای ذخیره`.
 */
export function validatePublishPlan(
  item: ContentItem,
  draft: { isReserve: boolean; publishDate: ISODate | null },
  choice: Exclude<PlanChoice, 'none'>,
): { error?: string; plan?: PublishPlan } {
  if (draft.isReserve && choice === 'choose') return { plan: { isReserve: true } }
  if (!draft.publishDate || !isISODate(draft.publishDate)) return { error: SCHEDULE_ERRORS.publishDate }
  const order = validateScheduleOrder({
    shootDate: item.track === 'reels' ? item.shootDate : null,
    editDeadline: item.track === 'reels' ? item.editDeadline : null,
    publishDate: draft.publishDate,
    isReserve: false,
  })
  if (order.publishDate) return { error: order.publishDate }
  return { plan: { isReserve: false, publishDate: draft.publishDate } }
}

export const PUBLISHED_AT_LABEL = 'تاریخ نهایی بارگذاری'

/** `تاریخ نهایی بارگذاری`: a real local day, never after today. */
export function validatePublishedAt(day: ISODate | null, today: ISODate): string | null {
  if (!day || !isISODate(day)) return `${PUBLISHED_AT_LABEL} را انتخاب کنید.`
  if (day > today) return `${PUBLISHED_AT_LABEL} نمی‌تواند بعد از امروز باشد.`
  return null
}

export const REVISION_NOTES_ERROR = 'برای برگشت اصلاح، بنویسید چه چیزی باید اصلاح شود.'

/**
 * `تاریخ روز آفیش` starts on the next shooting day still to come (`روز آفیش کارگاه`), or local today when
 * none is planned.
 */
export function getDefaultShootDate(days: readonly ShootingDay[], today: ISODate): ISODate {
  const upcoming = days
    .filter((day) => isActive(day) && !day.isCompleted && day.date !== null && day.date >= today)
    .map((day) => day.date as ISODate)
    .sort()
  return upcoming[0] ?? today
}

const PLAN_KEYS = ['shootAssigneeId', 'editorId', 'shootDate', 'editDeadline', 'publishDate', 'isReserveContent'] as const

/** Stages whose owner or deadline is read from the card's plan (`getStageOwnership`). */
const PLAN_DRIVEN_STAGES: ReadonlySet<ContentStage> = new Set<ContentStage>([
  'ready_to_shoot',
  'editing',
  'needs_revision',
  'ready_to_upload',
])

/**
 * The project manager changed a card's plan in the drawer mid-flight (filmer, editor, dates, reserve): its
 * current stage's owner and deadline follow, as if it had just entered that stage. A revision keeps its own
 * deadline. Nothing changes when no plan field did, or in a stage the plan does not drive.
 */
export function syncOwnershipPatch(item: ContentItem, patch: EntityPatch<'content'>): EntityPatch<'content'> {
  const before = item as unknown as Record<string, unknown>
  const after = patch as Record<string, unknown>
  const isChanged = PLAN_KEYS.some(
    (key) =>
      key in after &&
      (key === 'isReserveContent' ? Boolean(after[key]) !== Boolean(before[key]) : (after[key] ?? null) !== (before[key] ?? null)),
  )
  const next = { ...item, ...patch } as ContentItem
  if (!isChanged || !PLAN_DRIVEN_STAGES.has(next.stage)) return patch
  const ownership = getStageOwnership(next, next.stage)
  return {
    ...patch,
    assigneeId: ownership.assigneeId,
    stageDeadline: next.stage === 'needs_revision' ? next.stageDeadline : ownership.stageDeadline,
  } as EntityPatch<'content'>
}

// ---------------------------------------------------------------------------
// Jalali month archive
// ---------------------------------------------------------------------------

/**
 * The day a published card went out: `publishedAt`, else the planned `publishDate`, else the local day of its
 * last change (older cards). A damaged value is skipped. Always a local calendar day, never a UTC slice.
 */
export function getPublishedDay(item: ContentItem): ISODate | null {
  if (item.publishedAt && isISODate(item.publishedAt)) return item.publishedAt
  if (item.publishDate && isISODate(item.publishDate)) return item.publishDate
  const updated = item.updatedAt ? parseISO(item.updatedAt) : null
  return updated ? toISODate(updated) : null
}

/** The Jalali month a published card belongs to (`getPublishedDay`): its archive month. */
export function getPublishedMonthKey(item: ContentItem): JalaliMonthKey | null {
  return jalaliMonthKeyOf(getPublishedDay(item))
}

/**
 * Every live card published in `month` (board and archive alike), oldest first: the analytics tab's choices
 * for top content and the client report's list. Each card counts once, however many platforms it went out on.
 */
export function getPublishedContentOfMonth(content: readonly ContentItem[], month: JalaliMonth): ContentItem[] {
  const key = toJalaliMonthKey(month)
  return content
    .filter((item) => isActive(item) && item.stage === 'published' && getPublishedMonthKey(item) === key)
    .sort(
      (a, b) =>
        (getPublishedDay(a) ?? '').localeCompare(getPublishedDay(b) ?? '') || a.title.localeCompare(b.title, 'fa'),
    )
}

/** Published before the current Jalali month: it lives in `آرشیو`, not on the board or the list. */
export function isArchivedContent(item: ContentItem, today: ISODate): boolean {
  if (item.stage !== 'published') return false
  const month = getPublishedMonthKey(item)
  const current = jalaliMonthKeyOf(today)
  return month !== null && current !== null && month < current
}

export function isStageDeadlineOverdue(item: ContentItem): boolean {
  return item.stage !== 'published' && isOverdue(item.stageDeadline)
}

export function isPublishDateOverdue(item: ContentItem): boolean {
  return item.stage !== 'published' && isOverdue(item.publishDate)
}

export interface ReelsQuota {
  published: number
  inProgress: number
}

/**
 * Reels counted toward one Jalali month. Published: by their archive month (`getPublishedMonthKey`), one per
 * reel however many platforms it went out on.
 * In progress: reels in production (past `ایده`, not yet published) planned to publish in that month; one
 * without a publish date yet counts toward the current month only, a reserve never. Soft-deleted items never
 * count.
 */
export function getReelsQuota(
  content: readonly ContentItem[],
  month: JalaliMonth,
  today: ISODate = todayISO(),
): ReelsQuota {
  const reels = content.filter((item) => isActive(item) && item.track === 'reels')
  const isCurrentMonth = isInJalaliMonth(today, month)
  const monthKey = toJalaliMonthKey(month)
  return {
    published: reels.filter((item) => item.stage === 'published' && getPublishedMonthKey(item) === monthKey).length,
    // A `محتوای ذخیره` has no publish month: it counts once it is released or published, never while held.
    inProgress: reels.filter(
      (item) =>
        item.stage !== 'published' &&
        item.stage !== 'idea' &&
        item.isReserveContent !== true &&
        (item.publishDate ? isInJalaliMonth(item.publishDate, month) : isCurrentMonth),
    ).length,
  }
}
