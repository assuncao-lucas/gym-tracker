import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILTIN_EXERCISES } from '../domain/builtinExercises'
import { markPersonalRecords, personalRecords, recordWorkoutIds, summarizeSessions } from '../domain/progress'
import { isDone } from '../domain/types'
import { linksFromSupersetIds } from '../domain/superset'
import { newId, openDatabase } from './db'
import { Repo } from './repo'
import { markAll } from './statsCache'
import { liveQuery } from 'dexie'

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

  it('never makes two exercises of the same name: a second create, at once or later, gets the first', async () => {
    const [a, b] = await Promise.all([
      repo.createExercise({ name: 'Remada maluca', muscleGroup: 'back' }),
      repo.createExercise({ name: 'Remada maluca', muscleGroup: 'back' }),
    ])
    expect(b.id).toBe(a.id)
    expect((await repo.createExercise({ name: ' remada MALUCA ', muscleGroup: 'back' })).id).toBe(a.id)
    // a built-in, by its name in another language
    const bench = await repo.createExercise({ name: 'Bench press', muscleGroup: 'chest' })
    expect(bench.builtinKey).toBeDefined()
    expect((await repo.listExercises()).filter((e) => e.name === 'Remada maluca')).toHaveLength(1)
  })

  it('a sheet naming the same new exercise twice imports it once, and keeps an existing one out of its own', async () => {
    const mine = await repo.createExercise({ name: 'Já existia', muscleGroup: 'other' })
    const routine = await repo.importRoutine({
      name: 'Ficha',
      items: [
        { newExercise: { name: 'Novo X', muscleGroup: 'other' }, target: {} },
        { newExercise: { name: 'novo x', muscleGroup: 'other' }, target: {} },
        { newExercise: { name: 'Já existia', muscleGroup: 'other' }, target: {} },
      ],
    })
    const named = (await repo.listExercises()).filter((e) => /novo x/i.test(e.name ?? ''))
    expect(named).toHaveLength(1)
    expect(routine.importedExerciseIds).toEqual([named[0].id])
    expect(routine.exerciseIds).toContain(mine.id)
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

  it('ticks off and unticks several sets at once', async () => {
    const bench = await exerciseId('benchPress')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, bench)
    const a = await repo.addSet(we.id)
    const b = await repo.addSet(we.id)
    await repo.setManyDone([a.id, b.id], true)
    expect((await repo.workoutSets(w.id)).map((s) => s.pending)).toEqual([undefined, undefined])
    await repo.setManyDone([b.id], false)
    expect((await repo.workoutSets(w.id)).map((s) => s.pending)).toEqual([undefined, true])
  })

  it('pre-fills new sets from the previous set, then from last time', async () => {
    const bench = await exerciseId('benchPress')

    const w1 = await repo.startWorkout()
    const we1 = await repo.addExerciseToWorkout(w1.id, bench)
    const first = await repo.addSet(we1.id)
    expect(first).toMatchObject({ weightKg: 0, reps: 0 })
    await repo.updateSet(first.id, { weightKg: 80, reps: 8 })
    await repo.setDone(first.id, true)
    const second = await repo.addSet(we1.id)
    expect(second).toMatchObject({ weightKg: 80, reps: 8, order: 1 })
    await repo.updateSet(second.id, { reps: 6 })
    await repo.setDone(second.id, true)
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
    await repo.setDone(s.id, true)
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
      await repo.setDone(s.id, true)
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
      await repo.setDone(s.id, true)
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

describe('Repo.swapWorkoutExercise', () => {
  /** A finished workout with these sets of an exercise ([weight, reps, drop?]). */
  async function history(exercise: string, sets: [number, number, boolean?][]) {
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, exercise)
    for (const [weightKg, reps, drop] of sets) {
      const s = drop ? await repo.addDropAfter((await repo.workoutSets(w.id)).at(-1)!.id, 2.5) : await repo.addSet(we.id)
      await repo.updateSet(s!.id, { weightKg, reps })
      await repo.setDone(s!.id, true)
    }
    await repo.finishWorkout(w.id)
  }

  /** A workout with an exercise and pending sets ([weight, reps]), the first `done` of them ticked. */
  async function planned(workoutId: string, exercise: string, sets: [number, number][], done = 0) {
    const we = await repo.addExerciseToWorkout(workoutId, exercise)
    for (const [i, [weightKg, reps]] of sets.entries()) {
      const s = await repo.addSet(we.id)
      await repo.updateSet(s.id, { weightKg, reps })
      if (i < done) await repo.setDone(s.id, true)
    }
    return we
  }

  const rows = async (workoutId: string) => {
    const [wes, sets] = await Promise.all([repo.workoutExercises(workoutId), repo.workoutSets(workoutId)])
    return wes.map((we) => ({
      exerciseId: we.exerciseId,
      supersetId: we.supersetId,
      sets: sets.filter((s) => s.workoutExerciseId === we.id).map((s) => [s.exerciseId === we.exerciseId, s.weightKg, s.reps, !!s.pending]),
    }))
  }

  it('with no set done, the entry changes exercise: same sets and reps, at its loads of last time', async () => {
    const bench = await exerciseId('benchPress')
    const incline = await exerciseId('inclineBenchPress')
    await history(incline, [[30, 10], [32.5, 8], [20, 10, true]])
    const w = await repo.startWorkout()
    const we = await planned(w.id, bench, [[80, 10], [80, 8], [80, 6]])
    await repo.workoutExercises(w.id).then((list) => repo.db.workoutExercises.update(list[0].id, { target: { sets: 3, restSeconds: 90, weightsPlan: [80] } }))

    const swapped = await repo.swapWorkoutExercise(we.id, incline)
    expect(swapped?.id).toBe(we.id)
    expect(await rows(w.id)).toEqual([
      { exerciseId: incline, supersetId: undefined, sets: [[true, 30, 10, true], [true, 32.5, 8, true], [true, 32.5, 6, true]] },
    ])
    // the prescription stays, without the old exercise's planned loads
    expect((await repo.workoutExercises(w.id))[0].target).toEqual({ sets: 3, restSeconds: 90 })
  })

  it('without history, the loads are left empty; an exercise already in the workout gets a second entry', async () => {
    const bench = await exerciseId('benchPress')
    const fly = await exerciseId('dumbbellFly')
    const w = await repo.startWorkout()
    const we = await planned(w.id, bench, [[80, 10]])
    await planned(w.id, fly, [[14, 12]])
    await repo.swapWorkoutExercise(we.id, fly)
    expect(await rows(w.id)).toEqual([
      { exerciseId: fly, supersetId: undefined, sets: [[true, 0, 10, true]] },
      { exerciseId: fly, supersetId: undefined, sets: [[true, 14, 12, true]] },
    ])
    // done in both places, it counts once in the summary
    const sets = await repo.workoutSets(w.id)
    await repo.updateSet(sets[0].id, { weightKg: 12 })
    await repo.setManyDone(sets.map((s) => s.id), true)
    await repo.finishWorkout(w.id)
    const summary = await repo.workoutSummary(w.id)
    expect(summary?.exercises).toHaveLength(1)
    expect(summary?.sets).toBe(2)
  })

  it('with sets done, those stay; the sets to do move to the new exercise, right after it', async () => {
    const bench = await exerciseId('benchPress')
    const incline = await exerciseId('inclineBenchPress')
    const squat = await exerciseId('squat')
    await history(incline, [[30, 10]])
    const w = await repo.startWorkout()
    const we = await planned(w.id, bench, [[80, 10], [80, 8], [80, 6]], 1)
    await planned(w.id, squat, [[100, 5]])

    const fresh = await repo.swapWorkoutExercise(we.id, incline)
    expect(fresh?.id).not.toBe(we.id)
    expect(await rows(w.id)).toEqual([
      { exerciseId: bench, supersetId: undefined, sets: [[true, 80, 10, false]] },
      { exerciseId: incline, supersetId: undefined, sets: [[true, 30, 8, true], [true, 30, 6, true]] },
      { exerciseId: squat, supersetId: undefined, sets: [[true, 100, 5, true]] },
    ])
  })

  it('as a correction, the entry changes exercise in place with its sets done as they were', async () => {
    const bench = await exerciseId('benchPress')
    const incline = await exerciseId('inclineBenchPress')
    const squat = await exerciseId('squat')
    await history(incline, [[30, 10]])
    const w = await repo.startWorkout()
    const we = await planned(w.id, bench, [[80, 10], [80, 8], [80, 6]], 1)
    await planned(w.id, squat, [[100, 5]])

    const swapped = await repo.swapWorkoutExercise(we.id, incline, 'all')
    expect(swapped?.id).toBe(we.id)
    expect(await rows(w.id)).toEqual([
      { exerciseId: incline, supersetId: undefined, sets: [[true, 80, 10, false], [true, 30, 8, true], [true, 30, 6, true]] },
      { exerciseId: squat, supersetId: undefined, sets: [[true, 100, 5, true]] },
    ])
    // the sets done count for the new exercise only
    expect((await repo.db.sets.where({ workoutId: w.id }).toArray()).every((x) => x.exerciseId !== bench)).toBe(true)
  })

  it('as a correction in a superset, the exercise stays in it, in its place', async () => {
    const bench = await exerciseId('benchPress')
    const fly = await exerciseId('dumbbellFly')
    const incline = await exerciseId('inclineBenchPress')
    const w = await repo.startWorkout()
    const a = await planned(w.id, bench, [[80, 10], [80, 8]], 2)
    await planned(w.id, fly, [[14, 12], [14, 12]], 2)
    await repo.linkWithNext(a.id, true)
    const supersetId = (await repo.workoutExercises(w.id))[0].supersetId

    await repo.swapWorkoutExercise(a.id, incline, 'all')
    const after = await rows(w.id)
    expect(after.map((r) => [r.exerciseId, r.supersetId])).toEqual([
      [incline, supersetId],
      [fly, supersetId],
    ])
    expect(after[0].sets).toEqual([[true, 80, 10, false], [true, 80, 8, false]])
  })

  it('in a superset with sets done, the new exercise goes on its own, after the superset', async () => {
    const bench = await exerciseId('benchPress')
    const fly = await exerciseId('dumbbellFly')
    const incline = await exerciseId('inclineBenchPress')
    const squat = await exerciseId('squat')
    const w = await repo.startWorkout()
    const a = await planned(w.id, bench, [[80, 10], [80, 8]], 1)
    await planned(w.id, fly, [[14, 12], [14, 12]], 1)
    await planned(w.id, squat, [[100, 5]])
    await repo.linkWithNext(a.id, true)
    const supersetId = (await repo.workoutExercises(w.id))[0].supersetId

    await repo.swapWorkoutExercise(a.id, incline)
    const after = await rows(w.id)
    expect(after.map((r) => [r.exerciseId, r.supersetId])).toEqual([
      [bench, supersetId],
      [fly, supersetId],
      [incline, undefined],
      [squat, undefined],
    ])
    expect(after[2].sets).toEqual([[true, 0, 8, true]])
  })
})

describe('Repo planned sets and routines', () => {
  it('only ticked-off sets count: finishing drops the planned ones', async () => {
    const bench = await exerciseId('benchPress')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, bench)
    const done = await repo.addSet(we.id)
    expect(done.pending).toBe(true)
    await repo.updateSet(done.id, { weightKg: 60, reps: 10 })
    await repo.setDone(done.id, true)
    await repo.addSet(we.id) // planned 60 × 10, never done
    expect(await repo.finishWorkout(w.id)).toBe('finished')
    expect((await repo.exerciseSessions(bench))[0].sets).toHaveLength(1)
  })

  it('starts a workout from a routine with last time\'s sets planned', async () => {
    const bench = await exerciseId('benchPress')
    const squat = await exerciseId('squat')
    const w1 = await repo.startWorkout()
    const we1 = await repo.addExerciseToWorkout(w1.id, bench)
    for (const [weightKg, reps] of [[80, 8], [80, 6]]) {
      const s = await repo.addSet(we1.id)
      await repo.updateSet(s.id, { weightKg, reps })
      await repo.setDone(s.id, true)
    }
    await repo.finishWorkout(w1.id)

    const routine = await repo.saveRoutine({ name: ' Treino A ', exerciseIds: [bench, squat, bench] })
    expect(routine).toMatchObject({ name: 'Treino A', exerciseIds: [bench, squat] })
    expect((await repo.listRoutines()).map((r) => r.name)).toEqual(['Treino A'])

    const w2 = await repo.startRoutine(routine.id)
    const wes = await repo.workoutExercises(w2.id)
    expect(wes.map((we) => we.exerciseId)).toEqual([bench, squat])
    const sets = await repo.workoutSets(w2.id)
    const of = (id: string) => sets.filter((s) => s.workoutExerciseId === id).map((s) => [s.weightKg, s.reps, s.pending])
    expect(of(wes[0].id)).toEqual([[80, 8, true], [80, 6, true]])
    expect(of(wes[1].id)).toEqual([[0, 0, true]])

    // Loading it into a workout started empty plans the same sets.
    await repo.deleteWorkout(w2.id)
    const w3 = await repo.startWorkout()
    await repo.loadRoutine(w3.id, routine.id)
    const wes3 = await repo.workoutExercises(w3.id)
    expect(wes3.map((we) => we.exerciseId)).toEqual([bench, squat])
    const sets3 = await repo.workoutSets(w3.id)
    expect(sets3.filter((s) => s.workoutExerciseId === wes3[0].id).map((s) => [s.weightKg, s.reps, s.pending])).toEqual([
      [80, 8, true],
      [80, 6, true],
    ])
    await repo.deleteWorkout(w3.id)

    // Renaming keeps the id; deleting hides it.
    await repo.saveRoutine({ id: routine.id, name: 'A', exerciseIds: [squat] })
    expect((await repo.listRoutines()).map((r) => [r.id, r.name])).toEqual([[routine.id, 'A']])
    await repo.deleteRoutine(routine.id)
    expect(await repo.listRoutines()).toEqual([])
  })

  it('gives a new weight to the planned sets below that were empty or at the old weight', async () => {
    const bench = await exerciseId('benchPress')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, bench)
    const sets = [await repo.addSet(we.id), await repo.addSet(we.id), await repo.addSet(we.id), await repo.addSet(we.id)]
    const weights = async () => (await repo.workoutSets(w.id)).sort((a, b) => a.order - b.order).map((s) => s.weightKg)

    // all empty: the first weight fills every set below
    await repo.updateSet(sets[0].id, { weightKg: 40 })
    expect(await weights()).toEqual([40, 40, 40, 40])
    // a done set and a different (pyramid) weight are left alone
    await repo.setDone(sets[1].id, true)
    await repo.updateSet(sets[3].id, { weightKg: 50 })
    await repo.updateSet(sets[0].id, { weightKg: 45 })
    expect(await weights()).toEqual([45, 40, 45, 50])
    // reps alone change nothing else
    await repo.updateSet(sets[2].id, { reps: 8 })
    expect(await weights()).toEqual([45, 40, 45, 50])
  })

  it('corrects a finished workout: sets changed, deleted and added as done', async () => {
    const bench = await exerciseId('benchPress')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, bench)
    const [a, b] = [await repo.addSet(we.id), await repo.addSet(we.id)]
    for (const s of [a, b]) {
      await repo.updateSet(s.id, { weightKg: 60, reps: 8 })
      await repo.setDone(s.id, true)
    }
    await repo.finishWorkout(w.id)

    await repo.correctSets({
      update: [{ id: a.id, weightKg: 62.5, reps: 8 }],
      remove: [b.id],
      add: [{ workoutExerciseId: we.id, weightKg: 62.5, reps: 6 }],
    })
    const sets = await repo.workoutSets(w.id)
    expect(sets.map((s) => [s.weightKg, s.reps, isDone(s)])).toEqual([
      [62.5, 8, true],
      [62.5, 6, true],
    ])
  })

  it('imports a routine with prescriptions, creating new exercises, and plans the prescribed sets', async () => {
    const bench = await exerciseId('benchPress')
    const curl = await exerciseId('ezBarCurl')
    const w1 = await repo.startWorkout()
    const we1 = await repo.addExerciseToWorkout(w1.id, bench)
    const s1 = await repo.addSet(we1.id)
    await repo.updateSet(s1.id, { weightKg: 60, reps: 9 })
    await repo.setDone(s1.id, true)
    await repo.finishWorkout(w1.id)

    const routine = await repo.importRoutine({
      name: 'Treino E',
      items: [
        { exerciseId: bench, target: { sets: 3, reps: '12', restSeconds: 60 } },
        { exerciseId: curl, target: { sets: 2, reps: '10+drop', restSeconds: 90, notes: '1x10\n1x8' } },
        { newExercise: { name: 'Voador articulado', muscleGroup: 'chest' }, target: { sets: 1, reps: 'FST7' } },
        { exerciseId: bench, target: { sets: 9 } },
      ],
    })
    const created = (await repo.listExercises()).find((e) => e.name === 'Voador articulado')!
    expect(created.muscleGroup).toBe('chest')
    expect(routine.exerciseIds).toEqual([bench, curl, created.id])
    expect(routine.targets![bench]).toEqual({ sets: 3, reps: '12', restSeconds: 60 })

    const w2 = await repo.startRoutine(routine.id)
    const wes = await repo.workoutExercises(w2.id)
    expect(wes[1].target).toEqual(routine.targets![curl])
    const sets = await repo.workoutSets(w2.id)
    const of = (id: string) => sets.filter((s) => s.workoutExerciseId === id).map((s) => [s.weightKg, s.reps])
    expect(of(wes[0].id)).toEqual([[60, 9], [60, 9], [60, 9]]) // last time's numbers, prescribed count
    expect(of(wes[1].id)).toEqual([[0, 10], [0, 10], [0, 10]]) // never done: the prescribed reps, and "+drop"
    expect(sets.filter((s) => s.workoutExerciseId === wes[1].id).map((s) => !!s.drop)).toEqual([false, false, true])
    expect(of(wes[2].id)).toEqual([[0, 0]])

    // editing the routine keeps the prescriptions of the exercises it still has
    const edited = await repo.saveRoutine({ id: routine.id, name: 'E', exerciseIds: [curl, bench] })
    expect(edited.targets).toEqual({ [curl]: routine.targets![curl], [bench]: routine.targets![bench] })
  })

  it('deleting an imported routine can take the exercises it created, never built-ins or ones still needed', async () => {
    const bench = await exerciseId('benchPress')
    const routine = await repo.importRoutine({
      name: 'Plano',
      items: [
        { exerciseId: bench, target: { sets: 3 } },
        { newExercise: { name: 'Voador articulado', muscleGroup: 'chest' }, target: {} },
        { newExercise: { name: 'Remada máquina', muscleGroup: 'back' }, target: {} },
        { newExercise: { name: 'Puxada triângulo', muscleGroup: 'back' }, target: {} },
      ],
    })
    const byName = async (name: string) => (await repo.db.exercises.toArray()).find((e) => e.name === name)!
    const [fly, row, pull] = await Promise.all(['Voador articulado', 'Remada máquina', 'Puxada triângulo'].map(byName))
    expect(routine.importedExerciseIds).toEqual([fly.id, row.id, pull.id])
    expect((await repo.importedExercises(routine)).map((e) => e.id).sort()).toEqual([fly.id, row.id, pull.id].sort())

    // the rowing machine has history; the pulldown is also in another routine
    const w = await repo.startWorkout()
    const s = await repo.addSet((await repo.addExerciseToWorkout(w.id, row.id)).id)
    await repo.updateSet(s.id, { weightKg: 40, reps: 10 })
    await repo.setDone(s.id, true)
    await repo.setDone(s.id, true)
    await repo.finishWorkout(w.id)
    await repo.saveRoutine({ name: 'Outra', exerciseIds: [pull.id] })

    expect(await repo.deleteRoutine(routine.id, { withImportedExercises: true })).toEqual({ deleted: 1, archived: 1 })
    expect((await repo.db.exercises.get(fly.id))!.deletedAt).toBeDefined()
    expect(await repo.db.exercises.get(row.id)).toMatchObject({ archived: true })
    expect((await repo.db.exercises.get(row.id))!.deletedAt).toBeUndefined()
    expect(await repo.db.exercises.get(pull.id)).not.toHaveProperty('deletedAt')
    expect((await repo.db.exercises.get(bench))!.deletedAt).toBeUndefined()
    expect((await repo.listRoutines()).map((r) => r.name)).toEqual(['Outra'])
  })

  it('deleting a routine keeps its exercises unless asked', async () => {
    const routine = await repo.importRoutine({ name: 'P', items: [{ newExercise: { name: 'X', muscleGroup: 'other' }, target: {} }] })
    expect(await repo.deleteRoutine(routine.id)).toEqual({ deleted: 0, archived: 0 })
    expect((await repo.listExercises()).some((e) => e.name === 'X')).toBe(true)
  })
})

