import { Building2, LifeBuoy, Lightbulb, ListTodo, MessagesSquare, ReceiptText, Zap } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  B2B_INDUSTRY_SUGGESTIONS,
  B2B_STAGE_LABELS,
  CONTENT_TRACK_LABELS,
  LEAD_SOURCE_LABELS,
  PLATFORM_LABELS,
  STORY_PLATFORM_HINT,
} from '../constants/labels'
import { B2B_FOLLOW_UP_OWNER } from '../constants/team'
import { useApp, useCurrentUser } from '../context/useApp'
import { useReferralCopy } from '../hooks/useReferralCopy'
import { useToast } from '../hooks/useToast'
import { useToday } from '../hooks/useToday'
import type { ContentPlatform, ContentTrack, LeadSource } from '../types'
import { createEmptyDraft, DEFAULT_PLATFORMS, draftToNewContent } from '../utils/contentDraft'
import { checkLinkInput, PLATFORM_ORDER, REFERENCE_LINK_LABEL } from '../utils/contentWorkflow'
import { orderFieldDefaults } from '../utils/leadWorkflow'
import { canAccessSiteSupport, createdForMessage, hasFullSalesAccess } from '../utils/permissions'
import { buildCompanyProposal, defaultContactOwnerIdForCreator } from '../utils/salesWorkflow'
import { GeneralTaskForm } from './calendar/GeneralTaskForm'
import { DialogHeader, Modal } from './Dialog'
import { CustomerReferralForm } from './sales/CustomerReferralForm'
import { DuplicateWarning } from './sales/DuplicateWarning'
import { ExpenseForm } from './sales/ExpenseModal'
import { SiteTicketCreateForm } from './siteSupport/SiteTicketCreateForm'
import {
  buttonClass,
  ChipToggle,
  Field,
  INPUT,
  SegmentedControl,
  TabList,
  tabPanelId,
  TEXTAREA,
  tabId,
} from './ui'

type QuickAddTab = 'company' | 'customer' | 'idea' | 'task' | 'expense' | 'site'

const ID_PREFIX = 'quick-add'

/**
 * Global `+ ثبت سریع`: five lightweight forms that save in one step. Anyone may create for anyone; a record
 * saved for another member says so in its toast. Without full sales access the customer tab is the referral
 * form (the customer is handed to the follow-up owner at once) and an expense is always paid by the member.
 */
export function QuickAddModal({ onClose }: { onClose: () => void }) {
  const titleId = useId()
  const today = useToday()
  const currentUser = useCurrentUser()
  const hasSalesAccess = hasFullSalesAccess(currentUser)
  const canAccessSite = canAccessSiteSupport(currentUser)
  const [pickedTab, setTab] = useState<QuickAddTab>('company')
  // `درخواست سایت` exists only for the members who see پشتیبانی سایت. A tab left over from another member
  // (a switch while the dialog is open) falls back to the first one while rendering.
  const tab: QuickAddTab = pickedTab === 'site' && !canAccessSite ? 'company' : pickedTab
  const tabs: readonly { value: QuickAddTab; label: string; icon: typeof Building2 }[] = [
    { value: 'company', label: 'معرفی شرکت', icon: Building2 },
    hasSalesAccess
      ? { value: 'customer', label: 'مشتری فوری', icon: Zap }
      : { value: 'customer', label: 'معرفی مشتری', icon: MessagesSquare },
    { value: 'idea', label: 'ایده محتوا', icon: Lightbulb },
    { value: 'task', label: 'کار عمومی', icon: ListTodo },
    { value: 'expense', label: 'هزینه', icon: ReceiptText },
    ...(canAccessSite ? [{ value: 'site' as const, label: 'درخواست سایت', icon: LifeBuoy }] : []),
  ]

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose} maxWidthClass="sm:max-w-2xl">
      <DialogHeader
        titleId={titleId}
        title="ثبت سریع"
        subtitle="در چند ثانیه ثبت کنید؛ جزئیات را بعداً کامل کنید."
        onClose={onClose}
      />
      <div className="px-5 pt-1">
        <TabList label="نوع ثبت" idPrefix={ID_PREFIX} tabs={tabs} value={tab} onChange={setTab} />
      </div>
      <div
        role="tabpanel"
        id={tabPanelId(ID_PREFIX, tab)}
        aria-labelledby={tabId(ID_PREFIX, tab)}
        className="flex min-h-0 flex-1 flex-col"
      >
        {tab === 'company' && <CompanyForm onDone={onClose} />}
        {tab === 'customer' &&
          (hasSalesAccess ? <CustomerForm onDone={onClose} /> : <CustomerReferralForm onDone={onClose} />)}
        {tab === 'idea' && <IdeaForm onDone={onClose} />}
        {tab === 'task' && <GeneralTaskForm task={null} defaultDate={today} onDone={onClose} />}
        {tab === 'expense' && <ExpenseForm entry={null} onDone={onClose} />}
        {tab === 'site' && canAccessSite && <SiteTicketCreateForm onDone={onClose} />}
      </div>
    </Modal>
  )
}

