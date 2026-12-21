import { AlertTriangle, ClipboardCopy, ExternalLink, History, Link, RefreshCw, Trash2, Workflow } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  CONTENT_TRACK_LABELS,
  COVER_STATUS_LABELS,
  PLATFORM_LABELS,
  RESERVE_CONTENT_LABEL,
  RESERVE_PLAN_LABEL,
  STORY_LINK_HINT,
  STORY_PLATFORM_HINT,
} from '../constants/labels'
import { EDITOR_IDS, findUser, TEAM_IDS } from '../constants/team'
import { useApp, useCurrentUser } from '../context/useApp'
import { usePermissions } from '../hooks/usePermissions'
import { useToast } from '../hooks/useToast'
import { useToday } from '../hooks/useToday'
import type { ContentItem, ContentPlatform, ContentTrack, CoverStatus } from '../types'
import { copyText } from '../utils/clipboard'
import {
  createEmptyDraft,
  DEFAULT_PLATFORMS,
  draftFromItem,
  draftToEditPatch,
  draftToNewContent,
  filterContentPatchToDirtyKeys,
  FREE_DEADLINE_STAGES,
  getDraftLinkRules,
  mergeContentDraftWithLive,
  showsPlanSection,
  validateDraftLinks,
  validateDraftPlan,
  type ContentDraft,
  type DraftLinkKey,
} from '../utils/contentDraft'
import {
  checkLinkInput,
  FINAL_LINK_LABEL,
  getAllowedStageTargets,
  getQuickActions,
  getStageLabel,
  getTrackStages,
  isReelsStage,
  isStoryPlatform,
  isTextStage,
  PLATFORM_ORDER,
  publishLinkLabel,
  PUBLISHED_AT_LABEL,
  RAW_LINK_LABEL,
  REFERENCE_LINK_LABEL,
  safeHref,
  SCHEDULE_ERRORS,
  validatePublishedAt,
  type QuickAction,
  type ScheduleField,
} from '../utils/contentWorkflow'
import { isActive } from '../utils/entities'
import { toPersianDigits } from '../utils/format'
import { formatJalaliDateTime } from '../utils/jalali'
import { buildScriptMessage } from '../utils/messages'
import { createdForMessage } from '../utils/permissions'
import { EXTERNAL_LINK_PROPS } from '../utils/url'
import { ActivitySentence } from './ActivitySentence'
import { ManualHandoffCheckbox } from './content/StageGateModal'
import { useStageMove } from './content/useStageMove'
import { DialogHeader, SlideOver } from './Dialog'
import { JalaliDatePicker } from './JalaliDatePicker'
import { MemberPicker } from './MemberPicker'
import { ReadOnlyBanner } from './ReadOnlyBanner'
import { StatusPill } from './StatusPill'
import { UserAvatar } from './UserAvatar'
import {
  buttonClass,
  ChipToggle,
  Field,
  INPUT,
  SegmentedControl,
  TEXTAREA,
  TEXTAREA_ATTENTION,
} from './ui'

export type ContentDrawerState = { mode: 'create'; track: ContentTrack } | { mode: 'edit'; contentId: string }

const COVER_STATUSES: readonly CoverStatus[] = ['not_needed', 'ordered', 'delivered']

/**
 * Add or edit one content card. Rendered only while open. In edit mode it reads the live card on every
 * render, so a card trashed meanwhile (another tab, an undo) closes it.
 */
export function ContentDrawer({ state, onClose }: { state: ContentDrawerState; onClose: () => void }) {
  const { data } = useApp()

  if (state.mode === 'create') {
    return <ContentForm key="create" item={null} track={state.track} onClose={onClose} />
  }
  const item = data.content.find((candidate) => candidate.id === state.contentId)
  // Moved to the trash in another tab, or never existed: nothing to edit.
  if (!item || !isActive(item)) return null
  return <ContentForm key={item.id} item={item} track={item.track} onClose={onClose} />
}

type DraftErrors = Partial<
  Record<
    'title' | 'platforms' | 'revisionNotes' | 'publishLinks' | 'publishedAt' | DraftLinkKey | ScheduleField,
    string
  >
>