describe('Repo supersets and drop sets', () => {
  it('links and unlinks neighbouring exercises of a workout', async () => {
    const [a, b, c] = await Promise.all(['benchPress', 'barbellRow', 'squat'].map(exerciseId))
    const w = await repo.startWorkout()
    const [wa, wb, wc] = [await repo.addExerciseToWorkout(w.id, a), await repo.addExerciseToWorkout(w.id, b), await repo.addExerciseToWorkout(w.id, c)]
    await repo.linkWithNext(wa.id, true)
    await repo.linkWithNext(wb.id, true)
    let wes = await repo.workoutExercises(w.id)
    expect(new Set(wes.map((x) => x.supersetId)).size).toBe(1)
    expect(wes[0].supersetId).toBeDefined()
    await repo.linkWithNext(wa.id, false)
    wes = await repo.workoutExercises(w.id)
    expect(wes.find((x) => x.id === wa.id)!.supersetId).toBeUndefined()
    expect(wes.find((x) => x.id === wb.id)!.supersetId).toBe(wes.find((x) => x.id === wc.id)!.supersetId)
    expect(wes.find((x) => x.id === wb.id)!.supersetId).toBeDefined()
  })

  it('takes an exercise out of its superset, the others staying together', async () => {
    const [a, b, c, d] = await Promise.all(['benchPress', 'barbellRow', 'squat', 'dumbbellFly'].map(exerciseId))
    const w = await repo.startWorkout()
    const [wa, wb, wc, wd] = [
      await repo.addExerciseToWorkout(w.id, a),
      await repo.addExerciseToWorkout(w.id, b),
      await repo.addExerciseToWorkout(w.id, c),
      await repo.addExerciseToWorkout(w.id, d),
    ]
    await repo.linkWithNext(wa.id, true)
    await repo.linkWithNext(wb.id, true)
    const shape = async () => {
      const wes = await repo.workoutExercises(w.id)
      return [wes.map((x) => x.id), linksFromSupersetIds(wes)]
    }
    // from the middle: it goes right after the others
    await repo.leaveSuperset(wb.id)
    expect(await shape()).toEqual([
      [wa.id, wc.id, wb.id, wd.id],
      [true, false, false],
    ])
    // the first of two: it stays put, and the superset is gone
    await repo.leaveSuperset(wa.id)
    expect(await shape()).toEqual([
      [wa.id, wc.id, wb.id, wd.id],
      [false, false, false],
    ])
    expect((await repo.workoutExercises(w.id)).every((x) => x.supersetId === undefined)).toBe(true)
    // on its own already: nothing changes
    await repo.leaveSuperset(wd.id)
    expect((await shape())[0]).toEqual([wa.id, wc.id, wb.id, wd.id])
  })

  it('reorders the exercises of a workout, keeping supersets', async () => {
    const [a, b, c] = await Promise.all(['benchPress', 'barbellRow', 'squat'].map(exerciseId))
    const w = await repo.startWorkout()
    const [wa, wb, wc] = [await repo.addExerciseToWorkout(w.id, a), await repo.addExerciseToWorkout(w.id, b), await repo.addExerciseToWorkout(w.id, c)]
    await repo.linkWithNext(wb.id, true)
    await repo.reorderWorkoutExercises(w.id, [wb.id, wc.id, wa.id])
    const wes = await repo.workoutExercises(w.id)
    expect(wes.map((x) => x.id)).toEqual([wb.id, wc.id, wa.id])
    expect(wes[0].supersetId).toBeDefined()
    expect(wes[0].supersetId).toBe(wes[1].supersetId)
  })

  it('a new order in the workout leaves its routine alone and asks no plan change', async () => {
    const [a, b] = await Promise.all(['benchPress', 'squat'].map(exerciseId))
    const plan = { sets: 1, repsPlan: [10], weightsPlan: [40] }
    const routine = await repo.saveRoutine({ name: 'O', exerciseIds: [a, b], targets: { [a]: plan, [b]: plan } })
    const w = await repo.startRoutine(routine.id)
    const wes = await repo.workoutExercises(w.id)
    await repo.reorderWorkoutExercises(w.id, [wes[1].id, wes[0].id])
    for (const s of await repo.workoutSets(w.id)) await repo.setDone(s.id, true)
    expect(await repo.planChanges(w.id)).toEqual([])
    expect((await repo.listRoutines()).find((r) => r.id === routine.id)!.exerciseIds).toEqual([a, b])
  })

  it('turns a workout into a routine draft: every exercise in order, with their supersets and those not done', async () => {
    const bench = await exerciseId('benchPress')
    const row = await exerciseId('barbellRow')
    const squat = await exerciseId('squat')
    const routine = await repo.saveRoutine({ name: 'A', exerciseIds: [bench, row], supersets: [[bench, row]] })
    const w = await repo.startRoutine(routine.id)
    const done = async (workoutExerciseId: string) => {
      const set = (await repo.workoutSets(w.id)).find((s) => s.workoutExerciseId === workoutExerciseId) ?? (await repo.addSet(workoutExerciseId))
      await repo.updateSet(set.id, { weightKg: 50, reps: 8 })
      await repo.setDone(set.id, true)
    }
    const [benchWe, rowWe] = await repo.workoutExercises(w.id)
    await done(benchWe.id)
    await done(rowWe.id)
    // only a saved routine's exercises: saving it again would copy the routine
    expect(await repo.routineDraftFromWorkout(w.id)).toMatchObject({ exerciseIds: [bench, row], supersets: [[bench, row]], notDone: [], fromRoutines: true })

    const squatWe = await repo.addExerciseToWorkout(w.id, squat)
    await done(squatWe.id)
    expect(await repo.routineDraftFromWorkout(w.id)).toMatchObject({ exerciseIds: [bench, row, squat], supersets: [[bench, row]], notDone: [], fromRoutines: false })

    await repo.finishWorkout(w.id)
    // an exercise without a set done is kept, and pointed out
    const free = await repo.startWorkout()
    const a = await repo.addExerciseToWorkout(free.id, bench)
    await repo.addExerciseToWorkout(free.id, row)
    const s = await repo.addSet(a.id)
    await repo.updateSet(s.id, { weightKg: 40, reps: 10 })
    await repo.setDone(s.id, true)
    expect(await repo.routineDraftFromWorkout(free.id)).toEqual({
      exerciseIds: [bench, row],
      supersets: [],
      targets: { [bench]: { sets: 1, repsPlan: [10], weightsPlan: [40], drops: 0 } },
      notDone: [row],
      fromRoutines: false,
    })
  })

  it('adds drop sets lighter, keeps them out of weight carry-over, and plans them again next time', async () => {
    const bench = await exerciseId('benchPress')
    const row = await exerciseId('barbellRow')
    const routine = await repo.saveRoutine({ name: 'A', exerciseIds: [bench, row], supersets: [[bench, row]] })
    expect(routine.supersets).toEqual([[bench, row]])

    const w1 = await repo.startRoutine(routine.id)
    const wes = await repo.workoutExercises(w1.id)
    expect(wes[0].supersetId).toBeDefined()
    expect(wes[0].supersetId).toBe(wes[1].supersetId)
    const benchWe = wes[0]
    const first = (await repo.workoutSets(w1.id)).find((s) => s.workoutExerciseId === benchWe.id)!
    await repo.updateSet(first.id, { weightKg: 60, reps: 8 })
    const drop = (await repo.addDropAfter(first.id, 2.5))!
    expect(drop).toMatchObject({ drop: true, pending: true, weightKg: 47.5, reps: 8 })
    // a heavier first set does not move the drop's weight; a new normal set copies the set, not the drop
    await repo.updateSet(first.id, { weightKg: 62.5 })
    expect((await repo.db.sets.get(drop.id))!.weightKg).toBe(47.5)
    const next = await repo.addSet(benchWe.id)
    expect(next.weightKg).toBe(62.5)
    expect(next.drop).toBeUndefined()
    for (const s of await repo.workoutSets(w1.id)) await repo.updateSet(s.id, { reps: 8 })
    for (const s of await repo.workoutSets(w1.id)) await repo.setDone(s.id, true)
    await repo.finishWorkout(w1.id)

    const w2 = await repo.startRoutine(routine.id)
    const benchWe2 = (await repo.workoutExercises(w2.id))[0]
    const planned = (await repo.workoutSets(w2.id)).filter((s) => s.workoutExerciseId === benchWe2.id)
    expect(planned.map((s) => [s.weightKg, !!s.drop])).toEqual([
      [62.5, false],
      [47.5, true],
      [62.5, false],
    ])
  })
})

