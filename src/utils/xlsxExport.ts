/**
 * Dependency-free OOXML `.xlsx` writer with a unified executive RTL design system across all 4 workbooks
 * (all 8 sheets): `جدول انتشار`, `دفتر مالی ماهانه`, `گزارش بازه‌ای`, and `پکیج جامع ماهانه کارفرما`.
 *
 * Strictly OOXML-compliant (zero Excel repair warnings):
 * - 8-char uppercase ARGB colors only (never `#` or 6-char hex).
 * - Reserved fills: `fills[0] = none`, `fills[1] = gray125`, custom solid fills from `fillId="2"`.
 * - Exact `xl/styles.xml` order: `numFmts → fonts → fills → borders → cellStyleXfs → cellXfs → cellStyles`.
 * - Exact worksheet order: `sheetPr → sheetViews → sheetFormatPr → cols → sheetData → mergeCells → pageMargins → pageSetup`.
 * - Landscape print fit-to-width (`fitToPage="1"` + `fitToWidth="1" fitToHeight="0"`).
 * - Native RTL paragraph direction (`readingOrder="2"`) on all Persian/mixed styles.
 * - Never sets `indent` on `horizontal="center"` styles.
 * - Writes stub styled cells for every cell inside a `mergeCells` range so borders & fills span cleanly.
 * - Every monetary value, count, and percent remains a real Excel numeric cell (`SUM()` formulas with cached values).
 */
import { downloadBlob, neutralizeFormula } from './csvExport'

// ---------------------------------------------------------------------------
// Sheet model & style catalog
// ---------------------------------------------------------------------------

export type XlsxStyle =
  | 'text'
  | 'wrap'
  | 'header'
  | 'money'
  | 'percent'
  | 'totalText'
  | 'totalMoney'
  | 'title'
  | 'label'
  | 'headerReels'
  | 'headerStory'
  | 'headerTelegram'
  | 'headerBale'
  | 'headerLinks'
  | 'deltaUp'
  | 'deltaDown'
  | 'deltaFlat'
  | 'baselineText'
  | 'baselineCount'
  | 'count'
  | 'totalCount'
  | 'centerText'
  | 'subHeader'
  | 'highlightText'
  | 'highlightMoney'
  | 'statusSettled'
  | 'statusPending'
  | 'statusNeutral'
  | 'spacer'
  | 'countRight'
  | 'mutedText'
  | 'mutedCount'
  | 'mutedMoney'

/** Internal zebra-stripe alternate style keys (paired with white data styles). */
type InternalStyle =
  | XlsxStyle
  | 'default'
  | 'textAlt'
  | 'wrapAlt'
  | 'moneyAlt'
  | 'percentAlt'
  | 'countAlt'
  | 'centerTextAlt'
  | 'countRightAlt'

export interface XlsxSumCell {
  sum: { column: number; fromRow: number; toRow: number }
  cached: number
  style?: XlsxStyle
}

export type XlsxCell =
  | string
  | number
  | null
  | { text: string; style?: XlsxStyle }
  | { number: number; style?: XlsxStyle }
  | XlsxSumCell

export interface XlsxSheet {
  name: string
  rows: readonly (readonly XlsxCell[])[]
  frozenRows?: number
  merges?: readonly string[]
  /** Optional per-column minimum widths (in Excel character units). */
  minWidths?: readonly (number | undefined)[]
}

/**
 * Style indices into `CELL_XFS`.
 * Note: `headerReels`, `headerStory`, `headerTelegram`, `headerBale`, and `headerLinks` all share the unified
 * Slate-800 executive header style (`header`) — zero mismatched rainbow pastel headers anywhere.
 */
const STYLE_INDEX: Record<InternalStyle, number> = {
  default: 0,
  text: 1,
  wrap: 2,
  header: 3,
  money: 4,
  percent: 5,
  totalText: 6,
  totalMoney: 7,
  title: 8,
  label: 9,
  headerReels: 3,
  headerStory: 3,
  headerTelegram: 3,
  headerBale: 3,
  headerLinks: 3,
  deltaUp: 10,
  deltaDown: 11,
  deltaFlat: 12,
  baselineText: 13,
  baselineCount: 14,
  count: 15,
  totalCount: 16,
  centerText: 17,
  subHeader: 18,
  highlightText: 19,
  highlightMoney: 20,
  statusSettled: 21,
  statusPending: 22,
  statusNeutral: 23,
  spacer: 0,
  // Alternating zebra (Slate-50 `FFF8FAFC`) variants
  textAlt: 24,
  wrapAlt: 25,
  moneyAlt: 26,
  percentAlt: 27,
  countAlt: 28,
  centerTextAlt: 29,
  // Precision polish styles: right-aligned LTR count & muted inactive month row
  countRight: 30,
  countRightAlt: 31,
  mutedText: 32,
  mutedCount: 33,
  mutedMoney: 34,
}

