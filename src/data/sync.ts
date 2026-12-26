// The sync engine: pushes records the app changed (marked pending, see db.ts) and pulls rows
// other devices changed, with the newest `updatedAt` winning on both sides. Plan: PLAN.md, M6.
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  fromRow,
  remoteWins,
  SYNC_TABLE_NAMES,
  SYNC_TABLES,
  toRow,
  type Row,
  type SyncedRecords,
  type SyncTable,
} from '../domain/syncRows'
import type { Table } from 'dexie'
import { addMissingBuiltins, PENDING, readyToSend, SYNCED_TABLES, syncTransaction, withoutPending, type GymDB } from './db'
import { markAll } from './statsCache'

/** The server, reduced to what sync needs (Supabase in the app, an in-memory fake in tests). */
export interface Remote {
  /** Rows of a table changed after `since` (all when null), oldest first, one page at a time. */
  pull(table: string, since: string | null, offset: number, limit: number): Promise<Row[]>
  /** Inserts or updates rows; the server keeps whichever version is newer. */
  push(table: string, rows: Row[]): Promise<void>
}

export type SyncFailure = 'network' | 'server'

export class SyncError extends Error {
  readonly kind: SyncFailure
  constructor(kind: SyncFailure, message: string) {
    super(message)
    this.kind = kind
  }
}

export const PAGE_SIZE = 500
/** Rides carry their routes: tens of kB each. */
const RIDES_PAGE_SIZE = 20
const pageSize = (table: SyncTable) => (table === 'rides' ? RIDES_PAGE_SIZE : PAGE_SIZE)
/** Pulls re-read this much before the saved cursor, for transactions that commit out of order. */
const CURSOR_OVERLAP_MS = 60_000

/**
 * Pulled in this order (pushes keep the server's, SYNC_TABLE_NAMES): what names things first, so a
 * phone just signed in shows each workout under its routine and the day's rides as done, not
 * "Free workout" and cardio to do while the sets (the biggest table) are still coming. A workout's
 * exercises come before the workout: it shows up already knowing its routine.
 */
const PULL_ORDER: readonly SyncTable[] = ['exercises', 'routines', 'workoutExercises', 'workouts', 'rides', 'sets']

type AnyRecord = SyncedRecords[SyncTable] & { [PENDING]?: number }

export type SyncResult = 'synced' | 'otherAccount'

export class SyncEngine {
  private readonly db: GymDB
  private readonly remote: Remote
  private readonly userId: string
  /** The account's e-mail, kept with the owner: another account signing in is told whose data it is. */
  private readonly email?: string

  constructor(db: GymDB, remote: Remote, userId: string, email?: string) {
    this.db = db
    this.remote = remote
    this.userId = userId
    this.email = email
  }

  /** A synced table, typed loosely: sync handles them all the same way. */
  private table(name: SyncTable): Table<AnyRecord, string> {
    return this.db.table(name)
  }

  /**
   * One sync. `pull: false` only pushes local changes (cheap: used after each change while
   * training). The first sync of this phone with an account sends everything already on it.
   */
  async run({ pull = true } = {}): Promise<SyncResult> {
    const owner = await this.state<string>('owner')
    if (owner && owner !== this.userId) return 'otherAccount'
    const first = !owner
    if (first) {
      await this.markAllPending()
      pull = true
    }
    if (pull) for (const table of PULL_ORDER) await this.pullTable(table)
    for (const table of SYNC_TABLE_NAMES) await this.pushTable(table)
    if (first) await this.setState('owner', this.userId)
    if (this.email && (await this.state<string>('ownerEmail')) !== this.email) await this.setState('ownerEmail', this.email)
    await this.setState('lastSyncAt', Date.now())
    return 'synced'
  }

  /** How many local records are waiting to be sent. */
  async pendingCount(): Promise<number> {
    let n = 0
    for (const table of SYNC_TABLE_NAMES) n += await this.table(table).where(PENDING).equals(1).count()
    return n
  }

  // ---- pull -----------------------------------------------------------------------

  private async pullTable(table: SyncTable): Promise<void> {
    const cursorKey = `cursor:${table}`
    const cursor = await this.state<string>(cursorKey)
    const cursorMs = cursor ? Date.parse(cursor) : NaN
    const since = Number.isFinite(cursorMs) ? new Date(cursorMs - CURSOR_OVERLAP_MS).toISOString() : null
    let newest = cursor
    const size = pageSize(table)
    for (let offset = 0; ; offset += size) {
      const rows = await this.remote.pull(SYNC_TABLES[table], since, offset, size)
      await syncTransaction(this.db, async () => {
        for (const row of rows) await this.applyRow(table, row)
        for (const row of rows) {
          const at = row.server_updated_at
          if (at && (!newest || at > newest)) newest = at
        }
        if (newest) await this.db.syncState.put({ key: cursorKey, value: newest })
      })
      if (rows.length < size) break
    }
  }