describe('Repo prescribed drop sets', () => {
  it('plans the routine\'s drops after the last set, lighter each time, then at last time\'s weights', async () => {
    const bench = await exerciseId('benchPress')
    const routine = await repo.saveRoutine({ name: 'D', exerciseIds: [bench], targets: { [bench]: { sets: 2, reps: '10', drops: 2 } } })
    const w1 = await repo.startRoutine(routine.id)
    let sets = await repo.workoutSets(w1.id)
    expect(sets.map((s) => [s.reps, !!s.drop])).toEqual([[10, false], [10, false], [10, true], [10, true]])
    // fill the weights and do them all
    const weights = [60, 60, 45, 35]
    for (const [i, s] of sets.entries()) await repo.updateSet(s.id, { weightKg: weights[i] })
    for (const s of sets) await repo.setDone(s.id, true)
    await repo.finishWorkout(w1.id)

    const w2 = await repo.startRoutine(routine.id)
    sets = await repo.workoutSets(w2.id)
    expect(sets.map((s) => [s.weightKg, !!s.drop])).toEqual([[60, false], [60, false], [45, true], [35, true]])

    // with no history yet, the drops are worked out from the set's weight
    await repo.saveRoutine({ id: routine.id, name: 'D', exerciseIds: [bench], targets: { [bench]: { sets: 1, drops: 0 } } })
    await repo.deleteWorkout(w2.id)
    const w3 = await repo.startRoutine(routine.id)
    expect((await repo.workoutSets(w3.id)).filter((s) => s.drop)).toHaveLength(0)
  })
})

