// Self-contained Supabase Edge Function: Telegram Single-Group Notification Bot
// Architecture: Single Group + Confidential Popup (show_alert: true) + Deep Link
//
// Zero relative imports outside this directory: works identically via
//   supabase functions deploy telegram-bot --use-api --no-verify-jwt
// AND via Supabase Dashboard "Via Editor" copy-paste.
//
// Required secrets (set in Supabase Edge Function Secrets — never hardcoded):
//   TELEGRAM_BOT_TOKEN
//   TELEGRAM_WEBHOOK_SECRET
//   TELEGRAM_GROUP_CHAT_ID
//   BOT_DISPATCH_SECRET
// Optional:
//   PANEL_URL (defaults to https://ah-b2005.github.io/workshop-panel/)
// Provided by Supabase runtime:
//   SUPABASE_URL
//   SUPABASE_SECRET_KEYS (JSON with `.default`) or SUPABASE_SERVICE_ROLE_KEY

type MemberKey = 'beik' | 'davari' | 'jahangiri'
type AccessScope =
  | 'team'
  | 'beik_davari'
  | 'beik_jahangiri'
  | 'beik_only'
  | 'jahangiri_own_ledger'

type EntityType =
  | 'tasks'
  | 'content'
  | 'site_tickets'
  | 'leads'
  | 'lead_financials'
  | 'fixed_retainers'
  | 'settlements'
  | 'ledger_entries'
  | 'wednesday_meetings'

interface TeamProfile {
  user_id: string
  member_key: MemberKey
  display_name: string
  telegram_user_id: number | null
  telegram_username: string | null
}

interface TelegramNotificationRow {
  id: number
  entity_type: EntityType
  entity_id: string
  access_scope: AccessScope
  recipient_member_key: MemberKey | null
  telegram_message_id: number | null
  created_at: string
}

interface DbChangePayload {
  event: 'db_change'
  entity_type: EntityType
  entity_id: string
  action?: string
  access_scope: AccessScope
  recipient_member_key?: MemberKey | null
  actor_member_key?: MemberKey | null
  old_stage?: string | null
  new_stage?: string | null
}

interface CronPayload {
  event: 'cron_check'
}

interface InlineButton {
  text: string
  url?: string
  callback_data?: string
}

interface TelegramMessage {
  message_id: number
  message_thread_id?: number
  text?: string
  from?: {
    id: number
    username?: string
    first_name?: string
    last_name?: string
  }
  chat: {
    id: number
    type: string
    title?: string
  }
}

interface TelegramCallbackQuery {
  id: string
  from: {
    id: number
    username?: string
    first_name?: string
  }
  data?: string
  message?: {
    message_id: number
    chat: { id: number }
  }
}

interface TelegramUpdate {
  update_id?: number
  message?: TelegramMessage
  callback_query?: TelegramCallbackQuery
}

// ---------------------------------------------------------------------------
// Constants & Persian Labels (aligned with src/constants/labels.ts)
// ---------------------------------------------------------------------------

const DEFAULT_PANEL_URL = 'https://ah-b2005.github.io/workshop-panel/'
const TEHRAN_TZ = 'Asia/Tehran'
const MAX_ALERT_LENGTH = 195
const TELEGRAM_OK_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' }

const MEMBER_FALLBACK_NAMES: Record<MemberKey, string> = {
  beik: 'بیک‌محمدلو',
  davari: 'داوری',
  jahangiri: 'جهانگیری',
}

const CONTENT_STAGE_LABELS: Record<string, string> = {
  idea: 'ایده و سناریو',
  script_approval: 'نهایی‌سازی سناریو',
  ready_to_shoot: 'آماده آفیش',
  editing: 'در حال تدوین',
  team_review: 'تایید بیک‌محمدلو',
  needs_revision: 'نیاز به اصلاح',
  ready_to_upload: 'آماده انتشار',
  published: 'منتشر شده',
}

const SITE_STAGE_LABELS: Record<string, string> = {
  requested: '۱. ثبت درخواست',
  in_progress: '۲. در حال انجام',
  client_review: '۳. بررسی و تایید کارفرما',
  done: '۴. انجام‌شده',
}

const LEAD_STAGE_LABELS: Record<string, string> = {
  wednesday_review: 'منتظر بررسی چهارشنبه',
  call_queue: 'تماس و پیگیری',
  catalog_sent: 'تماس و پیگیری',
  awaiting_3d_file: 'تماس و پیگیری',
  awaiting_workshop: 'در انتظار کارگاه',
  pricing: 'اعلام قیمت و نهایی‌سازی',
  won: 'سفارش قطعی',
  lost: 'بایگانی ناموفق',
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'در انتظار پرداخت',
  deposit: 'پیش‌پرداخت',
  settled: 'تسویه کامل',
}

const SETTLEMENT_STATUS_LABELS: Record<string, string> = {
  open: 'باز',
  sent_to_client: 'ارسال‌شده برای کارفرما',
  settled: 'تسویه‌شده',
}

const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  graphic_design: 'طراحی کاور و گرافیک',
  advertising: 'تبلیغات',
  transport: 'ایاب‌وذهاب و کارگاه',
  equipment: 'تجهیزات',
  subscription: 'اشتراک و ابزار',
  other: 'سایر',
}

const TASK_AREA_LABELS: Record<string, string> = {
  content: 'محتوا',
  sales: 'فروش',
  website: 'سایت',
  general: 'عمومی',
}

// ---------------------------------------------------------------------------
// Environment & Security Helpers
// ---------------------------------------------------------------------------

function getEnv(name: string): string {
  return (Deno.env.get(name) ?? '').trim()
}

function getSupabaseAdminKey(): string {
  const secretKeysRaw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (secretKeysRaw) {
    try {
      const parsed = JSON.parse(secretKeysRaw) as Record<string, unknown>
      if (typeof parsed.default === 'string' && parsed.default.trim() !== '') {
        return parsed.default.trim()
      }
    } catch {
      // Fallback cleanly to SUPABASE_SERVICE_ROLE_KEY below.
    }
  }
  return getEnv('SUPABASE_SERVICE_ROLE_KEY')
}

function getPanelBaseUrl(): string {
  const raw = getEnv('PANEL_URL') || DEFAULT_PANEL_URL
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return DEFAULT_PANEL_URL
    return u.toString()
  } catch {
    return DEFAULT_PANEL_URL
  }
}

function getNeutralPanelUrl(): string {
  const url = new URL(getPanelBaseUrl())
  url.search = ''
  url.hash = ''
  return url.toString()
}

function buildPanelUrl(view: string, id?: string | null): string {
  const url = new URL(getPanelBaseUrl())
  url.search = ''
  url.hash = ''
  url.searchParams.set('view', view)
  if (id && id.trim() !== '') {
    url.searchParams.set('id', id.trim())
  }
  return url.toString()
}

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b) return false
  const enc = new TextEncoder()
  const bufA = enc.encode(a)
  const bufB = enc.encode(b)
  const maxLen = Math.max(bufA.length, bufB.length)
  let diff = bufA.length ^ bufB.length
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0)
  }
  return diff === 0
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: TELEGRAM_OK_HEADERS })
}

// ---------------------------------------------------------------------------
// Formatting, HTML Escaping, Jalali Dates & Tehran Time
// ---------------------------------------------------------------------------

function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])
}

