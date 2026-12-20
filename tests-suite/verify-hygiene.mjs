// Hygiene gate over src/ (and dist/ when built). Pure Node, UTF-8 safe for Persian patterns.
// Usage: node tests-suite/verify-hygiene.mjs   → exit 0 when every rule has 0 hits.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })

const sources = walk(join(root, 'src')).filter((path) => /\.(ts|tsx|css)$/.test(path))
// The one place English UI text is allowed (the `آنالیز ماهانه` metric names).
const ENGLISH_ALLOWLIST = new Set(['analyticsLabels.ts'])

const RULES = [
  ['role name «مدیر پروژه»', /مدیر پروژه/],
  ['physical margin/padding/inset class', /(?<![\w-])-?(ml|mr|pl|pr|left|right)-(\d|auto|px|full|\[)/],
  ['physical text alignment', /\btext-(left|right)\b/],
  ['physical border/rounded side', /(?<![\w-])(border|rounded)-(l|r|tl|tr|bl|br)(?![\w])/],
  ['alert() / confirm()', /(?<![\w.])(alert|confirm)\(|window\.(alert|confirm)\(/],
  ['UTC day slice .slice(0, 10)', /\.slice\(0,\s*10\)/],
  ['letter-spacing tracking-*', /(?<![\w-])tracking-/],
  ['native date input', /type=["']date["']/],
  ['console.log/info/debug', /console\.(log|info|debug)\(/],
  ['Google Fonts CDN', /fonts\.googleapis|fonts\.gstatic/],
]
// English words inside UI strings: label-like attributes, and JSX text between tags.
const ENGLISH_UI = [
  /(?:aria-label|title|placeholder|alt)="([^"]*[A-Za-z]{3,}[^"]*)"/g,
  // `(?<![=-])`: not the `>` of an arrow (`=> Promise<void>`), which is a type, not JSX text.
  /(?<![=-])>\s*([A-Za-z][A-Za-z ]{3,}[A-Za-z])\s*</g,
]
const isUrlLike = (text) => /^(https?:\/\/|www\.|@|[\w.-]+\.(com|ir|org|net))/i.test(text.trim())

const failures = []
for (const path of sources) {
  const file = relative(root, path)
  const lines = readFileSync(path, 'utf8').split(/\r?\n/)
  lines.forEach((line, index) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return // comments are not UI
    for (const [name, pattern] of RULES) {
      if (pattern.test(line)) failures.push(`${name}: ${file}:${index + 1}`)
    }
    if (!path.endsWith('.tsx') || ENGLISH_ALLOWLIST.has(basename(path))) return
    for (const pattern of ENGLISH_UI) {
      for (const match of line.matchAll(pattern)) {
        if (!isUrlLike(match[1])) failures.push(`English UI text «${match[1]}»: ${file}:${index + 1}`)
      }
    }
  })
}

// localStorage only behind the repository and the session.
for (const path of sources) {
  const file = relative(root, path).replace(/\\/g, '/')
  if (/localStorage/.test(readFileSync(path, 'utf8')) && !/services\/(db|session)\.ts$/.test(file)) {
    failures.push(`localStorage outside services/db.ts and services/session.ts: ${file}`)
  }
}

// Built output: hash-only chunk names and no monitor names anywhere.
const assets = join(root, 'dist', 'assets')
let distNote = 'dist/ not built: skipped'
if (existsSync(assets)) {
  const files = walk(join(root, 'dist'))
  for (const path of files) {
    const name = basename(path)
    if (path.endsWith('.js') && !/^index-/.test(name) && /stealth|monitor|pmmetrics|dashboard|calendar|sales|wednesday|website/i.test(name)) {
      failures.push(`readable chunk name: dist/${relative(join(root, 'dist'), path)}`)
    }
    if (/\.(js|css|html)$/.test(name) && /Stealth|PM Monitor|StealthPmMonitor|pmMetrics/.test(readFileSync(path, 'utf8'))) {
      failures.push(`monitor name in build output: ${name}`)
    }
  }
  distNote = `dist/ checked (${files.length} files)`
}

if (failures.length > 0) {
  console.log(`HYGIENE FAIL (${failures.length})`)
  for (const failure of failures) console.log(`  - ${failure}`)
  process.exit(1)
}
console.log(`HYGIENE PASS: ${sources.length} source files, ${RULES.length + 2} rules, ${distNote}`)
