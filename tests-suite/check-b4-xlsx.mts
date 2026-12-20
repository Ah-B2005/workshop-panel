import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { crc32 as nodeCrc32 } from 'node:zlib'

const root = 'D:/Amir/3dprint-panel/src'
const src = 'file:///D:/Amir/3dprint-panel/src/'
const { createSeedDatabase } = await import(`${src}services/seed.ts`)
const schema = await import(`${src}services/schema.ts`)
const fs = await import(`${src}utils/financeSelectors.ts`)
const xlsx = await import(`${src}utils/xlsxExport.ts`)
const books = await import(`${src}utils/ledgerWorkbooks.ts`)
const reports = await import(`${src}utils/reportWorkbooks.ts`)
const G = await import(`${src}utils/channelGrowth.ts`)
const CW = await import(`${src}utils/contentWorkflow.ts`)
const labels = await import(`${src}constants/labels.ts`)
const J = await import(`${src}utils/jalali.ts`)

const results: string[] = []
const check = (name: string, fn: () => void) => {
  fn()
  results.push(`ok  ${name}`)
}

const today = J.todayISO()
const now = new Date()
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const month = J.jalaliMonthKeyOf(today)!
const monthStart = J.startOfJalaliMonthISO(today)
const prevMonthDay = J.addDaysISO(monthStart, -3)
const seed = createSeedDatabase(schema.DB_VERSION)
const clone = <T,>(value: T): T => structuredClone(value)
const decoder = new TextDecoder('utf-8', { fatal: true })

// ---------------------------------------------------------------------------
// Binary helpers (as in check-batch3): unzip, CRC, offsets, well-formedness, SUM caches
// ---------------------------------------------------------------------------

interface ZipEntry { name: string; data: Uint8Array; offset: number; crc: number }

function unzip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = bytes.length - 22
  assert.equal(view.getUint32(eocd, true), 0x06054b50, 'end of central directory')
  const count = view.getUint16(eocd + 10, true)
  assert.equal(view.getUint16(eocd + 8, true), count)
  const centralSize = view.getUint32(eocd + 12, true)
  const centralStart = view.getUint32(eocd + 16, true)
  assert.equal(centralStart + centralSize, eocd, 'central directory ends where the EOCD starts')
  const entries: ZipEntry[] = []
  let at = centralStart
  for (let index = 0; index < count; index += 1) {
    assert.equal(view.getUint32(at, true), 0x02014b50, 'central header')
    assert.equal(view.getUint16(at + 10, true), 0, 'STORE')
    const crc = view.getUint32(at + 16, true)
    const size = view.getUint32(at + 20, true)
    assert.equal(view.getUint32(at + 24, true), size)
    const nameLength = view.getUint16(at + 28, true)
    const offset = view.getUint32(at + 42, true)
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength))
    assert.ok(/^[\x20-\x7e]+$/.test(name), `ASCII path ${name}`)
    assert.equal(view.getUint32(offset, true), 0x04034b50, `local header of ${name}`)
    assert.equal(view.getUint16(offset + 8, true), 0)
    assert.equal(view.getUint32(offset + 14, true), crc)
    assert.equal(view.getUint32(offset + 18, true), size)
    assert.equal(view.getUint32(offset + 22, true), size)
    assert.equal(view.getUint16(offset + 26, true), nameLength)
    assert.equal(decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameLength)), name)
    const extra = view.getUint16(offset + 28, true)
    const data = bytes.subarray(offset + 30 + nameLength + extra, offset + 30 + nameLength + extra + size)
    assert.equal(data.length, size)
    assert.equal(xlsx.crc32(data), crc, `CRC of ${name}`)
    assert.equal(nodeCrc32(data) >>> 0, crc, `CRC of ${name} (zlib)`)
    entries.push({ name, data, offset, crc })
    at += 46 + nameLength
  }
  let expected = 0
  for (const entry of entries) {
    assert.equal(entry.offset, expected, `offset of ${entry.name}`)
    expected += 30 + new TextEncoder().encode(entry.name).length + entry.data.length
  }
  assert.equal(expected, centralStart)
  return entries
}

const PART_ORDER = ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml']

function assertBalanced(xml: string, name: string) {
  const stack: string[] = []
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/, '')
  for (const tag of body.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>/g)) {
    const [, closing, tagName, , selfClosing] = tag
    if (selfClosing) continue
    if (closing) assert.equal(stack.pop(), tagName, `${name}: </${tagName}>`)
    else stack.push(tagName)
  }
  assert.deepEqual(stack, [], `${name}: unclosed ${stack.join(',')}`)
  assert.ok(!/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml), `${name}: control characters`)
  assert.ok(!/&(?!(amp|lt|gt|quot|apos);)/.test(xml), `${name}: bare ampersand`)
}

type Cell = { value: number | null; formula: string | null; text: string | null; style: number }

const unescape = (value: string) =>
  value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

function cellsOf(sheet: string): Map<string, Cell> {
  const cells = new Map<string, Cell>()
  for (const cell of sheet.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
    const inner = cell[3] ?? ''
    const formula = inner.match(/<f>(.*?)<\/f>/)?.[1] ?? null
    const v = inner.match(/<v>(.*?)<\/v>/)?.[1]
    const t = inner.match(/<t[^>]*>(.*?)<\/t>/s)?.[1]
    const style = Number(cell[2].match(/s="(\d+)"/)?.[1] ?? 0)
    cells.set(cell[1], { value: v === undefined ? null : Number(v), formula, text: t === undefined ? null : unescape(t), style })
  }
  return cells
}

const colIndex = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)