function formatToman(amount: number | null | undefined): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—'
  const rounded = Math.round(amount)
  const grouped = Math.abs(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '٬')
  const sign = rounded < 0 ? '-' : ''
  return `${sign}${toPersianDigits(grouped)} تومان`
}

function clipText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`
}

function truncateAlert(text: string): string {
  const chars = Array.from(text.trim())
  if (chars.length <= MAX_ALERT_LENGTH) return chars.join('')
  return `${chars.slice(0, MAX_ALERT_LENGTH - 1).join('').trimEnd()}…`
}

function gregorianToJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
  let gy2 = gm > 2 ? gy + 1 : gy
  let days =
    355666 +
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) +
    gd +
    gdm[gm - 1]
  let jy = -1595 + 33 * Math.floor(days / 12053)
  days %= 12053
  jy += 4 * Math.floor(days / 1461)
  days %= 1461
  if (days > 365) {
    jy += Math.floor((days - 1) / 365)
    days = (days - 1) % 365
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30)
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30)
  return [jy, jm, jd]
}

function formatJalaliShort(isoDate: string | null | undefined): string {
  if (!isoDate) return 'بدون تاریخ'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim())
  if (!match) return toPersianDigits(isoDate)
  const [jy, jm, jd] = gregorianToJalali(Number(match[1]), Number(match[2]), Number(match[3]))
  const pad2 = (n: number) => String(n).padStart(2, '0')
  return toPersianDigits(`${jy}/${pad2(jm)}/${pad2(jd)}`)
}

interface TehranParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  isoDate: string
}

function getTehranNow(now = new Date()): TehranParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: TEHRAN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = formatter.formatToParts(now)
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0')
  const year = num('year')
  const month = num('month')
  const day = num('day')
  const rawHour = num('hour')
  const hour = rawHour === 24 ? 0 : rawHour
  const minute = num('minute')
  const pad2 = (n: number) => String(n).padStart(2, '0')
  return {
    year,
    month,
    day,
    hour,
    minute,
    isoDate: `${year}-${pad2(month)}-${pad2(day)}`,
  }
}

function addDaysToISO(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  const pad2 = (n: number) => String(n).padStart(2, '0')
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
}

function parseTehranDateTimeToUtcMs(isoDate: string, timeHHMM: string): number | null {
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  const tMatch = /^(\d{1,2}):(\d{2})/.exec((timeHHMM || '08:00').trim())
  if (!dMatch || !tMatch) return null
  const y = Number(dMatch[1])
  const m = Number(dMatch[2])
  const d = Number(dMatch[3])
  const hh = Number(tMatch[1])
  const mm = Number(tMatch[2])
  // Asia/Tehran is permanently UTC+03:30 (DST abolished).
  return Date.UTC(y, m - 1, d, hh - 3, mm - 30)
}

function isQuietHours(now = new Date()): boolean {
  const { hour } = getTehranNow(now)
  return hour >= 23 || hour < 8
}

function sanitizeUsername(raw: string | null | undefined): string | null {
  if (!raw) return null
  const stripped = raw.trim().replace(/^@+/, '')
  return /^[A-Za-z0-9_]{3,64}$/.test(stripped) ? stripped : null
}

function formatMention(
  profile: TeamProfile | undefined,
  memberKey: MemberKey,
  actorKey?: MemberKey | null,
): string {
  const displayName = profile?.display_name || MEMBER_FALLBACK_NAMES[memberKey]
  if (actorKey && actorKey === memberKey) return ''
  const username = sanitizeUsername(profile?.telegram_username)
  if (username) return `@${username}`
  if (profile?.telegram_user_id) {
    return `<a href="tg://user?id=${profile.telegram_user_id}">${escapeHtml(displayName)}</a>`
  }
  return escapeHtml(displayName)
}

function formatPlainName(
  profiles: Map<MemberKey, TeamProfile>,
  memberKey: MemberKey | null | undefined,
): string {
  if (!memberKey) return 'نامشخص'
  return profiles.get(memberKey)?.display_name || MEMBER_FALLBACK_NAMES[memberKey]
}

// ---------------------------------------------------------------------------
// Minimal PostgREST Admin Client (Zero External Dependencies)
// ---------------------------------------------------------------------------

async function pgRequest<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
    headers?: Record<string, string>
  } = {},
): Promise<{ status: number; data: T | null; error: string | null }> {
  const supabaseUrl = getEnv('SUPABASE_URL').replace(/\/+$/, '')
  const serviceKey = getSupabaseAdminKey()
  if (!supabaseUrl || !serviceKey) {
    console.error('pgRequest: missing env var', {
      hasSupabaseUrl: supabaseUrl !== '',
      hasAdminKey: serviceKey !== '',
      path,
    })
    return { status: 500, data: null, error: 'Missing Supabase admin env vars' }
  }

  const method = options.method ?? 'GET'
  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    console.error('pgRequest failed:', {
      method,
      path,
      status: res.status,
      body: errText.slice(0, 300),
    })
    return { status: res.status, data: null, error: errText || `HTTP ${res.status}` }
  }

  const text = await res.text()
  if (!text) return { status: res.status, data: null, error: null }
  try {
    return { status: res.status, data: JSON.parse(text) as T, error: null }
  } catch (err) {
    console.error('pgRequest: invalid JSON response', {
      method,
      path,
      status: res.status,
      error: err instanceof Error ? err.message : String(err),
    })
    return { status: res.status, data: null, error: null }
  }
}

async function fetchProfiles(): Promise<Map<MemberKey, TeamProfile>> {
  const map = new Map<MemberKey, TeamProfile>()
  const res = await pgRequest<TeamProfile[]>(
    'team_profiles?select=user_id,member_key,display_name,telegram_user_id,telegram_username',
  )
  for (const row of res.data ?? []) {
    map.set(row.member_key, row)
  }
  return map
}

async function fetchProfileByTelegramId(tgUserId: number): Promise<TeamProfile | null> {
  const res = await pgRequest<TeamProfile[]>(
    `team_profiles?select=user_id,member_key,display_name,telegram_user_id,telegram_username&telegram_user_id=eq.${encodeURIComponent(String(tgUserId))}&limit=1`,
  )
  return res.data?.[0] ?? null
}

async function insertNotification(row: {
  entity_type: EntityType
  entity_id: string
  access_scope: AccessScope
  recipient_member_key: MemberKey | null
}): Promise<number | null> {
  const res = await pgRequest<TelegramNotificationRow[]>('telegram_notifications', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: row,
  })
  return res.data?.[0]?.id ?? null
}

async function updateNotificationMessageId(id: number, messageId: number): Promise<void> {
  await pgRequest(`telegram_notifications?id=eq.${id}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: { telegram_message_id: messageId },
  })
}

async function claimDedupeKey(dedupeKey: string): Promise<'claimed' | 'duplicate' | 'error'> {
  const res = await pgRequest('telegram_dispatch_log', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: { dedupe_key: dedupeKey },
  })
  if (res.status >= 200 && res.status < 300) return 'claimed'
  if (res.status === 409) return 'duplicate'
  console.error('claimDedupeKey failed:', {
    dedupeKey,
    status: res.status,
    error: res.error ? res.error.slice(0, 200) : null,
  })
  return 'error'
}

