import {
  WIKI_CATEGORIES,
  WIKI_SECURITY_NOTICE,
  WIKI_SECURITY_NOTICE_DAVARI,
} from '../constants/labels'
import { EMPLOYER_LIAISON, isPmMember, TEAM_IDS } from '../constants/team'
import type { User, UserId, WikiArticle, WikiCategory, WikiVisibility } from '../types'
import { canAccessSiteSupport, hasFullSalesAccess } from './permissions'

/**
 * Pure 3-role visibility, category hard-floors, and ownership governance for `پایگاه دانش` (Batch 5C).
 * Zero React imports so every rule is Node-testable across all 3 time zones.
 */

export const WIKI_VISIBILITIES: readonly WikiVisibility[] = [
  'all',
  'sales_team',
  'site_social_team',
  'beik_only',
]

/** Default visibility when a legacy note has no stored `visibility`. Never defaults sensitive categories to `'all'`. */
function defaultVisibilityForCategory(category: WikiCategory): WikiVisibility {
  if (category === 'contract') return 'beik_only'
  if (category === 'call_script') return 'sales_team'
  if (category === 'site_docs') return 'site_social_team'
  return 'all'
}

/**
 * Resolves the effective visibility of a Wiki note with hard category floors:
 * - `contract` → ALWAYS `'beik_only'`
 * - `call_script` → ONLY `'sales_team'` or `'beik_only'`
 * - `site_docs` → ONLY `'site_social_team'` or `'beik_only'`
 */
export function resolveWikiVisibility(
  note: Pick<WikiArticle, 'category' | 'visibility'>,
): WikiVisibility {
  const raw = note.visibility
  if (note.category === 'contract') return 'beik_only'
  if (note.category === 'call_script') {
    return raw === 'beik_only' ? 'beik_only' : 'sales_team'
  }
  if (note.category === 'site_docs') {
    return raw === 'beik_only' ? 'beik_only' : 'site_social_team'
  }
  if (raw === 'all' || raw === 'sales_team' || raw === 'site_social_team' || raw === 'beik_only') {
    return raw
  }
  return defaultVisibilityForCategory(note.category)
}

/** Missing/invalid `createdBy` on legacy notes is treated as `'beik'` so non-admins cannot modify them. */
export function resolveWikiCreator(note: Pick<WikiArticle, 'createdBy'> | { createdBy?: UserId | null }): UserId {
  return note.createdBy && TEAM_IDS.includes(note.createdBy) ? note.createdBy : EMPLOYER_LIAISON
}

/** Categories a member may view or create notes in. */
export function getVisibleWikiCategories(user: User | null | undefined): WikiCategory[] {
  if (!user) return []
  if (isPmMember(user)) return [...WIKI_CATEGORIES]
  return WIKI_CATEGORIES.filter((category) => {
    if (category === 'contract') return false
    if (category === 'call_script') return hasFullSalesAccess(user)
    if (category === 'site_docs') return canAccessSiteSupport(user)
    return true
  })
}

/** Valid visibility choices for a member + category (enforces both category hard-floors and member scope). */
export function getAllowedWikiVisibilities(
  user: User | null | undefined,
  category: WikiCategory,
): WikiVisibility[] {
  if (!user) return []
  if (!getVisibleWikiCategories(user).includes(category)) return []
  if (isPmMember(user)) {
    if (category === 'contract') return ['beik_only']
    if (category === 'call_script') return ['sales_team', 'beik_only']
    if (category === 'site_docs') return ['site_social_team', 'beik_only']
    return ['all', 'sales_team', 'site_social_team', 'beik_only']
  }
  // داوری (sales, no site)
  if (hasFullSalesAccess(user)) {
    if (category === 'call_script') return ['sales_team']
    return ['all', 'sales_team']
  }
  // جهانگیری (site & social, no full sales)
  if (category === 'site_docs') return ['site_social_team']
  return ['all', 'site_social_team']
}

