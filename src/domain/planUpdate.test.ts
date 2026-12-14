import { describe, expect, it } from 'vitest'
import { planChanges, raisedPlan } from './planUpdate'
import type { Routine, SetEntry, WorkoutExercise } from './types'

describe('raisedPlan', () => {
  it('raises a single number when every set went up the same', () => {
    expect(raisedPlan([40], [42.5, 42.5, 42.5])).toEqual([42.5])
  })

  it('splits a single number into sets when they differ', () => {
    expect(raisedPlan([40], [42.5, 40, 40])).toEqual([42.5, 40, 40])
  })

  it('never lowers and keeps unplanned sets unplanned', () => {
    expect(raisedPlan([40, 0, 30], [37.5, 50, 32.5])).toEqual([40, 0, 32.5])
    expect(raisedPlan([40, 35], [37.5, 35])).toBeUndefined()
  })

  it('keeps sets that were not done', () => {
    expect(raisedPlan([12, 10, 8], [12])).toBeUndefined()
    expect(raisedPlan([12, 10, 8], [13])).toEqual([13, 10, 8])
  })

  it('needs a plan and done sets', () => {
    expect(raisedPlan(undefined, [50])).toBeUndefined()
    expect(raisedPlan([0], [50])).toBeUndefined()
    expect(raisedPlan([40], [])).toBeUndefined()
  })
})

describe('planChanges', () => {
  const routine = {
    id: 'r',
    name: 'A',
    exerciseIds: ['bench', 'curl', 'row'],
    targets: { bench: { weightsPlan: [40], repsPlan: [10] }, curl: { reps: '12' }, row: { weightsPlan: [50] } },
    createdAt: 0,
    updatedAt: 0,
  } as Routine
  const we = (id: string, exerciseId: string, order: number, routineId?: string) => ({ id, workoutId: 'w', exerciseId, order, routineId, updatedAt: 0 }) as WorkoutExercise
  let n = 0
  const set = (weId: string, weightKg: number, reps: number, extra: Partial<SetEntry> = {}) =>
    ({ id: `s${n++}`, workoutId: 'w', workoutExerciseId: weId, exerciseId: '', order: n, weightKg, reps, createdAt: 0, updatedAt: 0, ...extra }) as SetEntry

  it('compares the done sets with the routine plan, drop sets and pending sets aside', () => {
    const changes = planChanges(
      [we('e1', 'bench', 0, 'r'), we('e2', 'curl', 1, 'r'), we('e3', 'row', 2)],
      [set('e1', 42.5, 10), set('e1', 42.5, 12), set('e1', 30, 8, { drop: true }), set('e1', 45, 10, { pending: true }), set('e3', 60, 10)],
      new Map([['r', routine]]),
    )
    expect(changes).toEqual([
      { routineId: 'r', exerciseId: 'bench', field: 'weightsPlan', before: [40], after: [42.5] },
      { routineId: 'r', exerciseId: 'bench', field: 'repsPlan', before: [10], after: [10, 12] },
    ])
  })

  it('skips routines that are gone or no longer hold the exercise', () => {
    const sets = [set('e1', 50, 10)]
    expect(planChanges([we('e1', 'bench', 0, 'r')], sets, new Map([['r', { ...routine, deletedAt: 1 }]]))).toEqual([])
    expect(planChanges([we('e1', 'bench', 0, 'r')], sets, new Map([['r', { ...routine, exerciseIds: ['row'] }]]))).toEqual([])
    expect(planChanges([we('e1', 'bench', 0, 'x')], sets, new Map([['r', routine]]))).toEqual([])
  })
})
