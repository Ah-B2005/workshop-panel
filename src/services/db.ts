import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  ActivityAction,
  ActivityLog,
  AppSettings,
  BaseEntity,
  CollectionMap,
  CollectionName,
  Database,
  EntityPatch,
  ExtraActivityLog,
  ISODateTime,
  NewEntity,
  UserId,
  WebsiteProject,
} from '../types'
import { createId } from '../utils/id'
import { nowISO } from '../utils/jalali'
import { DB_VERSION, isCurrentDatabase, isRecord, migrateDatabase, type UnknownRecord } from './schema'
import { createSeedDatabase } from './seed'
import { getPageMember } from './session'
import { formatSupabaseError, isSupabaseConfigured, supabase } from './supabase'
import {
  analyticsFromRow,
  analyticsToRow,
  contentFromRow,
  contentToRow,
  createEmptyDatabase,
  retainerFromRow,
  leadFromRows,
  leadToFinancialRow,
  leadToMetadataRow,
  ledgerFromRow,
  ledgerToRow,
  meetingFromRow,
  meetingToRow,
  phaseZeroFromRow,
  phaseZeroToRow,
  retainerToRow,
  settingsFromRows,
  settlementFromRow,
  settlementToRow,
  shootingDayFromRow,
  shootingDayToRow,
  siteTicketFromRow,
  siteTicketToRow,
  taskFromRow,
  taskToRow,
  websiteProjectFromRows,
  websiteProjectToRow,
  wikiFromRow,
  wikiToRow,
  type Row,
} from './supabaseMappers'

/**
 * Dual-mode versioned async repository.
 * - Offline / Node test suites (no Supabase env vars): 100% identical `localStorage` persistence.
 * - Cloud mode (Supabase env vars present): Postgres + strict RLS + Realtime with an in-memory cache.
 */

export { DB_VERSION }

const STORAGE_KEY = 'workshop-panel:db'
const BACKUP_KEY = 'workshop-panel:db-backup'
const MAX_ACTIVITY_ENTRIES = 50
const REALTIME_DEBOUNCE_MS = 220

type StoredRecord = BaseEntity & UnknownRecord

/** A settings change: a patch, or a function of the stored settings that returns one (`null`: no change). */
export type SettingsUpdate = Partial<AppSettings> | ((current: AppSettings) => Partial<AppSettings> | null)

export function isSupabaseDbActive(): boolean {
  return isSupabaseConfigured() && supabase !== null
}

// ---------------------------------------------------------------------------
// Change notifications & sync error channel
// ---------------------------------------------------------------------------

type Listener = (database: Database) => void
type SyncErrorListener = (message: string | null) => void

const listeners = new Set<Listener>()
const syncErrorListeners = new Set<SyncErrorListener>()

function notify(database: Database): void {
  listeners.forEach((listener) => listener(database))
}

function notifySyncError(message: string | null): void {
  syncErrorListeners.forEach((listener) => listener(message))
}

// ---------------------------------------------------------------------------
// Local storage engine (unchanged for tests and offline mode)
// ---------------------------------------------------------------------------

function parseRecord(raw: string): UnknownRecord | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

function writeDatabase(database: Database): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(database))
}

function backUp(raw: string | null): void {
  if (raw === null) return
  try {
    localStorage.setItem(BACKUP_KEY, raw)
  } catch (error) {
    // Storage is full. Recovery still has to go ahead, or the app would stay unusable.
    console.warn('Could not back up the previous local data.', error)
  }
}

function seedDatabase(): Database {
  const database = createSeedDatabase(DB_VERSION)
  writeDatabase(database)
  return database
}

function migrateSafely(stored: UnknownRecord): UnknownRecord | null {
  try {
    return migrateDatabase(stored)
  } catch (error) {
    console.warn('Local data migration failed.', error)
    return null
  }
}

function readDatabase(): Database {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw === null) return seedDatabase()

  const stored = parseRecord(raw)
  if (stored && isCurrentDatabase(stored)) return stored as unknown as Database

  backUp(raw)
  const migrated = stored && migrateSafely(stored)
  if (migrated && isCurrentDatabase(migrated)) {
    const database = migrated as unknown as Database
    writeDatabase(database)
    return database
  }
  return seedDatabase()
}

