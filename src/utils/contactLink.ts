import { toEnglishDigits, toPersianDigits } from './format'
import { normalizeExternalUrl } from './url'

/**
 * A lead's contact field may hold a phone number, an email, a social handle or a link. Each gets its own safe
 * action: a phone becomes a `tel:` link (Latin digits), an email a `mailto:` link, a handle is copied on click,
 * and only something that really looks like a web address goes through `normalizeExternalUrl()`. A phone
 * number is never turned into a URL.
 */

export type ContactLink =
  | { kind: 'phone'; href: string; display: string }
  | { kind: 'email'; href: string; display: string }
  | { kind: 'handle'; handle: string; display: string }
  | { kind: 'url'; href: string; display: string }
  | { kind: 'text'; display: string }

// Separators people type inside phone numbers, plus bidi and zero-width marks.
const PHONE_SEPARATORS = /[\s\-–—.()\u200B-\u200F\u2066-\u2069]/g
const PHONE_PATTERN = /^\+?\d{7,15}$/
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/
const HANDLE_PATTERN = /^@[A-Za-z0-9_.]{2,64}$/
const URL_HINT = /^(https?:\/\/|www\.)|^[^\s@]+\.[a-z]{2,}(\/\S*)?$/i

/** Social sites, where the account in the path matters more than the host. */
const SOCIAL_HOSTS = new Set([
  't.me',
  'telegram.me',
  'instagram.com',
  'wa.me',
  'x.com',
  'twitter.com',
  'linkedin.com',
  'facebook.com',
  'youtube.com',
  'aparat.com',
  'eitaa.com',
  'ble.ir',
  'rubika.ir',
])
/** LinkedIn and YouTube put a kind before the account: `linkedin.com/company/acme`. */
const ACCOUNT_PREFIXES = new Set(['in', 'company', 'school', 'c', 'channel', 'user'])

/** `t.me/myshop` for a social profile; the bare host for any other site. */
function displayUrl(href: string): string {
  const url = new URL(href)
  const host = url.host.replace(/^www\./, '').toLowerCase()
  if (!SOCIAL_HOSTS.has(host)) return host
  const segments = url.pathname.split('/').filter(Boolean)
  const account = ACCOUNT_PREFIXES.has(segments[0] ?? '') && segments[1] ? `${segments[0]}/${segments[1]}` : segments[0]
  return account ? `${host}/${account}` : host
}

export function parseContact(raw: string | null | undefined): ContactLink | null {
  const value = (raw ?? '').trim()
  if (!value) return null

  const digits = toEnglishDigits(value).replace(PHONE_SEPARATORS, '')
  if (PHONE_PATTERN.test(digits)) {
    return { kind: 'phone', href: `tel:${digits}`, display: toPersianDigits(digits) }
  }

  if (EMAIL_PATTERN.test(value)) return { kind: 'email', href: `mailto:${value}`, display: value }

  if (HANDLE_PATTERN.test(value)) return { kind: 'handle', handle: value, display: value }

  if (URL_HINT.test(value)) {
    const href = normalizeExternalUrl(value)
    if (href) return { kind: 'url', href, display: displayUrl(href) }
  }

  return { kind: 'text', display: toPersianDigits(value) }
}
