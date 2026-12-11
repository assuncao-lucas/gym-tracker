import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { newId, openDatabase, PENDING, syncTransaction } from './db'
import { Repo } from './repo'

const pending = (r: object | undefined) => (r as Record<string, unknown> | undefined)?.[PENDING] === 1

describe('sync markers', () => {
  it('marks every write made by the app, including the seeded built-ins', async () => {
    const repo = new Repo(openDatabase(`test-${newId()}`))
    const exercises = await repo.db.exercises.toArray()
    expect(exercises.every(pending)).toBe(true)

    const w = await repo.startWorkout()
    expect(pending(await repo.db.workouts.get(w.id))).toBe(true)
  })

  it('does not mark writes made by sync, and clearing the marker sticks', async () => {
    const repo = new Repo(openDatabase(`test-${newId()}`))
    const w = await repo.startWorkout()
    await syncTransaction(repo.db, async () => {
      await repo.db.table('workouts').update(w.id, { [PENDING]: undefined })
      await repo.db.workouts.put({ id: 'remote', startedAt: 1, updatedAt: 1 })
    })
    expect(pending(await repo.db.workouts.get(w.id))).toBe(false)
    expect(pending(await repo.db.workouts.get('remote'))).toBe(false)

    // the next change by the app marks it again, also inside the repo's own transactions
    await repo.finishWorkout(w.id)
    expect(pending(await repo.db.workouts.get(w.id))).toBe(true)
  })

  it('a backup export never contains the marker', async () => {
    const repo = new Repo(openDatabase(`test-${newId()}`))
    await repo.startWorkout()
    const data = await repo.exportData()
    expect([...data.exercises, ...data.workouts].some((r) => PENDING in r)).toBe(false)
  })
})

describe('built-in exercises', () => {
  it('adds the ones introduced after the database was created, once', async () => {
    const name = `test-${newId()}`
    const first = openDatabase(name)
    const all = await first.exercises.count()
    await first.exercises.where({ builtinKey: 'ropePushdown' }).delete()
    first.close()

    const second = openDatabase(name)
    expect(await second.exercises.count()).toBe(all)
    expect(await second.exercises.get('builtin-ropePushdown')).toMatchObject({ builtinKey: 'ropePushdown', muscleGroup: 'arms' })
    second.close()

    const third = openDatabase(name)
    expect(await third.exercises.count()).toBe(all)
  })
})