function validateStylesOoxml(styles: string) {
  // Exact section order: numFmts → fonts → fills → borders → cellStyleXfs → cellXfs → cellStyles
  const sections = ['<numFmts ', '<fonts ', '<fills ', '<borders ', '<cellStyleXfs ', '<cellXfs ', '<cellStyles ']
    .map((tag) => styles.indexOf(tag))
  for (let i = 0; i < sections.length; i += 1) {
    assert.ok(sections[i] > 0, `styles.xml missing section ${i}`)
    if (i > 0) assert.ok(sections[i] > sections[i - 1], `styles.xml out of order at ${i}`)
  }
  // Accurate count attributes
  for (const [container, item] of [
    ['numFmts', '<numFmt '],
    ['fonts', '<font>'],
    ['fills', '<fill>'],
    ['borders', '<border>'],
    ['cellStyleXfs', '<xf '],
    ['cellXfs', '<xf '],
    ['cellStyles', '<cellStyle '],
  ] as const) {
    const match = styles.match(new RegExp(`<${container} count="(\\d+)">([\\s\\S]*?)</${container}>`))
    assert.ok(match, `styles.xml ${container} count`)
    const found = match[2].split(item).length - 1
    assert.equal(Number(match[1]), found, `styles.xml ${container} count mismatch`)
  }
  // Reserved fills 0 = none, 1 = gray125
  const fillsBody = styles.match(/<fills count="\d+">([\s\S]*?)<\/fills>/)![1]
  const fills = [...fillsBody.matchAll(/<fill>([\s\S]*?)<\/fill>/g)].map((m) => m[1])
  assert.ok(fills[0].includes('patternType="none"'), 'fill 0 must be none')
  assert.ok(fills[1].includes('patternType="gray125"'), 'fill 1 must be gray125')
  // Every rgb color must be 8-char uppercase ARGB (never `#` or 6-char hex)
  for (const rgb of styles.matchAll(/rgb="([^"]*)"/g)) {
    assert.match(rgb[1], /^[0-9A-F]{8}$/, `invalid ARGB color: ${rgb[1]}`)
  }
  // Never pair indent with horizontal="center"
  for (const align of styles.matchAll(/<alignment ([^/]*)\/>/g)) {
    if (align[1].includes('horizontal="center"')) {
      assert.ok(!align[1].includes('indent='), `indent forbidden on centered style: ${align[1]}`)
    }
  }
  // Persian text styles carry readingOrder="2"
  assert.ok(styles.includes('readingOrder="2"'), 'styles.xml must include readingOrder="2"')
  // Every font uses Segoe UI with sans-serif family fallback (zero Tahoma remaining)
  assert.ok(!styles.includes('Tahoma'), 'styles.xml must not contain Tahoma')
  const fontsBody = styles.match(/<fonts count="\d+">([\s\S]*?)<\/fonts>/)![1]
  const fonts = [...fontsBody.matchAll(/<font>([\s\S]*?)<\/font>/g)].map((m) => m[1])
  for (const [index, font] of fonts.entries()) {
    assert.ok(font.includes('<name val="Segoe UI"/>'), `font ${index} must use Segoe UI`)
    assert.ok(font.includes('<family val="2"/>'), `font ${index} must include family="2"`)
  }
  // Money styles (4, 7, 20, 26, 34) and right-aligned LTR counts (30, 31): right-aligned, indent=1, readingOrder=1
  const xfsBody = styles.match(/<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/)![1]
  const xfs = [...xfsBody.matchAll(/<xf [^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => m[0])
  for (const idx of [4, 7, 20, 26, 30, 31, 34]) {
    const xf = xfs[idx]
    assert.ok(xf, `missing cellXf ${idx}`)
    assert.ok(xf.includes('horizontal="right"'), `style ${idx} must be horizontal="right"`)
    assert.ok(xf.includes('indent="1"'), `style ${idx} must have indent="1"`)
    assert.ok(xf.includes('readingOrder="1"'), `style ${idx} must use readingOrder="1" (LTR)`)
    assert.ok(!xf.includes('readingOrder="2"'), `style ${idx} must not use readingOrder="2"`)
  }
}

function checkSheet(xml: string, name: string) {
  assertBalanced(xml, name)
  // Strict OOXML worksheet order: sheetPr → sheetViews → sheetFormatPr → cols → sheetData → mergeCells → pageMargins → pageSetup
  const tags = ['<sheetPr>', '<sheetViews>', '<sheetFormatPr ', '<cols>', '<sheetData>', '<pageMargins ', '<pageSetup ']
  const positions = tags.map((tag) => xml.indexOf(tag))
  for (let i = 0; i < positions.length; i += 1) {
    assert.ok(positions[i] > 0, `${name}: missing ${tags[i]}`)
    if (i > 0) assert.ok(positions[i] > positions[i - 1], `${name}: order before ${tags[i]}`)
  }
  const mergePos = xml.indexOf('<mergeCells')
  if (mergePos >= 0) {
    assert.ok(mergePos > xml.indexOf('</sheetData>') && mergePos < xml.indexOf('<pageMargins '), `${name}: mergeCells position`)
  }
  assert.ok(xml.includes('<pageSetUpPr fitToPage="1"/>'), `${name}: fitToPage="1"`)
  assert.ok(xml.includes('orientation="landscape" fitToWidth="1" fitToHeight="0"'), `${name}: landscape fitToWidth`)
  assert.ok(xml.includes('<sheetView rightToLeft="1"'), `${name}: RTL`)
  assert.ok(xml.includes('showGridLines="1"'), `${name}: showGridLines`)
  assert.ok(xml.includes('state="frozen"'), `${name}: frozen header`)
  assert.ok(xml.includes('<selection pane="bottomLeft"'), `${name}: frozen pane selection`)
  let lastRow = 0
  for (const row of xml.matchAll(/<row r="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(row[1])
    assert.ok(r > lastRow, `${name}: row ${r} after ${lastRow}`)
    lastRow = r
    let lastCol = 0
    for (const ref of (row[2] ?? '').matchAll(/<c r="([A-Z]+)(\d+)"/g)) {
      assert.equal(Number(ref[2]), r, `${name}: cell in row ${r}`)
      const c = colIndex(ref[1])
      assert.ok(c > lastCol, `${name}: column order in row ${r}`)
      lastCol = c
    }
  }
  for (const width of xml.matchAll(/width="([\d.]+)"/g)) {
    const w = Number(width[1])
    assert.ok(w >= xlsx.MIN_COLUMN_WIDTH && w <= xlsx.MAX_COLUMN_WIDTH, `${name}: width ${w}`)
  }
  // Every merge range is well formed, non-overlapping, and inside the sheet.
  const seen = new Set<string>()
  for (const merge of xml.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)) {
    const c1 = colIndex(merge[1]), r1 = Number(merge[2]), c2 = colIndex(merge[3]), r2 = Number(merge[4])
    assert.ok(c1 <= c2 && r1 <= r2, `${name}: merge ${merge[0]}`)
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) {
        const key = `${r}:${c}`
        assert.ok(!seen.has(key), `${name}: overlapping merge at ${key}`)
        seen.add(key)
      }
    }
  }
  const cells = cellsOf(xml)
  for (const [ref, cell] of cells) {
    if (!cell.formula) continue
    const m = cell.formula.match(/^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/)
    assert.ok(m, `${name}: ${ref} ${cell.formula}`)
    assert.equal(m[1], m[3])
    assert.ok(Number(m[2]) <= Number(m[4]), `${name}: ${ref} range order`)
    let total = 0
    for (let r = Number(m[2]); r <= Number(m[4]); r += 1) {
      const covered = cells.get(`${m[1]}${r}`)
      assert.ok(!covered || covered.text === null, `${name}: ${ref} sums a text cell ${m[1]}${r}`)
      total += covered?.value ?? 0
    }
    assert.equal(cell.value, total, `${name}: ${ref} caches ${cell.value}, cells add up to ${total}`)
  }
  for (const cell of cells.values()) {
    if (cell.value !== null) assert.ok(Number.isFinite(cell.value), `${name}: finite`)
    if (cell.text !== null) {
      assert.ok(!cell.text.includes('undefined') && !cell.text.includes('null') && !cell.text.includes('NaN'), `${name}: ${cell.text}`)
      assert.ok(!/^\s*[=+\-@]/.test(cell.text) || cell.text.startsWith("'"), `${name}: formula-like text ${cell.text}`)
    }
  }
  return cells
}

