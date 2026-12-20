import { describe, expect, it } from 'vitest'
import { fromRow, remoteWins, SYNC_TABLE_NAMES, toRow, type SyncedRecords, type SyncTable } from './syncRows'

const samples: { [T in SyncTable]: SyncedRecords[T][] } = {
  exercises: [
    { id: 'e1', builtinKey: 'benchPress', muscleGroup: 'chest', createdAt: 1, updatedAt: 2 },
    { id: 'e2', name: 'Smith squat', muscleGroup: 'legs', archived: true, createdAt: 1, updatedAt: 3, deletedAt: 3 },
  ],
  workouts: [
    { id: 'w1', startedAt: 10, updatedAt: 11 },
    { id: 'w2', startedAt: 10, finishedAt: 20, notes: 'leg day', updatedAt: 21 },
  ],
  workoutExercises: [{ id: 'we1', workoutId: 'w1', exerciseId: 'e1', order: 2, updatedAt: 5 }],
  sets: [
    { id: 's1', workoutId: 'w1', workoutExerciseId: 'we1', exerciseId: 'e1', order: 0, weightKg: 82.5, reps: 8, createdAt: 4, updatedAt: 6 },
    { id: 's2', workoutId: 'w1', workoutExerciseId: 'we1', exerciseId: 'e1', order: 1, weightKg: 0, reps: 0, pending: true, createdAt: 4, updatedAt: 7 },
  ],
  routines: [
    { id: 'r1', name: 'Treino A', exerciseIds: ['e1', 'e2'], createdAt: 1, updatedAt: 8 },
    { id: 'r2', name: 'Treino B', exerciseIds: ['e2'], weekdays: [1, 4], planUntil: 1767225600000, createdAt: 1, updatedAt: 9 },
  ],
  rides: [
    { id: 'b1', startedAt: 1000, finishedAt: 61000, pausedMs: 500, distanceM: 321.5, movingMs: 50000, gapM: 0, track: [[[-1.5, 2.25, 3000], [-1.50012, 2.25034, 9000]], [[-1.6, 2.3, 30000]]], updatedAt: 61000 },
    { id: 'b2', startedAt: 1000, finishedAt: 61000, pausedMs: 0, distanceM: 0, movingMs: 0, gapM: 0, track: [], updatedAt: 70000, deletedAt: 65000 },
  ],
}

describe('sync rows', () => {
  it('every record survives the trip to the server and back unchanged', () => {
    for (const table of SYNC_TABLE_NAMES) {
      for (const record of samples[table]) {
        const row = toRow(table, record, 'user-1')
        expect(row.user_id).toBe('user-1')
        expect(fromRow(table, row)).toEqual(record)
      }
    }
  })

  it('absent values travel as null, as the columns expect', () => {
    const row = toRow('workouts', samples.workouts[0], 'u')
    expect(row).toMatchObject({ finished_at: null, notes: null, deleted_at: null })
    expect(toRow('sets', samples.sets[0], 'u').pending).toBe(false)
  })

  it('reads numbers sent as strings (bigint columns can arrive that way)', () => {
    const row = { ...toRow('sets', samples.sets[0], 'u'), updated_at: '6', weight_kg: '82.5', created_at: '4' }
    expect(fromRow('sets', row as never)).toEqual(samples.sets[0])
  })

  it('the server version wins only when strictly newer', () => {
    expect(remoteWins(undefined, { updatedAt: 1 })).toBe(true)
    expect(remoteWins({ updatedAt: 1 }, { updatedAt: 2 })).toBe(true)
    expect(remoteWins({ updatedAt: 2 }, { updatedAt: 2 })).toBe(false)
    expect(remoteWins({ updatedAt: 3 }, { updatedAt: 2 })).toBe(false)
  })
})

describe('rides on the server', () => {
  it('tells a run from a bike ride, as those from before there were runs are', () => {
    const ride = samples.rides[0]
    expect(toRow('rides', ride, 'u').kind).toBe('bike')
    const run = toRow('rides', { ...ride, kind: 'run' }, 'u')
    expect(run.kind).toBe('run')
    expect(fromRow('rides', run as never).kind).toBe('run')
    expect('kind' in fromRow('rides', { ...run, kind: undefined } as never)).toBe(false)
  })

  it('whole milliseconds only, as the columns take, and a route short enough to send', () => {
    const ride = { ...samples.rides[0], movingMs: 50000.4, track: [[[-1.123456789, 2.987654321, 3400] as const]] }
    expect(toRow('rides', ride, 'u')).toMatchObject({ moving_ms: 50000, track: [[[-1.12346, 2.98765, 2]]] })
  })

  it('drops malformed places of a route', () => {
    const row = { ...toRow('rides', samples.rides[0], 'u'), track: [[[1, 2, 3], [1, 'x', 3], null], 'no', []] }
    expect(fromRow('rides', row as never).track).toEqual([[[1, 2, 4000]]])
    expect(fromRow('rides', { ...row, track: null } as never).track).toEqual([])
  })
})

describe('weekdays from the server', () => {
  it('keeps days 0–6, sorted and once each; nothing planned is absent', () => {
    const row = { ...toRow('routines', samples.routines[0], 'u'), weekdays: [4, 1, 9, 1, -1] }
    expect(fromRow('routines', row as never).weekdays).toEqual([1, 4])
    expect(fromRow('routines', { ...row, weekdays: [] } as never).weekdays).toBeUndefined()
  })
})