const ZEBRA_ALT: Partial<Record<XlsxStyle, InternalStyle>> = {
  text: 'textAlt',
  wrap: 'wrapAlt',
  money: 'moneyAlt',
  percent: 'percentAlt',
  count: 'countAlt',
  centerText: 'centerTextAlt',
  countRight: 'countRightAlt',
}

export const MIN_COLUMN_WIDTH = 12
export const MAX_COLUMN_WIDTH = 64
const MIN_MONEY_COLUMN_WIDTH = 18
const SHEET_NAME_MAX = 31

// ---------------------------------------------------------------------------
// Cells and text
// ---------------------------------------------------------------------------

/**
 * Drops characters XML 1.0 cannot carry: C0 controls (except tab/LF/CR), lone UTF-16 surrogates,
 * and non-characters U+FFFE / U+FFFF.
 */
export function stripInvalidXmlChars(value: string): string {
  let result = ''
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += value[i] + value[i + 1]
        i += 1
      }
      continue
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue
    if (code === 0xfffe || code === 0xffff) continue
    if (code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) result += value[i]
  }
  return result
}

export function sanitizeCellText(value: string): string {
  return neutralizeFormula(stripInvalidXmlChars(value))
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Zero-based column index to its letters: 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
  let name = ''
  let rest = Math.max(0, Math.floor(index)) + 1
  while (rest > 0) {
    const remainder = (rest - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    rest = Math.floor((rest - 1) / 26)
  }
  return name
}

function columnIndexFromName(letters: string): number {
  let result = 0
  for (const ch of letters) result = result * 26 + (ch.charCodeAt(0) - 64)
  return result - 1
}

function finiteNumber(value: number): number {
  return Number.isFinite(value) ? value : 0
}

/** A total: `SUM()` over the rows with a cached value, or a plain `0` when there is no row to sum. */
export function sumCell(
  column: number,
  fromRow: number,
  toRow: number,
  cached: number,
  style: XlsxStyle = 'totalMoney',
): XlsxCell {
  if (toRow < fromRow) return { number: 0, style }
  return { sum: { column, fromRow, toRow }, cached: finiteNumber(cached), style }
}

function isSumCell(cell: XlsxCell): cell is XlsxSumCell {
  return typeof cell === 'object' && cell !== null && 'sum' in cell
}

function cellBaseStyle(cell: XlsxCell): XlsxStyle | null {
  if (cell === null) return null
  if (typeof cell === 'string') return /[\n\r]/.test(cell) ? 'wrap' : 'text'
  if (typeof cell === 'number') return 'money'
  if (isSumCell(cell)) return cell.style ?? 'totalMoney'
  if ('text' in cell) {
    const s = cell.style ?? 'text'
    return s === 'text' && /[\n\r]/.test(cell.text) ? 'wrap' : s
  }
  return cell.style ?? 'money'
}

function isMoneyStyle(style: XlsxStyle | null): boolean {
  return style === 'money' || style === 'totalMoney' || style === 'highlightMoney' || style === 'mutedMoney'
}

function cellXml(cell: XlsxCell, ref: string, useAlt: boolean): string {
  if (cell === null) return ''
  const resolveStyle = (style: XlsxStyle): number => {
    const alt = useAlt ? ZEBRA_ALT[style] : undefined
    return STYLE_INDEX[alt ?? style]
  }
  if (typeof cell === 'string') return textCellXml(cell, ref, 'text', useAlt)
  if (typeof cell === 'number') return `<c r="${ref}" s="${resolveStyle('money')}"><v>${finiteNumber(cell)}</v></c>`
  if (isSumCell(cell)) {
    const column = columnName(cell.sum.column)
    const style = resolveStyle(cell.style ?? 'totalMoney')
    return `<c r="${ref}" s="${style}"><f>SUM(${column}${cell.sum.fromRow}:${column}${cell.sum.toRow})</f><v>${finiteNumber(cell.cached)}</v></c>`
  }
  if ('text' in cell) return textCellXml(cell.text, ref, cell.style ?? 'text', useAlt)
  return `<c r="${ref}" s="${resolveStyle(cell.style ?? 'money')}"><v>${finiteNumber(cell.number)}</v></c>`
}

function textCellXml(text: string, ref: string, style: XlsxStyle, useAlt: boolean): string {
  const clean = sanitizeCellText(text)
  const effective: XlsxStyle = style === 'text' && /[\n\r]/.test(clean) ? 'wrap' : style
  const applied = (useAlt ? ZEBRA_ALT[effective] : undefined) ?? effective
  return `<c r="${ref}" t="inlineStr" s="${STYLE_INDEX[applied]}"><is><t xml:space="preserve">${escapeXml(clean)}</t></is></c>`
}

/** Parses merge ranges (`A1:G1`) into row -> list of { startCol, endCol }. */
interface MergeSpan {
  startRow: number
  endRow: number
  startCol: number
  endCol: number
}

function parseMerges(merges: readonly string[]): MergeSpan[] {
  const spans: MergeSpan[] = []
  for (const ref of merges) {
    const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(ref)
    if (!m) continue
    spans.push({
      startCol: columnIndexFromName(m[1]),
      startRow: Number(m[2]),
      endCol: columnIndexFromName(m[3]),
      endRow: Number(m[4]),
    })
  }
  return spans
}

// ---------------------------------------------------------------------------
// Widths and conservative Persian row heights
// ---------------------------------------------------------------------------

function displayLength(cell: XlsxCell): number {
  if (cell === null) return 0
  if (typeof cell === 'string') return longestLine(cell)
  if (typeof cell === 'number') return groupedLength(cell)
  if (isSumCell(cell)) return groupedLength(cell.cached)
  if ('text' in cell) return cell.style === 'title' ? 0 : longestLine(cell.text)
  return groupedLength(cell.number)
}

function longestLine(text: string): number {
  return Math.max(0, ...text.split('\n').map((line) => [...line].length))
}

function groupedLength(value: number): number {
  const digits = String(Math.trunc(Math.abs(finiteNumber(value)))).length
  return digits + Math.floor((digits - 1) / 3) + (value < 0 ? 1 : 0) + 4
}

export function columnWidths(
  rows: readonly (readonly XlsxCell[])[],
  minWidths?: readonly (number | undefined)[],
): number[] {
  const count = Math.max(minWidths?.length ?? 0, ...rows.map((row) => row.length))
  const widths: number[] = []
  for (let column = 0; column < count; column += 1) {
    let longest = 0
    let hasMoney = false
    for (const row of rows) {
      const cell = row[column] ?? null
      longest = Math.max(longest, displayLength(cell))
      if (isMoneyStyle(cellBaseStyle(cell))) hasMoney = true
    }
    const baseMin = hasMoney ? MIN_MONEY_COLUMN_WIDTH : MIN_COLUMN_WIDTH
    const minWidth = Math.max(baseMin, minWidths?.[column] ?? 0)
    widths.push(Math.min(MAX_COLUMN_WIDTH, Math.max(minWidth, longest + 3)))
  }
  return widths
}

function cellTextForHeight(cell: XlsxCell): string | null {
  if (cell === null) return null
  if (typeof cell === 'string') return cell
  if (typeof cell === 'object' && 'text' in cell) return cell.text
  return null
}

/** Visual width of a line in Excel column units for `Segoe UI 10.5pt`. */
function visualLineWidth(line: string): number {
  let width = 0
  for (const ch of line) {
    const code = ch.charCodeAt(0)
    width += code <= 0x7f ? 0.78 : 1.05
  }
  return width
}

/**
 * Character-class-aware row height estimator for `Segoe UI 10.5pt`:
 * - Single-line data rows stay crisp at `24pt` (totals `26pt`, highlight `27pt`, headers `28pt`, title `34pt`).
 * - Multi-line rows scale proportionally (`nonEmptyLines * 15.5 + emptyLines * 6 + 8`).
 * - Empty separator lines (`\n\n`) count at `6pt` instead of a full text line.
 */
function rowHeightOf(
  row: readonly XlsxCell[],
  rowNumber: number,
  widths: readonly number[],
  merges: readonly MergeSpan[],
): number {
  const styles = row.map((cell) => cellBaseStyle(cell)).filter((s): s is XlsxStyle => s !== null)
  if (styles.length === 0) return 11 // borderless blank visual separator row
  if (styles.includes('title')) return 34
  if (
    styles.includes('header') ||
    styles.includes('headerReels') ||
    styles.includes('headerStory') ||
    styles.includes('headerTelegram') ||
    styles.includes('headerBale') ||
    styles.includes('headerLinks')
  ) {
    return 28
  }
  if (styles.includes('highlightText') || styles.includes('highlightMoney')) return 27
  if (styles.includes('totalText') || styles.includes('totalMoney') || styles.includes('totalCount')) return 26
  if (styles.includes('subHeader') || styles.includes('label')) return 24

  let maxHeight = 24
  for (let col = 0; col < row.length; col += 1) {
    const text = cellTextForHeight(row[col])
    if (!text) continue
    const span = merges.find((m) => rowNumber >= m.startRow && rowNumber <= m.endRow && col === m.startCol)
    const spanWidth = span
      ? widths.slice(span.startCol, span.endCol + 1).reduce((sum, w) => sum + w, 0)
      : (widths[col] ?? MIN_COLUMN_WIDTH)
    const usableWidth = Math.max(6, spanWidth - 2)
    let nonEmptyLines = 0
    let emptyLines = 0
    for (const part of text.split(/\r?\n/)) {
      if (!part.trim()) {
        emptyLines += 1
        continue
      }
      nonEmptyLines += Math.max(1, Math.ceil(visualLineWidth(part) / usableWidth))
    }
    const height =
      nonEmptyLines <= 1 && emptyLines === 0
        ? 24
        : Math.max(24, Math.ceil(nonEmptyLines * 15.5 + emptyLines * 6 + 8))
    if (height > maxHeight) maxHeight = height
  }
  return maxHeight
}

function isHeaderRow(row: readonly XlsxCell[]): boolean {
  return row.some((cell) => {
    const s = cellBaseStyle(cell)
    return (
      s === 'header' ||
      s === 'subHeader' ||
      s === 'label' ||
      s === 'headerReels' ||
      s === 'headerStory' ||
      s === 'headerTelegram' ||
      s === 'headerBale' ||
      s === 'headerLinks'
    )
  })
}

function isDataRow(row: readonly XlsxCell[]): boolean {
  if (row.length === 0 || isHeaderRow(row)) return false
  const styles = row.map((cell) => cellBaseStyle(cell)).filter((s): s is XlsxStyle => s !== null)
  if (styles.length === 0) return false
  if (
    styles.includes('title') ||
    styles.includes('totalText') ||
    styles.includes('totalMoney') ||
    styles.includes('totalCount') ||
    styles.includes('highlightText') ||
    styles.includes('highlightMoney') ||
    styles.includes('baselineText') ||
    styles.includes('baselineCount')
  ) {
    return false
  }
  return true
}

// ---------------------------------------------------------------------------
// Sheet names
// ---------------------------------------------------------------------------

const INVALID_SHEET_NAME_CHARS = /[\\/?*[\]:]/g

/** Excel's rules: 1–31 characters, none of `\ / ? * [ ] :`, no apostrophe at either end, unique (any case). */
export function sanitizeSheetNames(names: readonly string[]): string[] {
  const used = new Set<string>()
  return names.map((name, index) => {
    let base = [...stripInvalidXmlChars(name).replace(INVALID_SHEET_NAME_CHARS, ' ').replace(/\s+/g, ' ').trim()]
      .slice(0, SHEET_NAME_MAX)
      .join('')
      .replace(/^'+|'+$/g, '')
      .trim()
    if (!base) base = `برگه ${index + 1}`
    let candidate = base
    for (let attempt = 2; used.has(candidate.toLowerCase()); attempt += 1) {
      const suffix = ` (${attempt})`
      candidate = [...base].slice(0, SHEET_NAME_MAX - suffix.length).join('').trimEnd() + suffix
    }
    used.add(candidate.toLowerCase())
    return candidate
  })
}

// ---------------------------------------------------------------------------
// Worksheet XML (strict OOXML element order)
// ---------------------------------------------------------------------------

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'

export function sheetXml(sheet: XlsxSheet): string {
  const frozen = Math.max(0, Math.floor(sheet.frozenRows ?? 0))
  const pane =
    frozen > 0
      ? `<pane ySplit="${frozen}" topLeftCell="A${frozen + 1}" activePane="bottomLeft" state="frozen"/>` +
        `<selection pane="bottomLeft" activeCell="A${frozen + 1}" sqref="A${frozen + 1}"/>`
      : ''

  // Strict OOXML order: sheetPr → sheetViews → sheetFormatPr → cols → sheetData → mergeCells → pageMargins → pageSetup
  const sheetPr = '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
  const views = `<sheetViews><sheetView rightToLeft="1" showGridLines="1" workbookViewId="0">${pane}</sheetView></sheetViews>`
  const formatPr = '<sheetFormatPr defaultRowHeight="22"/>'

  const widths = columnWidths(sheet.rows, sheet.minWidths)
  const cols =
    widths.length > 0
      ? `<cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
      : ''

  const merges = sheet.merges ?? []
  const mergeSpans = parseMerges(merges)

  // Map every non-anchor cell inside a merge range to the anchor cell's style index so fills/borders span cleanly.
  const stubStyles = new Map<string, number>()
  for (const span of mergeSpans) {
    const anchorRow = sheet.rows[span.startRow - 1]
    const anchorCell = anchorRow?.[span.startCol] ?? null
    const anchorStyle = cellBaseStyle(anchorCell)
    const styleIdx = anchorStyle ? STYLE_INDEX[anchorStyle] : 0
    for (let r = span.startRow; r <= span.endRow; r += 1) {
      for (let c = span.startCol; c <= span.endCol; c += 1) {
        if (r === span.startRow && c === span.startCol) continue
        stubStyles.set(`${r}:${c}`, styleIdx)
      }
    }
  }

  let zebraIndex = 0
  const rowsXml = sheet.rows
    .map((row, rowIndex) => {
      const r = rowIndex + 1
      const ht = rowHeightOf(row, r, widths, mergeSpans)
      let useAlt = false
      if (isDataRow(row)) {
        useAlt = zebraIndex % 2 === 1
        zebraIndex += 1
      } else {
        zebraIndex = 0
      }

      const maxCol = Math.max(
        row.length,
        ...mergeSpans.filter((s) => r >= s.startRow && r <= s.endRow).map((s) => s.endCol + 1),
      )
      if (maxCol === 0) {
        // Explicit low-height borderless separator row
        return `<row r="${r}" ht="${ht}" customHeight="1"/>`
      }
      const parts: string[] = []
      for (let col = 0; col < maxCol; col += 1) {
        const ref = `${columnName(col)}${r}`
        const cell = col < row.length ? row[col] : null
        if (cell !== null) {
          parts.push(cellXml(cell, ref, useAlt))
        } else {
          const stub = stubStyles.get(`${r}:${col}`)
          if (stub !== undefined) parts.push(`<c r="${ref}" s="${stub}"/>`)
        }
      }
      return `<row r="${r}" ht="${ht}" customHeight="1">${parts.join('')}</row>`
    })
    .join('')

  const mergeXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`
      : ''
  const pageMargins = '<pageMargins left="0.35" right="0.35" top="0.45" bottom="0.45" header="0.2" footer="0.2"/>'
  const pageSetup = '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>'

  return (
    `${XML_HEADER}<worksheet xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">` +
    `${sheetPr}${views}${formatPr}${cols}<sheetData>${rowsXml}</sheetData>${mergeXml}${pageMargins}${pageSetup}</worksheet>`
  )
}

// ---------------------------------------------------------------------------
// Unified Executive Styles (`xl/styles.xml`) — 8-char uppercase ARGB only
// ---------------------------------------------------------------------------

/** A solid fill. Fills 0 and 1 MUST stay `none` and `gray125` (reserved by Excel). */
const solidFill = (rgb: string) =>
  `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`

const FILLS = [
  '<fill><patternFill patternType="none"/></fill>',        // 0: reserved none
  '<fill><patternFill patternType="gray125"/></fill>',     // 1: reserved gray125
  solidFill('FF312E81'), // 2: deep Indigo title banner
  solidFill('FF1E293B'), // 3: Slate-800 executive table header
  solidFill('FFE0E7FF'), // 4: soft Indigo sub-header / label
  solidFill('FFF8FAFC'), // 5: soft Slate-50 zebra stripe
  solidFill('FFEEF2FF'), // 6: Indigo-50 total / baseline row
  solidFill('FFFEF3C7'), // 7: Amber-100 highlight / pending status
  solidFill('FFDCFCE7'), // 8: Emerald-100 settled status
  solidFill('FFF1F5F9'), // 9: Slate-100 neutral status
  solidFill('FFECFDF5'), // 10: Emerald-50 positive growth delta
  solidFill('FFFFF1F2'), // 11: Rose-50 negative growth delta
]

const FONTS = [
  '<font><sz val="10.5"/><color rgb="FF0F172A"/><name val="Segoe UI"/><family val="2"/></font>',          // 0: body
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Segoe UI"/><family val="2"/></font>',        // 1: header (white 11pt bold)
  '<font><b/><sz val="13.5"/><color rgb="FFFFFFFF"/><name val="Segoe UI"/><family val="2"/></font>',      // 2: title (white 13.5pt bold)
  '<font><b/><sz val="11"/><color rgb="FF1E1B4B"/><name val="Segoe UI"/><family val="2"/></font>',        // 3: Indigo-950 11pt bold (totals/labels/subHeader)
  '<font><b/><sz val="11"/><color rgb="FF92400E"/><name val="Segoe UI"/><family val="2"/></font>',        // 4: Amber-800 11pt bold (highlight/pending)
  '<font><b/><sz val="10.5"/><color rgb="FF166534"/><name val="Segoe UI"/><family val="2"/></font>',      // 5: Emerald-800 bold (settled)
  '<font><b/><sz val="10.5"/><color rgb="FF475569"/><name val="Segoe UI"/><family val="2"/></font>',      // 6: Slate-600 bold (neutral status)
  '<font><b/><sz val="10.5"/><color rgb="FF047857"/><name val="Segoe UI"/><family val="2"/></font>',      // 7: Emerald-700 deltaUp
  '<font><b/><sz val="10.5"/><color rgb="FFBE123C"/><name val="Segoe UI"/><family val="2"/></font>',      // 8: Rose-700 deltaDown
  '<font><sz val="10.5"/><color rgb="FF64748B"/><name val="Segoe UI"/><family val="2"/></font>',          // 9: Slate-500 muted (out-of-contract month)
]

const thinAll = (rgb: string) =>
  `<border><left style="thin"><color rgb="${rgb}"/></left><right style="thin"><color rgb="${rgb}"/></right>` +
  `<top style="thin"><color rgb="${rgb}"/></top><bottom style="thin"><color rgb="${rgb}"/></bottom><diagonal/></border>`

const BORDERS = [
  '<border><left/><right/><top/><bottom/><diagonal/></border>', // 0: none
  thinAll('FFCBD5E1'),                                          // 1: crisp thin gray data grid
  thinAll('FF334155'),                                          // 2: subtle header border
  thinAll('FFA5B4FC'),                                          // 3: soft Indigo sub-header border
  // 4: total row (medium Indigo-700 top, double Indigo-700 bottom, thin sides)
  '<border><left style="thin"><color rgb="FFA5B4FC"/></left><right style="thin"><color rgb="FFA5B4FC"/></right>' +
    '<top style="medium"><color rgb="FF4338CA"/></top><bottom style="double"><color rgb="FF4338CA"/></bottom><diagonal/></border>',
  // 5: highlight bottom-line payable (medium Amber-600 top & bottom, thin Amber-300 sides)
  '<border><left style="thin"><color rgb="FFFCD34D"/></left><right style="thin"><color rgb="FFFCD34D"/></right>' +
    '<top style="medium"><color rgb="FFD97706"/></top><bottom style="medium"><color rgb="FFD97706"/></bottom><diagonal/></border>',
  thinAll('FF312E81'),                                          // 6: title banner border
]

/** Helper builders guaranteeing NO `indent` on `horizontal="center"` and `readingOrder="2"` on Persian styles. */
const xf = (
  numFmtId: number,
  fontId: number,
  fillId: number,
  borderId: number,
  alignment: string,
) =>
  `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"` +
  `${numFmtId > 0 ? ' applyNumberFormat="1"' : ''} applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">` +
  `<alignment ${alignment}/></xf>`

const ALIGN_RIGHT_RTL = 'horizontal="right" vertical="center" wrapText="1" readingOrder="2" indent="1"'
const ALIGN_CENTER_RTL = 'horizontal="center" vertical="center" wrapText="1" readingOrder="2"'
const ALIGN_CENTER_NUM = 'horizontal="center" vertical="center"'
// Right-aligned LTR: ones digits align strictly on the right spine and negative minus signs never flip in RTL sheets.
const ALIGN_MONEY_RIGHT = 'horizontal="right" vertical="center" readingOrder="1" indent="1"'

/** Styles 0..34 in exact `STYLE_INDEX` order. */
const CELL_XFS = [
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 0 default / spacer
  xf(0, 0, 0, 1, ALIGN_RIGHT_RTL),                                  // 1 text
  xf(0, 0, 0, 1, ALIGN_RIGHT_RTL),                                  // 2 wrap
  xf(0, 1, 3, 2, ALIGN_CENTER_RTL),                                 // 3 header (Slate-800)
  xf(164, 0, 0, 1, ALIGN_MONEY_RIGHT),                              // 4 money (right-aligned LTR)
  xf(165, 0, 0, 1, ALIGN_CENTER_NUM),                               // 5 percent
  xf(0, 3, 6, 4, ALIGN_RIGHT_RTL),                                  // 6 totalText
  xf(164, 3, 6, 4, ALIGN_MONEY_RIGHT),                              // 7 totalMoney
  xf(0, 2, 2, 6, ALIGN_RIGHT_RTL),                                  // 8 title (deep Indigo 13.5pt)
  xf(0, 3, 4, 3, ALIGN_RIGHT_RTL),                                  // 9 label (soft Indigo sub-section label)
  xf(166, 7, 10, 1, ALIGN_CENTER_NUM),                              // 10 deltaUp
  xf(166, 8, 11, 1, ALIGN_CENTER_NUM),                              // 11 deltaDown
  xf(166, 0, 0, 1, ALIGN_CENTER_NUM),                               // 12 deltaFlat
  xf(0, 3, 6, 1, ALIGN_RIGHT_RTL),                                  // 13 baselineText
  xf(164, 3, 6, 1, ALIGN_CENTER_NUM),                               // 14 baselineCount
  xf(164, 0, 0, 1, ALIGN_CENTER_NUM),                               // 15 count
  xf(164, 3, 6, 4, ALIGN_CENTER_NUM),                               // 16 totalCount
  xf(0, 0, 0, 1, ALIGN_CENTER_RTL),                                 // 17 centerText
  xf(0, 3, 4, 3, ALIGN_CENTER_RTL),                                 // 18 subHeader
  xf(0, 4, 7, 5, ALIGN_RIGHT_RTL),                                  // 19 highlightText (Amber payable)
  xf(164, 4, 7, 5, ALIGN_MONEY_RIGHT),                              // 20 highlightMoney (Amber payable)
  xf(0, 5, 8, 1, ALIGN_CENTER_RTL),                                 // 21 statusSettled (Emerald)
  xf(0, 4, 7, 1, ALIGN_CENTER_RTL),                                 // 22 statusPending (Amber)
  xf(0, 6, 9, 1, ALIGN_CENTER_RTL),                                 // 23 statusNeutral (Slate)
  // Zebra alternate (Slate-50 `FFF8FAFC`) variants:
  xf(0, 0, 5, 1, ALIGN_RIGHT_RTL),                                  // 24 textAlt
  xf(0, 0, 5, 1, ALIGN_RIGHT_RTL),                                  // 25 wrapAlt
  xf(164, 0, 5, 1, ALIGN_MONEY_RIGHT),                              // 26 moneyAlt
  xf(165, 0, 5, 1, ALIGN_CENTER_NUM),                               // 27 percentAlt
  xf(164, 0, 5, 1, ALIGN_CENTER_NUM),                               // 28 countAlt
  xf(0, 0, 5, 1, ALIGN_CENTER_RTL),                                 // 29 centerTextAlt
  // Right-aligned LTR count (شاخص‌های بازه) & muted out-of-contract month row:
  xf(164, 0, 0, 1, ALIGN_MONEY_RIGHT),                              // 30 countRight
  xf(164, 0, 5, 1, ALIGN_MONEY_RIGHT),                              // 31 countRightAlt
  xf(0, 9, 0, 1, ALIGN_RIGHT_RTL),                                  // 32 mutedText
  xf(164, 9, 0, 1, ALIGN_CENTER_NUM),                               // 33 mutedCount
  xf(164, 9, 0, 1, ALIGN_MONEY_RIGHT),                              // 34 mutedMoney
]

export const STYLES_XML =
  `${XML_HEADER}<styleSheet xmlns="${MAIN_NS}">` +
  '<numFmts count="3">' +
  '<numFmt numFmtId="164" formatCode="#,##0"/>' +
  '<numFmt numFmtId="165" formatCode="0.0&quot;%&quot;"/>' +
  '<numFmt numFmtId="166" formatCode="+#,##0;-#,##0;0"/>' +
  '</numFmts>' +
  `<fonts count="${FONTS.length}">${FONTS.join('')}</fonts>` +
  `<fills count="${FILLS.length}">${FILLS.join('')}</fills>` +
  `<borders count="${BORDERS.length}">${BORDERS.join('')}</borders>` +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  `<cellXfs count="${CELL_XFS.length}">${CELL_XFS.join('')}</cellXfs>` +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>'

function contentTypesXml(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, index) =>
      `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join('')
  return (
    `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>'
  )
}