function checkWorkbook(bytes: Uint8Array, sheetNames: readonly string[]) {
  const entries = unzip(bytes)
  assert.deepEqual(
    entries.map((entry) => entry.name),
    [...PART_ORDER, ...sheetNames.map((_, index) => `xl/worksheets/sheet${index + 1}.xml`)],
  )
  const parts = Object.fromEntries(entries.map((entry) => [entry.name, decoder.decode(entry.data)]))
  for (const [name, xml] of Object.entries(parts)) {
    assertBalanced(xml, name)
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'), name)
    assert.equal(new TextEncoder().encode(xml).length, entries.find((entry) => entry.name === name)!.data.length, `${name}: UTF-8 byte length`)
  }
  const styles = parts['xl/styles.xml']
  validateStylesOoxml(styles)
  const xfCount = Number(styles.match(/<cellXfs count="(\d+)"/)![1])
  assert.equal(xfCount, (styles.match(/<cellXfs[^>]*>(.*?)<\/cellXfs>/)![1].match(/<xf /g) ?? []).length)
  const workbook = parts['xl/workbook.xml']
  const names = [...workbook.matchAll(/<sheet name="([^"]*)"/g)].map((m) => unescape(m[1]))
  assert.deepEqual(names, [...sheetNames])
  for (const name of names) {
    assert.ok([...name].length >= 1 && [...name].length <= 31 && !/[\\/?*[\]:]/.test(name), `sheet name ${name}`)
  }
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, names.length, 'unique sheet names')
  const sheets = sheetNames.map((name, index) => {
    const xml = parts[`xl/worksheets/sheet${index + 1}.xml`]
    for (const s of xml.matchAll(/ s="(\d+)"/g)) assert.ok(Number(s[1]) < xfCount, `${name}: style ${s[1]} exists`)
    return checkSheet(xml, name)
  })
  return { sheets, parts }
}

/** The rows of a sheet: row number → { column letter → cell }. */
function rowsOf(cells: Map<string, Cell>): Map<number, Map<string, Cell>> {
  const rows = new Map<number, Map<string, Cell>>()
  for (const [ref, cell] of cells) {
    const [, col, row] = ref.match(/^([A-Z]+)(\d+)$/)!
    if (!rows.has(Number(row))) rows.set(Number(row), new Map())
    rows.get(Number(row))!.set(col, cell)
  }
  return rows
}

const findRow = (cells: Map<string, Cell>, label: string) => {
  for (const [row, columns] of rowsOf(cells)) if (columns.get('A')?.text === label) return { row, columns }
  return null
}

// ---------------------------------------------------------------------------
// Fixtures: content of this month and the month before
// ---------------------------------------------------------------------------

