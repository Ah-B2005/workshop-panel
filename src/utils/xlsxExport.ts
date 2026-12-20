/**
 * A small, dependency-free `.xlsx` writer for the ledger and, since Batch 4, the publication schedule, the
 * channel growth trend and the client's monthly package (`reportWorkbooks.ts`): SpreadsheetML parts packed in a ZIP with no
 * compression (method 0, STORE). Every sheet is right-to-left with a frozen header; text is an inline string
 * (never a shared-string table), numbers carry a real number format, and totals are `SUM()` formulas with a
 * cached value, so the file opens with its figures in place even where formulas are not recalculated.
 *
 * Pure: building the bytes needs no DOM. Only `downloadXlsx` touches the page. Loaded on demand (dynamic
 * import), so it never weighs on the first paint.
 */
import { downloadBlob, neutralizeFormula } from './csvExport'

// ---------------------------------------------------------------------------
// The sheet model
// ---------------------------------------------------------------------------

/**
 * `text` plain, `wrap` long text (notes), `header` the bold grey header row, `money` `#,##0`, `percent`
 * `0.0"%"` (the value is already a percent: 10 shows `10.0%`), `totalText` / `totalMoney` the bold total row,
 * `title` the bold sheet title, `label` a bold row label without fill.
 *
 * Batch 4 (same style table, appended): colour-coded column headers (`headerReels` rose, `headerStory` amber,
 * `headerTelegram` sky, `headerBale` emerald, `headerLinks` indigo), signed deltas `+#,##0;-#,##0;0` in green
 * (`deltaUp`), red (`deltaDown`) or plain (`deltaFlat`), the shaded baseline row (`baselineText`,
 * `baselineCount`), and `count` / `totalCount`, whole counts in `#,##0` (the same look as `money` and
 * `totalMoney`). A plain `text` cell holding a line break is written wrapped.
 */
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

export interface XlsxSumCell {
  /** Zero-based column, and the 1-based first and last row summed. */
  sum: { column: number; fromRow: number; toRow: number }
  /** The value Excel shows before it recalculates. */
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
  /** Rows kept on screen while scrolling (title and header). */
  frozenRows?: number
  /** Ranges like `A1:F1`. */
  merges?: readonly string[]
}

const STYLE_INDEX: Record<XlsxStyle | 'default', number> = {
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
  headerReels: 10,
  headerStory: 11,
  headerTelegram: 12,
  headerBale: 13,
  headerLinks: 14,
  deltaUp: 15,
  deltaDown: 16,
  deltaFlat: 17,
  baselineText: 18,
  baselineCount: 19,
  count: 4,
  totalCount: 7,
}

export const MIN_COLUMN_WIDTH = 12
export const MAX_COLUMN_WIDTH = 48
const SHEET_NAME_MAX = 31

// ---------------------------------------------------------------------------
// Cells and text
// ---------------------------------------------------------------------------

/** Drops the control characters XML 1.0 cannot carry (U+0000–U+0008, U+000B, U+000C, U+000E–U+001F). */
export function stripInvalidXmlChars(value: string): string {
  let result = ''
  for (const char of value) {
    const code = char.charCodeAt(0)
    if (code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) result += char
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

function finiteNumber(value: number): number {
  return Number.isFinite(value) ? value : 0
}

/** A total: `SUM()` over the rows with a cached value, or a plain `0` when there is no row to sum. */
export function sumCell(column: number, fromRow: number, toRow: number, cached: number, style: XlsxStyle = 'totalMoney'): XlsxCell {
  if (toRow < fromRow) return { number: 0, style }
  return { sum: { column, fromRow, toRow }, cached: finiteNumber(cached), style }
}

function isSumCell(cell: XlsxCell): cell is XlsxSumCell {
  return typeof cell === 'object' && cell !== null && 'sum' in cell
}

function cellXml(cell: XlsxCell, ref: string): string {
  if (cell === null) return ''
  if (typeof cell === 'string') return textCellXml(cell, ref, 'text')
  if (typeof cell === 'number') return numberCellXml(cell, ref, 'money')
  if (isSumCell(cell)) {
    const column = columnName(cell.sum.column)
    const style = STYLE_INDEX[cell.style ?? 'totalMoney']
    return `<c r="${ref}" s="${style}"><f>SUM(${column}${cell.sum.fromRow}:${column}${cell.sum.toRow})</f><v>${finiteNumber(cell.cached)}</v></c>`
  }
  if ('text' in cell) return textCellXml(cell.text, ref, cell.style ?? 'text')
  return numberCellXml(cell.number, ref, cell.style ?? 'money')
}

function textCellXml(text: string, ref: string, style: XlsxStyle): string {
  const clean = sanitizeCellText(text)
  // A line break only shows as one in a wrapped cell (several posts of one day, a list of links).
  const applied = style === 'text' && /[\n\r]/.test(clean) ? 'wrap' : style
  return `<c r="${ref}" t="inlineStr" s="${STYLE_INDEX[applied]}"><is><t xml:space="preserve">${escapeXml(clean)}</t></is></c>`
}

function numberCellXml(value: number, ref: string, style: XlsxStyle): string {
  return `<c r="${ref}" s="${STYLE_INDEX[style]}"><v>${finiteNumber(value)}</v></c>`
}

/** How wide a cell reads, in characters, for the column width. */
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
  return digits + Math.floor((digits - 1) / 3) + (value < 0 ? 1 : 0) + 2
}

export function columnWidths(rows: readonly (readonly XlsxCell[])[]): number[] {
  const count = Math.max(0, ...rows.map((row) => row.length))
  const widths: number[] = []
  for (let column = 0; column < count; column += 1) {
    const longest = Math.max(0, ...rows.map((row) => displayLength(row[column] ?? null)))
    widths.push(Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, longest + 2)))
  }
  return widths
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
// Parts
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
  const views = `<sheetViews><sheetView rightToLeft="1" workbookViewId="0">${pane}</sheetView></sheetViews>`

  const widths = columnWidths(sheet.rows)
  const cols =
    widths.length > 0
      ? `<cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
      : ''

  // Rows ascending, cells ascending within each row; an empty row or cell is simply left out.
  const rows = sheet.rows
    .map((row, rowIndex) => {
      const r = rowIndex + 1
      const cells = row.map((cell, column) => cellXml(cell, `${columnName(column)}${r}`)).join('')
      return cells ? `<row r="${r}">${cells}</row>` : ''
    })
    .join('')

  const merges = sheet.merges ?? []
  const mergeXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`
      : ''

  return `${XML_HEADER}<worksheet xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">${views}${cols}<sheetData>${rows}</sheetData>${mergeXml}</worksheet>`
}

