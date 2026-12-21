import { Eraser, RotateCcw } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { useApp, useCurrentUser } from '../context/useApp'
import { useToast } from '../hooks/useToast'
import { db } from '../services/db'
import { DB_VERSION } from '../services/schema'
import { createSeedDatabase } from '../services/seed'
import type { Database } from '../types'
import {
  backupFileName,
  CLEAN_START_NOTE,
  createBackupPayload,
  createCleanDatabase,
  keepSiteData,
  parseBackup,
  serializeBackup,
  type BackupParseResult,
} from '../utils/backup'
import { downloadTextFile } from '../utils/csvExport'
import { canAccessSiteSupport, canResetDemoData, canUseFullBackup } from '../utils/permissions'
import { SITE_SUPPORT_TITLE } from '../constants/labels'
import { ReplaceDialog, RestoreDialog, type DataToolActions } from './DataTools'

/**
 * `پشتیبان‌گیری`, `بازیابی از پشتیبان`, `ریست داده‌های آزمایشی` and `پاکسازی برای شروع واقعی`. The menus
 * (desktop profile popover, mobile `بیشتر` drawer) only call `actions`; `dialogs` (the file input and the
 * confirmations) is rendered at the root of the layout, so closing a menu never unmounts them.
 */

/** A backup larger than this is not a backup of this app. */
const MAX_BACKUP_BYTES = 25 * 1024 * 1024

type ReplaceKind = 'demo' | 'clean'

function isQuotaError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22)
  )
}