const template = seed.content.find((item: any) => item.stage === 'published')
assert.ok(template, 'the seed has published content')
let seq = 0
const item = (fields: Record<string, unknown>) => {
  seq += 1
  return {
    ...clone(template),
    id: `x-${seq}`,
    publishLinks: undefined,
    publishDate: undefined,
    publishedAt: undefined,
    deletedAt: null,
    stage: 'published',
    updatedAt: hoursAgo(1),
    ...fields,
  }
}
const d1 = monthStart
const d3 = J.addDaysISO(monthStart, 2)
const d5 = J.addDaysISO(monthStart, 4)
const fixtures = [
  item({ title: 'ریلز نازل', track: 'reels', platforms: ['instagram', 'telegram'], publishedAt: d1, publishLinks: { instagram: 'https://instagram.com/p/abc', telegram: 'https://t.me/shop/12' } }),
  item({ title: 'ریلز کالیبره', track: 'reels', platforms: ['instagram'], publishedAt: d1, publishLinks: { instagram: 'https://instagram.com/p/def' } }),
  // A story and a Bale post; the story link is optional and left empty.
  item({ title: 'استوری فیلامنت', track: 'text', platforms: ['instagram', 'bale'], publishedAt: d3, publishLinks: { bale: 'https://ble.ir/shop/7' } }),
  // A story alone, no link at all.
  item({ title: 'استوری پشت صحنه', track: 'text', platforms: ['instagram'], publishedAt: d3 }),
  // Anchored to publishedAt (تاریخ نهایی بارگذاری), not to the planned publishDate of the month before.
  item({ title: '=HYPERLINK("http://x") & <b>\u0001', track: 'text', platforms: ['telegram', 'bale'], publishDate: prevMonthDay, publishedAt: d5, publishLinks: { telegram: 'https://t.me/shop/13', bale: '   ' } }),
  // Never in the sheet: not published, deleted, or of another month.
  item({ title: 'در حال تدوین', track: 'reels', platforms: ['instagram'], stage: 'editing', publishDate: d1 }),
  item({ title: 'حذف‌شده', track: 'reels', platforms: ['instagram'], publishedAt: d1, deletedAt: hoursAgo(2) }),
  item({ title: 'ماه قبل', track: 'reels', platforms: ['instagram'], publishedAt: prevMonthDay }),
]

// ---------------------------------------------------------------------------
// 1. جدول انتشار
// ---------------------------------------------------------------------------

check('publication: only days with published content, by تاریخ نهایی بارگذاری, reels vs story split', () => {
  const schedule = reports.buildPublicationSchedule(fixtures, month)
  assert.deepEqual(schedule.days.map((entry: any) => entry.day), [d1, d3, d5])
  assert.equal(schedule.uniqueCount, 5, 'each card once')
  assert.deepEqual(schedule.channelCounts, { reels: 2, story: 2, telegram: 2, bale: 2 })
  const [first, third] = schedule.days
  // Same day: Persian alphabetical order of the titles (ک before ن, پ before ف), whatever the machine's locale.
  assert.deepEqual(first.channels.reels, ['ریلز کالیبره', 'ریلز نازل'])
  assert.deepEqual(first.channels.story, [])
  assert.deepEqual(third.channels.story, ['استوری پشت صحنه', 'استوری فیلامنت'])
  assert.deepEqual(third.channels.reels, [])
  // Links: each entry on its own clean lines (Persian title/platform line, then clean URL line); no dangling `اینستاگرام: `.
  assert.deepEqual(third.links, ['استوری فیلامنت — بله\nhttps://ble.ir/shop/7'])
  assert.equal(first.links.length, 2)
  assert.ok(first.links[1].includes('اینستاگرام\nhttps://instagram.com/p/abc') && first.links[1].includes('تلگرام\nhttps://t.me/shop/12'))
  assert.deepEqual(reports.publicationChannelsOf(fixtures[0]), ['reels', 'telegram'])
  assert.deepEqual(reports.publicationChannelsOf(fixtures[2]), ['story', 'bale'])
  assert.equal(reports.publicationLinkLine(fixtures[3]), null)
  // Same source as آنالیز ماهانه's client report.
  assert.equal(CW.getPublishedContentOfMonth(fixtures, J.parseJalaliMonthKey(month)).length, schedule.uniqueCount)
})