  private async applyRow(table: SyncTable, row: Row): Promise<void> {
    let incoming = fromRow(table, row) as AnyRecord
    if (table === 'exercises') {
      const remote = incoming as SyncedRecords['exercises']
      if (remote.builtinKey) {
        // This phone seeded its own copy of the built-in exercise (random id) before it ever
        // saw the account's copy: keep the account's id and point everything at it.
        const twin = (await this.db.exercises.where({ builtinKey: remote.builtinKey }).toArray()).find(
          (e) => e.id !== remote.id,
        )
        if (twin) {
          await this.replaceExerciseId(twin.id, remote.id)
          await this.db.exercises.delete(twin.id)
          if (twin.updatedAt > remote.updatedAt) {
            // the local copy has newer changes (e.g. renamed, archived): keep them, under the account's id
            incoming = { ...withoutPending(twin), id: remote.id, [PENDING]: 1 }
          }
        }
      }
    }
    const local = await this.table(table).get(incoming.id)
    if (remoteWins(local, incoming)) await this.table(table).put(incoming)
  }

  /** Re-points every reference to an exercise; the changed records are pushed as new versions. */
  private async replaceExerciseId(from: string, to: string): Promise<void> {
    const now = Date.now()
    const changed = { exerciseId: to, updatedAt: now, [PENDING]: 1 }
    for (const name of ['sets', 'workoutExercises'] as const) {
      const table = this.table(name)
      for (const r of await table.where({ exerciseId: from }).toArray()) await table.update(r.id, changed)
    }
    for (const r of await this.db.routines.toArray()) {
      if (r.exerciseIds.includes(from)) {
        const exerciseIds = r.exerciseIds.map((id) => (id === from ? to : id))
        const targets = r.targets && Object.fromEntries(Object.entries(r.targets).map(([id, t]) => [id === from ? to : id, t]))
        const importedExerciseIds = r.importedExerciseIds?.map((id) => (id === from ? to : id))
        const supersets = r.supersets?.map((g) => g.map((id) => (id === from ? to : id)))
        await this.table('routines').update(r.id, {
          exerciseIds,
          targets,
          supersets,
          importedExerciseIds,
          updatedAt: now,
          [PENDING]: 1,
        } as Partial<AnyRecord>)
      }
    }
  }

  // ---- push -----------------------------------------------------------------------

  private async pushTable(table: SyncTable): Promise<void> {
    const records = await this.table(table).where(PENDING).equals(1).toArray()
    const size = pageSize(table)
    for (let i = 0; i < records.length; i += size) {
      const batch = records.slice(i, i + size)
      await this.remote.push(
        SYNC_TABLES[table],
        batch.map((r) => toRow(table, withoutPending(r), this.userId)),
      )
      // Clear the marker only on records that did not change again while they were being sent.
      await syncTransaction(this.db, async () => {
        for (const sent of batch) {
          const now = await this.table(table).get(sent.id)
          if (now && now.updatedAt === sent.updatedAt) await this.table(table).update(sent.id, { [PENDING]: undefined })
        }
      })
    }
  }

  // ---- bookkeeping ------------------------------------------------------------------

  private async markAllPending(): Promise<void> {
    await syncTransaction(this.db, async () => {
      for (const table of SYNC_TABLE_NAMES) await this.table(table).filter(readyToSend).modify({ [PENDING]: 1 })
    })
  }

  private async state<T>(key: string): Promise<T | undefined> {
    return (await this.db.syncState.get(key))?.value as T | undefined
  }

  private async setState(key: string, value: unknown): Promise<void> {
    await this.db.syncState.put({ key, value })
  }
}

/** When this phone last synced, the account its data belongs to (read without an engine). */
export async function readSyncState(db: GymDB): Promise<{ lastSyncAt?: number; owner?: string; ownerEmail?: string }> {
  const [last, owner, ownerEmail] = await Promise.all([db.syncState.get('lastSyncAt'), db.syncState.get('owner'), db.syncState.get('ownerEmail')])
  return {
    lastSyncAt: last?.value as number | undefined,
    owner: owner?.value as string | undefined,
    ownerEmail: ownerEmail?.value as string | undefined,
  }
}

/**
 * Removes the data from this phone (it stays in its account): workouts, routines, exercises and
 * which account they belong to. The phone is then as newly installed, with the built-in exercises;
 * the next account to sign in starts from its own data. Only once signed out, or once the account
 * signed in has chosen to replace another account's data: nothing here is sent anywhere.
 */
export async function clearLocalData(db: GymDB): Promise<void> {
  await db.transaction('rw', [...SYNCED_TABLES.map((t) => db.table(t)), db.syncState], async () => {
    for (const t of SYNCED_TABLES) await db.table(t).clear()
    await db.syncState.clear()
  })
  // clear() runs no hooks: the start screen's digests go with the data
  await db.exerciseStats.clear()
  markAll(db.name)
  await addMissingBuiltins(db)
}

/** Forgets which account the data on this phone belongs to, and where pulls stopped. */
export async function resetSyncState(db: GymDB): Promise<void> {
  await db.syncState.clear()
}

/** The Supabase implementation of Remote. Row-level security limits it to the signed-in user. */
export function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  const fail = (error: { message: string; code?: string }): never => {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    const network = offline || /fetch|network|load failed/i.test(error.message)
    throw new SyncError(network ? 'network' : 'server', `${error.code ?? ''} ${error.message}`.trim())
  }
  return {
    async pull(table, since, offset, limit) {
      let query = client.from(table).select('*').eq('user_id', userId)
      if (since) query = query.gt('server_updated_at', since)
      const { data, error } = await query
        .order('server_updated_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + limit - 1)
      if (error) fail(error)
      return (data ?? []) as Row[]
    },
    async push(table, rows) {
      const { error } = await client.from(table).upsert(rows, { onConflict: 'user_id,id' })
      if (error) fail(error)
    },
  }
}
