import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Row } from '../domain/syncRows'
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
})