describe('Repo drop sets per set', () => {
  it('adds a drop right after a set and its drops, moving the later sets down', async () => {
    const bench = await exerciseId('benchPress')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, bench)
    const s1 = await repo.addSet(we.id)
    await repo.updateSet(s1.id, { weightKg: 60, reps: 8 })
    const s2 = await repo.addSet(we.id)
    await repo.addDropAfter(s1.id, 2.5)
    await repo.addDropAfter(s1.id, 2.5) // a second drop goes after the first
    await repo.addDropAfter(s2.id, 2.5)
    const sets = await repo.workoutSets(w.id)
    expect(sets.map((s) => [s.id === s1.id ? 's1' : s.id === s2.id ? 's2' : 'drop', s.weightKg])).toEqual([
      ['s1', 60],
      ['drop', 47.5],
      ['drop', 37.5],
      ['s2', 60],
      ['drop', 47.5],
    ])
    expect(new Set(sets.map((s) => s.order)).size).toBe(5)
  })

  it("plans a routine's drops after every set when asked", async () => {
    const bench = await exerciseId('benchPress')
    const routine = await repo.saveRoutine({ name: 'E', exerciseIds: [bench], targets: { [bench]: { sets: 2, reps: '10', drops: 1, dropsOn: 'each' } } })
    const w = await repo.startRoutine(routine.id)
    expect((await repo.workoutSets(w.id)).map((s) => !!s.drop)).toEqual([false, true, false, true])
  })
})

