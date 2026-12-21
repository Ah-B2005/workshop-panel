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
} from '../types'
import { createId } from '../utils/id'
import { nowISO } from '../utils/jalali'
import { DB_VERSION, isCurrentDatabase, isRecord, migrateDatabase, type UnknownRecord } from './schema'
import { createSeedDatabase } from './seed'

/**
 * Versioned async repository. The only module that touches stored data, so localStorage can later be
 * replaced by a remote backend without changing any view. The version and migrations live in `schema.ts`.
 */

export { DB_VERSION }

const STORAGE_KEY = 'workshop-panel:db'
const BACKUP_KEY = 'workshop-panel:db-backup'
const MAX_ACTIVITY_ENTRIES = 50

type StoredRecord = BaseEntity & UnknownRecord

/** A settings change: a patch, or a function of the stored settings that returns one (`null`: no change). */
export type SettingsUpdate = Partial<AppSettings> | ((current: AppSettings) => Partial<AppSettings> | null)

// ---------------------------------------------------------------------------
// Reading, validating, migrating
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

// ---------------------------------------------------------------------------
// Change notifications
// ---------------------------------------------------------------------------

type Listener = (database: Database) => void

const listeners = new Set<Listener>()

function notify(database: Database): void {
  listeners.forEach((listener) => listener(database))
}

function commit(database: Database): void {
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
// Mutations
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

/** Re-reads storage first, so a change saved by another tab is never overwritten. */
function changeRecord<K extends CollectionName>(
  collection: K,
  id: string,
  actorId: UserId,
  describeChange: (current: StoredRecord, timestamp: ISODateTime) => RecordChange,
): CollectionMap[K] {
  const database = readDatabase()
  const records = database[collection] as unknown as StoredRecord[]
  const current = records.find((record) => record.id === id)
  if (!current) throw new Error(`Record not found: ${collection}/${id}`)

  const timestamp = nowISO()
  const { fields, action, detail, note } = describeChange(current, timestamp)
  const updated: StoredRecord = {
    ...current,
    ...fields,
    updatedAt: timestamp,
    activityLog: [...current.activityLog, logEntry(actorId, action, timestamp, detail, note)].slice(
      -MAX_ACTIVITY_ENTRIES,
    ),
  }

  commit({
    ...database,
    [collection]: records.map((record) => (record.id === id ? updated : record)),
  })
  return updated as unknown as CollectionMap[K]
}

export const db = {
  /** Loads the stored data, migrating or seeding it when needed. */
  async load(): Promise<Database> {
    return readDatabase()
  },

  /** Calls `listener` after every change, including changes made in another tab. */
  subscribe(listener: Listener): () => void {
    if (listeners.size === 0) window.addEventListener('storage', handleStorageEvent)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0) window.removeEventListener('storage', handleStorageEvent)
    }
  },

  /**
   * `presetId` lets a form hand out the record's id before it is saved, e.g. a referral card copied from
   * an unsaved lead quotes the code it will keep. Ignored if another record already has that id.
   * `extraLog` is a second activity entry saved in the same write as the record, so the two can never
   * come apart (e.g. a lead created with its referral card already copied).
   */
  async create<K extends CollectionName>(
    collection: K,
    input: NewEntity<K>,
    actorId: UserId,
    options: { presetId?: string; extraLog?: ExtraActivityLog } = {},
  ): Promise<CollectionMap[K]> {
    const { presetId, extraLog } = options
    const database = readDatabase()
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

    commit({ ...database, [collection]: [created, ...database[collection]] })
    return created as unknown as CollectionMap[K]
  },

  /**
   * Moving a record to another `stage` also restarts its `stageEnteredAt` clock.
   * `note` is a short Persian description kept in the activity log. On a stage move the stage stays the
   * entry's `detail` and the note is kept beside it (e.g. `انتقال برگردانده شد` for an undo).
   */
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

  /** Updates several records of one collection in a single atomic read-modify-write and notification. */
  async updateMany<K extends CollectionName>(
    collection: K,
    updates: readonly { id: string; patch: EntityPatch<K> }[],
    actorId: UserId,
    note?: string,
  ): Promise<CollectionMap[K][]> {
    if (updates.length === 0) return []
    const database = readDatabase()
    const records = database[collection] as unknown as StoredRecord[]
    const timestamp = nowISO()
    const patchById = new Map<string, UnknownRecord>()
    for (const entry of updates) patchById.set(entry.id, entry.patch as unknown as UnknownRecord)

    const updatedRecords: StoredRecord[] = []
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
      updatedRecords.push(updated)
      return updated
    })

    if (updatedRecords.length === 0) return []
    commit({ ...database, [collection]: nextCollection })
    return updatedRecords as unknown as CollectionMap[K][]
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

  /**
   * `حذف دائمی`: removes a record that is already in the trash, for good. A live record is never removed this
   * way (it has to go to the trash first), so one click can never lose live data.
   */
  async purge<K extends CollectionName>(collection: K, id: string): Promise<void> {
    const database = readDatabase()
    const records = database[collection] as unknown as StoredRecord[]
    const record = records.find((candidate) => candidate.id === id)
    if (!record) throw new Error(`Record not found: ${collection}/${id}`)
    if (!record.deletedAt) throw new Error(`Only a record in the trash can be removed: ${collection}/${id}`)
    commit({ ...database, [collection]: records.filter((candidate) => candidate.id !== id) })
  },

  /**
   * Changes part of the shared settings, e.g. the contract's retainer schedule. Re-reads storage first, like
   * every other write. Settings keep no activity log of their own.
   *
   * `update` is a plain patch, or a function of the settings as stored at this moment (Batch 4): a change built
   * from them can never overwrite one saved in between, e.g. two channel readings logged from two tabs. The
   * function returns `null` to write nothing. A key patched to `undefined` is removed.
   */
  async updateSettings(update: SettingsUpdate): Promise<AppSettings> {
    const database = readDatabase()
    const patch = typeof update === 'function' ? update(database.settings) : update
    if (patch === null) return database.settings
    const settings = { ...database.settings, ...patch } as AppSettings & Record<string, unknown>
    for (const key of Object.keys(settings)) if (settings[key] === undefined) delete settings[key]
    commit({ ...database, settings })
    return settings
  },
}

/** Replaces everything with fresh demo data, keeping one raw backup of what was there before. */
export async function resetDatabase(): Promise<Database> {
  backUp(localStorage.getItem(STORAGE_KEY))
  const database = seedDatabase()
  notify(database)
  return database
}

/**
 * Replaces everything with `database`: a restored backup or a clean workspace. It must already be at
 * `DB_VERSION`. Throws, with the stored data untouched, when it cannot be written (e.g. `QuotaExceededError`);
 * a failed `setItem` leaves the previous value in place. The previous data is then kept as the one raw backup,
 * best effort, so a full storage never blocks the change itself.
 */
export async function replaceDatabase(database: Database): Promise<Database> {
  if (!isCurrentDatabase(database as unknown as UnknownRecord)) {
    throw new Error('Refusing to store data that is not at the current version.')
  }
  const previous = localStorage.getItem(STORAGE_KEY)
  writeDatabase(database)
  backUp(previous)
  notify(database)
  return database
}
