/**
 * The panel never stores passwords or logins (CLAUDE.md, Safety & Privacy). Every form that takes free text
 * about pages, hosting or domains (پروژه سایت, پایگاه دانش) checks it here before saving. One list, so the
 * modules can never drift apart.
 *
 * JavaScript's `\b` does not see Persian letters as word characters, so Persian words get explicit letter
 * boundaries: `قرمز` (red), `ترمز` (brake) and `رمزارز` (crypto) are ordinary words, not credentials.
 */

/** No Persian letter (or zero-width non-joiner) right before / right after. */
const FA_START = '(?<![\\u0600-\\u06FF\\u200C])'
const FA_END = '(?![\\u0600-\\u06FF\\u200C])'
const GAP = '[\\s\\u200C]'

/** A possessive or plural ending, e.g. `پسوردش`, `رمز عبورها`. */
const SUFFIX = `(?:${GAP}?(?:ها|های|ش|ی|تان|مان|شان))?`

/** What a `رمز` guards when it means a login: `رمز عبور`, `رمز هاست`, `رمز سی‌پنل`, ... */
const CREDENTIAL_NOUNS = `(?:عبور|ورود|ادمین|هاست|دامنه|پیج|اکانت|سی${GAP}*پنل)`

const PASSWORD_LIKE_PATTERNS: readonly RegExp[] = [
  // Persian words that only ever mean a password: پسورد، گذرواژه، کلمه عبور / کلمه‌ی عبور.
  new RegExp(`${FA_START}(?:پسورد|گذرواژه|کلمه${GAP}*(?:ی${GAP}*)?عبور)${SUFFIX}${FA_END}`),
  // رمز next to what it unlocks (رمز عبور، رمز هاست) or before a value (رمز: ..., رمز=...).
  new RegExp(`${FA_START}رمز(?:${GAP}*${CREDENTIAL_NOUNS}${SUFFIX}${FA_END}|\\s*[:=：])`),
  // Latin: password, passwd, pwd, or `pass: ...` / `pass=...`.
  /password|passwd|\bpwd\b|\bpass\s*[:=]/i,
  // A login written into a link: https://name:secret@host
  /\/\/[^\s/@:]+:[^\s/@]+@/,
]

export const PASSWORD_GUARD_ERROR =
  'این متن شبیه رمز عبور یا اطلاعات ورود است؛ این‌ها هرگز در پنل ثبت نمی‌شوند.'

/** True when any of the texts looks like it carries a password or a login. */
export function containsPasswordLikeText(...texts: readonly (string | null | undefined)[]): boolean {
  return texts.some((text) => Boolean(text) && PASSWORD_LIKE_PATTERNS.some((pattern) => pattern.test(text ?? '')))
}

/**
 * Smart non-blocking Wiki warning detector. Uses explicit Persian letter boundaries (`\u0621-\u06FF\u200C`)
 * and strips the safe phrase `بدون رمز`, so ordinary words like `قرمز` (red filament), `ترمز`, `compass`,
 * `bypass`, or `بدون رمز` never false-positive.
 */
const WIKI_FA_START = '(?<![\\u0621-\\u06FF\\u200C])'
const WIKI_FA_END = '(?![\\u0621-\\u06FF\\u200C])'
const CREDENTIAL_WARNING_PATTERNS: readonly RegExp[] = [
  new RegExp(
    `${WIKI_FA_START}(?:رمز(?:${GAP}+عبور)?|پسورد|پسوورد|کلمه${GAP}*(?:ی${GAP}*)?عبور|گذرواژه|توکن)${WIKI_FA_END}`,
  ),
  /\b(?:password|passwd|api[\s_-]?key|access[\s_-]?token|secret[\s_-]?key|otp)\b/i,
  /\bpass\s*[:=]/i,
  /\/\/[^\s/@:]+:[^\s/@]+@/,
]

export function containsCredentialWarning(...texts: readonly (string | null | undefined)[]): boolean {
  return texts.some((raw) => {
    if (!raw) return false
    const cleaned = raw.replace(/بدون[\s\u200C]+رمز/g, ' ')
    return CREDENTIAL_WARNING_PATTERNS.some((pattern) => pattern.test(cleaned))
  })
}
