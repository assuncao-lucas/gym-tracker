import { describe, expect, it } from 'vitest'
import {
  BACKUP_FORMAT,
  BackupError,
  makeBackup,
  parseBackup,
  planMerge,
  workoutsNeedingBackup,
  type BackupData,
} from './backup'

const T = 1_700_000_000_000

function sample(benchId = 'bench-A'): BackupData {
  return {
    exercises: [
      { id: benchId, builtinKey: 'benchPress', muscleGroup: 'chest', createdAt: T, updatedAt: T },
      { id: 'smith', name: 'Smith Squat', muscleGroup: 'legs', createdAt: T, updatedAt: T },
    ],
    workouts: [{ id: 'w1', startedAt: T, finishedAt: T + 3600000, updatedAt: T }],
    workoutExercises: [{ id: 'we1', workoutId: 'w1', exerciseId: benchId, order: 0, updatedAt: T }],
    sets: [
      { id: 's1', workoutId: 'w1', workoutExerciseId: 'we1', exerciseId: benchId, order: 0, weightKg: 80, reps: 8, createdAt: T, updatedAt: T },
    ],
    routines: [{ id: 'r1', name: 'Treino A', exerciseIds: [benchId, 'smith'], createdAt: T, updatedAt: T }],
    rides: [
      { id: 'b1', startedAt: T, finishedAt: T + 600000, pausedMs: 0, distanceM: 2500.5, movingMs: 580000, gapM: 0, track: [[[-1.5, 2.25, T], [-1.51, 2.25, T + 9000]]], updatedAt: T },
    ],
  }
}

const empty = (): BackupData => ({ exercises: [], workouts: [], workoutExercises: [], sets: [], routines: [], rides: [] })

describe('parseBackup', () => {
  it('round-trips a backup', () => {
    const file = makeBackup(sample(), T, '0.3.0')
    expect(parseBackup(JSON.stringify(file))).toEqual(file)
  })

  it('names what is wrong with a bad file', () => {
    const code = (text: string) => {
      try {
        parseBackup(text)
      } catch (e) {
        return (e as BackupError).code
      }
      return 'ok'
    }
    expect(code('not json')).toBe('notJson')
    expect(code('{"hello": 1}')).toBe('notBackup')
    expect(code(JSON.stringify({ ...makeBackup(sample(), T, 'x'), format: BACKUP_FORMAT + 1 }))).toBe('newerFormat')
    const badSet = makeBackup(sample(), T, 'x')
    ;(badSet.sets[0] as unknown as Record<string, unknown>).reps = -1
    expect(code(JSON.stringify(badSet))).toBe('invalid')
    const noName = makeBackup(sample(), T, 'x')
    delete (noName.exercises[1] as { name?: string }).name
    expect(code(JSON.stringify(noName))).toBe('invalid')
  })

  it('reads a backup from before routines existed', () => {
    const old = makeBackup(sample(), T, '0.3.0') as unknown as Record<string, unknown>
    delete old.routines
    expect(parseBackup(JSON.stringify(old)).routines).toEqual([])
  })

  it('keeps which rides are runs', () => {
    const data = sample()
    const back = parseBackup(JSON.stringify(makeBackup({ ...data, rides: [data.rides[0], { ...data.rides[0], id: 'run', kind: 'run' }] }, T, 'x')))
    expect(back.rides.map((r) => r.kind)).toEqual([undefined, 'run'])
  })

  it('reads a backup from before rides existed, and refuses a malformed route', () => {
    const old = makeBackup(sample(), T, '0.48.0') as unknown as Record<string, unknown>
    delete old.rides
    expect(parseBackup(JSON.stringify(old)).rides).toEqual([])
    for (const track of ['x', [[[1, 2]]], [[[100, 2, T]]], [[[1, 'x', T]]]]) {
      const bad = makeBackup(sample(), T, 'x') as unknown as { rides: Record<string, unknown>[] }
      bad.rides[0].track = track
      expect(() => parseBackup(JSON.stringify(bad))).toThrow('invalid')
    }
  })

  it('drops unknown fields and maps an unknown muscle group to "other"', () => {
    const file = makeBackup(sample(), T, 'x') as unknown as { exercises: Record<string, unknown>[] }
    file.exercises[1].muscleGroup = 'glutes'
    file.exercises[1].evil = '<script>'
    const parsed = parseBackup(JSON.stringify(file))
    expect(parsed.exercises[1]).toEqual({ id: 'smith', name: 'Smith Squat', muscleGroup: 'other', createdAt: T, updatedAt: T })
  })
})

