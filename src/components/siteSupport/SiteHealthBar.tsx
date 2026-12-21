import { CalendarClock, DatabaseBackup, Globe, Pencil, ServerCog } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { SITE_HEALTH_LABELS, WEBSITE_SECURITY_NOTICE } from '../../constants/labels'
import { useApp } from '../../context/useApp'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../hooks/useToast'
import { useToday } from '../../hooks/useToday'
import type { ISODate, SiteHealth } from '../../types'
import { toPersianDigits } from '../../utils/format'
import { formatJalali, nowISO } from '../../utils/jalali'
import {
  checkSiteHealthDraft,
  daysSinceBackup,
  renewalCountdown,
  type RenewalCountdown,
  type SiteHealthDraft,
  type SiteHealthErrors,
} from '../../utils/siteSupport'
import { DialogHeader, Modal } from '../Dialog'
import { JalaliDatePicker } from '../JalaliDatePicker'
import { StatusPill, type PillTone } from '../StatusPill'
import { buttonClass, CARD, Field, INPUT } from '../ui'
import { ExternalLinkChip } from '../website/WebsiteParts'

const RENEWAL_TONES: Record<RenewalCountdown['tone'], PillTone> = {
  ok: 'emerald',
  warning: 'amber',
  overdue: 'rose',
  unset: 'slate',
}

/**
 * The health bar of پشتیبانی سایت: `لینک سایت`, the two renewals (amber within 30 days, rose once passed),
 * `آخرین بکاپ` with `ثبت بکاپ امروز`, and `ویرایش وضعیت سایت`. Dates and links only: never a password.
 */
export function SiteHealthBar() {
  const { data, updateSettings, getSignedInUser } = useApp()
  const { canEditSiteHealth, ensureCanEditSiteHealth } = usePermissions()
  const toast = useToast()
  const today = useToday()
  const [isEditing, setIsEditing] = useState(false)
  const health = data.settings.siteHealth
  const domain = renewalCountdown(health?.domainRenewalDate, today)
  const host = renewalCountdown(health?.hostRenewalDate, today)
  const backupAge = daysSinceBackup(health, today)

  /** Writes a new health record over the STORED one, with an undo that restores exactly what was there. */
  const save = async (next: Omit<SiteHealth, 'updatedAt' | 'updatedBy'>, message: string): Promise<boolean> => {
    const actor = getSignedInUser()
    if (!actor || !ensureCanEditSiteHealth()) return false
    let before: SiteHealth | undefined
    try {
      await updateSettings((current) => {
        before = current.siteHealth
        return { siteHealth: { ...next, updatedAt: nowISO(), updatedBy: actor.id } }
      })
    } catch {
      toast.error('ذخیره انجام نشد. دوباره تلاش کنید.')
      return false
    }
    const previous = before
    toast.success(message, {
      label: 'بازگردانی',
      onClick: async () => {
        if (!ensureCanEditSiteHealth()) return
        try {
          await updateSettings({ siteHealth: previous })
        } catch {
          toast.error('بازگردانی انجام نشد. دوباره تلاش کنید.')
        }
      },
    })
    return true
  }

  const logBackup = () => {
    if (health?.lastBackupDate === today) return
    void save({ ...stripMeta(health), lastBackupDate: today }, 'بکاپ امروز ثبت شد.')
  }

  return (
    <section aria-label="وضعیت سایت" className={`${CARD} flex flex-wrap items-stretch gap-x-6 gap-y-3 p-3 sm:p-4`}>
      <HealthItem icon={Globe} label={SITE_HEALTH_LABELS.siteUrl} hasDivider>
        {health?.siteUrl ? (
          <ExternalLinkChip url={health.siteUrl} label={displayHost(health.siteUrl)} />
        ) : (
          <span className="text-xs text-ink-muted">ثبت نشده</span>
        )}
      </HealthItem>
      <HealthItem icon={CalendarClock} label={SITE_HEALTH_LABELS.domainRenewal} hasDivider>
        <RenewalValue date={health?.domainRenewalDate} countdown={domain} />
      </HealthItem>
      <HealthItem icon={ServerCog} label={SITE_HEALTH_LABELS.hostRenewal} hasDivider>
        <RenewalValue date={health?.hostRenewalDate} countdown={host} />
      </HealthItem>
      <HealthItem icon={DatabaseBackup} label={SITE_HEALTH_LABELS.lastBackup}>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
          {health?.lastBackupDate ? (
            <>
              {formatJalali(health.lastBackupDate, 'short')}
              <StatusPill tone={backupAge === 0 ? 'emerald' : backupAge !== null && backupAge > 7 ? 'amber' : 'slate'}>
                {backupAge === 0 ? 'امروز' : toPersianDigits(`${backupAge} روز پیش`)}
              </StatusPill>
            </>
          ) : (
            <span className="text-ink-muted">ثبت نشده</span>
          )}
        </span>
      </HealthItem>
      {canEditSiteHealth && (
        <div className="ms-auto flex flex-wrap items-center gap-2 border-s border-edge-subtle ps-4">
          <button
            type="button"
            onClick={logBackup}
            disabled={health?.lastBackupDate === today}
            className={buttonClass('secondary', 'sm')}
          >
            <DatabaseBackup aria-hidden className="size-3.5" />
            {SITE_HEALTH_LABELS.logBackup}
          </button>
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className={`${buttonClass('ghost', 'sm')} border border-edge`}
          >
            <Pencil aria-hidden className="size-3.5" />
            {SITE_HEALTH_LABELS.edit}
          </button>
        </div>
      )}
      {isEditing && canEditSiteHealth && (
        <SiteHealthModal
          health={health}
          onClose={() => setIsEditing(false)}
          onSave={async (next) => {
            const isSaved = await save(next, 'وضعیت سایت ذخیره شد.')
            if (isSaved) setIsEditing(false)
            return isSaved
          }}
        />
      )}
    </section>
  )
}

