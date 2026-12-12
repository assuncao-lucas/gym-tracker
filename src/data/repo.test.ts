import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { BUILTIN_EXERCISES } from '../domain/builtinExercises'
import { isDone } from '../domain/types'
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
    expect(of(wes[1].id)).toEqual([[0, 10], [0, 10]]) // never done: the prescribed reps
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
    const drop = (await repo.addDrop(benchWe.id, 2.5))!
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