describe('planMerge', () => {
  it('restores everything into a fresh device, matching built-in exercises by key', () => {
    const fresh = empty()
    fresh.exercises.push({ id: 'bench-B', builtinKey: 'benchPress', muscleGroup: 'chest', createdAt: T + 5, updatedAt: T + 5 })
    const plan = planMerge(fresh, sample('bench-A'))

    // The backup's bench press is the local one: no duplicate, and its sets point at it.
    expect(plan.writes.exercises.map((e) => e.id)).toEqual(['smith'])
    expect(plan.writes.workoutExercises[0].exerciseId).toBe('bench-B')
    expect(plan.writes.sets[0].exerciseId).toBe('bench-B')
    expect(plan.writes.routines[0].exerciseIds).toEqual(['bench-B', 'smith'])
    expect(plan.counts.workouts).toEqual({ added: 1, updated: 0 })
    expect(plan.counts.sets).toEqual({ added: 1, updated: 0 })
  })

  it('a renamed built-in exercise in the backup updates the local one when newer', () => {
    const fresh = empty()
    fresh.exercises.push({ id: 'bench-B', builtinKey: 'benchPress', muscleGroup: 'chest', createdAt: T, updatedAt: T })
    const incoming = sample('bench-A')
    incoming.exercises[0] = { ...incoming.exercises[0], name: 'Supino', updatedAt: T + 10 }
    const plan = planMerge(fresh, incoming)
    expect(plan.writes.exercises[0]).toMatchObject({ id: 'bench-B', name: 'Supino' })
    expect(plan.counts.exercises.updated).toBe(1)
  })

  it('keeps whichever version changed last, and a deletion wins if it is newer', () => {
    const local = sample()
    local.sets[0] = { ...local.sets[0], reps: 9, updatedAt: T + 100 } // edited after the backup
    const incoming = sample()
    incoming.workouts[0] = { ...incoming.workouts[0], deletedAt: T + 50, updatedAt: T + 50 }
    const plan = planMerge(local, incoming)
    expect(plan.writes.sets).toEqual([]) // the local edit is newer
    expect(plan.writes.workouts[0].deletedAt).toBe(T + 50)
    expect(plan.counts.workouts).toEqual({ added: 0, updated: 1 })
  })

  it('importing the same backup twice changes nothing the second time', () => {
    const local = sample()
    const plan = planMerge(local, sample())
    expect(Object.values(plan.writes).every((list) => list.length === 0)).toBe(true)
  })
})

describe('workoutsNeedingBackup', () => {
  const day = 86400000
  it('reminds when there are workouts never backed up', () => {
    expect(workoutsNeedingBackup([T, T + day], undefined, T + 2 * day)).toBe(2)
  })
  it('does not remind without new workouts, or within a week of the last backup', () => {
    expect(workoutsNeedingBackup([], undefined, T)).toBeUndefined()
    expect(workoutsNeedingBackup([T], T + day, T + 30 * day)).toBeUndefined()
    expect(workoutsNeedingBackup([T + 2 * day], T + day, T + 3 * day)).toBeUndefined()
    expect(workoutsNeedingBackup([T + 2 * day], T + day, T + 9 * day)).toBe(1)
  })
})
