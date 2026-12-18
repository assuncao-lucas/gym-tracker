import { describe, expect, it } from 'vitest'
import { blocksOf, doneToTop, exerciseDone, moveBlock, workoutDoneAfter } from './workoutOrder'

const we = (id: string, supersetId?: string) => ({ id, supersetId })

describe('exerciseDone', () => {
  const set = (pending: boolean, reps: number) => ({ pending, reps })
  it('is done when every set is ticked off', () => {
    expect(exerciseDone([set(false, 10), set(false, 8)])).toBe(true)
    expect(exerciseDone([set(false, 10), set(true, 8)])).toBe(false)
    expect(exerciseDone([])).toBe(false)
  })
  it('does not follow the reps, which are 0 while another number is being typed', () => {
    expect(exerciseDone([set(false, 10), set(true, 0)])).toBe(false)
    expect(exerciseDone([set(false, 0)])).toBe(true)
  })
})

describe('blocksOf', () => {
  it('keeps a superset together', () => {
    const blocks = blocksOf([we('a'), we('b', 's'), we('c', 's'), we('d')])
    expect(blocks.map((b) => b.map((x) => x.id))).toEqual([['a'], ['b', 'c'], ['d']])
  })
})

describe('moveBlock', () => {
  const blocks = blocksOf([we('a'), we('b', 's'), we('c', 's'), we('d')])
  it('moves a block down or up', () => {
    expect(moveBlock(blocks, 0, 2)).toEqual(['b', 'c', 'd', 'a'])
    expect(moveBlock(blocks, 2, 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveBlock(blocks, 1, 1)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('doneToTop', () => {
  it('puts the finished block after the ones already done', () => {
    const blocks = blocksOf([we('a'), we('b'), we('c', 's'), we('d', 's'), we('e')])
    const done = new Set(['a', 'c', 'd'])
    const isBlockDone = (b: readonly { id: string }[]) => b.every((x) => done.has(x.id))
    expect(doneToTop(blocks, isBlockDone, 2)).toEqual(['a', 'c', 'd', 'b', 'e'])
  })
})

describe('workoutDoneAfter', () => {
  const set = (id: string, workoutExerciseId: string, pending: boolean, reps = 10) => ({ id, workoutExerciseId, pending, reps })
  const wes = [{ id: 'a' }, { id: 'b' }]
  it('is done once the last planned set is ticked', () => {
    const sets = [set('a1', 'a', false), set('b1', 'b', false), set('b2', 'b', true)]
    expect(workoutDoneAfter(sets, wes, [])).toBe(false)
    expect(workoutDoneAfter(sets, wes, ['b2'])).toBe(true)
  })
  it('is not done while a set with no reps yet is left', () => {
    const sets = [set('a1', 'a', true), set('a2', 'a', true, 0), set('b1', 'b', false)]
    expect(workoutDoneAfter(sets, wes, ['a1'])).toBe(false)
  })
  it('is not done while an exercise has nothing ticked', () => {
    const sets = [set('a1', 'a', true), set('b1', 'b', true, 0)]
    expect(workoutDoneAfter(sets, wes, ['a1'])).toBe(false)
  })
})
