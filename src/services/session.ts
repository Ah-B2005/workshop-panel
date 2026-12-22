import { findUser } from '../constants/team'
import type { User, UserId } from '../types'
import { toEnglishDigits } from '../utils/format'
import { formatSupabaseError, isSupabaseConfigured, supabase } from './supabase'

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

// ---------------------------------------------------------------------------
// Supabase Auth (active only when VITE_SUPABASE_URL + PUBLISHABLE_KEY are set)
// ---------------------------------------------------------------------------

export function isSupabaseAuthActive(): boolean {
  return isSupabaseConfigured() && supabase !== null
}

/** Resolves the authenticated Supabase user to our 3-member roster via `public.team_profiles`. */
export async function fetchTeamProfileUser(authUserId: string): Promise<User | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('team_profiles')
    .select('member_key')
    .eq('user_id', authUserId)
    .maybeSingle()
  if (error || !data || typeof data.member_key !== 'string') return null
  return findUser(data.member_key)
}

export async function hydrateSupabaseSession(): Promise<User | null> {
  if (!supabase) return null
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.user) return null
  return fetchTeamProfileUser(data.session.user.id)
}

export type SupabaseSignInResult = { ok: true; user: User } | { ok: false; error: string }

export async function signInWithSupabaseEmail(email: string, password: string): Promise<SupabaseSignInResult> {
  if (!supabase) return { ok: false, error: 'پیکربندی سرور کامل نیست.' }
  const normalizedEmail = email.trim()
  if (!normalizedEmail || !password) {
    return { ok: false, error: 'ایمیل و رمز عبور را وارد کنید.' }
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  })
  if (error || !data.user) {
    return { ok: false, error: formatSupabaseError(error, 'ایمیل یا رمز عبور نادرست است.') }
  }
  const member = await fetchTeamProfileUser(data.user.id)
  if (!member) {
    await supabase.auth.signOut().catch(() => undefined)
    return { ok: false, error: 'این حساب کاربری به یکی از اعضای تیم متصل نشده است.' }
  }
  return { ok: true, user: member }
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return
  await supabase.auth.signOut()
}

export async function changeSupabasePassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!supabase) {
    return { ok: false, error: 'تغییر رمز عبور فقط در حالت ابری فعال است.' }
  }
  if (!currentPassword || !newPassword) {
    return { ok: false, error: 'همه فیلدها الزامی هستند.' }
  }
  if (newPassword.length < 8) {
    return { ok: false, error: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.' }
  }
  if (newPassword === currentPassword) {
    return { ok: false, error: 'رمز عبور جدید باید با رمز فعلی متفاوت باشد.' }
  }

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser()
    const email = userData.user?.email
    if (userError || !email) {
      return { ok: false, error: 'نشست کاربری معتبر نیست. دوباره وارد شوید.' }
    }

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email,
      password: currentPassword,
    })
    if (verifyError) {
      if (/invalid login credentials/i.test(verifyError.message)) {
        return { ok: false, error: 'رمز عبور فعلی اشتباه است.' }
      }
      return {
        ok: false,
        error: formatSupabaseError(verifyError, 'بررسی رمز عبور فعلی انجام نشد. دوباره تلاش کنید.'),
      }
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })
    if (updateError) {
      if (/same password|different from the old/i.test(updateError.message)) {
        return { ok: false, error: 'رمز عبور جدید باید با رمز فعلی متفاوت باشد.' }
      }
      if (/password.*(at least|short|weak|length)/i.test(updateError.message)) {
        return { ok: false, error: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.' }
      }
      return {
        ok: false,
        error: formatSupabaseError(updateError, 'تغییر رمز عبور انجام نشد. دوباره تلاش کنید.'),
      }
    }

    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatSupabaseError(error, 'تغییر رمز عبور انجام نشد. دوباره تلاش کنید.') }
  }
}

export function onSupabaseAuthChange(listener: (user: User | null) => void): () => void {
  if (!supabase) return () => undefined
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!session?.user) {
      listener(null)
      return
    }
    void fetchTeamProfileUser(session.user.id).then(listener).catch(() => listener(null))
  })
  return () => {
    data.subscription.unsubscribe()
  }
}