const ROOT_RELS_XML =
  `${XML_HEADER}<Relationships xmlns="${PKG_REL_NS}">` +
  `<Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/>` +
  '</Relationships>'

function workbookXml(names: readonly string[]): string {
  const sheets = names
    .map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    .join('')
  return `${XML_HEADER}<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><bookViews><workbookView/></bookViews><sheets>${sheets}</sheets></workbook>`
}

function workbookRelsXml(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, index) =>
      `<Relationship Id="rId${index + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
  ).join('')
  return (
    `${XML_HEADER}<Relationships xmlns="${PKG_REL_NS}">${sheets}` +
    `<Relationship Id="rId${sheetCount + 1}" Type="${REL_NS}/styles" Target="styles.xml"/>` +
    '</Relationships>'
  )
}

/** Every part of the package, in the order they are written. Paths are ASCII. */
export function buildXlsxParts(sheets: readonly XlsxSheet[]): { path: string; xml: string }[] {
  const list = sheets.length > 0 ? sheets : [{ name: '', rows: [] }]
  const names = sanitizeSheetNames(list.map((sheet) => sheet.name))
  return [
    { path: '[Content_Types].xml', xml: contentTypesXml(list.length) },
    { path: '_rels/.rels', xml: ROOT_RELS_XML },
    { path: 'xl/workbook.xml', xml: workbookXml(names) },
    { path: 'xl/_rels/workbook.xml.rels', xml: workbookRelsXml(list.length) },
    { path: 'xl/styles.xml', xml: STYLES_XML },
    ...list.map((sheet, index) => ({ path: `xl/worksheets/sheet${index + 1}.xml`, xml: sheetXml(sheet) })),
  ]
}

// ---------------------------------------------------------------------------
// ZIP (STORE)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** 1980-01-01 00:00 in DOS format: the file's bytes depend on its content only. */
const DOS_TIME = 0
const DOS_DATE = (0 << 9) | (1 << 5) | 1

export function zipStore(files: readonly { path: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder()
  const entries = files.map((file) => ({ name: encoder.encode(file.path), data: file.data, crc: crc32(file.data) }))
  const localSize = entries.reduce((total, entry) => total + 30 + entry.name.length + entry.data.length, 0)
  const centralSize = entries.reduce((total, entry) => total + 46 + entry.name.length, 0)
  const out = new Uint8Array(localSize + centralSize + 22)
  const view = new DataView(out.buffer)
  let offset = 0
  const offsets: number[] = []

  for (const entry of entries) {
    offsets.push(offset)
    view.setUint32(offset, 0x04034b50, true)
    view.setUint16(offset + 4, 20, true)
    view.setUint16(offset + 6, 0, true)
    view.setUint16(offset + 8, 0, true)
    view.setUint16(offset + 10, DOS_TIME, true)
    view.setUint16(offset + 12, DOS_DATE, true)
    view.setUint32(offset + 14, entry.crc, true)
    view.setUint32(offset + 18, entry.data.length, true)
    view.setUint32(offset + 22, entry.data.length, true)
    view.setUint16(offset + 26, entry.name.length, true)
    view.setUint16(offset + 28, 0, true)
    out.set(entry.name, offset + 30)
    out.set(entry.data, offset + 30 + entry.name.length)
    offset += 30 + entry.name.length + entry.data.length
  }

  const centralStart = offset
  entries.forEach((entry, index) => {
    view.setUint32(offset, 0x02014b50, true)
    view.setUint16(offset + 4, 20, true)
    view.setUint16(offset + 6, 20, true)
    view.setUint16(offset + 8, 0, true)
    view.setUint16(offset + 10, 0, true)
    view.setUint16(offset + 12, DOS_TIME, true)
    view.setUint16(offset + 14, DOS_DATE, true)
    view.setUint32(offset + 16, entry.crc, true)
    view.setUint32(offset + 20, entry.data.length, true)
    view.setUint32(offset + 24, entry.data.length, true)
    view.setUint16(offset + 28, entry.name.length, true)
    view.setUint16(offset + 30, 0, true)
    view.setUint16(offset + 32, 0, true)
    view.setUint16(offset + 34, 0, true)
    view.setUint16(offset + 36, 0, true)
    view.setUint32(offset + 38, 0, true)
    view.setUint32(offset + 42, offsets[index], true)
    out.set(entry.name, offset + 46)
    offset += 46 + entry.name.length
  })

  view.setUint32(offset, 0x06054b50, true)
  view.setUint16(offset + 4, 0, true)
  view.setUint16(offset + 6, 0, true)
  view.setUint16(offset + 8, entries.length, true)
  view.setUint16(offset + 10, entries.length, true)
  view.setUint32(offset + 12, offset - centralStart, true)
  view.setUint32(offset + 16, centralStart, true)
  view.setUint16(offset + 20, 0, true)
  return out
}

/** The whole `.xlsx` file. */
export function buildXlsx(sheets: readonly XlsxSheet[]): Uint8Array {
  const encoder = new TextEncoder()
  return zipStore(buildXlsxParts(sheets).map((part) => ({ path: part.path, data: encoder.encode(part.xml) })))
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Saves the workbook on the device. Nothing is sent anywhere. */
export function downloadXlsx(filename: string, sheets: readonly XlsxSheet[]): void {
  const bytes = buildXlsx(sheets)
  const name = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`
  downloadBlob(name, new Blob([bytes.buffer as ArrayBuffer], { type: XLSX_MIME }))
}