function commitLocal(database: Database): void {
  writeDatabase(database)
  notify(database)
}

/** Another tab saved changes. Data from a different app version is ignored, so two versions never fight. */
function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY || event.newValue === null) return
  const stored = parseRecord(event.newValue)
  if (stored && isCurrentDatabase(stored)) notify(stored as unknown as Database)
}

// ---------------------------------------------------------------------------
// Supabase remote engine (strict RLS + Realtime + in-memory cache)
// ---------------------------------------------------------------------------

let remoteCache: Database = createEmptyDatabase()
let realtimeChannel: RealtimeChannel | null = null
let realtimeOwnerId: UserId | null = null
let refreshTimer: ReturnType<typeof setTimeout> | null = null
let activeRefreshPromise: Promise<Database> | null = null

const REALTIME_TABLES = [
  'app_settings',
  'finance_settings',
  'site_settings',
  'tasks',
  'content',
  'shooting_days',
  'monthly_analytics',
  'leads',
  'lead_financials',
  'ledger_entries',
  'fixed_retainers',
  'settlements',
  'website_projects',
  'site_tickets',
  'wednesday_meetings',
  'phase_zero_items',
  'wiki_articles',
] as const

const TABLE_BY_COLLECTION: Record<CollectionName, string> = {
  tasks: 'tasks',
  content: 'content',
  shootingDays: 'shooting_days',
  analytics: 'monthly_analytics',
  leads: 'leads',
  ledger: 'ledger_entries',
  fixedRetainers: 'fixed_retainers',
  settlements: 'settlements',
  websiteProjects: 'website_projects',
  meetings: 'wednesday_meetings',
  phaseZero: 'phase_zero_items',
  wiki: 'wiki_articles',
}

function canSeeFinanceMember(id: UserId): boolean {
  return id === 'beik' || id === 'davari'
}

function canSeeSiteMember(id: UserId): boolean {
  return id === 'beik' || id === 'jahangiri'
}

function teardownRealtime(): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer)
    refreshTimer = null
  }
  if (realtimeChannel && supabase) {
    void supabase.removeChannel(realtimeChannel)
  }
  realtimeChannel = null
  realtimeOwnerId = null
}

function ensureRealtime(memberId: UserId): void {
  if (!supabase) return
  if (realtimeChannel && realtimeOwnerId === memberId) return
  teardownRealtime()
  realtimeOwnerId = memberId

  const channel = supabase.channel(`workshop-sync-${memberId}`)
  for (const table of REALTIME_TABLES) {
    if (!canSeeFinanceMember(memberId) && (table === 'lead_financials' || table === 'fixed_retainers' || table === 'settlements' || table === 'finance_settings')) {
      continue
    }
    if (!canSeeSiteMember(memberId) && (table === 'website_projects' || table === 'site_tickets' || table === 'site_settings')) {
      continue
    }
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => {
        if (refreshTimer) clearTimeout(refreshTimer)
        refreshTimer = setTimeout(() => {
          refreshTimer = null
          void fetchRemoteDatabase(memberId).catch((error) => {
            notifySyncError(formatSupabaseError(error))
          })
        }, REALTIME_DEBOUNCE_MS)
      },
    )
  }
  channel.subscribe()
  realtimeChannel = channel
}

async function selectRows(table: string): Promise<Row[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from(table).select('*')
  if (error) throw error
  return (data ?? []) as Row[]
}

async function selectSingleton(table: string): Promise<Row | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from(table).select('*').eq('id', 1).maybeSingle()
  if (error) throw error
  return (data as Row | null) ?? null
}

