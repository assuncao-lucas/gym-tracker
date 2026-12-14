import { describe, expect, it } from 'vitest'
import { blocksOf, doneToTop, exerciseDone, moveBlock } from './workoutOrder'

const we = (id: string, supersetId?: string) => ({ id, supersetId })

describe('exerciseDone', () => {
  it('is done when a set is done and no planned set is left', () => {
    expect(exerciseDone([{ pending: false, reps: 10 }, { pending: false, reps: 8 }])).toBe(true)
    expect(exerciseDone([{ pending: false, reps: 10 }, { pending: true, reps: 8 }])).toBe(false)
  })
  it('ignores an empty extra row, but needs one done set', () => {
    expect(exerciseDone([{ pending: false, reps: 10 }, { pending: true, reps: 0 }])).toBe(true)
    expect(exerciseDone([{ pending: true, reps: 0 }])).toBe(false)
    expect(exerciseDone([])).toBe(false)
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