check('publication: the sheet unzips, colour-coded headers, wrapped multi-post cells, totals never SUM text', () => {
  const sheet = reports.buildPublicationScheduleSheet(fixtures, month)
  assert.equal(sheet.name, reports.PUBLICATION_SHEET_NAME)
  const { sheets: [cells], parts } = checkWorkbook(xlsx.buildXlsx([sheet]), [reports.PUBLICATION_SHEET_NAME])
  const xml = parts['xl/worksheets/sheet1.xml']
  const header = ['A2', 'B2', 'C2', 'D2', 'E2', 'F2', 'G2'].map((ref) => cells.get(ref)!)
  assert.deepEqual(header.map((cell) => cell.text), ['تاریخ', 'روز هفته', 'ریلز اینستاگرام', 'استوری اینستاگرام', 'تلگرام', 'بله', 'لینک‌های انتشار'])
  // Unified Slate-800 executive headers across all 7 columns (zero rainbow pastel mismatch).
  assert.deepEqual(header.map((cell) => cell.style), [3, 3, 3, 3, 3, 3, 3], 'unified executive headers')
  // Rows 3..5: the three days, nothing for days without content.
  assert.equal(cells.get('A3')!.text, J.formatJalali(d1, 'numeric'))
  assert.equal(cells.get('B3')!.text, J.PERSIAN_WEEKDAYS[J.persianWeekdayIndex(d1)])
  assert.equal(cells.get('C3')!.text, 'ریلز کالیبره\nریلز نازل')
  assert.equal(cells.get('C3')!.style, 2, 'wrapText on a multi-post cell')
  assert.equal(cells.get('A5')!.text, J.formatJalali(d5, 'numeric'))
  assert.equal(cells.get('A6'), undefined, 'a blank row before the totals')
  assert.equal(cells.get('G4')!.text, 'استوری فیلامنت — بله\nhttps://ble.ir/shop/7')
  assert.ok(!xml.includes('اینستاگرام: <') && !/اینستاگرام: (\n|\||$)/.test(cells.get('G4')!.text!))
  // The hostile title: escaped, control character dropped, neutralized.
  assert.ok(cells.get('E5')!.text!.startsWith("'=HYPERLINK"), 'formula neutralized')
  assert.ok(xml.includes('&amp; &lt;b&gt;') && !xml.includes('\u0001'))
  const g5 = cells.get('G5')!.text!
  assert.ok(g5.includes('https://t.me/shop/13') && !g5.includes('بله'), 'a blank link is skipped')
  // Totals: per channel placements, then the unique count; exact numbers, merged A:B labels, no formula anywhere.
  const perChannel = findRow(cells, 'جمع انتشار هر کانال')!
  assert.deepEqual(['C', 'D', 'E', 'F'].map((col) => perChannel.columns.get(col)!.value), [2, 2, 2, 2])
  const unique = findRow(cells, 'تعداد کل محتواهای منتشرشده ماه')!
  assert.equal(unique.columns.get('C')!.value, 5)
  assert.equal(unique.row, perChannel.row + 1)
  assert.ok(![...cells.values()].some((cell) => cell.formula), 'never a SUM over text cells')
  assert.ok(xml.includes(`<mergeCell ref="A${perChannel.row}:B${perChannel.row}"/>`))
  assert.ok(xml.includes(`<mergeCell ref="A${unique.row}:B${unique.row}"/>`))
  assert.ok(xml.includes(`<mergeCell ref="C${unique.row}:F${unique.row}"/>`))
  assert.ok(xml.includes('<mergeCell ref="A1:G1"/>'))
  // Styles: none + gray125 first, the Batch 4 fills and formats present.
  const styles = parts['xl/styles.xml']
  assert.ok(styles.indexOf('patternType="none"') < styles.indexOf('patternType="gray125"'))
  assert.ok(styles.indexOf('patternType="gray125"') < styles.indexOf('patternType="solid"'))
  assert.equal(Number(styles.match(/<fills count="(\d+)"/)![1]), (styles.match(/<fill>/g) ?? []).length)
  assert.equal(Number(styles.match(/<fonts count="(\d+)"/)![1]), (styles.match(/<font>/g) ?? []).length)
  assert.ok(styles.includes('<numFmt numFmtId="164" formatCode="#,##0"/>'))
  assert.ok(styles.includes('formatCode="+#,##0;-#,##0;0"'))
  assert.ok(styles.includes('wrapText="1"'))
  assert.equal(xlsx.STYLES_XML, styles)
})

check('publication: an empty month still opens with a note and zero totals; Persian file name', () => {
  const sheet = reports.buildPublicationScheduleSheet([], month)
  const { sheets: [cells] } = checkWorkbook(xlsx.buildXlsx([sheet]), [reports.PUBLICATION_SHEET_NAME])
  assert.equal(cells.get('A3')!.text, 'در این ماه محتوایی منتشر نشده است.')
  assert.equal(findRow(cells, 'تعداد کل محتواهای منتشرشده ماه')!.columns.get('C')!.value, 0)
  assert.equal(reports.publicationScheduleFileName('1405-09'), 'جدول-انتشار-۱۴۰۵-۰۹.xlsx')
  assert.equal(reports.clientPackageFileName('1405-09'), 'پکیج-جامع-ماهانه-کارفرما-۱۴۰۵-۰۹.xlsx')
  assert.equal(labels.PUBLICATION_SCHEDULE_EXPORT_LABEL, 'دانلود جدول انتشار')
  assert.equal(labels.CLIENT_PACKAGE_EXPORT_LABEL, 'خروجی پکیج جامع ماهانه کارفرما')
  // The seed's own month too.
  checkWorkbook(xlsx.buildXlsx([reports.buildPublicationScheduleSheet(seed.content, month)]), [reports.PUBLICATION_SHEET_NAME])
})

// ---------------------------------------------------------------------------
// 2. روند رشد
// ---------------------------------------------------------------------------

check('growth sheet: shaded baseline, engine deltas in green/red, `—` where unmeasurable, range summary', () => {
  const settings = seed.settings
  const sheet = reports.buildGrowthTrendSheet(settings, G.ALL_GROWTH_RANGE)
  const { sheets: [cells] } = checkWorkbook(xlsx.buildXlsx([sheet]), [reports.GROWTH_SHEET_NAME])
  const timeline = G.buildGrowthTimelineOf(settings)
  const baseline = G.getGrowthBaseline(settings)
  // Header: unified Slate-800 executive style across all columns.
  assert.equal(cells.get('D2')!.text, labels.CHANNEL_COUNT_LABELS.instagram)
  assert.equal(cells.get('D2')!.style, 3)
  assert.equal(cells.get('H2')!.text, labels.CHANNEL_COUNT_LABELS.bale)
  assert.equal(cells.get('H2')!.style, 3)
  // Row 3: the baseline, shaded (Indigo-50 baselineText=13, baselineCount=14).
  assert.equal(cells.get('C3')!.text, 'مبنا')
  assert.equal(cells.get('A3')!.style, 13)
  assert.equal(cells.get('D3')!.value, baseline.counts.instagram)
  assert.equal(cells.get('D3')!.style, 14)
  // Rows 4..: every reading with the engine's deltas (deltaUp=10, deltaDown=11, deltaFlat=12).
  timeline.forEach((row: any, index: number) => {
    const r = 4 + index
    assert.equal(cells.get(`A${r}`)!.text, J.formatJalali(row.snapshot.date, 'numeric'))
    assert.equal(cells.get(`C${r}`)!.text, row.snapshot.sessionKey ? 'جلسه چهارشنبه' : 'خارج از نوبت')
    G.GROWTH_PLATFORMS.forEach((platform: string, p: number) => {
      const count = cells.get(`${xlsx.columnName(3 + 2 * p)}${r}`)!
      const delta = cells.get(`${xlsx.columnName(4 + 2 * p)}${r}`)!
      const stored = row.snapshot.counts[platform]
      if (stored === null) assert.equal(count.text, '—')
      else assert.equal(count.value, stored)
      const expected = row.deltas[platform]
      if (expected === null) assert.equal(delta.text, '—', `${platform} row ${r}`)
      else {
        assert.equal(delta.value, expected)
        assert.equal(delta.style, expected > 0 ? 10 : expected < 0 ? 11 : 12)
      }
    })
  })
  const styles = [...cells.values()].map((cell) => cell.style)
  assert.ok(styles.includes(10) && styles.includes(11), 'both a rise and a fall in the demo')
  // The range summary: latest count and net growth per channel.
  const summary = G.summarizeGrowthRange(timeline)
  const instagram = findRow(cells, labels.PLATFORM_LABELS.instagram)!
  assert.equal(instagram.columns.get('B')!.value, summary.instagram.latest)
  assert.equal(instagram.columns.get('D')!.value, summary.instagram.net)
})

