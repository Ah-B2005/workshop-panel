import { findUser } from '../constants/team'
import type { User, UserId } from '../types'
import { toEnglishDigits } from '../utils/format'

/**
 * Local demo sign-in. Only the member's id is stored, never the passcode.
 * Replace this whole file with real authentication before the panel holds real data (SPEC.md, section 5).
 * Storage can be unavailable (private modes, blocked site data): every access fails soft, so the app then
 * simply asks to sign in again instead of crashing.
 */

/** Exported so other open tabs can follow a sign-out or a member switch (`storage` events). */
export const SESSION_KEY = 'workshop-panel:session'

/** Standalone UI theme key, kept outside app state and JSON backups. Default is light. */
export const THEME_KEY = 'ui-theme'
export type UiTheme = 'light' | 'dark'

export function readStoredTheme(): UiTheme {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function saveStoredTheme(theme: UiTheme): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Storage is blocked: keep theme in memory for this session only.
  }
}

export function applyTheme(theme: UiTheme): void {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('dark', theme === 'dark')
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = theme === 'dark' ? '#0e0e0d' : '#f3f2ee'
}

export function initTheme(): UiTheme {
  const theme = readStoredTheme()
  applyTheme(theme)
  return theme
}

/** Shared demo passcode for local testing, shown openly on the login screen. */
export const DEMO_PASSCODE = '1234'

export function isPasscodeValid(input: string): boolean {
  return toEnglishDigits(input).trim() === DEMO_PASSCODE
}

// The member signed in on this page right now. Work that finishes later (a save, an undo pressed in a toast)
// acts, and is checked, as whoever is signed in when it runs, never as whoever was when it started. Kept apart
// from storage, which can be blocked: the member then stays signed in for this page only.
let pageMember: User | null = null

export function getPageMember(): User | null {
  return pageMember
}

/** Called by the app on every sign-in, switch, sign-out and change made in another tab. */
export function rememberPageMember(user: User | null): void {
  pageMember = user
}

export function readSessionUser(): User | null {
  try {
    return findUser(localStorage.getItem(SESSION_KEY))
  } catch {
    return null
  }
}

export function saveSessionUser(userId: UserId): void {
  try {
    localStorage.setItem(SESSION_KEY, userId)
  } catch {
    // Storage is blocked: the member stays signed in for this page only.
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    // Nothing stored that could be cleared.
  }
}
