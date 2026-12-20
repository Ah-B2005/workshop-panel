import type { ISODate, Lead, LostReason } from '../types'
import { isActive } from './entities'
import { toEnglishDigits } from './format'
import { parseISO, toISODate } from './jalali'
import { resolveLostInfo } from './salesWorkflow'

/**
 * The non-blocking duplicate warning of `+ معرفی شرکت جدید` and `+ معرفی مشتری جدید`: does this company or
 * customer already exist (in the inbox, the pipeline, or `بایگانی ناموفق`)? Pure, and it never returns a
 * figure: only the matched name, why it matched, and a day.
 */

const ZERO_WIDTH = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g

/** `ي`→`ی`, `ك`→`ک`, no ZWNJ or other zero-width marks, single spaces, lower case. */
export function normalizePersianMatch(value: string): string {
  return value
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(ZERO_WIDTH, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** Persian and Arabic digits to ASCII, punctuation and spaces stripped, lower case. */
export function normalizeContactMatch(value: string): string {
  return toEnglishDigits(value)
    .replace(ZERO_WIDTH, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
}

/** A name to compare: also without spaces, so `کارگاه‌ها`, `کارگاه ها` and `کارگاهها` meet. */
function nameKey(value: string): string {
  return normalizePersianMatch(value).replace(/\s/g, '')
}

export const MIN_NAME_MATCH = 3
export const MIN_PHONE_DIGITS = 7
export const MIN_HANDLE_LENGTH = 4

type ContactKey = { kind: 'phone' | 'handle'; value: string }

/**
 * A phone number (at least 7 digits; `+98`, `0098` and the leading `0` all meet on the national number) or a
 * handle (at least 4 characters; a link counts by its last path segment, `@` dropped).
 */
export function contactMatchKey(value: string): ContactKey | null {
  const raw = toEnglishDigits(value).trim()
  if (!raw) return null
  const digits = raw.replace(/[\s\-().+/]/g, '')
  if (/^\d+$/.test(digits)) {
    if (digits.length < MIN_PHONE_DIGITS) return null
    const national = digits.replace(/^0098/, '').replace(/^98(?=9\d{9}$)/, '').replace(/^0+/, '')
    return { kind: 'phone', value: national }
  }
  const lastSegment = raw.split('?')[0].split('/').filter(Boolean).pop() ?? raw
  const handle = normalizeContactMatch(lastSegment)
  return handle.length >= MIN_HANDLE_LENGTH ? { kind: 'handle', value: handle } : null
}

export type DuplicateReason = 'name' | 'phone' | 'handle'

export interface DuplicateMatch {
  leadId: string
  name: string
  reason: DuplicateReason
  /** The day it was archived, or the day it was recorded. */
  date: ISODate | null
  /** Set when the match sits in `بایگانی ناموفق`. */
  lostReason: LostReason | null
}

function localDay(timestamp: string): ISODate | null {
  const date = parseISO(timestamp)
  return date ? toISODate(date) : null
}

function leadNames(lead: Lead): string[] {
  return lead.track === 'b2b' ? [lead.companyName, lead.contactName] : [lead.contactName]
}

/**
 * Live leads (any stage, the archive included; never the trash) whose name or contact matches what is being
 * typed. Contact matches come first. `excludeId` skips the record being edited.
 */
export function findDuplicateLeads(
  leads: readonly Lead[],
  query: { name: string; contact: string },
  options: { excludeId?: string; limit?: number } = {},
): DuplicateMatch[] {
  const { excludeId, limit = 3 } = options
  const queryName = nameKey(query.name)
  const queryContact = contactMatchKey(query.contact)
  const hasName = queryName.length >= MIN_NAME_MATCH
  if (!hasName && !queryContact) return []

  const matches: DuplicateMatch[] = []
  for (const lead of leads) {
    if (!isActive(lead) || lead.id === excludeId) continue
    const contact = contactMatchKey(lead.phone)
    const reason: DuplicateReason | null =
      queryContact && contact && contact.kind === queryContact.kind && contact.value === queryContact.value
        ? queryContact.kind
        : hasName && leadNames(lead).some((name) => nameKey(name) === queryName)
          ? 'name'
          : null
    if (!reason) continue
    const isLost = lead.stage === 'lost'
    const info = isLost ? resolveLostInfo(lead) : null
    matches.push({
      leadId: lead.id,
      name: leadNames(lead)[0].trim() || 'بدون نام',
      reason,
      date: info?.lostAt ?? localDay(lead.createdAt),
      lostReason: info?.reason ?? null,
    })
  }
  return matches.sort((a, b) => Number(a.reason === 'name') - Number(b.reason === 'name')).slice(0, limit)
}
