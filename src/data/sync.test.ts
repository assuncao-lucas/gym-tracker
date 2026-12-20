import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { makeBackup, parseBackup } from '../domain/backup'
import type { Ride } from '../domain/ride'
import { SYNC_TABLE_NAMES, type Row } from '../domain/syncRows'
import { BUILTIN_EXERCISES } from '../domain/builtinExercises'
import { newId, openDatabase, PENDING } from './db'
import { Repo } from './repo'
import { clearLocalData, PAGE_SIZE, readSyncState, SyncEngine, SyncError, type Remote } from './sync'

/** An in-memory server with the rules of supabase/migrations: newest updated_at wins, a pull cursor. */
class FakeServer {
  tables = new Map<string, Map<string, Row>>()
  clock = 0
  offline = false
  pushes = 0

  remote(userId: string): Remote {
    const table = (name: string) => {
      if (!this.tables.has(name)) this.tables.set(name, new Map())
      return this.tables.get(name)!
    }
    const stamp = () => new Date(Date.UTC(2026, 0, 1) + this.clock++ * 1000).toISOString()
    return {
      pull: async (name, since, offset, limit) => {
        if (this.offline) throw new SyncError('network', 'offline')
        return [...table(name).values()]
          .filter((r) => r.user_id === userId && (!since || r.server_updated_at! > since))
          .sort((a, b) => (a.server_updated_at! < b.server_updated_at! ? -1 : 1))
          .slice(offset, offset + limit)
      },
      push: async (name, rows) => {
        if (this.offline) throw new SyncError('network', 'offline')
        this.pushes++
        const t = table(name)
        for (const row of rows) {
          if (row.user_id !== userId) throw new Error('row-level security')
          if (row.builtin_key) {
            const clash = [...t.values()].find((r) => r.user_id === userId && r.builtin_key === row.builtin_key && r.id !== row.id)
            if (clash) throw new SyncError('server', 'duplicate key value violates unique constraint')
          }
          const key = `${userId}/${row.id}`
          const old = t.get(key)
          if (old && row.updated_at <= old.updated_at) continue
          t.set(key, { ...row, server_updated_at: stamp() })
        }
      },
    }
  }

  rows(name: string) {
    return [...(this.tables.get(name)?.values() ?? [])]
  }
}

// The fake server's timestamps are a second apart, so the cursor overlap (a minute) re-reads
// recent rows on every pull, as the real one sometimes does; applying a row twice is harmless.

let server: FakeServer
const USER = 'user-1'

function device(userId = USER) {
  const repo = new Repo(openDatabase(`test-${newId()}`))
  return { repo, sync: new SyncEngine(repo.db, server.remote(userId), userId) }
}

async function logWorkout(repo: Repo, builtinKey = 'benchPress', weightKg = 80, reps = 8) {
  const exercise = (await repo.listExercises()).find((e) => e.builtinKey === builtinKey)!
  const w = await repo.startWorkout()
  const we = await repo.addExerciseToWorkout(w.id, exercise.id)
  const set = await repo.addSet(we.id)
  await repo.updateSet(set.id, { weightKg, reps })
  await repo.setDone(set.id, true)
  await repo.finishWorkout(w.id)
  return { workout: w, exercise, set: (await repo.db.sets.get(set.id))! }
}

const tick = () => new Promise((r) => setTimeout(r, 3))

beforeEach(() => {
  server = new FakeServer()
})