async function fetchRemoteDatabase(expectedMemberId?: UserId): Promise<Database> {
  if (!supabase) return createEmptyDatabase()
  const member = getPageMember()
  const memberId = expectedMemberId ?? member?.id
  if (!memberId) {
    teardownRealtime()
    remoteCache = createEmptyDatabase()
    notify(remoteCache)
    return remoteCache
  }

  if (activeRefreshPromise) return activeRefreshPromise

  const run = async (): Promise<Database> => {
    const seeFinance = canSeeFinanceMember(memberId)
    const seeSite = canSeeSiteMember(memberId)

    const [
      appSettingsRow,
      financeSettingsRow,
      siteSettingsRow,
      taskRows,
      contentRows,
      shootingRows,
      analyticsRows,
      leadRows,
      leadFinancialRows,
      ledgerRows,
      retainerRows,
      settlementRows,
      websiteRows,
      siteTicketRows,
      meetingRows,
      phaseZeroRows,
      wikiRows,
    ] = await Promise.all([
      selectSingleton('app_settings'),
      seeFinance ? selectSingleton('finance_settings') : Promise.resolve(null),
      seeSite ? selectSingleton('site_settings') : Promise.resolve(null),
      selectRows('tasks'),
      selectRows('content'),
      selectRows('shooting_days'),
      selectRows('monthly_analytics'),
      selectRows('leads'),
      seeFinance ? selectRows('lead_financials') : Promise.resolve([]),
      selectRows('ledger_entries'),
      seeFinance ? selectRows('fixed_retainers') : Promise.resolve([]),
      seeFinance ? selectRows('settlements') : Promise.resolve([]),
      seeSite ? selectRows('website_projects') : Promise.resolve([]),
      seeSite ? selectRows('site_tickets') : Promise.resolve([]),
      selectRows('wednesday_meetings'),
      selectRows('phase_zero_items'),
      selectRows('wiki_articles'),
    ])

    const finByLeadId = new Map<string, Row>()
    for (const row of leadFinancialRows) {
      if (typeof row.lead_id === 'string') finByLeadId.set(row.lead_id, row)
    }

    const ticketsByProject = new Map<string, ReturnType<typeof siteTicketFromRow>[]>()
    for (const row of siteTicketRows) {
      const projectId = typeof row.project_id === 'string' ? row.project_id : ''
      if (!projectId) continue
      const list = ticketsByProject.get(projectId) ?? []
      list.push(siteTicketFromRow(row))
      ticketsByProject.set(projectId, list)
    }

    const sortByUpdatedDesc = <T extends { updatedAt: string }>(items: T[]): T[] =>
      [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

    const next: Database = {
      version: DB_VERSION,
      seededAt: typeof appSettingsRow?.seeded_at === 'string' ? appSettingsRow.seeded_at : nowISO(),
      settings: settingsFromRows(appSettingsRow, financeSettingsRow, siteSettingsRow),
      tasks: sortByUpdatedDesc(taskRows.map(taskFromRow)),
      content: sortByUpdatedDesc(contentRows.map(contentFromRow)),
      shootingDays: sortByUpdatedDesc(shootingRows.map(shootingDayFromRow)),
      analytics: sortByUpdatedDesc(analyticsRows.map(analyticsFromRow)),
      leads: sortByUpdatedDesc(
        leadRows.map((row) => leadFromRows(row, typeof row.id === 'string' ? finByLeadId.get(row.id) : undefined)),
      ),
      ledger: sortByUpdatedDesc(ledgerRows.map(ledgerFromRow)),
      fixedRetainers: sortByUpdatedDesc(retainerRows.map(retainerFromRow)),
      settlements: sortByUpdatedDesc(settlementRows.map(settlementFromRow)),
      websiteProjects: sortByUpdatedDesc(
        websiteRows.map((row) =>
          websiteProjectFromRows(row, typeof row.id === 'string' ? (ticketsByProject.get(row.id) ?? []) : []),
        ),
      ),
      meetings: sortByUpdatedDesc(meetingRows.map(meetingFromRow)),
      phaseZero: sortByUpdatedDesc(phaseZeroRows.map(phaseZeroFromRow)),
      wiki: sortByUpdatedDesc(wikiRows.map(wikiFromRow)),
    }

    remoteCache = next
    notifySyncError(null)
    notify(next)
    ensureRealtime(memberId)
    return next
  }

  activeRefreshPromise = run().finally(() => {
    activeRefreshPromise = null
  })
  return activeRefreshPromise
}

function recordToRow<K extends CollectionName>(collection: K, record: StoredRecord): Row {
  switch (collection) {
    case 'tasks':
      return taskToRow(record as unknown as CollectionMap['tasks'])
    case 'content':
      return contentToRow(record as unknown as CollectionMap['content'])
    case 'shootingDays':
      return shootingDayToRow(record as unknown as CollectionMap['shootingDays'])
    case 'analytics':
      return analyticsToRow(record as unknown as CollectionMap['analytics'])
    case 'leads':
      return leadToMetadataRow(record as unknown as CollectionMap['leads'])
    case 'ledger':
      return ledgerToRow(record as unknown as CollectionMap['ledger'])
    case 'fixedRetainers':
      return retainerToRow(record as unknown as CollectionMap['fixedRetainers'])
    case 'settlements':
      return settlementToRow(record as unknown as CollectionMap['settlements'])
    case 'websiteProjects':
      return websiteProjectToRow(record as unknown as CollectionMap['websiteProjects'])
    case 'meetings':
      return meetingToRow(record as unknown as CollectionMap['meetings'])
    case 'phaseZero':
      return phaseZeroToRow(record as unknown as CollectionMap['phaseZero'])
    case 'wiki':
      return wikiToRow(record as unknown as CollectionMap['wiki'])
  }
}

async function syncWebsiteTickets(project: WebsiteProject, previous: WebsiteProject | null): Promise<void> {
  if (!supabase) return
  const nextIds = new Set(project.revisions.map((ticket) => ticket.id))
  if (project.revisions.length > 0) {
    const rows = project.revisions.map((ticket) => siteTicketToRow(project.id, ticket))
    const { error } = await supabase.from('site_tickets').upsert(rows, { onConflict: 'id' })
    if (error) throw error
  }
  if (previous) {
    const removedIds = previous.revisions.filter((ticket) => !nextIds.has(ticket.id)).map((ticket) => ticket.id)
    if (removedIds.length > 0) {
      const { error } = await supabase.from('site_tickets').delete().in('id', removedIds)
      if (error) throw error
    }
  }
}

async function upsertRemoteRecord<K extends CollectionName>(
  collection: K,
  record: StoredRecord,
  actorId: UserId,
  previous: StoredRecord | null,
): Promise<void> {
  if (!supabase) return
  const table = TABLE_BY_COLLECTION[collection]
  const row = recordToRow(collection, record)
  const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
  if (error) throw error

  if (collection === 'leads' && canSeeFinanceMember(actorId)) {
    const finRow = leadToFinancialRow(record as unknown as CollectionMap['leads'], actorId)
    const { error: finError } = await supabase.from('lead_financials').upsert(finRow, { onConflict: 'lead_id' })
    if (finError) throw finError
  }

  if (collection === 'websiteProjects') {
    await syncWebsiteTickets(
      record as unknown as WebsiteProject,
      previous ? (previous as unknown as WebsiteProject) : null,
    )
  }
}

async function upsertRemoteMany<K extends CollectionName>(
  collection: K,
  records: StoredRecord[],
  actorId: UserId,
  previousMap: Map<string, StoredRecord>,
): Promise<void> {
  if (!supabase || records.length === 0) return
  const table = TABLE_BY_COLLECTION[collection]
  const rows = records.map((record) => recordToRow(collection, record))
  const { error } = await supabase.from(table).upsert(rows, { onConflict: 'id' })
  if (error) throw error

  if (collection === 'leads' && canSeeFinanceMember(actorId)) {
    const finRows = records.map((record) =>
      leadToFinancialRow(record as unknown as CollectionMap['leads'], actorId),
    )
    const { error: finError } = await supabase.from('lead_financials').upsert(finRows, { onConflict: 'lead_id' })
    if (finError) throw finError
  }

  if (collection === 'websiteProjects') {
    for (const record of records) {
      await syncWebsiteTickets(
        record as unknown as WebsiteProject,
        (previousMap.get(record.id) as unknown as WebsiteProject | undefined) ?? null,
      )
    }
  }
}

// ---------------------------------------------------------------------------
// Shared record helpers
// ---------------------------------------------------------------------------

function logEntry(
  actorId: UserId,
  action: ActivityAction,
  timestamp: ISODateTime,
  detail?: string,
  note?: string,
): ActivityLog {
  return { id: createId(), actorId, action, timestamp, ...(detail ? { detail } : {}), ...(note ? { note } : {}) }
}

interface RecordChange {
  fields: UnknownRecord
  action: ActivityAction
  detail?: string
  note?: string
}

function buildUpdatedRecord(
  current: StoredRecord,
  actorId: UserId,
  describeChange: (current: StoredRecord, timestamp: ISODateTime) => RecordChange,
): StoredRecord {
  const timestamp = nowISO()
  const { fields, action, detail, note } = describeChange(current, timestamp)
  return {
    ...current,
    ...fields,
    updatedAt: timestamp,
    activityLog: [...current.activityLog, logEntry(actorId, action, timestamp, detail, note)].slice(
      -MAX_ACTIVITY_ENTRIES,
    ),
  }
}

/** Re-reads storage first in local mode; writes to Postgres first in cloud mode. */
async function changeRecord<K extends CollectionName>(
  collection: K,
  id: string,
  actorId: UserId,
  describeChange: (current: StoredRecord, timestamp: ISODateTime) => RecordChange,
): Promise<CollectionMap[K]> {
  if (!isSupabaseDbActive()) {
    const database = readDatabase()
    const records = database[collection] as unknown as StoredRecord[]
    const current = records.find((record) => record.id === id)
    if (!current) throw new Error(`Record not found: ${collection}/${id}`)
    const updated = buildUpdatedRecord(current, actorId, describeChange)
    commitLocal({
      ...database,
      [collection]: records.map((record) => (record.id === id ? updated : record)),
    })
    return updated as unknown as CollectionMap[K]
  }

  const records = remoteCache[collection] as unknown as StoredRecord[]
  const current = records.find((record) => record.id === id)
  if (!current) throw new Error(`رکورد مورد نظر یافت نشد.`)
  const updated = buildUpdatedRecord(current, actorId, describeChange)
  try {
    await upsertRemoteRecord(collection, updated, actorId, current)
    remoteCache = {
      ...remoteCache,
      [collection]: records.map((record) => (record.id === id ? updated : record)),
    }
    notify(remoteCache)
    return updated as unknown as CollectionMap[K]
  } catch (error) {
    throw new Error(formatSupabaseError(error))
  }
}

// ---------------------------------------------------------------------------
// Public Repository API
// ---------------------------------------------------------------------------

export async function refreshDatabase(): Promise<Database> {
  if (!isSupabaseDbActive()) return readDatabase()
  return fetchRemoteDatabase()
}

export function clearRemoteSessionData(): void {
  teardownRealtime()
  remoteCache = createEmptyDatabase()
  notifySyncError(null)
  notify(remoteCache)
}

export function subscribeSyncError(listener: SyncErrorListener): () => void {
  syncErrorListeners.add(listener)
  return () => {
    syncErrorListeners.delete(listener)
  }
}

export const db = {
  /** Loads the stored data (from Supabase when configured and signed in, else localStorage). */
  async load(): Promise<Database> {
    if (!isSupabaseDbActive()) return readDatabase()
    return fetchRemoteDatabase()
  },

  /** Calls `listener` after every change, including other tabs (local) or Realtime events (cloud). */
  subscribe(listener: Listener): () => void {
    if (!isSupabaseDbActive() && listeners.size === 0 && typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorageEvent)
    }
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (!isSupabaseDbActive() && listeners.size === 0 && typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageEvent)
      }
    }
  },

  async create<K extends CollectionName>(
    collection: K,
    input: NewEntity<K>,
    actorId: UserId,
    options: { presetId?: string; extraLog?: ExtraActivityLog } = {},
  ): Promise<CollectionMap[K]> {
    const { presetId, extraLog } = options
    const database = isSupabaseDbActive() ? remoteCache : readDatabase()
    const fields = input as unknown as UnknownRecord
    const timestamp = nowISO()
    const records = database[collection] as unknown as StoredRecord[]
    const isPresetFree = presetId !== undefined && !records.some((record) => record.id === presetId)
    const created: StoredRecord = {
      ...fields,
      ...('stage' in fields ? { stageEnteredAt: timestamp } : {}),
      id: isPresetFree ? presetId : createId(),
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actorId,
      deletedAt: null,
      activityLog: [
        logEntry(actorId, 'created', timestamp),
        ...(extraLog ? [logEntry(actorId, extraLog.action, timestamp, extraLog.detail)] : []),
      ],
    }

    if (!isSupabaseDbActive()) {
      commitLocal({ ...database, [collection]: [created, ...database[collection]] })
      return created as unknown as CollectionMap[K]
    }

    try {
      await upsertRemoteRecord(collection, created, actorId, null)
      remoteCache = { ...remoteCache, [collection]: [created, ...remoteCache[collection]] }
      notify(remoteCache)
      return created as unknown as CollectionMap[K]
    } catch (error) {
      throw new Error(formatSupabaseError(error))
    }
  },

  async update<K extends CollectionName>(
    collection: K,
    id: string,
    patch: EntityPatch<K>,
    actorId: UserId,
    note?: string,
  ): Promise<CollectionMap[K]> {
    const fields = patch as unknown as UnknownRecord
    return changeRecord(collection, id, actorId, (current, timestamp) => {
      const isStageChange = typeof fields.stage === 'string' && fields.stage !== current.stage
      return isStageChange
        ? {
            fields: { ...fields, stageEnteredAt: timestamp },
            action: 'stage_changed',
            detail: String(fields.stage),
            note,
          }
        : { fields, action: 'updated', detail: note }
    })
  },

  async updateMany<K extends CollectionName>(
    collection: K,
    updates: readonly { id: string; patch: EntityPatch<K> }[],
    actorId: UserId,
    note?: string,
  ): Promise<CollectionMap[K][]> {
    if (updates.length === 0) return []
    const database = isSupabaseDbActive() ? remoteCache : readDatabase()
    const records = database[collection] as unknown as StoredRecord[]
    const timestamp = nowISO()
    const patchById = new Map<string, UnknownRecord>()
    for (const entry of updates) patchById.set(entry.id, entry.patch as unknown as UnknownRecord)

    const updatedRecords: StoredRecord[] = []
    const previousMap = new Map<string, StoredRecord>()
    const nextCollection = records.map((record) => {
      const fields = patchById.get(record.id)
      if (!fields) return record
      const isStageChange = typeof fields.stage === 'string' && fields.stage !== record.stage
      const updated: StoredRecord = {
        ...record,
        ...fields,
        ...(isStageChange ? { stageEnteredAt: timestamp } : {}),
        updatedAt: timestamp,
        activityLog: [
          ...record.activityLog,
          logEntry(
            actorId,
            isStageChange ? 'stage_changed' : 'updated',
            timestamp,
            isStageChange ? String(fields.stage) : note,
            isStageChange ? note : undefined,
          ),
        ].slice(-MAX_ACTIVITY_ENTRIES),
      }
      previousMap.set(record.id, record)
      updatedRecords.push(updated)
      return updated
    })

    if (updatedRecords.length === 0) return []

    if (!isSupabaseDbActive()) {
      commitLocal({ ...database, [collection]: nextCollection })
      return updatedRecords as unknown as CollectionMap[K][]
    }

    try {
      await upsertRemoteMany(collection, updatedRecords, actorId, previousMap)
      remoteCache = { ...remoteCache, [collection]: nextCollection }
      notify(remoteCache)
      return updatedRecords as unknown as CollectionMap[K][]
    } catch (error) {
      throw new Error(formatSupabaseError(error))
    }
  },

  async softDelete<K extends CollectionName>(
    collection: K,
    id: string,
    actorId: UserId,
  ): Promise<CollectionMap[K]> {
    return changeRecord(collection, id, actorId, (_current, timestamp) => ({
      fields: { deletedAt: timestamp },
      action: 'deleted',
    }))
  },

  async restore<K extends CollectionName>(
    collection: K,
    id: string,
    actorId: UserId,
  ): Promise<CollectionMap[K]> {
    return changeRecord(collection, id, actorId, () => ({
      fields: { deletedAt: null },
      action: 'restored',
    }))
  },

  async purge<K extends CollectionName>(collection: K, id: string): Promise<void> {
    if (!isSupabaseDbActive()) {
      const database = readDatabase()
      const records = database[collection] as unknown as StoredRecord[]
      const record = records.find((candidate) => candidate.id === id)
      if (!record) throw new Error(`Record not found: ${collection}/${id}`)
      if (!record.deletedAt) throw new Error(`Only a record in the trash can be removed: ${collection}/${id}`)
      commitLocal({ ...database, [collection]: records.filter((candidate) => candidate.id !== id) })
      return
    }

    const records = remoteCache[collection] as unknown as StoredRecord[]
    const record = records.find((candidate) => candidate.id === id)
    if (!record) throw new Error('رکورد مورد نظر یافت نشد.')
    if (!record.deletedAt) throw new Error('فقط موارد داخل سطل زباله قابل حذف دائمی هستند.')
    if (!supabase) return

    try {
      const table = TABLE_BY_COLLECTION[collection]
      const { error } = await supabase.from(table).delete().eq('id', id)
      if (error) throw error
      remoteCache = { ...remoteCache, [collection]: records.filter((candidate) => candidate.id !== id) }
      notify(remoteCache)
    } catch (error) {
      throw new Error(formatSupabaseError(error))
    }
  },

  async updateSettings(update: SettingsUpdate): Promise<AppSettings> {
    if (!isSupabaseDbActive()) {
      const database = readDatabase()
      const patch = typeof update === 'function' ? update(database.settings) : update
      if (patch === null) return database.settings
      const settings = { ...database.settings, ...patch } as AppSettings & Record<string, unknown>
      for (const key of Object.keys(settings)) if (settings[key] === undefined) delete settings[key]
      commitLocal({ ...database, settings })
      return settings
    }

    if (!supabase) return remoteCache.settings
    const actor = getPageMember()
    const actorId = actor?.id
    const patch = typeof update === 'function' ? update(remoteCache.settings) : update
    if (patch === null) return remoteCache.settings

    const nextSettings = { ...remoteCache.settings, ...patch } as AppSettings & Record<string, unknown>
    for (const key of Object.keys(nextSettings)) if (nextSettings[key] === undefined) delete nextSettings[key]

    try {
      const touchesApp =
        'monthlyReelsMin' in patch ||
        'monthlyReelsMax' in patch ||
        'channelGrowthBaseline' in patch ||
        'channelGrowthSnapshots' in patch
      if (touchesApp) {
        const { error } = await supabase
          .from('app_settings')
          .update({
            monthly_reels_min: nextSettings.monthlyReelsMin,
            monthly_reels_max: nextSettings.monthlyReelsMax,
            channel_growth_baseline: nextSettings.channelGrowthBaseline ?? null,
            channel_growth_snapshots: nextSettings.channelGrowthSnapshots ?? [],
            updated_at: nowISO(),
          })
          .eq('id', 1)
        if (error) throw error
      }

      if ('retainerSchedule' in patch && actorId === 'beik') {
        const { error } = await supabase
          .from('finance_settings')
          .update({
            retainer_schedule: nextSettings.retainerSchedule ?? [],
            updated_at: nowISO(),
            updated_by: actorId,
          })
          .eq('id', 1)
        if (error) throw error
      }

      if ('siteHealth' in patch && actorId && canSeeSiteMember(actorId)) {
        const { error } = await supabase
          .from('site_settings')
          .update({
            site_health: nextSettings.siteHealth ?? {},
            updated_at: nowISO(),
            updated_by: actorId,
          })
          .eq('id', 1)
        if (error) throw error
      }

      remoteCache = { ...remoteCache, settings: nextSettings }
      notify(remoteCache)
      return nextSettings
    } catch (error) {
      throw new Error(formatSupabaseError(error))
    }
  },
}