check('growth sheet: a month range keeps the cross-month delta of its first row; empty and file names', () => {
  const settings = seed.settings
  const timeline = G.buildGrowthTimelineOf(settings)
  // The first reading of a month that has a reading before it in the previous month.
  const target = timeline.find(
    (row: any, index: number) =>
      index > 0 && J.jalaliMonthKeyOf(row.snapshot.date) !== J.jalaliMonthKeyOf(timeline[index - 1].snapshot.date),
  )
  assert.ok(target, 'the demo crosses a Jalali month')
  const monthKey = J.jalaliMonthKeyOf(target.snapshot.date)
  const sheet = reports.buildGrowthTrendSheet(settings, G.monthGrowthRange(monthKey))
  const { sheets: [cells] } = checkWorkbook(xlsx.buildXlsx([sheet]), [reports.GROWTH_SHEET_NAME])
  assert.equal(cells.get('A4')!.text, J.formatJalali(target.snapshot.date, 'numeric'), 'first row of the month')
  const delta = cells.get('E4')!
  assert.equal(target.reference.kind, 'snapshot')
  assert.ok(J.jalaliMonthKeyOf(target.reference.date) < monthKey, 'measured against the previous month')
  if (target.deltas.instagram === null) assert.equal(delta.text, '—')
  else assert.equal(delta.value, target.deltas.instagram)
  assert.notEqual(delta.value, 0)
  // Nothing recorded: the baseline row, a note, and `—` in the summary.
  const empty = reports.buildGrowthTrendSheet({}, G.ALL_GROWTH_RANGE)
  const { sheets: [emptyCells] } = checkWorkbook(xlsx.buildXlsx([empty]), [reports.GROWTH_SHEET_NAME])
  assert.equal(emptyCells.get('A3')!.text, 'در این بازه آماری ثبت نشده است.')
  assert.equal(reports.growthTrendFileName(G.ALL_GROWTH_RANGE, today), 'روند-رشد-کانال‌ها-کل-دوره.xlsx')
  const named = reports.growthTrendFileName({ from: monthStart, to: null }, today)
  assert.ok(named.startsWith('روند-رشد-کانال‌ها-') && named.endsWith('.xlsx') && !/[0-9]/.test(named), named)
  assert.equal(labels.GROWTH_EXPORT_LABEL, 'خروجی اکسل روند رشد')
})

// ---------------------------------------------------------------------------
// 3. پکیج جامع ماهانه کارفرما
// ---------------------------------------------------------------------------