/** Coerces a visibility choice to the closest valid floor for the given member & category. */
export function coerceWikiVisibility(
  user: User | null | undefined,
  category: WikiCategory,
  preferred: WikiVisibility,
): WikiVisibility {
  const allowed = getAllowedWikiVisibilities(user, category)
  if (allowed.includes(preferred)) return preferred
  return allowed[0] ?? defaultVisibilityForCategory(category)
}

export function canViewWikiNote(
  user: User | null | undefined,
  note: Pick<WikiArticle, 'category' | 'visibility'>,
): boolean {
  if (!user) return false
  if (isPmMember(user)) return true
  const visibility = resolveWikiVisibility(note)
  if (visibility === 'beik_only') return false
  if (visibility === 'sales_team') return hasFullSalesAccess(user)
  if (visibility === 'site_social_team') return canAccessSiteSupport(user)
  return true
}

export function canCreateWikiNote(
  user: User | null | undefined,
  category: WikiCategory,
  visibility: WikiVisibility,
): boolean {
  return getAllowedWikiVisibilities(user, category).includes(visibility)
}

/**
 * Edit / soft-delete / restore governance:
 * - بیک‌محمدلو: any note.
 * - داوری & جهانگیری: ONLY their own non-pinned notes that they are allowed to view.
 */
export function canEditWikiNote(
  user: User | null | undefined,
  note: Pick<WikiArticle, 'category' | 'visibility' | 'createdBy' | 'isPinned'>,
): boolean {
  if (!user || !canViewWikiNote(user, note)) return false
  if (isPmMember(user)) return true
  return !note.isPinned && resolveWikiCreator(note) === user.id
}

export const canDeleteWikiNote = canEditWikiNote
export const canRestoreWikiNote = canEditWikiNote

export function canPinWikiNote(user: User | null | undefined): boolean {
  return isPmMember(user)
}

export function canPurgeWikiNote(user: User | null | undefined): boolean {
  return isPmMember(user)
}

/** Server-style validation for creating or editing a Wiki note. Returns a Persian error or `null`. */
export function validateWikiNoteInput(
  user: User | null | undefined,
  draft: { category: WikiCategory; visibility: WikiVisibility },
  existingNote?: Pick<WikiArticle, 'category' | 'visibility' | 'createdBy' | 'isPinned'> | null,
): string | null {
  if (!user) return 'ابتدا وارد پنل شوید.'
  if (existingNote && !canEditWikiNote(user, existingNote)) {
    return existingNote.isPinned
      ? 'یادداشت‌های سنجاق‌شده فقط توسط بیک‌محمدلو ویرایش می‌شوند.'
      : 'فقط یادداشت‌های خودتان قابل ویرایش هستند.'
  }
  if (!getVisibleWikiCategories(user).includes(draft.category)) {
    return 'این دسته برای شما در دسترس نیست.'
  }
  if (!getAllowedWikiVisibilities(user, draft.category).includes(draft.visibility)) {
    return 'سطح دسترسی انتخاب‌شده با این دسته سازگار نیست.'
  }
  return null
}

/** Role-safe security banner: داوری NEVER sees `هاست` or `دامنه`. */
export function wikiSecurityNoticeFor(user: User | null | undefined): string {
  return canAccessSiteSupport(user) ? WIKI_SECURITY_NOTICE : WIKI_SECURITY_NOTICE_DAVARI
}

/** Role-safe non-blocking amber warning when credential keywords are typed in the Wiki form. */
export function wikiCredentialWarningFor(user: User | null | undefined): string {
  if (canAccessSiteSupport(user)) {
    return 'هشدار امنیتی: به نظر می‌رسد این متن شامل عبارت مرتبط با رمز عبور یا اطلاعات ورود است. هیچ رمز عبور پیج، هاست، دامنه یا توکنی را ذخیره نکنید.'
  }
  return 'هشدار امنیتی: به نظر می‌رسد این متن شامل عبارت مرتبط با رمز عبور یا اطلاعات ورود است. هیچ رمز عبور یا اطلاعات ورود پیج و کانال‌ها را ذخیره نکنید.'
}
