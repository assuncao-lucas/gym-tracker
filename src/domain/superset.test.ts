import { describe, expect, it } from 'vitest'
import {
  dropWeight,
  groupsFromLinks,
  linksFromGroups,
  linksFromSupersetIds,
  restSecondsAfter,
  restsAfter,
  roundDone,
  roundReady,
  supersetRounds,
  supersetIdsFor,
  supersetPlaces,
} from './superset'
import type { SetEntry, WorkoutExercise } from './types'

const we = (id: string, order: number, supersetId?: string, restSeconds?: number): WorkoutExercise => ({
  id,
  workoutId: 'w',
  exerciseId: `ex-${id}`,
  order,
  updatedAt: 0,
  ...(supersetId && { supersetId }),
  ...(restSeconds && { target: { restSeconds } }),
})
const set = (id: string, weId: string, order: number, extra: Partial<SetEntry> = {}): SetEntry => ({
  id,
  workoutId: 'w',
  workoutExerciseId: weId,
  exerciseId: `ex-${weId}`,
  order,
  weightKg: 50,
  reps: 8,
  createdAt: 0,
  updatedAt: 0,
  ...extra,
})

describe('superset links', () => {
  it('converts between groups and links', () => {
    const ids = ['a', 'b', 'c', 'd', 'e']
    const links = linksFromGroups(ids, [['b', 'c', 'd']])
    expect(links).toEqual([false, true, true, false])
    expect(groupsFromLinks(ids, links)).toEqual([['b', 'c', 'd']])
    // a group broken apart by a move keeps only the neighbours still together
    expect(linksFromGroups(['b', 'a', 'c', 'd'], [['b', 'c', 'd']])).toEqual([false, false, true])
    expect(groupsFromLinks(['a'], [])).toEqual([])
  })

  it('assigns superset ids per run, keeping existing ones and never sharing one', () => {
    let n = 0
    const newId = () => `new${++n}`
    const items = [we('a', 0, 's1'), we('b', 1, 's1'), we('c', 2), we('d', 3, 's1'), we('e', 4)]
    expect(linksFromSupersetIds(items)).toEqual([true, false, false, false])
    // link c–d: a,b keep s1; c,d is a new run (d's s1 is already taken)
    const ids = supersetIdsFor(items, [true, false, true, false], newId)
    expect([...ids.values()]).toEqual(['s1', 's1', 'new1', 'new1', undefined])
    // unlink a–b: both lose the id
    expect([...supersetIdsFor(items, [false, false, false, false], newId).values()].every((x) => x === undefined)).toBe(true)
  })

  it('places exercises in their group', () => {
    expect(supersetPlaces([true, true, false])).toEqual([
      { first: true, last: false },
      { first: false, last: false },
      { first: false, last: true },
      undefined,
    ])
  })
})

describe('rest after a set', () => {
  const wes = [we('a', 0, 's'), we('b', 1, 's', 90), we('c', 2)]

  it('waits for the round of a superset', () => {
    const sets = [set('a1', 'a', 0), set('a2', 'a', 1, { pending: true }), set('b1', 'b', 0, { pending: true }), set('c1', 'c', 0)]
    expect(restsAfter(sets[0], sets, wes)).toBe(false) // b still has a set to do
    const roundDone = sets.map((s) => (s.id === 'b1' ? { ...s, pending: undefined } : s))
    expect(restsAfter(roundDone[0], roundDone, wes)).toBe(true) // b has nothing left
    expect(restsAfter(sets[2], sets, wes)).toBe(true) // b is the group's last exercise
    expect(restsAfter(sets[3], sets, wes)).toBe(true) // c is on its own
    expect(restSecondsAfter('a', wes)).toBe(90)
    expect(restSecondsAfter('c', wes)).toBeUndefined()
  })

  it('rests when the round is complete, whatever order its exercises were done in', () => {
    // b's first set done before a's: ticking a's first set closes the round
    const sets = [set('a1', 'a', 0, { pending: true }), set('a2', 'a', 1, { pending: true }), set('b1', 'b', 0), set('b2', 'b', 1, { pending: true })]
    expect(restsAfter(sets[2], sets.map((s) => (s.id === 'b1' ? { ...s, pending: true } : s)), wes)).toBe(false) // b first: a still owes round 1
    expect(restsAfter(sets[0], sets, wes)).toBe(true) // then a: round 1 complete
    // uneven: a has a third set, b only two; a's third rests at once
    const uneven = [set('a1', 'a', 0), set('a2', 'a', 1), set('a3', 'a', 2, { pending: true }), set('b1', 'b', 0), set('b2', 'b', 1)]
    expect(restsAfter(uneven[2], uneven, wes)).toBe(true)
  })

  it('does not rest before a planned drop set', () => {
    const sets = [set('c1', 'c', 0), set('c2', 'c', 1, { drop: true, pending: true })]
    expect(restsAfter(sets[0], sets, wes)).toBe(false)
    expect(restsAfter(sets[1], sets, wes)).toBe(true)
  })

  it('takes about 20% off a drop, rounded down to a plate step', () => {
    expect(dropWeight(60, 2.5)).toBe(47.5)
    expect(dropWeight(10, 2.5)).toBe(7.5)
    expect(dropWeight(2.5, 2.5)).toBe(0)
  })
})

describe('superset rounds', () => {
  it('puts each exercise’s n-th set (with its drops) in round n, extra rounds with fewer exercises', () => {
    const a = [set('a1', 'a', 0), set('a1d', 'a', 1, { drop: true, pending: true }), set('a2', 'a', 2, { pending: true })]
    const b = [set('b2', 'b', 1, { pending: true }), set('b1', 'b', 0), set('b3', 'b', 2, { pending: true, reps: 0 })]
    const rounds = supersetRounds([
      { id: 'a', sets: a },
      { id: 'b', sets: b },
    ])
    expect(rounds.map((r) => r.parts.map((p) => [p.workoutExerciseId, p.sets.map((s) => s.id)]))).toEqual([
      [
        ['a', ['a1', 'a1d']],
        ['b', ['b1']],
      ],
      [
        ['a', ['a2']],
        ['b', ['b2']],
      ],
      [['b', ['b3']]],
    ])
    expect(rounds.map((r) => r.n)).toEqual([1, 2, 3])
    // round 1 waits for its drop; round 3 has no reps yet
    expect(rounds.map(roundDone)).toEqual([false, false, false])
    expect(rounds.map(roundReady)).toEqual([true, true, false])
    expect(roundDone(supersetRounds([{ id: 'b', sets: [set('x', 'b', 0)] }])[0])).toBe(true)
    expect(supersetRounds([{ id: 'a', sets: [] }])).toEqual([])
  })
})