describe('Repo planned reps and loads', () => {
  it("fills the workout with the routine's planned numbers, over last time's, still editable", async () => {
    const bench = await exerciseId('benchPress')
    // last time: 50 kg × 10
    const w0 = await repo.startWorkout()
    const s0 = await repo.addSet((await repo.addExerciseToWorkout(w0.id, bench)).id)
    await repo.updateSet(s0.id, { weightKg: 50, reps: 10 })
    await repo.setDone(s0.id, true)
    await repo.finishWorkout(w0.id)

    const routine = await repo.saveRoutine({
      name: 'P',
      exerciseIds: [bench],
      targets: { [bench]: { sets: 3, repsPlan: [12, 10, 8], weightsPlan: [60] } },
    })
    const w1 = await repo.startRoutine(routine.id)
    let sets = await repo.workoutSets(w1.id)
    expect(sets.map((s) => [s.weightKg, s.reps])).toEqual([[60, 12], [60, 10], [60, 8]])
    await repo.updateSet(sets[2].id, { reps: 6 }) // could not follow the plan
    sets = await repo.workoutSets(w1.id)
    expect(sets[2].reps).toBe(6)
    await repo.deleteWorkout(w1.id)

    // a per-set load with a gap keeps last time's number there
    await repo.saveRoutine({ id: routine.id, name: 'P', exerciseIds: [bench], targets: { [bench]: { sets: 2, weightsPlan: [0, 55] } } })
    const w2 = await repo.startRoutine(routine.id)
    expect((await repo.workoutSets(w2.id)).map((s) => [s.weightKg, s.reps])).toEqual([[50, 10], [55, 10]])
    await repo.deleteWorkout(w2.id)

    // planned reps other than last time's, with no planned load: last time's load at the same effort (Epley, rounded down)
    await repo.saveRoutine({ id: routine.id, name: 'P', exerciseIds: [bench], targets: { [bench]: { sets: 2, repsPlan: [6, 10] } } })
    const w3 = await repo.startRoutine(routine.id)
    expect((await repo.workoutSets(w3.id)).map((s) => [s.weightKg, s.reps])).toEqual([[55, 6], [50, 10]])
  })
})