export function useDataTools(): { actions: DataToolActions; dialogs: ReactNode } {
  const { data, replaceData, navigate, getSignedInUser } = useApp()
  const currentUser = useCurrentUser()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [pendingRestore, setPendingRestore] = useState<Extract<BackupParseResult, { ok: true }> | null>(null)
  const [replaceKind, setReplaceKind] = useState<ReplaceKind | null>(null)

  const canBackup = canUseFullBackup(currentUser)
  const canResetDemo = canResetDemoData(currentUser)
  const canAccessSite = canAccessSiteSupport(currentUser)
  // Auto-close any open DataTools confirmation modal immediately on member switch (zero effects).
  if (pendingRestore && !canBackup) setPendingRestore(null)
  if (replaceKind === 'clean' && !canBackup) setReplaceKind(null)
  if (replaceKind === 'demo' && !canResetDemo) setReplaceKind(null)
  /** Checked again at the moment of the action, with the member signed in then (after a switch of member). */
  const mayUseBackup = () => canUseFullBackup(getSignedInUser())
  const mayResetDemo = () => canResetDemoData(getSignedInUser())
  /** A member who does not see پشتیبانی سایت replaces everything but the site (checked live from storage). */
  const withSiteGuard = async (next: Database): Promise<Database> => {
    if (canAccessSiteSupport(getSignedInUser())) return next
    const latest = await db.load()
    return keepSiteData(next, latest)
  }

  const exportBackup = (): boolean => {
    if (!mayUseBackup()) return false
    try {
      downloadTextFile(backupFileName(), serializeBackup(createBackupPayload(data)), 'application/json;charset=utf-8')
      toast.success('فایل پشتیبان ذخیره شد.')
      return true
    } catch {
      toast.error('ساخت فایل پشتیبان انجام نشد. دوباره تلاش کنید.')
      return false
    }
  }

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Cleared at once, so choosing the same file again still fires a change.
    event.target.value = ''
    if (!file || !mayUseBackup()) return
    if (file.size > MAX_BACKUP_BYTES) {
      toast.error('این فایل برای پشتیبان این پنل بیش از حد بزرگ است.')
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      toast.error('خواندن فایل انجام نشد. دوباره تلاش کنید.')
      return
    }
    const result = parseBackup(text)
    if (!mayUseBackup()) return
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setPendingRestore(result)
  }

  /**
   * The one write, through `AppContext.replaceData` (pending deep links are dropped, the member stays signed
   * in). On any failure the stored data stays exactly as it was.
   */
  const replaceWith = async (database: Database, success: string): Promise<boolean> => {
    try {
      await replaceData(database)
      navigate('dashboard')
      toast.success(success)
      return true
    } catch (error) {
      toast.error(
        isQuotaError(error)
          ? 'فضای ذخیره‌سازی مرورگر پر است؛ کاری انجام نشد و داده‌های فعلی دست‌نخورده ماند.'
          : 'ذخیره انجام نشد؛ داده‌های فعلی دست‌نخورده ماند.',
      )
      return false
    }
  }

  const confirmReplace = async (kind: ReplaceKind) => {
    if (kind === 'clean' && !mayUseBackup()) return
    if (kind === 'demo' && !mayResetDemo()) return
    const actorId = getSignedInUser()?.id ?? currentUser.id
    const isDone =
      kind === 'demo'
        ? await replaceWith(createSeedDatabase(DB_VERSION), 'داده‌های آزمایشی دوباره بارگذاری شد.')
        : await replaceWith(
            await withSiteGuard(createCleanDatabase(data, actorId)),
            `${CLEAN_START_NOTE}؛ آماده شروع کار واقعی.`,
          )
    if (isDone) setReplaceKind(null)
  }

  const actions: DataToolActions = {
    canUseFullBackup: canBackup,
    canResetDemoData: canResetDemo,
    exportBackup: () => void exportBackup(),
    chooseBackupFile: () => {
      if (mayUseBackup()) inputRef.current?.click()
    },
    openDemoReset: () => {
      if (mayResetDemo()) setReplaceKind('demo')
    },
    openCleanStart: () => {
      if (mayUseBackup()) setReplaceKind('clean')
    },
  }

  const dialogs = (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFile}
        tabIndex={-1}
        aria-hidden
        className="hidden"
      />
      {pendingRestore && canBackup && (
        <RestoreDialog
          result={pendingRestore}
          onClose={() => setPendingRestore(null)}
          onConfirm={async () => {
            if (!mayUseBackup()) return
            const isDone = await replaceWith(await withSiteGuard(pendingRestore.database), 'پشتیبان بازیابی شد.')
            if (isDone) setPendingRestore(null)
          }}
        />
      )}
      {replaceKind === 'demo' && canResetDemo && (
        <ReplaceDialog
          title="ریست داده‌های آزمایشی"
          confirmLabel="بارگذاری داده‌های نمونه"
          confirmIcon={RotateCcw}
          onBackup={canBackup ? exportBackup : undefined}
          onClose={() => setReplaceKind(null)}
          onConfirm={() => confirmReplace('demo')}
        >
          <p>همه داده‌های فعلی پنل با داده‌های نمونه آزمایشی جایگزین می‌شود:</p>
          <ul className="list-disc space-y-1 ps-5 text-ink-secondary">
            <li>
              {canAccessSite
                ? `محتوا، سرنخ‌ها و سفارش‌ها، مالی، کارها، جلسه‌ها، پایگاه دانش و ${SITE_SUPPORT_TITLE}`
                : 'محتوا، سرنخ‌ها و سفارش‌ها، مالی، کارها، جلسه‌ها و پایگاه دانش'}
            </li>
            <li>تاریخ‌های نمونه نسبت به امروز چیده می‌شوند</li>
          </ul>
          <p className="text-ink-secondary">حساب فعلی وارد می‌ماند.</p>
        </ReplaceDialog>
      )}
      {replaceKind === 'clean' && canBackup && (
        <ReplaceDialog
          title="پاکسازی برای شروع واقعی"
          confirmLabel="پاکسازی کامل"
          confirmIcon={Eraser}
          onBackup={exportBackup}
          onClose={() => setReplaceKind(null)}
          onConfirm={() => confirmReplace('clean')}
        >
          <p>همه داده‌های آزمایشی پاک می‌شود تا تیم کار واقعی را از صفر ثبت کند:</p>
          <ul className="list-disc space-y-1 ps-5 text-ink-secondary">
            <li>محتوا، سرنخ‌ها و سفارش‌ها، هزینه‌ها، حق‌الزحمه‌های ثبت‌شده، کارها، جلسه‌ها و آمار</li>
            <li>روز آفیش بدون تاریخ و عنوان می‌ماند، با چک‌لیست استاندارد تیک‌نخورده</li>
            {canAccessSite && <li>{SITE_SUPPORT_TITLE} خالی می‌شود: درخواست‌ها، آرشیو و وضعیت سایت</li>}
          </ul>
          <p className="text-ink-secondary">
            می‌ماند: سه عضو تیم، حق‌الزحمه ثابت قرارداد و یادداشت «خلاصه تعهدات قرارداد». حساب فعلی هم وارد می‌ماند.
          </p>
        </ReplaceDialog>
      )}
    </>
  )

  return { actions, dialogs }
}