/** A solid fill. Fills 0 and 1 must stay `none` and `gray125`: Excel reserves them. */
const solidFill = (rgb: string) =>
  `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`

/** Fill ids 3 to 10 (Batch 4): the colour-coded headers, the delta cells and the baseline row. */
const BATCH4_FILLS = [
  'FFFFE4E6', // 3 rose: ریلز اینستاگرام
  'FFFEF3C7', // 4 amber: استوری اینستاگرام
  'FFE0F2FE', // 5 sky: تلگرام
  'FFD1FAE5', // 6 emerald: بله
  'FFE0E7FF', // 7 indigo: links
  'FFECFDF5', // 8 light emerald: growth
  'FFFFF1F2', // 9 light rose: decline
  'FFEEF2FF', // 10 light indigo: the baseline row
]

const HEADER_XF = (fillId: number) =>
  `<xf numFmtId="0" fontId="1" fillId="${fillId}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`

/** Styles 10 to 19, in `STYLE_INDEX` order. */
const BATCH4_XFS = [
  HEADER_XF(3),
  HEADER_XF(4),
  HEADER_XF(5),
  HEADER_XF(6),
  HEADER_XF(7),
  '<xf numFmtId="166" fontId="3" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>',
  '<xf numFmtId="166" fontId="4" fillId="9" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>',
  '<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>',
  '<xf numFmtId="0" fontId="1" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
  '<xf numFmtId="164" fontId="1" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>',
]

const BASE_XFS = [
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="center"/></xf>',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>',
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>',
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>',
  '<xf numFmtId="164" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>',
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>',
]

const CELL_XFS = [...BASE_XFS, ...BATCH4_XFS]

export const STYLES_XML =
  `${XML_HEADER}<styleSheet xmlns="${MAIN_NS}">` +
  '<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="0.0&quot;%&quot;"/>' +
  '<numFmt numFmtId="166" formatCode="+#,##0;-#,##0;0"/></numFmts>' +
  '<fonts count="5">' +
  '<font><sz val="11"/><name val="Tahoma"/><family val="2"/></font>' +
  '<font><b/><sz val="11"/><name val="Tahoma"/><family val="2"/></font>' +
  '<font><b/><sz val="13"/><name val="Tahoma"/><family val="2"/></font>' +
  '<font><sz val="11"/><color rgb="FF047857"/><name val="Tahoma"/><family val="2"/></font>' +
  '<font><sz val="11"/><color rgb="FFBE123C"/><name val="Tahoma"/><family val="2"/></font>' +
  '</fonts>' +
  `<fills count="${3 + BATCH4_FILLS.length}">` +
  '<fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill>' +
  solidFill('FFF1F5F9') +
  BATCH4_FILLS.map(solidFill).join('') +
  '</fills>' +
  '<borders count="2">' +
  '<border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right>' +
  '<top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
  '</borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  `<cellXfs count="${CELL_XFS.length}">` +
  CELL_XFS.join('') +
  '</cellXfs>' +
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
    view.setUint16(offset + 4, 20, true) // version needed
    view.setUint16(offset + 6, 0, true) // flags
    view.setUint16(offset + 8, 0, true) // method: STORE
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
    view.setUint16(offset + 4, 20, true) // version made by
    view.setUint16(offset + 6, 20, true) // version needed
    view.setUint16(offset + 8, 0, true)
    view.setUint16(offset + 10, 0, true)
    view.setUint16(offset + 12, DOS_TIME, true)
    view.setUint16(offset + 14, DOS_DATE, true)
    view.setUint32(offset + 16, entry.crc, true)
    view.setUint32(offset + 20, entry.data.length, true)
    view.setUint32(offset + 24, entry.data.length, true)
    view.setUint16(offset + 28, entry.name.length, true)
    view.setUint16(offset + 30, 0, true) // extra
    view.setUint16(offset + 32, 0, true) // comment
    view.setUint16(offset + 34, 0, true) // disk
    view.setUint16(offset + 36, 0, true) // internal attributes
    view.setUint32(offset + 38, 0, true) // external attributes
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