describe('Repo.mergeExercises', () => {
  async function logWorkout(exerciseIds: string[], weightKg: number): Promise<string> {
    const workout = await repo.startWorkout()
    for (const id of exerciseIds) {
      const we = await repo.addExerciseToWorkout(workout.id, id)
      const set = await repo.addSet(we.id)
      await repo.updateSet(set.id, { weightKg, reps: 8 })
      await repo.setDone(set.id, true)
    }
    await repo.finishWorkout(workout.id)
    return workout.id
  }

  it('moves the history, joins a workout that has both, and deletes the merged one', async () => {
    const bench = await exerciseId('benchPress')
    const dup = await repo.createExercise({ name: 'Supino reto barra', muscleGroup: 'chest' })
    await logWorkout([bench], 60)
    await logWorkout([dup.id], 65)
    const both = await logWorkout([bench, dup.id], 70)
    expect(await repo.exerciseUsage(dup.id)).toEqual({ workouts: 2, routines: 0 })

    await repo.mergeExercises(dup.id, bench)

    expect((await repo.listExercises()).some((e) => e.id === dup.id)).toBe(false)
    const sessions = await repo.exerciseSessions(bench)
    // the three workouts start in the same instant, so compare them in any order
    expect(sessions.map((s) => s.sets.map((x) => x.weightKg).join('+')).sort()).toEqual(['60', '65', '70+70'])
    const entries = await repo.workoutExercises(both)
    expect(entries.map((we) => we.exerciseId)).toEqual([bench])
    const sets = await repo.workoutSets(both)
    expect(sets.every((s) => s.workoutExerciseId === entries[0].id && s.exerciseId === bench)).toBe(true)
    expect(sets.map((s) => s.order)).toEqual([0, 1])
    expect(await repo.exerciseUsage(bench)).toEqual({ workouts: 3, routines: 0 })
  })

  it('updates routines: renames the id, keeps the first of the two and its prescription', async () => {
    const bench = await exerciseId('benchPress')
    const row = await exerciseId('barbellRow')
    const dup = await repo.createExercise({ name: 'Supino reto barra', muscleGroup: 'chest' })
    const onlyDup = await repo.saveRoutine({ name: 'A', exerciseIds: [dup.id, row], targets: { [dup.id]: { sets: 4 } }, supersets: [[dup.id, row]] })
    const withBoth = await repo.saveRoutine({
      name: 'B',
      exerciseIds: [row, dup.id, bench],
      targets: { [dup.id]: { sets: 3 }, [bench]: { sets: 5 } },
      importedExerciseIds: [dup.id],
    })

    await repo.mergeExercises(dup.id, bench)

    const routines = new Map((await repo.listRoutines()).map((r) => [r.id, r]))
    const a = routines.get(onlyDup.id)!
    expect(a.exerciseIds).toEqual([bench, row])
    expect(a.targets).toEqual({ [bench]: { sets: 4 } })
    expect(a.supersets).toEqual([[bench, row]])
    const b = routines.get(withBoth.id)!
    expect(b.exerciseIds).toEqual([row, bench])
    expect(b.targets).toEqual({ [bench]: { sets: 3 } })
    expect(b.importedExerciseIds).toBeUndefined()
  })

  it('merges two built-ins, archiving the one that goes; never across muscle groups', async () => {
    const preacher = await exerciseId('preacherCurl')
    const machine = await exerciseId('machinePreacherCurl')
    const workout = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(workout.id, machine)
    const set = await repo.addSet(we.id)
    await repo.updateSet(set.id, { weightKg: 20, reps: 10 })
    await repo.setDone(set.id, true)
    await repo.finishWorkout(workout.id)
    await expect(repo.mergeExercises(machine, await exerciseId('benchPress'))).rejects.toThrow()
    await repo.mergeExercises(machine, preacher)
    const all = await repo.listExercises()
    expect(all.find((e) => e.id === machine)?.archived).toBe(true) // still there, to restore
    expect((await repo.exerciseSessions(preacher)).flatMap((s) => s.sets.map((x) => x.weightKg))).toEqual([20])
    expect(await repo.exerciseSessions(machine)).toEqual([])
  })

  it('never merges a built-in away, and un-archives the kept exercise', async () => {
    const bench = await exerciseId('benchPress')
    const dup = await repo.createExercise({ name: 'Supino reto barra', muscleGroup: 'chest' })
    await expect(repo.mergeExercises(bench, dup.id)).rejects.toThrow()
    await repo.updateExercise(dup.id, { archived: true })
    const other = await repo.createExercise({ name: 'Supino barra reto', muscleGroup: 'chest' })
    await repo.mergeExercises(other.id, dup.id)
    expect((await repo.listExercises()).find((e) => e.id === dup.id)?.archived).toBeFalsy()
  })
})