function stripMeta(health: SiteHealth | undefined): Omit<SiteHealth, 'updatedAt' | 'updatedBy'> {
  if (!health) return {}
  const rest: SiteHealth = { ...health }
  delete rest.updatedAt
  delete rest.updatedBy
  return rest
}

/** `example.com` from `https://www.example.com/...`, for a short chip. */
function displayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function HealthItem({
  icon: Icon,
  label,
  hasDivider = false,
  children,
}: {
  icon: typeof Globe
  label: string
  hasDivider?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={`flex min-w-0 items-center gap-2.5 ${hasDivider ? 'md:border-e md:border-edge-subtle md:pe-6' : ''}`}
    >
      <span className="studio-keycap flex size-8 shrink-0 items-center justify-center rounded-lg border border-edge bg-subtle text-ink-muted">
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-ink-muted">{label}</p>
        <div className="min-h-6">{children}</div>
      </div>
    </div>
  )
}

function RenewalValue({ date, countdown }: { date: ISODate | undefined; countdown: RenewalCountdown }) {
  if (countdown.tone === 'unset') return <span className="text-xs text-ink-muted">ثبت نشده</span>
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
      {date && formatJalali(date, 'short')}
      <StatusPill tone={RENEWAL_TONES[countdown.tone]}>{countdown.label}</StatusPill>
    </span>
  )
}

function SiteHealthModal({
  health,
  onClose,
  onSave,
}: {
  health: SiteHealth | undefined
  onClose: () => void
  onSave: (next: Omit<SiteHealth, 'updatedAt' | 'updatedBy'>) => Promise<boolean>
}) {
  const titleId = useId()
  const id = useId()
  const [draft, setDraft] = useState<SiteHealthDraft>(() => ({
    siteUrl: health?.siteUrl ?? '',
    domainRenewalDate: health?.domainRenewalDate ?? null,
    hostRenewalDate: health?.hostRenewalDate ?? null,
    lastBackupDate: health?.lastBackupDate ?? null,
  }))
  const [errors, setErrors] = useState<SiteHealthErrors>({})
  const [isSaving, setIsSaving] = useState(false)
  const today = useToday()

  const set = <K extends keyof SiteHealthDraft>(key: K, value: SiteHealthDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return
    const check = checkSiteHealthDraft(draft)
    if (!check.ok) {
      setErrors(check.errors)
      return
    }
    setIsSaving(true)
    const isSaved = await onSave(check.health)
    if (!isSaved) setIsSaving(false)
  }

  return (
    <Modal labelledBy={titleId} onRequestClose={onClose}>
      <DialogHeader titleId={titleId} title={SITE_HEALTH_LABELS.edit} onClose={onClose} />
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto px-5 py-5">
          <Field label={SITE_HEALTH_LABELS.siteUrl} htmlFor={`${id}-url`} error={errors.siteUrl}>
            <input
              id={`${id}-url`}
              dir="ltr"
              type="url"
              inputMode="url"
              value={draft.siteUrl}
              onChange={(event) => set('siteUrl', event.target.value)}
              aria-invalid={Boolean(errors.siteUrl)}
              autoComplete="off"
              className={`${INPUT} text-start`}
              data-autofocus
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <JalaliDatePicker
              label={SITE_HEALTH_LABELS.domainRenewal}
              value={draft.domainRenewalDate}
              onChange={(value) => set('domainRenewalDate', value)}
              isClearable
              error={errors.domainRenewalDate}
            />
            <JalaliDatePicker
              label={SITE_HEALTH_LABELS.hostRenewal}
              value={draft.hostRenewalDate}
              onChange={(value) => set('hostRenewalDate', value)}
              isClearable
              error={errors.hostRenewalDate}
            />
          </div>
          <JalaliDatePicker
            label={SITE_HEALTH_LABELS.lastBackup}
            value={draft.lastBackupDate}
            onChange={(value) => set('lastBackupDate', value)}
            max={today}
            isClearable
            error={errors.lastBackupDate}
          />
          <p className="rounded-lg bg-tone-amber-bg px-3 py-2 text-xs leading-6 text-tone-amber-text">{WEBSITE_SECURITY_NOTICE}</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-edge bg-subtle px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className={buttonClass('ghost')}>
            انصراف
          </button>
          <button type="submit" disabled={isSaving} className={buttonClass('primary')}>
            ذخیره
          </button>
        </div>
      </form>
    </Modal>
  )
}