describe('SyncEngine', () => {
  it('sends a phone’s data on its first sync and nothing more afterwards', async () => {
    const a = device()
    await logWorkout(a.repo)
    expect(await a.sync.run()).toBe('synced')
    expect(server.rows('workouts')).toHaveLength(1)
    expect(server.rows('sets')).toHaveLength(1)
    expect(server.rows('exercises').filter((r) => r.builtin_key)).toHaveLength(BUILTIN_EXERCISES.length)
    expect(await a.sync.pendingCount()).toBe(0)

    const pushes = server.pushes
    await a.sync.run()
    expect(server.pushes).toBe(pushes) // pulled its own rows back without re-sending them
  })

  it('a second phone gets everything, with the built-in exercises matched, not duplicated', async () => {
    const a = device()
    const { set, exercise } = await logWorkout(a.repo)
    await a.sync.run()

    const b = device() // seeded its own built-ins, with other ids
    const bLocalBench = (await b.repo.listExercises()).find((e) => e.builtinKey === 'benchPress')!
    expect(bLocalBench.id).not.toBe(exercise.id)
    await b.sync.run()

    const bExercises = await b.repo.listExercises()
    expect(bExercises).toHaveLength(BUILTIN_EXERCISES.length)
    expect(bExercises.find((e) => e.builtinKey === 'benchPress')!.id).toBe(exercise.id)
    expect(await b.repo.db.sets.get(set.id)).toMatchObject({ weightKg: 80, reps: 8, exerciseId: exercise.id })
    expect(server.rows('exercises').filter((r) => r.builtin_key === 'benchPress')).toHaveLength(1)
  })

  it('a phone that trained before its first sync keeps its workouts, re-pointed to the account’s exercises', async () => {
    const a = device()
    await logWorkout(a.repo)
    await a.sync.run()

    const b = device()
    const { set } = await logWorkout(b.repo, 'benchPress', 100, 3)
    await b.repo.saveRoutine({ name: 'B', exerciseIds: [set.exerciseId] })
    await b.sync.run()
    await a.sync.run()

    const accountBench = server.rows('exercises').find((r) => r.builtin_key === 'benchPress')!.id
    for (const phone of [a, b]) {
      const sets = await phone.repo.exerciseSessions(accountBench)
      expect(sets.map((s) => s.sets.map((x) => x.weightKg)).flat().sort()).toEqual([100, 80])
      expect((await phone.repo.listRoutines())[0]?.exerciseIds).toEqual([accountBench])
    }
  })

  it('changes made offline are sent once the phone is back online', async () => {
    const a = device()
    await a.sync.run()
    server.offline = true
    const { set } = await logWorkout(a.repo)
    await expect(a.sync.run()).rejects.toMatchObject({ kind: 'network' })
    expect(await a.sync.pendingCount()).toBeGreaterThan(0)

    server.offline = false
    await a.sync.run({ pull: false })
    expect(await a.sync.pendingCount()).toBe(0)
    expect(server.rows('sets').map((r) => r.id)).toEqual([set.id])
  })

  it('the same set changed on two phones ends up as the newer change on both', async () => {
    const a = device()
    const { set } = await logWorkout(a.repo)
    await a.sync.run()
    const b = device()
    await b.sync.run()

    await b.repo.updateSet(set.id, { reps: 9 }) // older change
    await tick()
    await a.repo.updateSet(set.id, { reps: 10 }) // newer change
    await a.sync.run()
    await b.sync.run() // b pushes its older version (ignored), then pulls a's newer one
    await a.sync.run()

    expect((await a.repo.db.sets.get(set.id))!.reps).toBe(10)
    expect((await b.repo.db.sets.get(set.id))!.reps).toBe(10)
    expect(server.rows('sets')[0].reps).toBe(10)
  })

  it('deleting on one phone deletes on the other', async () => {
    const a = device()
    const { workout } = await logWorkout(a.repo)
    await a.sync.run()
    const b = device()
    await b.sync.run()
    expect(await b.repo.finishedWorkouts()).toHaveLength(1)

    await a.repo.deleteWorkout(workout.id)
    await a.sync.run()
    await b.sync.run()
    expect(await b.repo.finishedWorkouts()).toHaveLength(0)
  })

  it('a change made while its record was being sent is sent again', async () => {
    const a = device()
    const { set } = await logWorkout(a.repo)
    const remote = server.remote(USER)
    const slow: Remote = {
      pull: remote.pull,
      push: async (table, rows) => {
        if (table === 'sets') await a.repo.updateSet(set.id, { reps: 12 }) // the user edits mid-push
        await remote.push(table, rows)
      },
    }
    const engine = new SyncEngine(a.repo.db, slow, USER)
    await tick()
    await engine.run()
    expect(await a.sync.pendingCount()).toBe(1)
    await a.sync.run()
    expect(server.rows('sets')[0].reps).toBe(12)
  })

  it('refuses to mix accounts: data of one account is never sent to another', async () => {
    const a = device()
    await logWorkout(a.repo)
    await a.sync.run()
    const asOther = new SyncEngine(a.repo.db, server.remote('user-2'), 'user-2')
    expect(await asOther.run()).toBe('otherAccount')
    expect(server.rows('workouts').every((r) => r.user_id === USER)).toBe(true)
  })

  it('keeps the owner’s e-mail, to tell another account whose data this is', async () => {
    const a = device()
    await new SyncEngine(a.repo.db, server.remote(USER), USER, 'me@example.com').run()
    expect(await readSyncState(a.repo.db)).toMatchObject({ owner: USER, ownerEmail: 'me@example.com' })
    // another account does not overwrite it
    await new SyncEngine(a.repo.db, server.remote('user-2'), 'user-2', 'other@example.com').run()
    expect((await readSyncState(a.repo.db)).ownerEmail).toBe('me@example.com')
  })

  it('another account replaces the phone’s data once it is cleared, never mixing them', async () => {
    const a = device()
    await logWorkout(a.repo)
    await a.sync.run()
    await clearLocalData(a.repo.db)
    expect(await a.repo.db.workouts.count()).toBe(0)
    expect(await a.repo.db.sets.count()).toBe(0)
    expect(await readSyncState(a.repo.db)).toEqual({ lastSyncAt: undefined, owner: undefined, ownerEmail: undefined })
    // the built-in exercises are back, as on a new phone
    expect((await a.repo.listExercises()).length).toBeGreaterThan(0)
    const asOther = new SyncEngine(a.repo.db, server.remote('user-2'), 'user-2')
    expect(await asOther.run()).toBe('synced')
    expect(server.rows('workouts').every((r) => r.user_id === USER)).toBe(true)
    expect(await a.repo.db.workouts.count()).toBe(0)
    // the first account's data is still in the cloud, and comes back on a phone signed in with it
    const b = device()
    await b.sync.run()
    expect(await b.repo.db.workouts.count()).toBe(1)
  })

  it('pulls and pushes in pages', async () => {
    const a = device()
    const exercise = (await a.repo.listExercises())[0]
    const w = await a.repo.startWorkout()
    const we = await a.repo.addExerciseToWorkout(w.id, exercise.id)
    const n = PAGE_SIZE + 20
    await a.repo.db.sets.bulkAdd(
      Array.from({ length: n }, (_, i) => ({
        id: `s${i}`, workoutId: w.id, workoutExerciseId: we.id, exerciseId: exercise.id,
        order: i, weightKg: 50, reps: 5, createdAt: i, updatedAt: i + 1,
      })),
    )
    await a.sync.run()
    expect(server.rows('sets')).toHaveLength(n)
    const b = device()
    await b.sync.run()
    expect(await b.repo.db.sets.count()).toBe(n)
    expect(await b.repo.db.sets.where(PENDING).equals(1).count()).toBe(0)
  })

  const ride = (fields: Partial<Ride> = {}): Ride => ({
    id: 'ride', startedAt: 1000, finishedAt: 61000, pausedMs: 0, distanceM: 400, movingMs: 50000, gapM: 0,
    track: [[[1, 2, 1000], [1.001, 2, 31000]]], updatedAt: 61000, ...fields,
  })

  it('a ride is sent once finished, not while it goes', async () => {
    const a = device()
    const going = ride({ finishedAt: undefined })
    await a.repo.db.rides.put(going)
    expect(await a.sync.pendingCount()).toBe(BUILTIN_EXERCISES.length)
    await a.sync.run() // the first one, which sends everything else
    await a.repo.db.rides.put({ ...going, distanceM: 500, updatedAt: 62000 })
    expect(await a.sync.pendingCount()).toBe(0)
    expect(server.rows('rides')).toEqual([])

    await a.repo.db.rides.put(ride({ distanceM: 600, updatedAt: 63000 }))
    expect(await a.sync.pendingCount()).toBe(1)
    await a.sync.run({ pull: false })
    const b = device()
    await b.sync.run()
    expect(await b.repo.db.rides.get('ride')).toEqual(ride({ distanceM: 600, updatedAt: 63000 }))
  })

  it('a ride goes to the trash, comes back, and is erased for good on every phone', async () => {
    const a = device()
    const b = device()
    await a.repo.db.rides.put(ride())
    await a.sync.run()
    await b.sync.run()

    await a.repo.deleteRide('ride')
    await a.sync.run()
    await b.sync.run()
    expect((await b.repo.deletedRides(0)).map((r) => r.id)).toEqual(['ride'])
    await tick()
    await b.repo.restoreRide('ride')
    expect((await b.repo.db.rides.get('ride'))!.deletedAt).toBeUndefined()
    await b.repo.purgeRides(['ride']) // not in the trash: untouched
    expect((await b.repo.db.rides.get('ride'))!.distanceM).toBe(400)
    await b.sync.run()
    await a.sync.run()
    expect(await a.repo.deletedRides(0)).toEqual([])

    await tick()
    await a.repo.deleteRide('ride')
    await tick()
    await a.repo.purgeRides(['ride'])
    expect(await a.repo.deletedRides(0)).toEqual([])
    await a.sync.run()
    await b.sync.run()
    expect(server.rows('rides')[0]).toMatchObject({ track: [], distance_m: 0 })
    expect(await b.repo.db.rides.get('ride')).toMatchObject({ track: [], distanceM: 0 })
  })

  it('an account without rides never asks the server for them', async () => {
    const a = device()
    await a.repo.db.rides.put(ride())
    const asked = new Set<string>()
    const remote = server.remote(USER)
    const spy: Remote = {
      pull: (table, ...rest) => (asked.add(table), remote.pull(table, ...rest)),
      push: (table, rows) => (asked.add(table), remote.push(table, rows)),
    }
    const tables = SYNC_TABLE_NAMES.filter((t) => t !== 'rides')
    const engine = new SyncEngine(a.repo.db, spy, USER, undefined, tables)
    await engine.run()
    expect(asked.has('rides')).toBe(false)
    expect(await engine.pendingCount()).toBe(0)
    // once it has them, what was recorded meanwhile is sent
    await a.sync.run()
    expect(server.rows('rides')).toHaveLength(1)
  })

  it('rides from before they were synced are sent after the update, but not one under way', async () => {
    const name = `test-${newId()}`
    const old = new Dexie(name)
    old.version(5).stores({ rides: 'id, startedAt', exercises: 'id, builtinKey, syncPending' })
    await old.table('rides').bulkAdd([ride(), ride({ id: 'going', finishedAt: undefined })])
    old.close()
    const db = openDatabase(name)
    expect((await db.rides.where(PENDING).equals(1).toArray()).map((r) => r.id)).toEqual(['ride'])
  })

  it('rides go through a backup file to another phone, and from there to the account', async () => {
    const a = device()
    await a.repo.db.rides.bulkPut([ride(), ride({ id: 'gone', deletedAt: 70000, updatedAt: 70000 }), ride({ id: 'going', finishedAt: undefined })])
    const file = parseBackup(JSON.stringify(makeBackup(await a.repo.exportData(), 1, 'x')))
    expect(file.rides.map((r) => r.id).sort()).toEqual(['gone', 'ride'])

    const b = device()
    // an older version there, still waiting to be sent
    await b.repo.db.rides.put(ride({ distanceM: 1, updatedAt: 500 }))
    expect((await b.repo.importData(file)).rides).toEqual({ added: 1, updated: 1 })
    expect((await b.repo.importData(file)).rides).toEqual({ added: 0, updated: 0 })
    expect(await b.repo.db.rides.where(PENDING).equals(1).count()).toBe(2)
    await b.sync.run()
    expect(server.rows('rides').find((r) => r.id === 'ride')).toMatchObject({ distance_m: 400 })
    expect(await b.sync.pendingCount()).toBe(0)
  })

  it('a record waiting to be sent still is after a backup brings a newer version of it', async () => {
    const a = device()
    await a.sync.run()
    const { set } = await logWorkout(a.repo)
    const data = await a.repo.exportData()
    data.sets = data.sets.map((s) => ({ ...s, reps: 20, updatedAt: s.updatedAt + 1000 }))
    await a.repo.importData(data)
    await a.sync.run({ pull: false })
    expect(server.rows('sets').find((r) => r.id === set.id)!.reps).toBe(20)
  })
})
