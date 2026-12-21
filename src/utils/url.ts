const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/i
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:'])
/**
 * Invisible characters that can hide a dangerous scheme, e.g. `java\tscript:` or a right-to-left mark:
 * C0/C1 controls, soft hyphen, zero-width and bidi marks, word joiners, the BOM. Ordinary spaces are NOT
 * here: a space inside an address means it is not one.
 */
// eslint-disable-next-line no-control-regex -- these characters are exactly what is being removed
const INVISIBLE_CHARACTERS = /[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g

/**
 * Turns what a user typed into a safe external link, or `null` when it cannot be one.
 * Outer whitespace is trimmed; any whitespace left inside (`فایل خام.com`) means it is not an address.
 * Adds `https://` when no protocol is given. Only `http:` and `https:` are allowed, so `javascript:`,
 * `data:` and similar schemes are always refused.
 */
export function normalizeExternalUrl(raw: string | null | undefined): string | null {
  const cleaned = (raw ?? '').trim().replace(INVISIBLE_CHARACTERS, '').trim()
  if (!cleaned || /\s/.test(cleaned)) return null

  let candidate = cleaned
  if (candidate.startsWith('//')) candidate = `https:${candidate}`
  else if (!SCHEME_PATTERN.test(candidate)) candidate = `https://${candidate}`

  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return null
  }

  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null
  const isRealHost = url.hostname === 'localhost' || url.hostname.includes('.')
  return isRealHost ? url.href : null
}

export type UrlCheck = { ok: true; url: string | undefined } | { ok: false; error: string }

/** `name:` at the start, unless digits follow (`instagram.com:443/...` is a host and a port, not a scheme). */
const STRICT_SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):(?!\d)/i
/** A real top-level domain: letters (`com`, `ir`) or an internationalised one (`xn--...`). */
const TOP_LEVEL_DOMAIN = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/i

/**
 * The strict check for the links of a content card (reference, raw, final and publish links).
 * Empty input is fine and means "no link" (`url: undefined`). Otherwise the address must be `http(s)`, carry
 * no space and no login (`user:pass@`), and name a real domain with a dot and a top-level domain, so
 * `localhost`, bare words and IP numbers are refused. A bare domain gets `https://`.
 */
export function normalizeAndValidateUrl(raw: string | null | undefined): UrlCheck {
  const cleaned = (raw ?? '').trim().replace(INVISIBLE_CHARACTERS, '').trim()
  if (!cleaned) return { ok: true, url: undefined }
  if (/\s/.test(cleaned)) return { ok: false, error: 'لینک نباید فاصله داشته باشد.' }

  let candidate = cleaned
  if (candidate.startsWith('//')) candidate = `https:${candidate}`
  else if (!STRICT_SCHEME_PATTERN.test(candidate)) candidate = `https://${candidate}`

  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return { ok: false, error: 'لینک معتبر نیست.' }
  }

  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    return { ok: false, error: 'فقط لینک صفحه‌های وب پذیرفته می‌شود.' }
  }
  // Checked on the text too: `new URL` drops an empty login (`https://@host`), which is still not a plain link.
  const authority = candidate.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0]
  if (url.username || url.password || authority.includes('@')) {
    return { ok: false, error: 'لینک نباید اطلاعات ورود داشته باشد.' }
  }
  const labels = url.hostname.split('.')
  if (labels.length < 2 || labels.some((label) => !label) || !TOP_LEVEL_DOMAIN.test(labels[labels.length - 1])) {
    return { ok: false, error: 'لینک کامل نیست؛ دامنه باید پسوند داشته باشد.' }
  }
  return { ok: true, url: url.href }
}

/**
 * Strict URL check for rendering & backup validation: accepts only safe `http://` or `https://` URLs
 * (rejects `javascript:`, `data:`, `vbscript:`, etc.). Supports bare hostnames (`example.com/x`) normalized to
 * `https://` while blocking any non-http(s) scheme.
 */
export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  const cleaned = (raw ?? '').trim().replace(INVISIBLE_CHARACTERS, '').trim()
  if (!cleaned) return false
  const schemeMatch = SCHEME_PATTERN.exec(cleaned)
  if (schemeMatch && !ALLOWED_PROTOCOLS.has(`${schemeMatch[1].toLowerCase()}:`)) {
    // Allow `host:port` (e.g. `example.com:8080/...`) if digits follow the colon; otherwise refuse the scheme.
    if (!/^[a-z][a-z0-9+.-]*:\d/i.test(cleaned)) return false
  }
  return normalizeExternalUrl(cleaned) !== null
}

/** The address to link to, or `null` when a stored value is not a safe link (it is then shown as text only). */
export function safeHref(value: string | null | undefined): string | null {
  const check = normalizeAndValidateUrl(value)
  return check.ok && check.url ? check.url : null
}

/** Attributes for every link that leaves the app. */
export const EXTERNAL_LINK_PROPS = { target: '_blank', rel: 'noopener noreferrer' } as const