/** Replaces everything with fresh demo data (local) or syncs seed data to Supabase (cloud, beik-only). */
export async function resetDatabase(): Promise<Database> {
  if (!isSupabaseDbActive()) {
    backUp(localStorage.getItem(STORAGE_KEY))
    const database = seedDatabase()
    notify(database)
    return database
  }
  return replaceDatabase(createSeedDatabase(DB_VERSION))
}

/** Replaces everything with `database` (backup restore, clean start, or demo reset). */
export async function replaceDatabase(database: Database): Promise<Database> {
  if (!isCurrentDatabase(database as unknown as UnknownRecord)) {
    throw new Error('Refusing to store data that is not at the current version.')
  }

  if (!isSupabaseDbActive()) {
    const previous = localStorage.getItem(STORAGE_KEY)
    writeDatabase(database)
    backUp(previous)
    notify(database)
    return database
  }

  if (!supabase) return database
  const actor = getPageMember()
  const actorId: UserId = actor?.id ?? 'beik'
  if (actorId !== 'beik') {
    throw new Error('بازگردانی کامل یا پاکسازی داده‌ها فقط توسط بیک‌محمدلو مجاز است.')
  }

  try {
    // 1. Settings
    const [appRes, finRes, siteRes] = await Promise.all([
      supabase.from('app_settings').upsert(
        {
          id: 1,
          version: database.version,
          seeded_at: database.seededAt,
          monthly_reels_min: database.settings.monthlyReelsMin,
          monthly_reels_max: database.settings.monthlyReelsMax,
          channel_growth_baseline: database.settings.channelGrowthBaseline ?? null,
          channel_growth_snapshots: database.settings.channelGrowthSnapshots ?? [],
          updated_at: nowISO(),
        },
        { onConflict: 'id' },
      ),
      supabase.from('finance_settings').upsert(
        {
          id: 1,
          retainer_schedule: database.settings.retainerSchedule ?? [],
          updated_at: nowISO(),
          updated_by: actorId,
        },
        { onConflict: 'id' },
      ),
      supabase.from('site_settings').upsert(
        {
          id: 1,
          site_health: database.settings.siteHealth ?? {},
          updated_at: nowISO(),
          updated_by: actorId,
        },
        { onConflict: 'id' },
      ),
    ])
    if (appRes.error) throw appRes.error
    if (finRes.error) throw finRes.error
    if (siteRes.error) throw siteRes.error

    // 2. Sync collections (upsert current records, then delete stale rows safely)
    const collections = Object.keys(TABLE_BY_COLLECTION) as CollectionName[]
    for (const collection of collections) {
      const table = TABLE_BY_COLLECTION[collection]
      const records = database[collection] as unknown as StoredRecord[]
      const existingRows = await selectRows(table)
      const nextIds = new Set(records.map((r) => r.id))
      const staleIds = existingRows
        .map((r) => (typeof r.id === 'string' ? r.id : ''))
        .filter((id) => id && !nextIds.has(id))

      if (records.length > 0) {
        const rows = records.map((r) => recordToRow(collection, r))
        const { error } = await supabase.from(table).upsert(rows, { onConflict: 'id' })
        if (error) throw error
      }

      if (collection === 'leads' && records.length > 0) {
        const finRows = records.map((r) => leadToFinancialRow(r as unknown as CollectionMap['leads'], actorId))
        const { error } = await supabase.from('lead_financials').upsert(finRows, { onConflict: 'lead_id' })
        if (error) throw error
      }

      if (collection === 'websiteProjects') {
        for (const project of database.websiteProjects) {
          const prev = remoteCache.websiteProjects.find((p) => p.id === project.id) ?? null
          await syncWebsiteTickets(project, prev)
        }
      }

      if (staleIds.length > 0) {
        // Ensure soft-delete first so RLS delete policies pass cleanly
        const { error: markError } = await supabase
          .from(table)
          .update({ deleted_at: nowISO() })
          .in('id', staleIds)
        if (markError) throw markError
        const { error: delError } = await supabase.from(table).delete().in('id', staleIds)
        if (delError) throw delError
      }
    }

    return await fetchRemoteDatabase(actorId)
  } catch (error) {
    throw new Error(formatSupabaseError(error))
  }
}