function ContentForm({
  item,
  track: initialTrack,
  onClose,
}: {
  item: ContentItem | null
  track: ContentTrack
  onClose: () => void
}) {
  const { create, update, softDelete, restore } = useApp()
  const currentUser = useCurrentUser()
  const { canMutate, ensureCanMutate, canDeleteContent, canManageSchedule, ensureCanManageSchedule } =
    usePermissions()
  const { move, release, removeIdea, gateDialog } = useStageMove()
  const toast = useToast()
  const today = useToday()
  const id = useId()
  const titleId = `${id}-title`
  // `item` is the live record, so this follows a switch of member or a hand-off made in another tab.
  const isReadOnly = item !== null && !canMutate(item.assigneeId)
  // The production plan (filmer, editor, dates, reserve) is the project manager's to change mid-flight.
  const canPlan = item !== null && !isReadOnly && canManageSchedule

  // A new card always belongs to whoever creates it (`createdBy` is set by the repository).
  const [savedDraft] = useState(() => (item ? draftFromItem(item) : createEmptyDraft(initialTrack, currentUser.id)))
  const [localDraft, setLocalDraft] = useState(savedDraft)
  const [touchedKeys, setTouchedKeys] = useState<ReadonlySet<string>>(() => new Set())
  const [errors, setErrors] = useState<DraftErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  const [isConfirmingClose, setIsConfirmingClose] = useState(false)

  // Batch 5B (Open Item 2): derive effective draft during render — zero effects.
  // Untouched fields follow the live stored card; user-edited fields stay undisturbed.
  const syncState = item ? mergeContentDraftWithLive(item, savedDraft, localDraft, touchedKeys) : null
  const draft = syncState ? syncState.effectiveDraft : localDraft

  const isEdit = item !== null
  const isReels = draft.track === 'reels'
  const isDirty = syncState
    ? syncState.dirtyKeys.length > 0
    : JSON.stringify(localDraft) !== JSON.stringify(savedDraft)
  const isStageChanged = item !== null && draft.stage !== item.stage

  const markTouched = (key: string) => {
    setTouchedKeys((current) => {
      if (current.has(key)) return current
      const next = new Set(current)
      next.add(key)
      return next
    })
  }

  const set = <K extends keyof ContentDraft>(key: K, value: ContentDraft[K]) => {
    markTouched(key)
    setLocalDraft((current) => ({ ...current, [key]: value }))
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }))
    setIsConfirmingClose(false)
  }

  const requestClose = () => {
    if (isDirty && !isSaving) setIsConfirmingClose(true)
    else onClose()
  }

  // Platforms do not depend on the track: a choice the member made stays; only untouched defaults follow it.
  const changeTrack = (track: ContentTrack) => {
    setLocalDraft((current) => ({
      ...current,
      track,
      platforms: isSameSet(current.platforms, DEFAULT_PLATFORMS[current.track])
        ? [...DEFAULT_PLATFORMS[track]]
        : current.platforms,
      stage: 'idea',
      editorId: null,
    }))
  }

  const setPublishLink = (platform: ContentPlatform, value: string) => {
    markTouched(`publishLinks.${platform}`)
    setLocalDraft((current) => ({ ...current, publishLinks: { ...current.publishLinks, [platform]: value } }))
    setErrors((current) => ({ ...current, [platform]: undefined, publishLinks: undefined }))
    setIsConfirmingClose(false)
  }

  const togglePlatform = (platform: ContentPlatform) => {
    set(
      'platforms',
      draft.platforms.includes(platform)
        ? draft.platforms.filter((candidate) => candidate !== platform)
        : [...draft.platforms, platform],
    )
    setErrors((current) => ({ ...current, [platform]: undefined, publishLinks: undefined }))
  }

  const handleCopyScript = async () => {
    const isCopied = await copyText(
      buildScriptMessage({
        title: draft.title || 'بدون عنوان',
        track: draft.track,
        platforms: draft.platforms,
        text: draft.script,
        publishDate: draft.publishDate,
      }),
    )
    if (isCopied) toast.success('پیام سناریو کپی شد؛ آماده ارسال برای کارفرما.')
    else toast.error('کپی انجام نشد. دوباره تلاش کنید.')
  }

  /**
   * The drawer's edits as one checked patch (`draftToEditPatch`), or `null` with the errors on screen. Links are
   * checked for the card's CURRENT stage: what a move needs on top is asked by its gate. Only the fields the
   * member changed since opening are written (`savedDraft`): one changed meanwhile in another tab keeps its value.
   */
  const collectEdit = (stored: ContentItem) => {
    const links = validateDraftLinks(stored, { ...draft, stage: stored.stage })
    const hasPlan = canPlan && showsPlanSection(stored)
    const planErrors = hasPlan ? validateDraftPlan(draft) : {}
    const needsTarget =
      hasPlan && stored.stage === 'ready_to_upload' && !draft.isReserveContent && !draft.publishDate
    const publishedAtError = stored.stage === 'published' ? validatePublishedAt(draft.publishedAt, today) : null
    const nextErrors: DraftErrors = {
      title: draft.title.trim() ? undefined : 'عنوان را وارد کنید.',
      platforms: draft.platforms.length ? undefined : 'دست‌کم یک پلتفرم انتخاب کنید.',
      ...links.errors,
      ...planErrors,
      ...(needsTarget ? { publishDate: SCHEDULE_ERRORS.publishDate } : {}),
      publishedAt: publishedAtError ?? undefined,
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return null
    const rawPatch = draftToEditPatch(stored, draft, links, canPlan, savedDraft)
    const patch = filterContentPatchToDirtyKeys(stored, savedDraft, localDraft, rawPatch, touchedKeys)
    return { patch, hasPlan }
  }

  const handleCreate = async () => {
    const reference = checkLinkInput(draft.referenceLink, false, REFERENCE_LINK_LABEL)
    const nextErrors: DraftErrors = {
      title: draft.title.trim() ? undefined : 'عنوان را وارد کنید.',
      platforms: draft.platforms.length ? undefined : 'دست‌کم یک پلتفرم انتخاب کنید.',
      referenceLink: reference.ok ? undefined : reference.error,
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean) || !reference.ok) return

    setIsSaving(true)
    try {
      // Stage 1, owned by its creator, with no deadline and no publish day: both come later from the relay.
      const created = await create(
        'content',
        draftToNewContent({
          ...draft,
          assigneeId: currentUser.id,
          stageDeadline: null,
          publishDate: null,
          referenceLink: reference.url ?? '',
        }),
      )
      toast.success(
        createdForMessage(`«${created.title}»`, created.assigneeId, currentUser.id) ??
          `«${created.title}» به ستون اول بورد اضافه شد.`,
      )
      onClose()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving || isReadOnly) return
    if (!item) {
      await handleCreate()
      return
    }
    // The stored card's owner decides, never anything picked in this form.
    if (!ensureCanMutate(item.assigneeId)) return
    const edit = collectEdit(item)
    if (!edit) return
    if (edit.hasPlan && !ensureCanManageSchedule()) return

    // A new stage goes through the relay and its gate; the edits are saved in the same write.
    if (isStageChanged) {
      move(item, draft.stage, { draftPatch: edit.patch, onDone: onClose })
      return
    }
    // Nothing changed here: no write, no empty entry in the card's log.
    if (Object.keys(edit.patch).length === 0) {
      onClose()
      return
    }
    setIsSaving(true)
    try {
      await update('content', item.id, edit.patch)
      toast.success('تغییرات ذخیره شد.')
      onClose()
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  /** A stage button: the drawer's valid edits go with the move in one write; an invalid form stays open. */
  const runAction = (action: QuickAction) => {
    if (!item || isSaving) return
    if (action.kind === 'delete') {
      void removeIdea(item, onClose)
      return
    }
    if (!ensureCanMutate(item.assigneeId)) return
    const edit = collectEdit(item)
    if (!edit) return
    if (edit.hasPlan && !ensureCanManageSchedule()) return
    if (action.kind === 'release') release(item, { draftPatch: edit.patch, onDone: onClose })
    else move(item, action.target, { draftPatch: edit.patch, onDone: onClose })
  }

  const handleTrash = async () => {
    if (!item || !ensureCanMutate(item.assigneeId)) return
    try {
      await softDelete('content', item.id)
      toast.success(`«${item.title}» به سطل زباله رفت.`, {
        label: 'بازگردانی',
        onClick: async () => {
          if (!ensureCanMutate(item.assigneeId)) return
          try {
            await restore('content', item.id)
            toast.success(`«${item.title}» بازیابی شد.`)
          } catch {
            toast.error('بازگردانی انجام نشد. از سطل زباله بازیابی کنید.')
          }
        },
      })
      onClose()
    } catch {
      toast.error('انتقال به سطل زباله انجام نشد.')
    }
  }

  const stageOptions = item ? getAllowedStageTargets(item) : getTrackStages(draft.track)
  const linkRules = getDraftLinkRules(item, { ...draft, stage: item?.stage ?? draft.stage })
  const actions = item
    ? getQuickActions(item).filter((action) =>
        action.kind === 'delete'
          ? canDeleteContent(item)
          : action.kind === 'release'
            ? canManageSchedule
            : !isReadOnly,
      )
    : []
  const owner = item ? findUser(item.assigneeId) : null
  const hasPlanSection = item !== null && showsPlanSection(item)
  const showRevisionNotes =
    item?.track === 'reels' && (item.stage === 'needs_revision' || draft.revisionNotes.trim() !== '')

  return (
    <SlideOver labelledBy={titleId} onRequestClose={requestClose}>
      <DialogHeader
        titleId={titleId}
        title={isEdit ? 'جزئیات محتوا' : 'محتوای جدید'}
        subtitle={
          isEdit && item ? (
            <span className="flex flex-wrap items-center gap-1.5">
              {CONTENT_TRACK_LABELS[item.track]}
              <StatusPill tone="slate">{getStageLabel(item.track, item.stage)}</StatusPill>
              {item.isReserveContent && item.stage !== 'published' && (
                <StatusPill tone="sky">{RESERVE_CONTENT_LABEL}</StatusPill>
              )}
              {item.revisionCount > 0 && (
                <StatusPill tone="rose">{toPersianDigits(`${item.revisionCount} بار اصلاح`)}</StatusPill>
              )}
            </span>
          ) : (
            'محتوای جدید در مرحله اول مسیر تولید و به نام شما ثبت می‌شود.'
          )
        }
        onClose={requestClose}
      />

      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {isReadOnly && item && <ReadOnlyBanner assigneeId={item.assigneeId} />}

          {syncState?.hasExternalChanges && !isReadOnly && (
            <div
              role="status"
              className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-5 ${
                syncState.hasConflicts
                  ? 'border-tone-amber-border bg-tone-amber-bg text-tone-amber-text'
                  : 'border-tone-sky-border bg-tone-sky-bg text-tone-sky-text'
              }`}
            >
              <RefreshCw
                aria-hidden
                className={`mt-0.5 size-4 shrink-0 ${syncState.hasConflicts ? 'text-tone-amber-dot' : 'text-tone-sky-dot'}`}
              />
              <p>
                {syncState.hasConflicts
                  ? 'این کارت در تب دیگری نیز ویرایش شده و برخی فیلدهای در حال ویرایش شما هم تغییر کرده‌اند؛ با ذخیره، مقدار فعلی شما ثبت می‌شود و سایر فیلدهای ویرایش‌نشده دست‌نخورده می‌مانند.'
                  : 'این کارت در تب دیگری به‌روزرسانی شد؛ فیلدهای ویرایش‌نشده به‌صورت زنده همگام شده‌اند و فقط تغییرات شما ذخیره می‌شود.'}
              </p>
            </div>
          )}

          {/* The card's next steps, exactly as on the board; valid edits are saved with the move. */}
          {actions.length > 0 && (
            <div role="group" aria-label="گام بعدی" className="flex flex-wrap gap-1.5 rounded-xl bg-subtle p-2.5">
              {actions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => runAction(action)}
                  className={buttonClass(
                    action.kind === 'delete'
                      ? 'ghost'
                      : action.kind === 'move' && action.target === 'needs_revision'
                        ? 'danger'
                        : action.kind === 'move' && action.target === 'idea'
                          ? 'secondary'
                          : 'primary',
                    'sm',
                  )}
                >
                  {action.kind === 'delete' && <Trash2 aria-hidden className="size-3.5" />}
                  {action.label}
                </button>
              ))}
            </div>
          )}

          {/* Read-only: every control below is disabled at once; links to files stay open. */}
          <fieldset disabled={isReadOnly} className="m-0 min-w-0 space-y-5 border-0 p-0">
            <Field label="عنوان" htmlFor={`${id}-name`} isRequired error={errors.title}>
              <input
                id={`${id}-name`}
                value={draft.title}
                onChange={(event) => set('title', event.target.value)}
                aria-invalid={Boolean(errors.title)}
                autoComplete="off"
                className={INPUT}
                data-autofocus={!isEdit || undefined}
              />
            </Field>

            {!isEdit && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-ink-secondary">مسیر</p>
                <SegmentedControl
                  label="مسیر"
                  isFullWidth
                  value={draft.track}
                  onChange={changeTrack}
                  options={[
                    { value: 'reels', label: CONTENT_TRACK_LABELS.reels },
                    { value: 'text', label: CONTENT_TRACK_LABELS.text },
                  ]}
                />
              </div>
            )}

            <div>
              <p className="mb-1.5 text-sm font-medium text-ink-secondary">
                پلتفرم‌ها<span className="ms-1 text-tone-crimson-text">*</span>
              </p>
              <div role="group" aria-label="پلتفرم‌ها" className="flex flex-wrap gap-1.5">
                {PLATFORM_ORDER.map((platform) => (
                  <ChipToggle
                    key={platform}
                    isSelected={draft.platforms.includes(platform)}
                    onClick={() => togglePlatform(platform)}
                  >
                    {PLATFORM_LABELS[platform]}
                  </ChipToggle>
                ))}
              </div>
              {errors.platforms ? (
                <p role="alert" className="mt-1.5 text-xs text-tone-crimson-text">
                  {errors.platforms}
                </p>
              ) : (
                !isReels && <p className="mt-1.5 text-xs text-ink-muted">{STORY_PLATFORM_HINT}</p>
              )}
            </div>

            {/* A new card always starts at stage 1 with its creator; only an existing card moves. */}
            {item && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  label="مرحله"
                  htmlFor={`${id}-stage`}
                  hint={isStageChanged ? 'با ذخیره، کارت از مسیر خودش به این مرحله می‌رود.' : undefined}
                >
                  <select
                    id={`${id}-stage`}
                    value={draft.stage}
                    onChange={(event) => {
                      const stage = event.target.value
                      if (isReelsStage(stage) || isTextStage(stage)) set('stage', stage)
                    }}
                    className={INPUT}
                  >
                    {stageOptions.map((stage) => (
                      <option key={stage} value={stage}>
                        {getStageLabel(draft.track, stage)}
                      </option>
                    ))}
                  </select>
                </Field>
                <div>
                  <p className="mb-1.5 text-sm font-medium text-ink-secondary">مسئول فعلی</p>
                  <p className="flex min-h-11 items-center gap-2 text-sm text-ink sm:min-h-10">
                    {owner && <UserAvatar user={owner} size="sm" isDecorative />}
                    {owner?.name}
                  </p>
                </div>
              </div>
            )}

            {item && hasPlanSection && (
              <PlanSection title={item.track === 'reels' ? 'برنامه تولید و انتشار' : 'برنامه انتشار'} isLocked={!canPlan}>
                {item.track === 'reels' && (
                  <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <MemberPicker
                        label="مسئول روز آفیش (فیلم‌بردار)"
                        options={TEAM_IDS}
                        value={draft.shootAssigneeId}
                        onChange={(value) => set('shootAssigneeId', value)}
                        noneLabel="تعیین نشده"
                      />
                      <MemberPicker
                        label="تدوینگر"
                        options={EDITOR_IDS}
                        value={draft.editorId}
                        onChange={(value) => set('editorId', value)}
                        noneLabel="تعیین نشده"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <JalaliDatePicker
                        label="تاریخ روز آفیش"
                        value={draft.shootDate}
                        onChange={(value) => set('shootDate', value)}
                        error={errors.shootDate}
                      />
                      <JalaliDatePicker
                        label="ددلاین تدوین"
                        value={draft.editDeadline}
                        onChange={(value) => set('editDeadline', value)}
                        error={errors.editDeadline}
                      />
                    </div>
                  </>
                )}
                <SegmentedControl
                  label="تاریخ انتشار هدف"
                  isFullWidth
                  value={draft.isReserveContent ? 'reserve' : 'date'}
                  onChange={(value) => set('isReserveContent', value === 'reserve')}
                  options={[
                    { value: 'date', label: 'تعیین تاریخ انتشار' },
                    { value: 'reserve', label: RESERVE_PLAN_LABEL },
                  ]}
                />
                {!draft.isReserveContent && (
                  <JalaliDatePicker
                    label="تاریخ انتشار هدف"
                    value={draft.publishDate}
                    onChange={(value) => set('publishDate', value)}
                    error={errors.publishDate}
                  />
                )}
              </PlanSection>
            )}

            {item && FREE_DEADLINE_STAGES.has(item.stage) && (
              <JalaliDatePicker
                label={item.stage === 'needs_revision' ? 'ددلاین اصلاح' : 'ددلاین مرحله فعلی'}
                value={draft.stageDeadline}
                onChange={(value) => set('stageDeadline', value)}
                isClearable
                placeholder="اختیاری"
              />
            )}

            {showRevisionNotes && (
              <div
                className={`rounded-xl border p-3 ${
                  item?.stage === 'needs_revision' ? 'border-tone-crimson-border bg-tone-crimson-bg' : 'border-edge bg-subtle/70'
                }`}
              >
                <Field label="یادداشت اصلاحات" htmlFor={`${id}-revision`}>
                  <textarea
                    id={`${id}-revision`}
                    rows={3}
                    value={draft.revisionNotes}
                    onChange={(event) => set('revisionNotes', event.target.value)}
                    className={item?.stage === 'needs_revision' ? TEXTAREA_ATTENTION : TEXTAREA}
                  />
                </Field>
              </div>
            )}

            {/* Links appear as the card moves on (`getDraftLinkRules`); single reference link sits cleanly unwrapped. */}
            {linkRules.showRaw || linkRules.showManualHandoff || linkRules.showFinal || linkRules.publish.length > 0 ? (
              <section aria-labelledby={`${id}-links`} className="space-y-3 rounded-xl border border-edge p-3">
                <h3 id={`${id}-links`} className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Link aria-hidden className="size-4 text-ink-muted" />
                  لینک‌ها
                </h3>
                <UrlField
                  id={`${id}-reference`}
                  label={REFERENCE_LINK_LABEL}
                  value={draft.referenceLink}
                  error={errors.referenceLink}
                  onChange={(value) => set('referenceLink', value)}
                />
                {linkRules.showRaw && (
                  <UrlField
                    id={`${id}-raw`}
                    label={RAW_LINK_LABEL}
                    value={draft.rawFileUrl}
                    isRequired={linkRules.rawRequired}
                    error={errors.rawFileUrl}
                    onChange={(value) => set('rawFileUrl', value)}
                  />
                )}
                {linkRules.showManualHandoff && (
                  <ManualHandoffCheckbox
                    isChecked={draft.rawFileHandedOffManually}
                    disabled={isReadOnly}
                    onChange={(value) => {
                      set('rawFileHandedOffManually', value)
                      setErrors((current) => ({ ...current, rawFileUrl: undefined }))
                    }}
                  />
                )}
                {linkRules.showFinal && (
                  <UrlField
                    id={`${id}-final`}
                    label={FINAL_LINK_LABEL}
                    value={draft.finalFileUrl}
                    isRequired={linkRules.finalRequired}
                    error={errors.finalFileUrl}
                    onChange={(value) => set('finalFileUrl', value)}
                  />
                )}
                {linkRules.publish.length > 0 && (
                  <div role="group" aria-label="لینک‌های انتشار" className="space-y-3 border-t border-edge-subtle pt-3">
                    {errors.publishLinks && (
                      <p role="alert" className="text-xs text-tone-crimson-text">
                        {errors.publishLinks}
                      </p>
                    )}
                    {linkRules.publish.map(({ platform, isRequired }) => (
                      <UrlField
                        key={platform}
                        id={`${id}-publish-${platform}`}
                        label={publishLinkLabel(platform)}
                        value={draft.publishLinks[platform] ?? ''}
                        isRequired={isRequired}
                        hint={isStoryPlatform(draft, platform) ? STORY_LINK_HINT : undefined}
                        error={errors[platform]}
                        onChange={(value) => setPublishLink(platform, value)}
                      />
                    ))}
                  </div>
                )}
              </section>
            ) : (
              <UrlField
                id={`${id}-reference`}
                label={REFERENCE_LINK_LABEL}
                value={draft.referenceLink}
                error={errors.referenceLink}
                onChange={(value) => set('referenceLink', value)}
              />
            )}

            {item?.stage === 'published' && (
              <JalaliDatePicker
                label={PUBLISHED_AT_LABEL}
                value={draft.publishedAt}
                max={today}
                onChange={(value) => set('publishedAt', value)}
                error={errors.publishedAt}
              />
            )}

            <div>
              <p className="mb-1.5 text-sm font-medium text-ink-secondary">وضعیت کاور</p>
              <SegmentedControl
                label="وضعیت کاور"
                isFullWidth
                value={draft.coverStatus}
                onChange={(value) => set('coverStatus', value)}
                options={COVER_STATUSES.map((status) => ({ value: status, label: COVER_STATUS_LABELS[status] }))}
              />
            </div>

            <div className="space-y-3">
              <Field label={isReels ? 'سناریو و پلان‌ها' : 'متن پست'} htmlFor={`${id}-script`}>
                <textarea
                  id={`${id}-script`}
                  rows={6}
                  value={draft.script}
                  onChange={(event) => set('script', event.target.value)}
                  className={TEXTAREA}
                />
              </Field>
              {!isReadOnly && <CopyScriptButton onCopy={handleCopyScript} disabled={!draft.script.trim()} />}
            </div>

            {isReels && (
              <>
                <Field label="کپشن" htmlFor={`${id}-caption`}>
                  <textarea
                    id={`${id}-caption`}
                    rows={3}
                    value={draft.caption}
                    onChange={(event) => set('caption', event.target.value)}
                    className={TEXTAREA}
                  />
                </Field>

                <Field
                  label="نیاز به آماده‌سازی کارگاه پیش از آفیش"
                  htmlFor={`${id}-preprint`}
                  hint="مثلاً قطعه‌ای که باید از قبل پرینت شود. در چک‌لیست روز آفیش برای کارفرما ارسال می‌شود."
                >
                  <textarea
                    id={`${id}-preprint`}
                    rows={2}
                    value={draft.prePrintNote}
                    onChange={(event) => set('prePrintNote', event.target.value)}
                    className={TEXTAREA}
                  />
                </Field>
              </>
            )}

            <Field label="یادداشت" htmlFor={`${id}-note`}>
              <textarea
                id={`${id}-note`}
                rows={2}
                value={draft.note}
                onChange={(event) => set('note', event.target.value)}
                className={TEXTAREA}
              />
            </Field>
          </fieldset>

          {/* Copying sends nothing and changes nothing, so it stays available read-only. */}
          {isReadOnly && <CopyScriptButton onCopy={handleCopyScript} disabled={!draft.script.trim()} />}

          {item && <ContentHistory item={item} />}

          {/* A stage-1 idea is deleted with `حذف` above (its creator's); later cards go to the trash from here. */}
          {item && !isReadOnly && item.stage !== 'idea' && (
            <div className="border-t border-edge pt-4">
              <button type="button" onClick={handleTrash} className={buttonClass('danger', 'sm')}>
                <Trash2 aria-hidden className="size-3.5" />
                انتقال به سطل زباله
              </button>
            </div>
          )}
        </div>

        {isConfirmingClose ? (
          <div
            role="alertdialog"
            aria-label="تغییرات ذخیره نشده"
            className="flex flex-wrap items-center gap-2 border-t border-tone-amber-border bg-tone-amber-bg px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
          >
            <AlertTriangle aria-hidden className="size-4 text-tone-amber-dot" />
            <p className="flex-1 text-sm text-tone-amber-text">تغییرات ذخیره نشده‌اند.</p>
            <button
              type="button"
              onClick={() => setIsConfirmingClose(false)}
              className={buttonClass('secondary', 'sm')}
            >
              ادامه ویرایش
            </button>
            <button type="button" onClick={onClose} className={buttonClass('danger', 'sm')}>
              بستن بدون ذخیره
            </button>
          </div>
        ) : (
          <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {isReadOnly ? (
              <button type="button" onClick={onClose} className={buttonClass('secondary')}>
                بستن
              </button>
            ) : (
              <>
                <button type="button" onClick={requestClose} className={buttonClass('ghost')}>
                  انصراف
                </button>
                <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
                  {!isEdit ? 'ثبت محتوا' : isStageChanged ? 'ذخیره و انتقال' : 'ذخیره تغییرات'}
                </button>
              </>
            )}
          </div>
        )}
      </form>
      {gateDialog}
    </SlideOver>
  )
}

/** The plan of a card in flight; locked (read-only) for everyone but the project manager. */
function PlanSection({ title, isLocked, children }: { title: string; isLocked: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={isLocked} className="m-0 min-w-0 space-y-4 rounded-xl border border-edge p-3">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-ink">
        <Workflow aria-hidden className="size-4 text-ink-muted" />
        {title}
      </legend>
      {children}
    </fieldset>
  )
}

function CopyScriptButton({ onCopy, disabled = false }: { onCopy: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onCopy} className={buttonClass('secondary', 'sm')}>
      <ClipboardCopy aria-hidden className="size-3.5" />
      کپی سناریو برای کارفرما
    </button>
  )
}

function isSameSet(a: readonly ContentPlatform[], b: readonly ContentPlatform[]): boolean {
  return a.length === b.length && a.every((platform) => b.includes(platform))
}

/** A link input with `باز کردن` beside it once the value is a safe address (it stays clickable read-only). */
function UrlField({
  id,
  label,
  value,
  isRequired = false,
  hint,
  error,
  onChange,
}: {
  id: string
  label: string
  value: string
  isRequired?: boolean
  hint?: string
  error?: string
  onChange: (value: string) => void
}) {
  const href = safeHref(value)
  return (
    <Field label={label} htmlFor={id} isRequired={isRequired} hint={hint} error={error}>
      <div className="flex gap-2">
        <input
          id={id}
          dir="ltr"
          type="url"
          inputMode="url"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          className={`${INPUT} text-start`}
        />
        {href && (
          <a href={href} {...EXTERNAL_LINK_PROPS} className={`${buttonClass('secondary')} shrink-0`}>
            <ExternalLink aria-hidden className="size-4" />
            باز کردن
          </a>
        )}
      </div>
    </Field>
  )
}

function ContentHistory({ item }: { item: ContentItem }) {
  const entries = [...item.activityLog].reverse()
  return (
    <section aria-labelledby={`history-${item.id}`} className="rounded-xl border border-edge">
      <h3
        id={`history-${item.id}`}
        className="flex items-center gap-2 border-b border-edge-subtle px-3 py-2.5 text-sm font-semibold text-ink"
      >
        <History aria-hidden className="size-4 text-ink-muted" />
        تاریخچه تغییرات
      </h3>
      <ol className="max-h-64 divide-y divide-edge-subtle overflow-y-auto">
        {entries.map((log) => {
          const detail =
            log.action === 'stage_changed'
              ? log.detail && (isReelsStage(log.detail) || isTextStage(log.detail))
                ? getStageLabel(item.track, log.detail)
                : null
              : (log.detail ?? null)
          return (
            <li key={log.id} className="px-3 py-2">
              <p className="text-sm leading-6 text-ink-secondary">
                <ActivitySentence log={log} detail={detail} />
              </p>
              <time dateTime={log.timestamp} className="text-xs text-ink-muted">
                {formatJalaliDateTime(log.timestamp)}
              </time>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
