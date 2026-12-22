import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Dual-mode Supabase client.
 * - Configured (browser with VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY):
 *   returns a live client using ONLY the public publishable key.
 * - Unconfigured (offline / Node test suites):
 *   returns `null` without crashing, so `db.ts` and `session.ts` fall back cleanly to local mode.
 *
 * Access uses exact `import.meta.env.VITE_*` properties so Vite statically inlines them at build time,
 * guarded with optional chaining so Node type-stripping never throws.
 */

function readSupabaseUrl(): string {
  try {
    const raw = import.meta.env?.VITE_SUPABASE_URL
    return typeof raw === 'string' ? raw.trim() : ''
  } catch {
    return ''
  }
}

function readSupabasePublishableKey(): string {
  try {
    const raw = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY
    return typeof raw === 'string' ? raw.trim() : ''
  } catch {
    return ''
  }
}

const SUPABASE_URL = readSupabaseUrl()
const SUPABASE_PUBLISHABLE_KEY = readSupabasePublishableKey()

/** True only when both public Supabase env vars are non-empty and look valid. */
export function isSupabaseConfigured(): boolean {
  return (
    SUPABASE_URL.length > 0 &&
    SUPABASE_PUBLISHABLE_KEY.length > 0 &&
    /^https?:\/\//i.test(SUPABASE_URL) &&
    !SUPABASE_PUBLISHABLE_KEY.startsWith('sb_secret_')
  )
}

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null

/** Maps common Supabase/network errors to concise Persian messages for UI feedback. */
export function formatSupabaseError(error: unknown, fallback = 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.'): string {
  if (!error) return fallback
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string'
          ? (error as { message: string }).message
          : ''

  if (/invalid login credentials/i.test(message)) return 'ایمیل یا رمز عبور نادرست است.'
  if (/email not confirmed/i.test(message)) return 'ایمیل حساب کاربری هنوز تایید نشده است.'
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return 'دسترسی به سرور امکان‌پذیر نیست. اتصال اینترنت را بررسی کنید.'
  }
  if (/row-level security|permission denied|violates row-level/i.test(message)) {
    return 'این تغییر برای حساب فعلی مجاز نیست.'
  }
  if (/too many requests|rate limit/i.test(message)) {
    return 'تعداد تلاش‌ها زیاد بوده است. چند لحظه صبر کنید و دوباره امتحان کنید.'
  }
  return fallback
}