async function releaseDedupeKey(dedupeKey: string): Promise<void> {
  await pgRequest(`telegram_dispatch_log?dedupe_key=eq.${encodeURIComponent(dedupeKey)}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  })
}

// ---------------------------------------------------------------------------
// Telegram Bot API Client
// ---------------------------------------------------------------------------

async function callTelegram<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; result?: T; error_code?: number; description?: string }> {
  const token = getEnv('TELEGRAM_BOT_TOKEN')
  if (!token) {
    console.error('callTelegram: missing TELEGRAM_BOT_TOKEN', { method })
    return { ok: false, description: 'Missing TELEGRAM_BOT_TOKEN' }
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const rawText = await res.text().catch(() => '')
  let data: { ok: boolean; result?: T; error_code?: number; description?: string }
  try {
    data = JSON.parse(rawText) as { ok: boolean; result?: T; error_code?: number; description?: string }
  } catch {
    console.error('callTelegram: non-JSON response', {
      method,
      httpStatus: res.status,
      body: rawText.slice(0, 300),
    })
    return { ok: false, error_code: res.status, description: 'Non-JSON Telegram response' }
  }
  if (!res.ok || !data.ok) {
    console.error('callTelegram failed:', {
      method,
      httpStatus: res.status,
      error_code: data.error_code ?? null,
      description: data.description ?? 'unknown',
    })
  }
  return data
}

async function sendGroupMessage(opts: {
  text: string
  buttons: InlineButton[]
  disableNotification?: boolean
}): Promise<number | null> {
  const chatId = getEnv('TELEGRAM_GROUP_CHAT_ID')
  if (!chatId) {
    console.error('sendGroupMessage: missing TELEGRAM_GROUP_CHAT_ID')
    return null
  }
  const quiet = opts.disableNotification ?? isQuietHours()
  const resp = await callTelegram<{ message_id: number }>('sendMessage', {
    chat_id: chatId,
    text: opts.text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    disable_notification: quiet,
    reply_markup: {
      inline_keyboard: [opts.buttons],
    },
  })
  if (!resp.ok) {
    console.error('sendGroupMessage: Telegram rejected message', {
      error_code: resp.error_code ?? null,
      description: resp.description ?? 'unknown',
      quiet,
      textLength: opts.text.length,
      buttonCount: opts.buttons.length,
    })
    return null
  }
  const messageId = resp.result?.message_id ?? null
  if (!messageId) {
    console.error('sendGroupMessage: sendMessage ok but missing message_id')
  }
  return messageId
}

async function answerCallbackQuery(
  callbackQueryId: string,
  text: string,
  showAlert = true,
): Promise<void> {
  await callTelegram('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text: truncateAlert(text),
    show_alert: showAlert,
  })
}

async function dispatchConfidentialAlert(opts: {
  entityType: EntityType
  entityId: string
  accessScope: Exclude<AccessScope, 'team'>
  recipientKey: MemberKey | null
  actorKey?: MemberKey | null
  profiles: Map<MemberKey, TeamProfile>
  neutralLine: string
  headline?: string
  disableNotification?: boolean
}): Promise<boolean> {
  const notifId = await insertNotification({
    entity_type: opts.entityType,
    entity_id: opts.entityId,
    access_scope: opts.accessScope,
    recipient_member_key: opts.recipientKey,
  })
  if (!notifId) {
    console.error('dispatchConfidentialAlert: failed to insert telegram_notifications row', {
      entityType: opts.entityType,
      entityId: opts.entityId,
      accessScope: opts.accessScope,
    })
    return false
  }

  const mention = opts.recipientKey
    ? formatMention(opts.profiles.get(opts.recipientKey), opts.recipientKey, opts.actorKey)
    : ''
  const text = opts.headline
    ? `${opts.headline}\n${mention ? `${mention} ` : ''}${escapeHtml(opts.neutralLine)}`
    : `${mention ? `🔔 ${mention}\n` : '🔔 '}${escapeHtml(opts.neutralLine)}`

  // Neutral root URL only: never leak `?view=website` or `?view=sales&id=...` in confidential group buttons.
  const messageId = await sendGroupMessage({
    text,
    disableNotification: opts.disableNotification,
    buttons: [
      { text: '👁 مشاهده جزئیات', callback_data: `v:${notifId}` },
      { text: '🔗 باز کردن در پنل', url: getNeutralPanelUrl() },
    ],
  })
  if (!messageId) return false
  await updateNotificationMessageId(notifId, messageId)
  return true
}

// ---------------------------------------------------------------------------
// Strict Authorization Mirroring supabase/schema.sql RLS
// ---------------------------------------------------------------------------

function isScopeAuthorized(memberKey: MemberKey, scope: AccessScope, entityType: EntityType): boolean {
  if (memberKey === 'beik') return true

  if (memberKey === 'davari') {
    if (scope === 'beik_only' || scope === 'beik_jahangiri') return false
    if (entityType === 'site_tickets') return false
    return true
  }

  if (memberKey === 'jahangiri') {
    if (scope === 'beik_only' || scope === 'beik_davari') return false
    if (
      entityType === 'leads' ||
      entityType === 'lead_financials' ||
      entityType === 'fixed_retainers' ||
      entityType === 'settlements'
    ) {
      return false
    }
    return true
  }

  return false
}

// ---------------------------------------------------------------------------
// /whoami Command Handler
// ---------------------------------------------------------------------------

async function handleWhoAmI(msg: TelegramMessage): Promise<void> {
  const from = msg.from
  if (!from) return
  const lines = [
    '<b>اطلاعات اتصال تلگرام</b>',
    `شناسه کاربری (<code>user_id</code>): <code>${from.id}</code>`,
  ]
  const username = sanitizeUsername(from.username)
  lines.push(username ? `نام کاربری: @${escapeHtml(username)}` : 'نام کاربری: ثبت نشده')
  if (msg.chat.type === 'group' || msg.chat.type === 'supergroup') {
    lines.push(`شناسه گروه (<code>chat_id</code>): <code>${msg.chat.id}</code>`)
  }
  await callTelegram('sendMessage', {
    chat_id: msg.chat.id,
    text: lines.join('\n'),
    parse_mode: 'HTML',
    reply_to_message_id: msg.message_id,
    ...(msg.message_thread_id ? { message_thread_id: msg.message_thread_id } : {}),
    disable_notification: true,
  })
}

// ---------------------------------------------------------------------------
// Callback Query Handler (Confidential Popup <= 195 chars)
// ---------------------------------------------------------------------------

const UNAUTH_TEXT = 'دسترسی این مورد برای اکانت شما فعال نیست.'
const MISSING_TEXT = 'این مورد حذف شده یا دیگر در دسترس نیست.'

async function buildPopupSummary(
  memberKey: MemberKey,
  notif: TelegramNotificationRow,
  profiles: Map<MemberKey, TeamProfile>,
): Promise<string> {
  const eid = encodeURIComponent(notif.entity_id)

  if (notif.entity_type === 'tasks') {
    const res = await pgRequest<Array<{
      id: string
      title: string
      area: string
      assignee_id: MemberKey
      due_date: string
      is_done: boolean
      deleted_at: string | null
    }>>(`tasks?select=id,title,area,assignee_id,due_date,is_done,deleted_at&id=eq.${eid}&limit=1`)
    const row = res.data?.[0]
    if (!row || row.deleted_at) return MISSING_TEXT
    if (memberKey === 'davari' && row.area === 'website') return UNAUTH_TEXT
    const status = row.is_done ? 'انجام‌شده' : 'باز'
    const owner = formatPlainName(profiles, row.assignee_id)
    const area = TASK_AREA_LABELS[row.area] ?? 'عمومی'
    return truncateAlert(
      `📌 ${clipText(row.title, 70)}\nحوزه: ${area} | وضعیت: ${status}\nمسئول: ${owner} | موعد: ${formatJalaliShort(row.due_date)}`,
    )
  }

  if (notif.entity_type === 'content') {
    const res = await pgRequest<Array<{
      id: string
      title: string
      track: string
      stage: string
      assignee_id: MemberKey
      publish_date: string | null
      deleted_at: string | null
    }>>(`content?select=id,title,track,stage,assignee_id,publish_date,deleted_at&id=eq.${eid}&limit=1`)
    const row = res.data?.[0]
    if (!row || row.deleted_at) return MISSING_TEXT
    const stage = CONTENT_STAGE_LABELS[row.stage] ?? row.stage
    const owner = formatPlainName(profiles, row.assignee_id)
    const datePart = row.publish_date ? ` | انتشار: ${formatJalaliShort(row.publish_date)}` : ''
    return truncateAlert(
      `🎬 ${clipText(row.title, 70)}\nمرحله: ${stage}\nمسئول: ${owner}${datePart}`,
    )
  }

  if (notif.entity_type === 'site_tickets') {
    if (memberKey === 'davari') return UNAUTH_TEXT
    const res = await pgRequest<Array<{
      id: string
      title: string
      stage: string
      priority: string | null
      due_date: string | null
      revision_count: number | null
      assignee_id: MemberKey
      deleted_at: string | null
    }>>(`site_tickets?select=id,title,stage,priority,due_date,revision_count,assignee_id,deleted_at&id=eq.${eid}&limit=1`)
    const row = res.data?.[0]
    if (!row || row.deleted_at) return MISSING_TEXT
    if (memberKey === 'jahangiri' && row.stage === 'client_review') return UNAUTH_TEXT
    const stage = SITE_STAGE_LABELS[row.stage] ?? row.stage
    const priority = row.priority === 'urgent' ? 'فوری' : 'عادی'
    const rev = row.revision_count && row.revision_count > 0 ? ` | بازنگری ${toPersianDigits(row.revision_count)}` : ''
    const due = row.due_date ? `\nموعد: ${formatJalaliShort(row.due_date)}` : ''
    return truncateAlert(
      `🛠 ${clipText(row.title, 70)}\nمرحله: ${stage}\nاولویت: ${priority}${rev}${due}`,
    )
  }

  if (notif.entity_type === 'leads') {
    if (memberKey === 'jahangiri') return UNAUTH_TEXT
    const res = await pgRequest<Array<{
      id: string
      track: string
      company_name: string | null
      contact_name: string
      stage: string
      assignee_id: MemberKey
      follow_up_date: string | null
      deleted_at: string | null
    }>>(`leads?select=id,track,company_name,contact_name,stage,assignee_id,follow_up_date,deleted_at&id=eq.${eid}&limit=1`)
    const row = res.data?.[0]
    if (!row || row.deleted_at) return MISSING_TEXT
    const name = clipText(row.company_name || row.contact_name || 'مورد بدون نام', 55)
    const stage = LEAD_STAGE_LABELS[row.stage] ?? row.stage
    const owner = formatPlainName(profiles, row.assignee_id)
    const followUp = row.follow_up_date ? ` | پیگیری: ${formatJalaliShort(row.follow_up_date)}` : ''
    return truncateAlert(
      `📞 ${name}\nمرحله: ${stage}\nمسئول: ${owner}${followUp}`,
    )
  }

  if (notif.entity_type === 'lead_financials') {
    if (memberKey === 'jahangiri') return UNAUTH_TEXT
    const [finRes, leadRes] = await Promise.all([
      pgRequest<Array<{
        lead_id: string
        estimated_value: number | null
        commission_percent: number
        payment_status: string
        paid_amount: number
        client_settled: boolean
      }>>(`lead_financials?select=lead_id,estimated_value,commission_percent,payment_status,paid_amount,client_settled&lead_id=eq.${eid}&limit=1`),
      pgRequest<Array<{
        company_name: string | null
        contact_name: string
        deleted_at: string | null
      }>>(`leads?select=company_name,contact_name,deleted_at&id=eq.${eid}&limit=1`),
    ])
    const fin = finRes.data?.[0]
    const lead = leadRes.data?.[0]
    if (!fin || !lead || lead.deleted_at) return MISSING_TEXT
    const name = clipText(lead.company_name || lead.contact_name || 'سفارش', 42)
    const payment = PAYMENT_STATUS_LABELS[fin.payment_status] ?? fin.payment_status
    const settled = fin.client_settled ? 'تسویه‌شده' : 'در انتظار تسویه'
    return truncateAlert(
      `💼 ${name}\nمبلغ: ${formatToman(fin.estimated_value)}\nدریافتی: ${formatToman(fin.paid_amount)} (${payment})\nوضعیت کارفرما: ${settled}`,
    )
  }

  if (notif.entity_type === 'fixed_retainers') {
    if (memberKey === 'jahangiri') return UNAUTH_TEXT
    const res = await pgRequest<Array<{
      id: string
      month: string
      amount: number
      is_settled: boolean
      deleted_at: string | null
    }>>(`fixed_retainers?select=id,month,amount,is_settled,deleted_at&id=eq.${eid}&limit=1`)
    const row = res.data?.[0]
    if (!row || row.deleted_at) return MISSING_TEXT
    const status = row.is_settled ? 'تسویه‌شده' : 'در انتظار تسویه'
    return truncateAlert(
      `📄 حق‌الزحمه ماه ${toPersianDigits(row.month)}\nمبلغ: ${formatToman(row.amount)}\nوضعیت: ${status}`,
    )
  }

  if (notif.entity_type === 'settlements') {
    if (memberKey === 'jahangiri') return UNAUTH_TEXT
    const res = await pgRequest<Array<{
      id: string
      period_start: string
      period_end: string
      status: string
      deleted_at: string | null
    }>>(`settlements?select=id,period_start,period_end,status,deleted_at&id=eq.${eid}&limit=1`)
    const row = res.data?.[0]
    if (!row || row.deleted_at) return MISSING_TEXT
    const status = SETTLEMENT_STATUS_LABELS[row.status] ?? row.status
    return truncateAlert(
      `🧾 دوره تسویه\nاز ${formatJalaliShort(row.period_start)} تا ${formatJalaliShort(row.period_end)}\nوضعیت: ${status}`,
    )
  }

  if (notif.entity_type === 'ledger_entries') {
    const res = await pgRequest<Array<{
      id: string
      entry_type: string
      title: string
      amount: number
      date: string
      category: string | null
      paid_by: string | null
      created_by: MemberKey
      deleted_at: string | null
    }>>(`ledger_entries?select=id,entry_type,title,amount,date,category,paid_by,created_by,deleted_at&id=eq.${eid}&limit=1`)
    const row = res.data?.[0]
    if (!row || row.deleted_at) return MISSING_TEXT
    // Re-check live RLS rule: jahangiri sees ONLY his own expenses.
    if (memberKey === 'jahangiri') {
      const isOwnExpense =
        row.entry_type === 'expense' &&
        (row.created_by === 'jahangiri' || row.paid_by === 'jahangiri')
      if (!isOwnExpense) return UNAUTH_TEXT
    }
    const kind = row.entry_type === 'revenue' ? 'درآمد' : 'هزینه'
    const cat = row.category ? ` (${EXPENSE_CATEGORY_LABELS[row.category] ?? row.category})` : ''
    return truncateAlert(
      `💰 ${kind}: ${clipText(row.title, 50)}${cat}\nمبلغ: ${formatToman(row.amount)}\nتاریخ: ${formatJalaliShort(row.date)}`,
    )
  }

  if (notif.entity_type === 'wednesday_meetings') {
    const res = await pgRequest<Array<{
      id: string
      date: string
      scheduled_date: string | null
      scheduled_time: string | null
      location: string | null
      deleted_at: string | null
    }>>(`wednesday_meetings?select=id,date,scheduled_date,scheduled_time,location,deleted_at&id=eq.${eid}&limit=1`)
    const row = res.data?.[0]
    if (!row || row.deleted_at) return MISSING_TEXT
    const effDate = row.scheduled_date || row.date
    const effTime = toPersianDigits(row.scheduled_time || '08:00')
    const loc = clipText(row.location || 'دانشگاه', 40)
    return truncateAlert(
      `🗓 جلسه هفتگی\nتاریخ: ${formatJalaliShort(effDate)} ساعت ${effTime}\nمکان: ${loc}`,
    )
  }

  return MISSING_TEXT
}

async function handleCallbackQuery(cq: TelegramCallbackQuery): Promise<void> {
  const configuredGroupChatId = getEnv('TELEGRAM_GROUP_CHAT_ID')
  if (configuredGroupChatId && String(cq.message?.chat?.id ?? '') !== configuredGroupChatId) {
    console.error('handleCallbackQuery: rejected callback from unexpected chat', {
      hasMessageChat: Boolean(cq.message?.chat?.id),
    })
    await answerCallbackQuery(cq.id, 'درخواست نامعتبر است.', true)
    return
  }

  const data = (cq.data ?? '').trim()
  const match = /^v:(\d+)$/.exec(data)
  if (!match) {
    await answerCallbackQuery(cq.id, 'درخواست نامعتبر است.', true)
    return
  }

  const notifId = Number(match[1])
  if (!Number.isSafeInteger(notifId) || notifId <= 0) {
    await answerCallbackQuery(cq.id, 'درخواست نامعتبر است.', true)
    return
  }

  const profile = await fetchProfileByTelegramId(cq.from.id)
  if (!profile) {
    await answerCallbackQuery(cq.id, 'حساب تلگرام شما به پنل تیم متصل نیست.', true)
    return
  }

  const notifRes = await pgRequest<TelegramNotificationRow[]>(
    `telegram_notifications?select=id,entity_type,entity_id,access_scope,recipient_member_key,telegram_message_id,created_at&id=eq.${notifId}&limit=1`,
  )
  const notif = notifRes.data?.[0]
  if (!notif) {
    await answerCallbackQuery(cq.id, 'این اعلان دیگر در دسترس نیست.', true)
    return
  }

  if (!isScopeAuthorized(profile.member_key, notif.access_scope, notif.entity_type)) {
    await answerCallbackQuery(cq.id, UNAUTH_TEXT, true)
    return
  }

  const profiles = await fetchProfiles()
  const summary = await buildPopupSummary(profile.member_key, notif, profiles)
  await answerCallbackQuery(cq.id, summary, true)
}

// ---------------------------------------------------------------------------
// DB Trigger Event Handler
// ---------------------------------------------------------------------------

async function handleDbChange(payload: DbChangePayload): Promise<boolean> {
  const profiles = await fetchProfiles()
  const eid = encodeURIComponent(payload.entity_id)
  const actorKey = payload.actor_member_key ?? null

  // 1. tasks
  if (payload.entity_type === 'tasks') {
    const res = await pgRequest<Array<{
      id: string
      title: string
      area: string
      assignee_id: MemberKey
      due_date: string
      is_done: boolean
      deleted_at: string | null
    }>>(`tasks?select=id,title,area,assignee_id,due_date,is_done,deleted_at&id=eq.${eid}&limit=1`)
    const task = res.data?.[0]
    if (!task) {
      console.error('handleDbChange: task not found or query failed', {
        entityId: payload.entity_id,
        status: res.status,
        hasError: Boolean(res.error),
      })
      return !res.error
    }
    if (task.deleted_at) {
      console.error('handleDbChange: skipped soft-deleted task', { entityId: payload.entity_id })
      return true
    }

    // Website tasks MUST NEVER expose title or details in the group chat.
    if (task.area === 'website' || payload.access_scope === 'beik_jahangiri') {
      const neutralLine =
        payload.action === 'completed'
          ? 'یک مورد در پنل تکمیل شد.'
          : 'یک مورد جدید در پنل برایت ثبت شد.'
      return await dispatchConfidentialAlert({
        entityType: 'tasks',
        entityId: task.id,
        accessScope: 'beik_jahangiri',
        recipientKey: task.assignee_id === 'davari' ? 'jahangiri' : task.assignee_id,
        actorKey,
        profiles,
        neutralLine,
      })
    }

    const mention = formatMention(profiles.get(task.assignee_id), task.assignee_id, actorKey)
    const headline =
      payload.action === 'completed'
        ? '✅ <b>کار انجام شد</b>'
        : payload.action === 'reopened'
          ? '↩️ <b>کار دوباره باز شد</b>'
          : '📌 <b>کار جدید</b>'
    const lines = [
      headline,
      `عنوان: ${escapeHtml(clipText(task.title, 120))}`,
      `حوزه: ${escapeHtml(TASK_AREA_LABELS[task.area] ?? 'عمومی')}`,
      `موعد: ${escapeHtml(formatJalaliShort(task.due_date))}`,
      mention ? `مسئول: ${mention}` : `مسئول: ${escapeHtml(formatPlainName(profiles, task.assignee_id))}`,
    ]
    const messageId = await sendGroupMessage({
      text: lines.join('\n'),
      buttons: [{ text: '🔗 باز کردن در پنل', url: buildPanelUrl('calendar') }],
    })
    return messageId !== null
  }

  // 2. content
  if (payload.entity_type === 'content') {
    const res = await pgRequest<Array<{
      id: string
      title: string
      track: string
      stage: string
      assignee_id: MemberKey
      publish_date: string | null
      deleted_at: string | null
    }>>(`content?select=id,title,track,stage,assignee_id,publish_date,deleted_at&id=eq.${eid}&limit=1`)
    const item = res.data?.[0]
    if (!item) {
      console.error('handleDbChange: content not found or query failed', {
        entityId: payload.entity_id,
        status: res.status,
        hasError: Boolean(res.error),
      })
      return !res.error
    }
    if (item.deleted_at) {
      console.error('handleDbChange: skipped soft-deleted content', { entityId: payload.entity_id })
      return true
    }

    const stageLabel = CONTENT_STAGE_LABELS[item.stage] ?? item.stage
    const mention = formatMention(profiles.get(item.assignee_id), item.assignee_id, actorKey)
    const headline =
      item.stage === 'needs_revision'
        ? '🔁 <b>نیاز به اصلاح محتوا</b>'
        : item.stage === 'team_review'
          ? '👀 <b>محتوا آماده تایید</b>'
          : item.stage === 'published'
            ? '🚀 <b>محتوا منتشر شد</b>'
            : payload.action === 'created'
              ? '🎬 <b>ایده / محتوای جدید</b>'
              : '🎬 <b>تغییر مرحله محتوا</b>'

    const lines = [
      headline,
      `عنوان: ${escapeHtml(clipText(item.title, 120))}`,
      `مرحله: ${escapeHtml(stageLabel)}`,
      ...(item.publish_date ? [`تاریخ انتشار: ${escapeHtml(formatJalaliShort(item.publish_date))}`] : []),
      mention ? `مسئول: ${mention}` : `مسئول: ${escapeHtml(formatPlainName(profiles, item.assignee_id))}`,
    ]
    const messageId = await sendGroupMessage({
      text: lines.join('\n'),
      buttons: [{ text: '🔗 باز کردن در پنل', url: buildPanelUrl('content', item.id) }],
    })
    return messageId !== null
  }

  // 3. site_tickets (ALWAYS neutral group text — zero site/ticket wording visible to davari)
  if (payload.entity_type === 'site_tickets') {
    const res = await pgRequest<Array<{
      id: string
      stage: string
      priority: string | null
      assignee_id: MemberKey
      deleted_at: string | null
    }>>(`site_tickets?select=id,stage,priority,assignee_id,deleted_at&id=eq.${eid}&limit=1`)
    const ticket = res.data?.[0]
    if (!ticket) {
      console.error('handleDbChange: site_ticket not found or query failed', {
        entityId: payload.entity_id,
        status: res.status,
        hasError: Boolean(res.error),
      })
      return !res.error
    }
    if (ticket.deleted_at) {
      console.error('handleDbChange: skipped soft-deleted site_ticket', { entityId: payload.entity_id })
      return true
    }

    const scope: Exclude<AccessScope, 'team'> =
      payload.access_scope === 'beik_only' || ticket.stage === 'client_review'
        ? 'beik_only'
        : 'beik_jahangiri'
    const recipient: MemberKey =
      scope === 'beik_only'
        ? 'beik'
        : payload.recipient_member_key && payload.recipient_member_key !== 'davari'
          ? payload.recipient_member_key
          : ticket.assignee_id === 'davari'
            ? 'jahangiri'
            : ticket.assignee_id

    const neutralLine =
      payload.action === 'manager_review' || payload.action === 'sent_to_client'
        ? 'یک مورد برای بررسی در پنل ثبت شد.'
        : payload.action === 'approved'
          ? 'یک مورد در پنل تایید و نهایی شد.'
          : payload.action === 'needs_revision'
            ? 'یک مورد در پنل نیاز به بازنگری دارد.'
            : 'یک مورد جدید در پنل برایت ثبت شد.'

    return await dispatchConfidentialAlert({
      entityType: 'site_tickets',
      entityId: ticket.id,
      accessScope: scope,
      recipientKey: recipient,
      actorKey,
      profiles,
      neutralLine,
    })
  }

  // 3b. leads (ALWAYS neutral group text — zero company/client names, phone numbers, or sales terms)
  if (payload.entity_type === 'leads') {
    const res = await pgRequest<Array<{
      id: string
      stage: string
      assignee_id: MemberKey
      deleted_at: string | null
    }>>(`leads?select=id,stage,assignee_id,deleted_at&id=eq.${eid}&limit=1`)
    const lead = res.data?.[0]
    if (!lead) {
      console.error('handleDbChange: lead not found or query failed', {
        entityId: payload.entity_id,
        status: res.status,
        hasError: Boolean(res.error),
      })
      return !res.error
    }
    if (lead.deleted_at) {
      console.error('handleDbChange: skipped soft-deleted lead', { entityId: payload.entity_id })
      return true
    }

    const recipient: MemberKey =
      payload.recipient_member_key === 'beik' || payload.recipient_member_key === 'davari'
        ? payload.recipient_member_key
        : lead.assignee_id === 'beik' || lead.assignee_id === 'davari'
          ? lead.assignee_id
          : 'davari'

    const neutralLine =
      payload.action === 'approved'
        ? 'یک مورد جدید برای پیگیری در پنل تایید شد.'
        : payload.action === 'referral_created'
          ? 'یک مورد جدید برای بررسی در پنل ثبت شد.'
          : payload.action === 'assigned'
            ? 'یک مورد جدید در پنل به شما واگذار شد.'
            : payload.action === 'stage_changed'
              ? 'مرحله یک مورد در پنل تغییر کرد.'
              : 'یک مورد جدید در پنل برایت ثبت شد.'

    return await dispatchConfidentialAlert({
      entityType: 'leads',
      entityId: lead.id,
      accessScope: 'beik_davari',
      recipientKey: recipient,
      actorKey,
      profiles,
      neutralLine,
    })
  }

  // 4. Financial entities (ZERO Toman numbers, rates, or client names in group text)
  if (
    payload.entity_type === 'lead_financials' ||
    payload.entity_type === 'fixed_retainers' ||
    payload.entity_type === 'settlements' ||
    payload.entity_type === 'ledger_entries'
  ) {
    const scope: Exclude<AccessScope, 'team'> =
      payload.access_scope === 'jahangiri_own_ledger' ? 'jahangiri_own_ledger' : 'beik_davari'
    const recipient: MemberKey | null = payload.recipient_member_key ?? 'beik'
    const neutralLine =
      payload.action === 'settled'
        ? 'یک به‌روزرسانی تسویه در پنل ثبت شد.'
        : payload.action === 'created'
          ? 'یک مورد جدید در پنل برایت ثبت شد.'
          : 'یک تغییر جدید در پنل برای بررسی ثبت شد.'

    return await dispatchConfidentialAlert({
      entityType: payload.entity_type,
      entityId: payload.entity_id,
      accessScope: scope,
      recipientKey: recipient,
      actorKey,
      profiles,
      neutralLine,
    })
  }

  // 5. wednesday_meetings
  if (payload.entity_type === 'wednesday_meetings') {
    const res = await pgRequest<Array<{
      id: string
      date: string
      scheduled_date: string | null
      scheduled_time: string | null
      location: string | null
      is_held: boolean
      deleted_at: string | null
    }>>(`wednesday_meetings?select=id,date,scheduled_date,scheduled_time,location,is_held,deleted_at&id=eq.${eid}&limit=1`)
    const meeting = res.data?.[0]
    if (!meeting) {
      console.error('handleDbChange: wednesday_meeting not found or query failed', {
        entityId: payload.entity_id,
        status: res.status,
        hasError: Boolean(res.error),
      })
      return !res.error
    }
    if (meeting.deleted_at || meeting.is_held) {
      console.error('handleDbChange: skipped wednesday_meeting', {
        entityId: payload.entity_id,
        isDeleted: Boolean(meeting.deleted_at),
        isHeld: meeting.is_held,
      })
      return true
    }

    const effDate = meeting.scheduled_date || meeting.date
    const effTime = toPersianDigits(meeting.scheduled_time || '08:00')
    const loc = escapeHtml(clipText(meeting.location || 'دانشگاه', 60))
    const tags = (['beik', 'davari', 'jahangiri'] as MemberKey[])
      .map((k) => formatMention(profiles.get(k), k, actorKey))
      .filter(Boolean)
      .join(' ')

    const headline =
      payload.action === 'rescheduled'
        ? '🗓 <b>تغییر زمان یا مکان جلسه</b>'
        : '🗓 <b>جلسه هفتگی ثبت شد</b>'
    const lines = [
      headline,
      `تاریخ: ${escapeHtml(formatJalaliShort(effDate))}`,
      `ساعت: ${escapeHtml(effTime)}`,
      `مکان: ${loc}`,
      ...(tags ? [tags] : []),
    ]
    const messageId = await sendGroupMessage({
      text: lines.join('\n'),
      buttons: [{ text: '🔗 باز کردن در پنل', url: buildPanelUrl('wednesdays') }],
    })
    return messageId !== null
  }

  console.error('handleDbChange: unhandled entity_type', {
    entityType: payload.entity_type,
    entityId: payload.entity_id,
  })
  return true
}

// ---------------------------------------------------------------------------
// Cron Check Handler (Asia/Tehran timing + telegram_dispatch_log dedupe)
// ---------------------------------------------------------------------------

async function handleCronCheck(): Promise<{ sent: string[] }> {
  const sent: string[] = []
  const now = new Date()
  const tehran = getTehranNow(now)
  const todayISO = tehran.isoDate
  const tomorrowISO = addDaysToISO(todayISO, 1)
  const profiles = await fetchProfiles()
  const allMemberTags = (['beik', 'davari', 'jahangiri'] as MemberKey[])
    .map((k) => formatMention(profiles.get(k), k, null))
    .filter(Boolean)
    .join(' ')

  // 1. 12 hours before wednesday_meetings
  const meetingsRes = await pgRequest<Array<{
    id: string
    date: string
    scheduled_date: string | null
    scheduled_time: string | null
    location: string | null
    notes: string
    agenda_checks: Record<string, boolean> | null
    custom_agenda_items: Array<{ done?: boolean }> | null
    is_held: boolean
    deleted_at: string | null
  }>>('wednesday_meetings?select=id,date,scheduled_date,scheduled_time,location,notes,agenda_checks,custom_agenda_items,is_held,deleted_at&is_held=eq.false&deleted_at=is.null')

  for (const m of meetingsRes.data ?? []) {
    const effDate = m.scheduled_date || m.date
    const effTime = m.scheduled_time || '08:00'
    const targetMs = parseTehranDateTimeToUtcMs(effDate, effTime)
    if (!targetMs) continue
    const diffHours = (targetMs - now.getTime()) / (1000 * 60 * 60)
    if (diffHours < 11 || diffHours > 13) continue

    const key = `meeting_12h:${m.id}:${effDate}:${effTime}`
    if ((await claimDedupeKey(key)) !== 'claimed') continue

    const checkValues = Object.values(m.agenda_checks ?? {})
    const customItems = Array.isArray(m.custom_agenda_items) ? m.custom_agenda_items : []
    const totalChecks = 6 + customItems.length
    const doneChecks =
      checkValues.filter(Boolean).length + customItems.filter((item) => item?.done === true).length
    const summaryLine = m.notes?.trim()
      ? `\nخلاصه: ${escapeHtml(clipText(m.notes, 120))}`
      : ''

    const text = [
      '⏰ <b>یادآوری جلسه (۱۲ ساعت دیگر)</b>',
      `تاریخ: ${escapeHtml(formatJalaliShort(effDate))} — ساعت ${escapeHtml(toPersianDigits(effTime))}`,
      `مکان: ${escapeHtml(clipText(m.location || 'دانشگاه', 60))}`,
      `چک‌لیست جلسه: ${toPersianDigits(doneChecks)} از ${toPersianDigits(totalChecks)} مورد${summaryLine}`,
      allMemberTags,
    ]
      .filter(Boolean)
      .join('\n')

    const messageId = await sendGroupMessage({
      text,
      buttons: [{ text: '🔗 باز کردن در پنل', url: buildPanelUrl('wednesdays') }],
    })
    if (!messageId) {
      await releaseDedupeKey(key)
      continue
    }
    sent.push(key)
  }

  // 2. Shooting day reminder (evening before 18–20 or morning of 08–09 Asia/Tehran)
  const isShootEvening = tehran.hour >= 18 && tehran.hour <= 20
  const isShootMorning = tehran.hour >= 8 && tehran.hour <= 9
  if (isShootEvening || isShootMorning) {
    const shootsRes = await pgRequest<Array<{
      id: string
      title: string
      date: string | null
      attendee_ids: MemberKey[] | null
      content_ids: string[] | null
      checklist: Array<{ isDone?: boolean }> | null
      is_completed: boolean
      deleted_at: string | null
    }>>('shooting_days?select=id,title,date,attendee_ids,content_ids,checklist,is_completed,deleted_at&is_completed=eq.false&deleted_at=is.null&date=not.is.null')

    for (const sd of shootsRes.data ?? []) {
      if (!sd.date) continue
      const matchEve = isShootEvening && sd.date === tomorrowISO
      const matchMorn = isShootMorning && sd.date === todayISO
      if (!matchEve && !matchMorn) continue

      const key = matchEve ? `shoot_eve:${sd.id}:${sd.date}` : `shoot_day:${sd.id}:${sd.date}`
      if ((await claimDedupeKey(key)) !== 'claimed') continue

      const attendees =
        Array.isArray(sd.attendee_ids) && sd.attendee_ids.length > 0
          ? sd.attendee_ids
          : (['beik', 'davari', 'jahangiri'] as MemberKey[])
      const tags = attendees
        .map((k) => formatMention(profiles.get(k), k, null))
        .filter(Boolean)
        .join(' ')
      const scriptCount = Array.isArray(sd.content_ids) ? sd.content_ids.length : 0
      const checkTotal = Array.isArray(sd.checklist) ? sd.checklist.length : 0
      const label = matchEve ? 'فردا روز آفیش کارگاه است' : 'امروز روز آفیش کارگاه است'

      const text = [
        `📸 <b>${label}</b>`,
        `عنوان: ${escapeHtml(clipText(sd.title, 100))}`,
        `تاریخ: ${escapeHtml(formatJalaliShort(sd.date))}`,
        `تعداد سناریو: ${toPersianDigits(scriptCount)} | چک‌لیست: ${toPersianDigits(checkTotal)} مورد`,
        tags,
      ]
        .filter(Boolean)
        .join('\n')

      const messageId = await sendGroupMessage({
        text,
        buttons: [{ text: '🔗 باز کردن در پنل', url: buildPanelUrl('content') }],
      })
      if (!messageId) {
        await releaseDedupeKey(key)
        continue
      }
      sent.push(key)
    }
  }

  // 3. 24-hour content deadline alerts (run during waking hours 08–21 Asia/Tehran)
  if (tehran.hour >= 8 && tehran.hour <= 21) {
    const contentRes = await pgRequest<Array<{
      id: string
      title: string
      stage: string
      assignee_id: MemberKey
      stage_deadline: string | null
      publish_date: string | null
      is_reserve_content: boolean | null
    }>>(`content?select=id,title,stage,assignee_id,stage_deadline,publish_date,is_reserve_content&stage=neq.published&deleted_at=is.null&or=(stage_deadline.eq.${tomorrowISO},publish_date.eq.${tomorrowISO})`)

    for (const c of contentRes.data ?? []) {
      if (c.is_reserve_content === true) continue
      const key = `content_24h:${c.id}:${tomorrowISO}`
      if ((await claimDedupeKey(key)) !== 'claimed') continue

      const mention = formatMention(profiles.get(c.assignee_id), c.assignee_id, null)
      const stageLabel = CONTENT_STAGE_LABELS[c.stage] ?? c.stage
      const messageId = await sendGroupMessage({
        text: [
          '⏳ <b>یادآوری ددلاین محتوا (فردا)</b>',
          `عنوان: ${escapeHtml(clipText(c.title, 100))}`,
          `مرحله: ${escapeHtml(stageLabel)}`,
          mention ? `مسئول: ${mention}` : `مسئول: ${escapeHtml(formatPlainName(profiles, c.assignee_id))}`,
        ].join('\n'),
        buttons: [{ text: '🔗 باز کردن در پنل', url: buildPanelUrl('content', c.id) }],
      })
      if (!messageId) {
        await releaseDedupeKey(key)
        continue
      }
      sent.push(key)
    }
  }

  // 4. 2-day-before task deadline reminder at 09:00 Asia/Tehran (05:30 UTC).
  if (tehran.hour === 9) {
    const twoDaysLaterISO = addDaysToISO(todayISO, 2)
    const twoDayTasksRes = await pgRequest<Array<{
      id: string
      title: string
      area: string
      assignee_id: MemberKey | null
      due_date: string
    }>>(`tasks?select=id,title,area,assignee_id,due_date&due_date=eq.${twoDaysLaterISO}&is_done=eq.false&deleted_at=is.null`)

    if (twoDayTasksRes.error || twoDayTasksRes.data === null) {
      console.error('handleCronCheck: 2-day task deadline query failed; aborting', {
        status: twoDayTasksRes.status,
        hasError: Boolean(twoDayTasksRes.error),
      })
    } else {
      for (const t of twoDayTasksRes.data) {
        const key = `task_deadline_2d:${t.id}:${t.due_date}`
        if ((await claimDedupeKey(key)) !== 'claimed') continue

        let delivered = false
        if (t.area === 'website') {
          const safeRecipient: MemberKey =
            t.assignee_id === 'beik' || t.assignee_id === 'jahangiri'
              ? t.assignee_id
              : 'jahangiri'
          delivered = await dispatchConfidentialAlert({
            entityType: 'tasks',
            entityId: t.id,
            accessScope: 'beik_jahangiri',
            recipientKey: safeRecipient,
            actorKey: null,
            profiles,
            headline: '⏳ <b>یادآوری ددلاین (۲ روز مانده)</b>',
            neutralLine: 'دو روز آینده موعد ددلاین یک مورد در پنل است.',
          })
        } else {
          const mention = t.assignee_id
            ? formatMention(profiles.get(t.assignee_id), t.assignee_id, null)
            : ''
          const prefix = mention ? `${mention} ` : ''
          const messageId = await sendGroupMessage({
            text: `⏳ <b>یادآوری ددلاین (۲ روز مانده)</b>\n${prefix}دو روز آینده موعد ددلاین کار «${escapeHtml(clipText(t.title, 120))}» است.`,
            buttons: [{ text: '🔗 باز کردن در پنل', url: buildPanelUrl('calendar', t.id) }],
          })
          delivered = messageId !== null
        }

        if (!delivered) {
          await releaseDedupeKey(key)
          continue
        }
        sent.push(key)
      }
    }
  }

  // 5. Same-day task deadline reminder at 20:00 Asia/Tehran (16:30 UTC).
  if (tehran.hour === 20) {
    const todayTasksRes = await pgRequest<Array<{
      id: string
      title: string
      area: string
      assignee_id: MemberKey | null
      due_date: string
    }>>(`tasks?select=id,title,area,assignee_id,due_date&due_date=eq.${todayISO}&is_done=eq.false&deleted_at=is.null`)

    if (todayTasksRes.error || todayTasksRes.data === null) {
      console.error('handleCronCheck: 20:00 task deadline query failed; aborting', {
        status: todayTasksRes.status,
        hasError: Boolean(todayTasksRes.error),
      })
    } else {
      for (const t of todayTasksRes.data) {
        const key = `task_deadline_20h:${t.id}:${todayISO}`
        if ((await claimDedupeKey(key)) !== 'claimed') continue

        let delivered = false
        if (t.area === 'website') {
          const safeRecipient: MemberKey =
            t.assignee_id === 'beik' || t.assignee_id === 'jahangiri'
              ? t.assignee_id
              : 'jahangiri'
          delivered = await dispatchConfidentialAlert({
            entityType: 'tasks',
            entityId: t.id,
            accessScope: 'beik_jahangiri',
            recipientKey: safeRecipient,
            actorKey: null,
            profiles,
            headline: '⏰ <b>ددلاین امروز</b>',
            neutralLine: 'امروز موعد ددلاین یک مورد در پنل رسیده است.',
          })
        } else {
          const mention = t.assignee_id
            ? formatMention(profiles.get(t.assignee_id), t.assignee_id, null)
            : ''
          const prefix = mention ? `${mention} ` : ''
          const messageId = await sendGroupMessage({
            text: `⏰ <b>ددلاین امروز</b>\n${prefix}امروز موعد ددلاین کار «${escapeHtml(clipText(t.title, 120))}» رسیده است.`,
            buttons: [{ text: '🔗 باز کردن در پنل', url: buildPanelUrl('calendar', t.id) }],
          })
          delivered = messageId !== null
        }

        if (!delivered) {
          await releaseDedupeKey(key)
          continue
        }
        sent.push(key)
      }
    }
  }

  return { sent }
}

// ---------------------------------------------------------------------------
// Edge Function Entrypoint
// ---------------------------------------------------------------------------

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'GET') {
    return jsonResponse({ ok: true, service: 'telegram-bot' }, 200)
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405)
  }

  const botSecretHeader = req.headers.get('x-bot-secret') ?? ''
  const tgSecretHeader = req.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? ''
  const expectedBotSecret = getEnv('BOT_DISPATCH_SECRET')
  const expectedTgSecret = getEnv('TELEGRAM_WEBHOOK_SECRET')

  const isInternalCall =
    botSecretHeader !== '' &&
    expectedBotSecret !== '' &&
    timingSafeEqual(botSecretHeader, expectedBotSecret)
  const isTelegramWebhook =
    tgSecretHeader !== '' &&
    expectedTgSecret !== '' &&
    timingSafeEqual(tgSecretHeader, expectedTgSecret)

  if (!isInternalCall && !isTelegramWebhook) {
    return jsonResponse({ ok: false, error: 'Unauthorized' }, 401)
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400)
  }

  try {
    if (isInternalCall) {
      const payload = body as DbChangePayload | CronPayload
      if (payload?.event === 'cron_check') {
        const result = await handleCronCheck()
        return jsonResponse({ ok: true, ...result }, 200)
      }
      if (payload?.event === 'db_change' && payload.entity_type && payload.entity_id) {
        const ok = await handleDbChange(payload)
        return jsonResponse({ ok }, ok ? 200 : 500)
      }
      return jsonResponse({ ok: false, error: 'Unknown event' }, 400)
    }

    // Telegram Webhook Update
    const update = body as TelegramUpdate
    if (update.callback_query) {
      await handleCallbackQuery(update.callback_query)
      return jsonResponse({ ok: true }, 200)
    }

    const msgText = update.message?.text?.trim() ?? ''
    if (update.message && /^\/whoami(@[A-Za-z0-9_]+)?(\s|$)/i.test(msgText)) {
      await handleWhoAmI(update.message)
      return jsonResponse({ ok: true }, 200)
    }

    return jsonResponse({ ok: true, ignored: true }, 200)
  } catch (error) {
    console.error('telegram-bot error:', error instanceof Error ? error.message : String(error))
    // Return 200 to Telegram webhooks to avoid retry storms on transient errors.
    return isTelegramWebhook
      ? jsonResponse({ ok: false }, 200)
      : jsonResponse({ ok: false, error: 'Internal error' }, 500)
  }
})
