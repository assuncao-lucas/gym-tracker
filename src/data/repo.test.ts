import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { BUILTIN_EXERCISES } from '../domain/builtinExercises'
import { newId, openDatabase } from './db'
import { Repo } from './repo'

let repo: Repo

beforeEach(async () => {
  repo = new Repo(openDatabase(`test-${newId()}`))
  await repo.db.open()
})

async function exerciseId(builtinKey: string): Promise<string> {
  return (await repo.listExercises()).find((e) => e.builtinKey === builtinKey)!.id
}

describe('Repo', () => {
  it('seeds the built-in exercises once, on creation', async () => {
    expect(await repo.listExercises()).toHaveLength(BUILTIN_EXERCISES.length)
  })

  it('a created exercise can be added to the active workout, starting one if needed', async () => {
    const created = await repo.createExercise({ name: '  Smith Squat ', muscleGroup: 'legs' })
    expect(created.name).toBe('Smith Squat')
    expect(await repo.activeWorkout()).toBeUndefined()

    const we = await repo.addExerciseToActiveWorkout(created.id)
    const workout = await repo.activeWorkout()
    expect(workout?.id).toBe(we.workoutId)
    expect((await repo.workoutExercises(we.workoutId)).map((x) => x.exerciseId)).toEqual([created.id])

    // Adding it again returns the same entry instead of a duplicate.
    expect((await repo.addExerciseToActiveWorkout(created.id)).id).toBe(we.id)
  })

  it('pre-fills new sets from the previous set, then from last time', async () => {
    const bench = await exerciseId('benchPress')

    const w1 = await repo.startWorkout()
    const we1 = await repo.addExerciseToWorkout(w1.id, bench)
    const first = await repo.addSet(we1.id)
    expect(first).toMatchObject({ weightKg: 0, reps: 0 })
    await repo.updateSet(first.id, { weightKg: 80, reps: 8 })
    const second = await repo.addSet(we1.id)
    expect(second).toMatchObject({ weightKg: 80, reps: 8, order: 1 })
    await repo.updateSet(second.id, { reps: 6 })
    expect(await repo.finishWorkout(w1.id)).toBe('finished')

    const w2 = await repo.startWorkout()
    expect(w2.id).not.toBe(w1.id)
    const we2 = await repo.addExerciseToWorkout(w2.id, bench)
    expect((await repo.previousSets(bench, w2.id)).map((s) => [s.weightKg, s.reps])).toEqual([
      [80, 8],
      [80, 6],
    ])
    expect(await repo.addSet(we2.id)).toMatchObject({ weightKg: 80, reps: 8 })
  })

  it('finishing drops 0-rep sets, and discards a workout with no real sets', async () => {
    const squat = await exerciseId('squat')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, squat)
    await repo.addSet(we.id) // left at 0 reps
    expect(await repo.finishWorkout(w.id)).toBe('discarded')
    expect(await repo.activeWorkout()).toBeUndefined()
    expect(await repo.finishedWorkouts()).toHaveLength(0)
  })

  it('removing an exercise from a workout removes its sets', async () => {
    const squat = await exerciseId('squat')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, squat)
    await repo.addSet(we.id)
    await repo.removeWorkoutExercise(we.id)
    expect(await repo.workoutExercises(w.id)).toHaveLength(0)
    expect(await repo.workoutSets(w.id)).toHaveLength(0)
  })

  it('deleted workouts are not used for "last time"', async () => {
    const bench = await exerciseId('benchPress')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, bench)
    const s = await repo.addSet(we.id)
    await repo.updateSet(s.id, { weightKg: 60, reps: 10 })
    await repo.finishWorkout(w.id)
    await repo.deleteWorkout(w.id)
    expect(await repo.previousSets(bench)).toEqual([])
  })
})

describe('Repo.exerciseSessions', () => {
  it('returns finished workouts with this exercise, oldest first, without the active or deleted ones', async () => {
    const bench = await exerciseId('benchPress')
    const log = async (weightKg: number) => {
      await new Promise((r) => setTimeout(r, 3)) // distinct start times, so the order is defined
      const w = await repo.startWorkout()
      const we = await repo.addExerciseToWorkout(w.id, bench)
      const s = await repo.addSet(we.id)
      await repo.updateSet(s.id, { weightKg, reps: 5 })
      return w
    }
    const w1 = await log(80)
    await repo.finishWorkout(w1.id)
    const w2 = await log(85)
    await repo.finishWorkout(w2.id)
    const w3 = await log(90)
    await repo.finishWorkout(w3.id)
    await repo.deleteWorkout(w2.id)
    await log(95) // still in progress

    const sessions = await repo.exerciseSessions(bench)
    expect(sessions.map((s) => s.workoutId)).toEqual([w1.id, w3.id])
    expect(sessions.map((s) => s.sets.map((x) => x.weightKg))).toEqual([[80], [90]])
  })
})

describe('Repo backup', () => {
  it('restores a backup into another device without duplicating built-in exercises', async () => {
    const bench = await exerciseId('benchPress')
    const custom = await repo.createExercise({ name: 'Smith Squat', muscleGroup: 'legs' })
    const w = await repo.startWorkout()
    for (const id of [bench, custom.id]) {
      const we = await repo.addExerciseToWorkout(w.id, id)
      const s = await repo.addSet(we.id)
      await repo.updateSet(s.id, { weightKg: 100, reps: 5 })
    }
    await repo.finishWorkout(w.id)
    const backup = JSON.parse(JSON.stringify(await repo.exportData())) // as if through a file

    // A second device: its own database, its own ids for the built-in exercises.
    const other = new Repo(openDatabase(`test-${newId()}`))
    await other.db.open()
    const otherBench = (await other.listExercises()).find((e) => e.builtinKey === 'benchPress')!.id
    expect(otherBench).not.toBe(bench)

    const counts = await other.importData(backup)
    expect(counts.workouts).toEqual({ added: 1, updated: 0 })
    expect(counts.exercises).toEqual({ added: 1, updated: 0 }) // only the custom one
    expect(await other.listExercises()).toHaveLength(BUILTIN_EXERCISES.length + 1)
    expect((await other.exerciseSessions(otherBench)).map((s) => s.sets.map((x) => x.weightKg))).toEqual([[100]])
    expect(await other.finishedWorkouts()).toHaveLength(1)

    // Importing it again changes nothing.
    const again = await other.importData(backup)
    expect(Object.values(again).every((c) => c.added === 0 && c.updated === 0)).toBe(true)
  })
})
