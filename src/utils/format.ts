const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** For layouts that style the unit apart from the number. Otherwise use `formatToman()`. */
export const TOMAN_UNIT = 'تومان'

const THOUSANDS_SEPARATOR = '٬'
const DECIMAL_SEPARATOR = '٫'

// Isolates keep a sign on the correct side of a number inside RTL text.
const LTR_ISOLATE = '\u2066'
const POP_ISOLATE = '\u2069'

/** Replaces every Latin or Arabic digit with its Persian counterpart. */
export function toPersianDigits(value: string | number): string {
  return String(value)
    .replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)])
    .replace(/[٠-٩]/g, (digit) => PERSIAN_DIGITS[ARABIC_DIGITS.indexOf(digit)])
}

/** Replaces every Persian or Arabic digit with its Latin counterpart. */
export function toEnglishDigits(value: string | number): string {
  return String(value)
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
}

/** `1500000` -> `۱٬۵۰۰٬۰۰۰`. Keeps up to `maxDecimals` decimal places. */
export function formatNumber(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '—'

  const [integerPart, decimalPart = ''] = Math.abs(value).toFixed(maxDecimals).split('.')
  const grouped = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS_SEPARATOR)
  const decimals = decimalPart.replace(/0+$/, '')
  const text = toPersianDigits(decimals ? `${grouped}${DECIMAL_SEPARATOR}${decimals}` : grouped)

  const isNegative = value < 0 && /[1-9]/.test(integerPart + decimals)
  return isNegative ? `${LTR_ISOLATE}−${text}${POP_ISOLATE}` : text
}

/** Always shows the sign: `+۱۲۰`, `−۳۵`, `۰`. */
export function formatSignedNumber(value: number, maxDecimals = 0): string {
  if (!Number.isFinite(value)) return '—'
  if (value > 0) return `${LTR_ISOLATE}+${formatNumber(value, maxDecimals)}${POP_ISOLATE}`
  return formatNumber(value, maxDecimals)
}

/** `1500000` -> `۱٬۵۰۰٬۰۰۰ تومان`. Missing amounts render as a dash. */
export function formatToman(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—'
  return `${formatNumber(amount, 0)} ${TOMAN_UNIT}`
}

export interface PercentChange {
  /** e.g. `+۱۲٪` */
  text: string
  direction: 'up' | 'down' | 'flat'
}

/** Change from `previous` to `current`. `null` when there is no base to compare with. */
export function getPercentChange(current: number, previous: number): PercentChange | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null
  const percent = Math.round(((current - previous) / Math.abs(previous)) * 100)
  return {
    text: `${formatSignedNumber(percent)}٪`,
    direction: percent > 0 ? 'up' : percent < 0 ? 'down' : 'flat',
  }
}

/**
 * Parses what a user typed into a numeric field. Accepts Persian, Arabic and Latin digits,
 * thousands separators and a trailing `تومان`. Returns `null` for empty or invalid text, never `NaN`.
 */
export function parseNumericInput(value: string): number | null {
  const normalized = toEnglishDigits(value)
    .replace(/تومان/g, '')
    // Separators, spaces, zero-width characters and bidi marks.
    .replace(/[٬،,\s\u200B-\u200F\u2066-\u2069]/g, '')
    .replace(/٫/g, '.')
    .replace(/−/g, '-')

  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(normalized)) return null

  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

/** Folds the differences that make Persian search miss: Arabic ي/ك, digits, half-spaces, case. */
export function normalizeSearchText(value: string): string {
  return toEnglishDigits(value)
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200C\u200F\u200E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}