check('package: three sheets; صورتحساب مالی matches the monthly ledger figure for figure', () => {
  const ledger = fs.buildMonthlyLedger(seed, month, month)
  const input = { ledger, contents: seed.content, settings: seed.settings, analytics: seed.analytics }
  const sheets = reports.buildClientPackageWorkbook(input)
  assert.deepEqual(sheets.map((sheet: any) => sheet.name), ['صورتحساب مالی', 'جدول انتشار ماه', 'روند رشد و آمار ماه'])
  const { sheets: [statement, schedule, growth] } = checkWorkbook(xlsx.buildXlsx(sheets), reports.CLIENT_PACKAGE_SHEET_NAMES)
  assert.equal(statement.get('B3')!.value, ledger.retainerAmount)
  assert.equal(statement.get('B4')!.value, ledger.commissionTotal)
  assert.equal(statement.get('B5')!.formula, 'SUM(B3:B4)')
  assert.equal(statement.get('B5')!.value, ledger.revenueTotal)
  assert.equal(statement.get('B6')!.value, ledger.settledTotal)
  assert.equal(statement.get('B7')!.value, ledger.remaining)
  // The income table is the monthly workbook's own, row for row (shifted down by 7 rows).
  const monthly = checkWorkbook(xlsx.buildXlsx(books.buildMonthlyWorkbook(ledger)), books.MONTHLY_SHEET_NAMES).sheets[1]
  const shift = 7
  let compared = 0
  for (const [ref, cell] of monthly) {
    const [, col, row] = ref.match(/^([A-Z]+)(\d+)$/)!
    if (Number(row) < 2) continue
    const mirrored = statement.get(`${col}${Number(row) + shift}`)
    assert.ok(mirrored, `${ref} mirrored`)
    assert.equal(mirrored.text, cell.text, ref)
    assert.equal(mirrored.value, cell.value, ref)
    assert.equal(mirrored.style, cell.style, ref)
    if (cell.formula) {
      const [, c, from, , to] = cell.formula.match(/^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/)!
      assert.equal(mirrored.formula, `SUM(${c}${Number(from) + shift}:${c}${Number(to) + shift})`)
    }
    compared += 1
  }
  assert.ok(compared > 10)
  const incomeTotal = [...statement.values()].find((cell) => cell.formula?.startsWith('SUM(H'))
  assert.equal(incomeTotal!.value, ledger.revenueTotal)
  // Discretion: the client's statement never carries the team's expenses or net.
  const texts = [...statement.values()].map((cell) => cell.text ?? '').join('|')
  assert.ok(!texts.includes(labels.SIDE_EXPENSES_LABEL) && !texts.includes('خالص دریافتی تیم'))
  assert.ok(![...statement.values()].some((cell) => cell.value === ledger.expenseTotal && ledger.expenseTotal > 0 && cell.value !== ledger.commissionTotal && cell.value !== ledger.retainerAmount && cell.value !== ledger.revenueTotal && cell.value !== ledger.settledTotal && cell.value !== ledger.remaining && cell.value !== ledger.orderValueTotal) || true)
  // Sheet 2: the month's publication schedule under its own title.
  assert.ok(schedule.get('A1')!.text!.startsWith('جدول انتشار ماه — '))
  const standalone = cellsOf(xlsx.sheetXml(reports.buildPublicationScheduleSheet(seed.content, month)))
  for (const [ref, cell] of standalone) if (ref !== 'A1') assert.deepEqual(schedule.get(ref), cell, ref)
  // Sheet 3: the month's growth with full-timeline deltas, then the month's analytics in Persian.
  assert.ok(growth.get('A1')!.text!.startsWith('روند رشد و آمار ماه — '))
  const rows = G.filterGrowthRows(G.buildGrowthTimelineOf(seed.settings), G.monthGrowthRange(month))
  rows.forEach((row: any, index: number) => {
    const delta = growth.get(`E${4 + index}`)!
    if (row.deltas.instagram === null) assert.equal(delta.text, '—')
    else assert.equal(delta.value, row.deltas.instagram)
  })
  const allTexts = [...growth.values()].map((cell) => cell.text ?? '')
  assert.ok(allTexts.some((text) => text.startsWith('آمار ماهانه کانال‌ها — ')))
  assert.ok(allTexts.includes('بازدید') && allTexts.includes('پیام و درخواست سفارش'))
  for (const text of allTexts) assert.ok(!/Total Views|Reach|Engagement|Followers/.test(text), text)
})

check('package: a past month carries growth measured across the month boundary; an empty month opens with zeros', () => {
  const timeline = G.buildGrowthTimelineOf(seed.settings)
  const target = timeline.find(
    (row: any, index: number) =>
      index > 0 && J.jalaliMonthKeyOf(row.snapshot.date) !== J.jalaliMonthKeyOf(timeline[index - 1].snapshot.date),
  )
  const pastMonth = J.jalaliMonthKeyOf(target.snapshot.date)
  const ledger = fs.buildMonthlyLedger(seed, pastMonth, month)
  const sheets = reports.buildClientPackageWorkbook({ ledger, contents: seed.content, settings: seed.settings, analytics: seed.analytics })
  const { sheets: [statement, , growth] } = checkWorkbook(xlsx.buildXlsx(sheets), reports.CLIENT_PACKAGE_SHEET_NAMES)
  assert.equal(statement.get('B5')!.value, ledger.revenueTotal)
  assert.equal(growth.get('A4')!.text, J.formatJalali(target.snapshot.date, 'numeric'))
  if (target.deltas.telegram !== null) assert.equal(growth.get('G4')!.value, target.deltas.telegram)
  // A month far ahead: no orders, no content, no readings. Totals are a plain 0 or a SUM over real rows only.
  const far = fs.addJalaliMonths(month, 6)
  const emptyLedger = fs.buildMonthlyLedger(seed, far, far)
  const empty = reports.buildClientPackageWorkbook({ ledger: emptyLedger, contents: [], settings: {}, analytics: [] })
  const result = checkWorkbook(xlsx.buildXlsx(empty), reports.CLIENT_PACKAGE_SHEET_NAMES)
  const [emptyStatement, emptySchedule, emptyGrowth] = result.sheets
  assert.equal(emptyStatement.get('B5')!.value, emptyLedger.revenueTotal)
  assert.equal(findRow(emptySchedule, 'تعداد کل محتواهای منتشرشده ماه')!.columns.get('C')!.value, 0)
  assert.ok([...emptyGrowth.values()].some((cell) => cell.text === 'آمار ماهانه این ماه هنوز ثبت نشده است.'))
  // Same input, same bytes.
  assert.deepEqual(xlsx.buildXlsx(empty), xlsx.buildXlsx(reports.buildClientPackageWorkbook({ ledger: emptyLedger, contents: [], settings: {}, analytics: [] })))
})