describe('Records after deleting or correcting history', () => {
  async function logWorkout(exerciseId: string, weightKg: number, reps: number) {
    const workout = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(workout.id, exerciseId)
    const set = await repo.addSet(we.id)
    await repo.updateSet(set.id, { weightKg, reps })
    await repo.setDone(set.id, true)
    await repo.finishWorkout(workout.id)
    return { workoutId: workout.id, setId: set.id }
  }
  const recordsOf = async (exerciseId: string) => personalRecords(summarizeSessions(await repo.exerciseSessions(exerciseId)))

  it('a record logged by mistake is gone once its workout is deleted', async () => {
    const bench = await exerciseId('benchPress')
    await logWorkout(bench, 60, 8)
    const mistake = await logWorkout(bench, 600, 8) // a typo: 600 instead of 60
    expect((await recordsOf(bench)).heaviest?.weightKg).toBe(600)

    await repo.deleteWorkout(mistake.workoutId)

    const records = await recordsOf(bench)
    expect(records.heaviest?.weightKg).toBe(60)
    // a later 70 kg set is a record again (it was not, against the 600)
    expect(markPersonalRecords([{ weightKg: 70, reps: 8 }], records)).toEqual([['e1rm']])
    // nor does it linger in the start screen's log sheet or the workout summaries
    expect((await repo.recentProgressions()).flatMap((p) => p.values.map((v) => v.weightKg))).not.toContain(600)
  })

  it('a load record finished today is on the log sheet at once, even after another workout the same day', async () => {
    const bench = await exerciseId('benchPress')
    const squat = await exerciseId('squat')
    // one workout an hour, all on the same day (a real clock never starts two in the same ms)
    vi.useFakeTimers({ toFake: ['Date'] })
    let hour = 6
    const at = () => vi.setSystemTime(new Date(2026, 11, 14, hour++))
    at()
    await logWorkout(bench, 60, 8)
    at()
    await logWorkout(squat, 100, 5)
    at()
    await logWorkout(squat, 110, 5) // squat record
    at()
    const record = await logWorkout(bench, 65, 8) // bench record, the same day, last
    vi.useRealTimers()
    const sheet = await repo.recentProgressions()
    expect(sheet[0]).toMatchObject({ exerciseId: bench, values: [{ weightKg: 60 }, { weightKg: 65 }] })
    expect(sheet[1]).toMatchObject({ exerciseId: squat, values: [{ weightKg: 100 }, { weightKg: 110 }] })
    // the workout summary calls the same set a record
    expect((await repo.workoutSummary(record.workoutId))?.exercises[0].change).toBe('record')
    // and once that workout is deleted, the sheet goes back
    await repo.deleteWorkout(record.workoutId)
    expect((await repo.recentProgressions()).map((p) => p.exerciseId)).toEqual([squat])
  })

  it('a record set removed or corrected when editing history is gone too', async () => {
    const bench = await exerciseId('benchPress')
    await logWorkout(bench, 60, 8)
    const removed = await logWorkout(bench, 600, 8)
    await repo.correctSets({ update: [], remove: [removed.setId], add: [] })
    expect((await recordsOf(bench)).heaviest?.weightKg).toBe(60)

    const corrected = await logWorkout(bench, 650, 8)
    await repo.correctSets({ update: [{ id: corrected.setId, weightKg: 65, reps: 8 }], remove: [], add: [] })
    expect((await recordsOf(bench)).heaviest?.weightKg).toBe(65)
  })

  it('the start screen keeps its numbers up to date between visits, as if computed from scratch', async () => {
    const bench = await exerciseId('benchPress')
    const squat = await exerciseId('squat')
    // what the start screen shows: computed from the kept digests, then from scratch
    const shown = async () => [await repo.recentProgressions(), await repo.weekProgress(Date.now(), 1), await repo.recordWorkouts()]
    const fromScratch = async () => {
      markAll(repo.db.name)
      return shown()
    }
    const check = async () => {
      const kept = await shown()
      expect(kept).toEqual(await fromScratch())
    }
    await logWorkout(bench, 60, 8)
    await logWorkout(squat, 100, 5)
    await check() // the first visit computes them all
    await logWorkout(bench, 65, 8) // a record
    await check()
    const typo = await logWorkout(squat, 1100, 5)
    await check()
    await repo.correctSets({ update: [{ id: typo.setId, weightKg: 110, reps: 5 }], remove: [], add: [] })
    await check()
    await repo.deleteWorkout(typo.workoutId)
    await check()
    // a pull from another phone writes straight to the tables
    const pulled = await logWorkout(bench, 70, 8)
    await repo.db.sets.update(pulled.setId, { weightKg: 72.5 })
    await check()
    await repo.db.workouts.update(pulled.workoutId, { startedAt: Date.now() - 30 * 86400000 })
    await check()
    // an exercise merged into another takes its history along
    const dup = await repo.createExercise({ name: 'Supino copiado', muscleGroup: 'chest' })
    await logWorkout(dup.id, 80, 8)
    await check()
    await repo.mergeExercises(dup.id, bench)
    await check()
    expect((await repo.recentProgressions()).map((x) => x.exerciseId)).not.toContain(dup.id)
    // History's record tags: the same workouts as computing them from the sessions
    const tags = await repo.recordWorkouts()
    for (const id of [bench, squat]) expect(tags.get(id)).toEqual(recordWorkoutIds(summarizeSessions(await repo.exerciseSessions(id))))
  })

  it('the start screen numbers can be read in a live query, which reruns when a set changes', async () => {
    const bench = await exerciseId('benchPress')
    const first = await logWorkout(bench, 60, 8)
    // a day apart: started in the same millisecond, the two could come in either order
    await repo.db.workouts.update(first.workoutId, { startedAt: Date.now() - 86400000 })
    const raised = await logWorkout(bench, 65, 8)
    const values: number[][] = []
    const sub = liveQuery(() => repo.recentProgressions()).subscribe({
      next: (p) => values.push(p.flatMap((x) => x.values.map((v) => v.weightKg))),
      error: (e) => values.push([String(e)] as unknown as number[]),
    })
    await vi.waitFor(() => expect(values).toEqual([[60, 65]]))
    await repo.correctSets({ update: [{ id: raised.setId, weightKg: 67.5, reps: 8 }], remove: [], add: [] })
    await vi.waitFor(() => expect(values.at(-1)).toEqual([60, 67.5]))
    sub.unsubscribe()
  })

  it('keeps deleted workouts in the trash and restores them as they were', async () => {
    const bench = await exerciseId('benchPress')
    const w = await repo.startWorkout()
    const we = await repo.addExerciseToWorkout(w.id, bench)
    const first = await repo.addSet(we.id)
    await repo.updateSet(first.id, { weightKg: 60, reps: 8 })
    await repo.setDone(first.id, true)
    await repo.addSet(we.id) // not done: dropped when the workout is finished
    await repo.finishWorkout(w.id)
    const before = await repo.workoutContents([w.id])
    expect(before.sets).toHaveLength(1)

    const since = Date.now() - 1000
    expect(await repo.deletedWorkouts(since)).toEqual([])
    await new Promise((r) => setTimeout(r, 5))
    await repo.deleteWorkout(w.id)
    expect(await repo.finishedWorkouts()).toEqual([])
    const trash = await repo.deletedWorkouts(since)
    expect(trash.map((d) => [d.workout.id, d.exerciseIds, d.sets])).toEqual([[w.id, [bench], 1]])
    // older than the trash keeps
    expect(await repo.deletedWorkouts(Date.now() + 1000)).toEqual([])

    await repo.restoreWorkout(w.id)
    expect((await repo.finishedWorkouts()).map((x) => x.id)).toEqual([w.id])
    const after = await repo.workoutContents([w.id])
    expect(after.sets.map((s) => [s.id, s.weightKg, s.reps])).toEqual(before.sets.map((s) => [s.id, s.weightKg, s.reps]))
    expect(after.workoutExercises.map((we) => we.id)).toEqual(before.workoutExercises.map((we) => we.id))
    expect(await repo.deletedWorkouts(since)).toEqual([])
    // restored as a change to sync
    expect((await repo.db.workouts.get(w.id)) as unknown as Record<string, unknown>).toHaveProperty('syncPending', 1)
  })

  it('deletes workouts in the trash for good: their loads and reps are erased, and they leave it', async () => {
    const bench = await exerciseId('benchPress')
    const since = Date.now() - 1000
    const log = async () => {
      const w = await repo.startWorkout()
      const s = await repo.addSet((await repo.addExerciseToWorkout(w.id, bench)).id)
      await repo.updateSet(s.id, { weightKg: 50, reps: 10 })
      await repo.setDone(s.id, true)
      await repo.finishWorkout(w.id)
      return w
    }
    const [a, b, kept] = [await log(), await log(), await log()]
    await repo.purgeWorkouts([kept.id]) // not in the trash: untouched
    await repo.deleteWorkout(a.id)
    await repo.deleteWorkout(b.id)
    expect((await repo.deletedWorkouts(since)).length).toBe(2)

    await repo.purgeWorkouts([a.id])
    expect((await repo.deletedWorkouts(since)).map((d) => d.workout.id)).toEqual([b.id])
    expect((await repo.db.sets.where({ workoutId: a.id }).toArray()).map((s) => [s.weightKg, s.reps])).toEqual([[0, 0]])
    await repo.restoreWorkout(a.id) // nothing left to bring back
    expect((await repo.finishedWorkouts()).map((w) => w.id)).toEqual([kept.id])
    expect((await repo.workoutContents([kept.id])).sets.map((s) => s.reps)).toEqual([10])

    await repo.purgeWorkouts([b.id])
    expect(await repo.deletedWorkouts(since)).toEqual([])
  })

  it('leaves workouts discarded with nothing done, or never finished, out of the trash', async () => {
    const bench = await exerciseId('benchPress')
    const since = Date.now() - 1000
    const empty = await repo.startWorkout()
    await repo.addSet((await repo.addExerciseToWorkout(empty.id, bench)).id)
    expect(await repo.finishWorkout(empty.id)).toBe('discarded')
    expect(await repo.deletedWorkouts(since)).toEqual([])
  })
})

