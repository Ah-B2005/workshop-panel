import type { EditorId, SalesContactOwnerId, User, UserId } from '../types'

export const TEAM: readonly User[] = [
  {
    id: 'beik',
    name: 'بیک‌محمدلو',
    role: 'pm',
    focus: 'سناریو، ترند و ارتباط با کارفرما',
  },
  {
    id: 'davari',
    name: 'داوری',
    role: 'member',
    focus: 'فروش شرکتی، مالی و تدوین',
  },
  {
    id: 'jahangiri',
    name: 'جهانگیری',
    role: 'member',
    focus: 'انتشار محتوا، تحلیل و تدوین',
  },
]

export const TEAM_IDS: readonly UserId[] = TEAM.map((user) => user.id)

/** Workflow owners from the team's division of work (SPEC.md, section 1). Used for automatic handoffs. */
export const SCRIPT_AND_REVIEW_OWNER: UserId = 'beik'
export const UPLOAD_OWNER: UserId = 'jahangiri'
export const B2B_FOLLOW_UP_OWNER: SalesContactOwnerId = 'davari'
/** Keeps the ledger. Owner of records the system creates by itself, e.g. a month's default retainer. */
export const FINANCE_OWNER: UserId = 'davari'
/**
 * Speaks with the workshop and the client: follows up every lead `در انتظار کارگاه` and records the client's
 * settlements. Internal only, never rendered as a title.
 */
export const EMPLOYER_LIAISON: UserId = 'beik'
/** Batch 4: runs پشتیبانی سایت day to day (with the project manager); the ledger keeper never sees it. */
export const SITE_SUPPORT_OWNER: UserId = 'jahangiri'
export const EDITOR_IDS: readonly EditorId[] = ['davari', 'jahangiri']

export function isEditorId(id: string | null | undefined): id is EditorId {
  return EDITOR_IDS.some((editorId) => editorId === id)
}

/**
 * Internal only, like `role`: never rendered. Used by the PM-only view and by the edit permissions
 * (`utils/permissions.ts`), where the project manager may change every assigned record.
 */
const PM_ID: UserId = 'beik'

/** The project manager, by both role and id. */
export function isPmMember(user: User | null | undefined): boolean {
  return user?.role === 'pm' && user.id === PM_ID
}

export function findUser(id: string | null | undefined): User | null {
  return TEAM.find((user) => user.id === id) ?? null
}

export function getUserName(id: UserId): string {
  return findUser(id)?.name ?? '—'
}