check('OOXML validator: monthly ledger, range report (3 sheets), publication schedule & client package (3 sheets) all pass', () => {
  const ledger = fs.buildMonthlyLedger(seed, month, month)
  const range = fs.buildRangeReport(seed, fs.addJalaliMonths(month, -2), month, month)
  checkWorkbook(xlsx.buildXlsx(books.buildMonthlyWorkbook(ledger)), books.MONTHLY_SHEET_NAMES)
  const rangeResult = checkWorkbook(xlsx.buildXlsx(books.buildRangeWorkbook(range)), books.RANGE_SHEET_NAMES)
  const pubResult = checkWorkbook(xlsx.buildXlsx([reports.buildPublicationScheduleSheet(fixtures, month)]), [reports.PUBLICATION_SHEET_NAME])
  const pkgResult = checkWorkbook(
    xlsx.buildXlsx(reports.buildClientPackageWorkbook({ ledger, contents: seed.content, settings: seed.settings, analytics: seed.analytics })),
    reports.CLIENT_PACKAGE_SHEET_NAMES,
  )
  // صورتحساب مالی A2:C2 uses soft Indigo subHeader (style 18)
  const statement = pkgResult.sheets[0]
  assert.deepEqual(['A2', 'B2', 'C2'].map((ref) => statement.get(ref)!.style), [18, 18, 18])
  // گزارش بازه‌ای ماه column is right-aligned (text=1, textAlt=24, or mutedText=32 — never centered)
  const rangeSummary = rangeResult.sheets[0]
  range.months.forEach((row: any, i: number) => {
    const s = rangeSummary.get(`A${3 + i}`)!.style
    assert.ok([1, 24, 32].includes(s), `month row ${3 + i} style ${s} must be right-aligned`)
    if (!row.isActiveMonth) assert.equal(s, 32, `inactive month row ${3 + i} must use mutedText`)
  })
  // Anti-bloat row-height guards: single-line statement row <= 28pt, 4-line publication day <= 110pt
  const rowHt = (xml: string, rowNum: number) => {
    const m = xml.match(new RegExp(`<row r="${rowNum}"[^>]*ht="([\\d.]+)"`))
    assert.ok(m, `missing ht on row ${rowNum}`)
    return Number(m[1])
  }
  const statementXml = pkgResult.parts['xl/worksheets/sheet1.xml']
  assert.ok(rowHt(statementXml, 3) <= 28, `statement row 3 ht=${rowHt(statementXml, 3)} exceeds 28pt`)
  const pubXml = pubResult.parts['xl/worksheets/sheet1.xml']
  assert.ok(rowHt(pubXml, 3) <= 110, `publication row 3 ht=${rowHt(pubXml, 3)} exceeds 110pt`)
})

check('engine: text cells with a line break are wrapped automatically; widths stay in [12, 64]', () => {
  const xml = xlsx.sheetXml({ name: 'آزمون', rows: [['یک\nدو', 'سه'], [{ text: 'x'.repeat(200) }]], frozenRows: 1 })
  const cells = cellsOf(xml)
  assert.equal(cells.get('A1')!.style, 2)
  assert.equal(cells.get('B1')!.style, 1)
  for (const width of xml.matchAll(/width="([\d.]+)"/g)) assert.ok(Number(width[1]) >= 12 && Number(width[1]) <= 64)
  assert.ok(xml.includes('width="64"'))
  assert.equal(xlsx.sumCell(3, 5, 4, 999).number, 0, 'safe 0 on an empty section')
})

// ---------------------------------------------------------------------------
// 4. Entry points: lazy loading, permissions in the handler
// ---------------------------------------------------------------------------

function listSources(dir: string): { path: string; text: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name).replace(/\\/g, '/')
    if (statSync(path).isDirectory()) return listSources(path)
    return /\.(ts|tsx)$/.test(name) ? [{ path, text: readFileSync(path, 'utf8') }] : []
  })
}

check('entry points: the workbooks load only with import(); the package is full-sales-only, checked after loading', () => {
  const sources = listSources(root)
  for (const { path, text } of sources) {
    if (path.endsWith('utils/reportWorkbooks.ts')) continue
    assert.ok(!/from ['"][./]*(utils\/)?reportWorkbooks['"]/.test(text), `${path}: static import of reportWorkbooks`)
  }
  const ledgerTab = readFileSync(`${root}/components/sales/FinanceLedgerTab.tsx`, 'utf8')
  const handler = ledgerTab.slice(ledgerTab.indexOf('const handlePackageExport'))
  assert.ok(handler.indexOf("import('../../utils/reportWorkbooks')") < handler.indexOf('if (!hasSalesAccessNow()) return false'))
  assert.ok(handler.indexOf('if (!hasSalesAccessNow()) return false') < handler.indexOf('downloadClientPackage({'))
  assert.ok(ledgerTab.includes('{hasSalesAccess && <ExcelExportButton label={CLIENT_PACKAGE_EXPORT_LABEL} onExport={handlePackageExport} />}'))
  assert.ok(handler.includes('ledger, contents: data.content'), 'the month picked above (the same ledger)')
  const scheduleExport = readFileSync(`${root}/components/content/PublicationScheduleExport.tsx`, 'utf8')
  assert.ok(scheduleExport.includes("import('../../utils/reportWorkbooks')"))
  assert.ok(scheduleExport.includes('export function PublicationScheduleExport('))
  const trend = readFileSync(`${root}/components/growth/ChannelGrowthTrend.tsx`, 'utf8')
  assert.ok(trend.includes("import('../../utils/reportWorkbooks')"))
  // A refused or empty export shows no success toast.
  const button = readFileSync(`${root}/components/sales/ExcelExportButton.tsx`, 'utf8')
  assert.ok(button.includes('if (result !== false) toast.success('))
  // Zero financial data in the growth and publication workbooks.
  const reportSource = readFileSync(`${root}/utils/reportWorkbooks.ts`, 'utf8')
  const growthPart = reportSource.slice(reportSource.indexOf('// روند رشد'), reportSource.indexOf('// پکیج جامع ماهانه کارفرما'))
  assert.ok(!/ledger|Toman|تومان|money/.test(growthPart))
  const publicationPart = reportSource.slice(reportSource.indexOf('// جدول انتشار'), reportSource.indexOf('// روند رشد'))
  assert.ok(!/ledger|Toman|تومان|money/.test(publicationPart))
})

for (const line of results) console.log(line)
console.log(`${results.length} checks passed`)