describe('weekSummary', () => {
  it('adds up a week against the one before, only up to the same day while it runs', async () => {
    const bench = (await repo.listExercises()).find((e) => e.builtinKey === 'benchPress')!.id
    const log = async (at: Date, kg: number) => {
      const w = await repo.startWorkout()
      const we = await repo.addExerciseToWorkout(w.id, bench)
      const s = await repo.addSet(we.id)
      await repo.updateSet(s.id, { weightKg: kg, reps: 8 })
      await repo.setDone(s.id, true)
      await repo.finishWorkout(w.id)
      await repo.db.workouts.update(w.id, { startedAt: at.getTime() })
    }
    // weeks from Monday 7 and 14 December 2026
    await log(new Date(2026, 11, 8, 10), 60)
    await log(new Date(2026, 11, 9, 20), 60)
    await log(new Date(2026, 11, 11, 10), 60)
    await log(new Date(2026, 11, 15, 10), 65)
    const from = new Date(2026, 11, 14).getTime()
    const running = await repo.weekSummary(from, new Date(2026, 11, 16, 9).getTime())
    expect(running).toMatchObject({ totals: { workouts: 1, sets: 1, volumeKg: 520 }, previous: { workouts: 2, sets: 2, volumeKg: 960 }, earlier: true })
    expect(running.records).toMatchObject([{ exerciseId: bench, kind: 'e1rm', now: { weightKg: 65 } }])
    expect(running.workouts).toHaveLength(1)
    expect((await repo.weekSummary(from, new Date(2026, 11, 22).getTime())).previous?.workouts).toBe(3)
    const first = await repo.weekSummary(new Date(2026, 11, 7).getTime(), new Date(2026, 11, 22).getTime())
    expect(first).toMatchObject({ previous: undefined, earlier: false, records: [] })
  })
})

describe('past workouts', () => {
  const day = (d: number, h = 9) => new Date(2026, 11, d, h).getTime()

  it('plans a routine with its last sets before that day, and saves it finished, records as of then', async () => {
    const bench = await exerciseId('benchPress')
    const routine = await repo.saveRoutine({ name: 'A', exerciseIds: [bench] })
    // done on the 10th (40×10) and, later, the 20th (50×10)
    for (const [d, kg] of [[10, 40], [20, 50]] as const) {
      const id = await repo.savePastWorkout({ startedAt: day(d), minutes: 50, exercises: [{ key: 'k', exerciseId: bench, sets: [{ weightKg: kg, reps: 10 }] }] })
      expect(id).toBeDefined()
    }
    // a workout logged for the 15th starts from the 10th's sets, not the 20th's
    const plan = await repo.pastWorkoutPlan(routine.id, day(15))
    expect(plan.map((e) => e.sets)).toEqual([[{ weightKg: 40, reps: 10 }]])
    expect(plan[0].routineId).toBe(routine.id)
    const id = await repo.savePastWorkout({
      startedAt: day(15),
      minutes: 45,
      exercises: [{ ...plan[0], sets: [{ weightKg: 45, reps: 10 }, { weightKg: 45, reps: 0 }] }],
    })
    const workout = (await repo.finishedWorkouts()).find((w) => w.id === id)!
    expect(workout.finishedAt! - workout.startedAt).toBe(45 * 60_000)
    expect((await repo.workoutSets(id!)).map((s) => [s.weightKg, s.reps, isDone(s)])).toEqual([[45, 10, true]])
    // a record against the 10th only
    expect((await repo.workoutSummary(id!))?.exercises[0].change).toBe('record')
    // nothing is in progress, and "last time" is still the 20th
    expect(await repo.activeWorkout()).toBeUndefined()
    expect((await repo.previousSets(bench)).map((s) => s.weightKg)).toEqual([50])
  })

  it('keeps nothing without a set with reps, and keeps supersets', async () => {
    const bench = await exerciseId('benchPress')
    expect(await repo.savePastWorkout({ startedAt: day(5), minutes: 30, exercises: [{ key: 'k', exerciseId: bench, sets: [{ weightKg: 40, reps: 0 }] }] })).toBeUndefined()
    expect(await repo.finishedWorkouts()).toHaveLength(0)
    const other = (await repo.listExercises()).find((e) => e.id !== bench)!.id
    const id = await repo.savePastWorkout({
      startedAt: day(5),
      minutes: 30,
      exercises: [
        { key: 'a', exerciseId: bench, group: 'g', sets: [{ weightKg: 40, reps: 10 }] },
        { key: 'b', exerciseId: other, group: 'g', sets: [{ weightKg: 10, reps: 12 }] },
      ],
    })
    const wes = await repo.workoutExercises(id!)
    expect(wes[0].supersetId).toBeDefined()
    expect(wes[1].supersetId).toBe(wes[0].supersetId)
  })
})