function FormShell({
  onSubmit,
  onCancel,
  submitLabel,
  isSaving,
  children,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCancel: () => void
  submitLabel: string
  isSaving: boolean
  children: ReactNode
}) {
  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
      <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
        <button type="button" onClick={onCancel} className={buttonClass('ghost')}>
          انصراف
        </button>
        <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Tab 1: company suggestion for the Wednesday review
// ---------------------------------------------------------------------------

function CompanyForm({ onDone }: { onDone: () => void }) {
  const { create } = useApp()
  const currentUser = useCurrentUser()
  const toast = useToast()
  const id = useId()
  const [companyName, setCompanyName] = useState('')
  const [industry, setIndustry] = useState('')
  const [contact, setContact] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const isSuggestedIndustry = B2B_INDUSTRY_SUGGESTIONS.some((option) => option === industry)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    const name = companyName.trim()
    if (!name) {
      setError('نام شرکت را وارد کنید.')
      return
    }
    setIsSaving(true)
    try {
      await create(
        'leads',
        buildCompanyProposal(
          { companyName: name, industry, contactName: '', phone: contact, request: description, note: '' },
          currentUser.id,
        ),
      )
      // The follow-up always goes to the B2B owner (SPEC handoff); the toast names them when it is not you.
      const handedTo = createdForMessage('پیگیری', B2B_FOLLOW_UP_OWNER, currentUser.id)
      toast.success(
        `«${name}» به صندوق «${B2B_STAGE_LABELS.wednesday_review}» اضافه شد.${handedTo ? ` ${handedTo}` : ''}`,
      )
      onDone()
    } catch {
      toast.error('ثبت شرکت انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  return (
    <FormShell onSubmit={handleSubmit} onCancel={onDone} submitLabel="ثبت شرکت" isSaving={isSaving}>
      <Field label="نام شرکت" htmlFor={`${id}-name`} isRequired error={error}>
        <input
          id={`${id}-name`}
          value={companyName}
          onChange={(event) => {
            setCompanyName(event.target.value)
            setError(null)
          }}
          aria-invalid={Boolean(error)}
          autoComplete="off"
          className={INPUT}
          data-autofocus
        />
      </Field>

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-secondary">حوزه فعالیت</p>
        <div role="group" aria-label="حوزه‌های پیشنهادی" className="flex flex-wrap gap-1.5">
          {B2B_INDUSTRY_SUGGESTIONS.map((option) => (
            <ChipToggle
              key={option}
              isSelected={industry === option}
              onClick={() => setIndustry(industry === option ? '' : option)}
            >
              {option}
            </ChipToggle>
          ))}
        </div>
        <input
          aria-label="حوزه دیگر"
          placeholder="یا حوزه دیگری بنویسید"
          value={isSuggestedIndustry ? '' : industry}
          onChange={(event) => setIndustry(event.target.value)}
          className={`${INPUT} mt-2`}
        />
      </div>

      <Field label="شماره تماس یا لینک" htmlFor={`${id}-contact`}>
        <input
          id={`${id}-contact`}
          dir="auto"
          value={contact}
          onChange={(event) => setContact(event.target.value)}
          autoComplete="off"
          className={INPUT}
        />
      </Field>

      <DuplicateWarning name={companyName} contact={contact} />

      <Field label="توضیح کوتاه" htmlFor={`${id}-description`} hint="چرا این شرکت مشتری خوبی است؟">
        <textarea
          id={`${id}-description`}
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={TEXTAREA}
        />
      </Field>
    </FormShell>
  )
}

// ---------------------------------------------------------------------------
// Tab 2: urgent customer from a page or the website
// ---------------------------------------------------------------------------

const CUSTOMER_SOURCES: readonly LeadSource[] = ['instagram', 'bale', 'telegram', 'website']

function CustomerForm({ onDone }: { onDone: () => void }) {
  const { create } = useApp()
  const currentUser = useCurrentUser()
  const toast = useToast()
  const copyReferral = useReferralCopy()
  const today = useToday()
  const id = useId()
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [source, setSource] = useState<LeadSource | null>(null)
  const [request, setRequest] = useState('')
  const [errors, setErrors] = useState<{ name?: string; source?: string }>({})
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    const trimmedName = name.trim()
    const nextErrors = {
      name: trimmedName ? undefined : 'نام مشتری را وارد کنید.',
      source: source ? undefined : 'منبع ورودی را انتخاب کنید.',
    }
    setErrors(nextErrors)
    if (!trimmedName || !source) return

    setIsSaving(true)
    try {
      const ownerId = defaultContactOwnerIdForCreator(currentUser.id)
      const lead = await create('leads', {
        track: 'b2c',
        stage: 'call_queue',
        isUrgent: true,
        source,
        contactName: trimmedName,
        phone: contact.trim(),
        request: request.trim(),
        assigneeId: ownerId,
        contactOwnerId: ownerId,
        followUpDate: today,
        estimatedValue: null,
        rejectionReason: null,
        referredAt: null,
        reorderReminderDate: null,
        note: '',
        ...orderFieldDefaults(),
      })
      // The saved lead is copied and stamped, exactly as from the sales desk.
      toast.success(`مشتری «${trimmedName}» ثبت شد.`, {
        label: 'کپی کارت ارجاع',
        onClick: async () => {
          await copyReferral(lead)
        },
      })
      onDone()
    } catch {
      toast.error('ثبت مشتری انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  return (
    <FormShell onSubmit={handleSubmit} onCancel={onDone} submitLabel="ثبت مشتری" isSaving={isSaving}>
      <Field label="نام مشتری" htmlFor={`${id}-name`} isRequired error={errors.name}>
        <input
          id={`${id}-name`}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setErrors((current) => ({ ...current, name: undefined }))
          }}
          aria-invalid={Boolean(errors.name)}
          autoComplete="off"
          className={INPUT}
          data-autofocus
        />
      </Field>

      <Field label="شماره تماس یا آیدی" htmlFor={`${id}-contact`}>
        <input
          id={`${id}-contact`}
          dir="auto"
          value={contact}
          onChange={(event) => setContact(event.target.value)}
          autoComplete="off"
          className={INPUT}
        />
      </Field>

      <DuplicateWarning name={name} contact={contact} />

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-secondary">
          منبع ورودی<span className="ms-1 text-tone-crimson-text">*</span>
        </p>
        <div role="group" aria-label="منبع ورودی" className="flex flex-wrap gap-1.5">
          {CUSTOMER_SOURCES.map((option) => (
            <ChipToggle
              key={option}
              isSelected={source === option}
              onClick={() => {
                setSource(option)
                setErrors((current) => ({ ...current, source: undefined }))
              }}
            >
              {LEAD_SOURCE_LABELS[option]}
            </ChipToggle>
          ))}
        </div>
        {errors.source && (
          <p role="alert" className="mt-1.5 text-xs text-tone-crimson-text">
            {errors.source}
          </p>
        )}
      </div>

      <Field label="شرح اولیه سفارش" htmlFor={`${id}-request`}>
        <textarea
          id={`${id}-request`}
          rows={3}
          value={request}
          onChange={(event) => setRequest(event.target.value)}
          className={TEXTAREA}
        />
      </Field>
    </FormShell>
  )
}

// ---------------------------------------------------------------------------
// Tab 3: content idea, straight into the first stage
// ---------------------------------------------------------------------------

function IdeaForm({ onDone }: { onDone: () => void }) {
  const { create, openContent } = useApp()
  const currentUser = useCurrentUser()
  const toast = useToast()
  const id = useId()
  const [title, setTitle] = useState('')
  const [track, setTrack] = useState<ContentTrack>('reels')
  const [platforms, setPlatforms] = useState<ContentPlatform[]>([...DEFAULT_PLATFORMS.reels])
  const [note, setNote] = useState('')
  const [referenceLink, setReferenceLink] = useState('')
  const [errors, setErrors] = useState<{ title?: string; platforms?: string; referenceLink?: string }>({})
  const [isSaving, setIsSaving] = useState(false)

  // Platforms do not depend on the track: only untouched defaults follow it.
  const changeTrack = (next: ContentTrack) => {
    const isUntouched =
      platforms.length === DEFAULT_PLATFORMS[track].length &&
      platforms.every((platform) => DEFAULT_PLATFORMS[track].includes(platform))
    setTrack(next)
    if (isUntouched) setPlatforms([...DEFAULT_PLATFORMS[next]])
  }

  const togglePlatform = (platform: ContentPlatform) => {
    setPlatforms((current) =>
      current.includes(platform)
        ? current.filter((candidate) => candidate !== platform)
        : [...current, platform],
    )
    setErrors((current) => ({ ...current, platforms: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    const trimmedTitle = title.trim()
    const reference = checkLinkInput(referenceLink, false, REFERENCE_LINK_LABEL)
    const nextErrors = {
      title: trimmedTitle ? undefined : 'عنوان ایده را وارد کنید.',
      platforms: platforms.length ? undefined : 'دست‌کم یک پلتفرم انتخاب کنید.',
      referenceLink: reference.ok ? undefined : reference.error,
    }
    setErrors(nextErrors)
    if (nextErrors.title || nextErrors.platforms || !reference.ok) return

    setIsSaving(true)
    try {
      const draft = {
        ...createEmptyDraft(track, currentUser.id),
        title: trimmedTitle,
        platforms,
        note,
        referenceLink: reference.url ?? '',
      }
      const item = await create('content', draftToNewContent(draft))
      toast.success(`ایده «${trimmedTitle}» به ستون اول بورد اضافه شد.`, {
        label: 'باز کردن کارت',
        onClick: () => openContent(item.id),
      })
      onDone()
    } catch {
      toast.error('ثبت ایده انجام نشد. دوباره تلاش کنید.')
      setIsSaving(false)
    }
  }

  return (
    <FormShell onSubmit={handleSubmit} onCancel={onDone} submitLabel="ثبت ایده" isSaving={isSaving}>
      <Field label="عنوان ایده" htmlFor={`${id}-title`} isRequired error={errors.title}>
        <input
          id={`${id}-title`}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value)
            setErrors((current) => ({ ...current, title: undefined }))
          }}
          aria-invalid={Boolean(errors.title)}
          autoComplete="off"
          className={INPUT}
          data-autofocus
        />
      </Field>

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-secondary">مسیر</p>
        <SegmentedControl
          label="مسیر"
          isFullWidth
          value={track}
          onChange={changeTrack}
          options={[
            { value: 'reels', label: CONTENT_TRACK_LABELS.reels },
            { value: 'text', label: CONTENT_TRACK_LABELS.text },
          ]}
        />
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-secondary">
          پلتفرم‌ها<span className="ms-1 text-tone-crimson-text">*</span>
        </p>
        <div role="group" aria-label="پلتفرم‌ها" className="flex flex-wrap gap-1.5">
          {PLATFORM_ORDER.map((platform) => (
            <ChipToggle
              key={platform}
              isSelected={platforms.includes(platform)}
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
          track === 'text' && <p className="mt-1.5 text-xs text-ink-muted">{STORY_PLATFORM_HINT}</p>
        )}
      </div>

      <Field label={REFERENCE_LINK_LABEL} htmlFor={`${id}-reference`} error={errors.referenceLink}>
        <input
          id={`${id}-reference`}
          dir="ltr"
          type="url"
          inputMode="url"
          value={referenceLink}
          onChange={(event) => {
            setReferenceLink(event.target.value)
            setErrors((current) => ({ ...current, referenceLink: undefined }))
          }}
          aria-invalid={Boolean(errors.referenceLink)}
          autoComplete="off"
          className={`${INPUT} text-start`}
        />
      </Field>

      <Field label="یادداشت الهام" htmlFor={`${id}-note`}>
        <textarea
          id={`${id}-note`}
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className={TEXTAREA}
        />
      </Field>
    </FormShell>
  )
}
