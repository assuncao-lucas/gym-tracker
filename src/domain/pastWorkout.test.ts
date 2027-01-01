import { describe, expect, it } from 'vitest'
import { dayText, newPastDraft, pastBlocks, pastDraftProblem, pastLinks, pastStart, setsToSave, withPastLinks, type PastExercise } from './pastWorkout'

const now = new Date(2027, 0, 1, 11, 20).getTime()

describe('past workout draft', () => {
  it('starts today, an hour ago to the quarter hour, one hour long', () => {
    expect(newPastDraft(now)).toEqual({ date: '2027-01-01', time: '10:15', minutes: 60, exercises: [] })
  })
  it('reads its start in local time', () => {
    expect(pastStart({ date: '2026-12-30', time: '07:45' })).toBe(new Date(2026, 11, 30, 7, 45).getTime())
    expect(pastStart({ date: '', time: '07:45' })).toBeNaN()
    expect(dayText(new Date(2026, 11, 30, 23, 59).getTime())).toBe('2026-12-30')
  })
  it('keeps only sets with reps; a first drop becomes a set', () => {
    expect(setsToSave([{ weightKg: 20, reps: 0 }, { weightKg: 15, reps: 8, drop: true }, { weightKg: 20, reps: 10 }, { weightKg: 15, reps: 6, drop: true }])).toEqual([
      { weightKg: 15, reps: 8 },
      { weightKg: 20, reps: 10 },
      { weightKg: 15, reps: 6, drop: true },
    ])
  })
  it('is never in the future, and needs a set', () => {
    const ex = [{ key: 'a', exerciseId: 'x', sets: [{ weightKg: 0, reps: 20 }] }]
    expect(pastDraftProblem({ date: '2027-01-01', time: '11:30', minutes: 60, exercises: ex }, now)).toBe('future')
    expect(pastDraftProblem({ date: '2027-01-01', time: '11:00', minutes: 60, exercises: [] }, now)).toBe('noSets')
    expect(pastDraftProblem({ date: '2027-01-01', time: '11:00', minutes: 60, exercises: ex }, now)).toBeUndefined()
    expect(pastDraftProblem({ date: '', time: '11:00', minutes: 60, exercises: ex }, now)).toBe('noDate')
  })
})

describe('past workout supersets', () => {
  const ex = (key: string, group?: string): PastExercise => ({ key, exerciseId: key, sets: [], ...(group && { group }) })
  const keys = (blocks: PastExercise[][]) => blocks.map((b) => b.map((e) => e.key).join('+'))

  it('reads the supersets from runs of the same group', () => {
    const list = [ex('a', 'g'), ex('b', 'g'), ex('c'), ex('d', 'h'), ex('e', 'h')]
    expect(pastLinks(list)).toEqual([true, false, false, true])
    expect(keys(pastBlocks(list))).toEqual(['a+b', 'c', 'd+e'])
  })

  it('joins and separates neighbours', () => {
    const list = [ex('a'), ex('b'), ex('c')]
    const joined = withPastLinks(list, [true, true])
    expect(keys(pastBlocks(joined))).toEqual(['a+b+c'])
    const split = withPastLinks(joined, [true, false])
    expect(keys(pastBlocks(split))).toEqual(['a+b', 'c'])
    expect(split[2].group).toBeUndefined()
    expect(split[0].group).toBe(split[1].group)
  })

  it('gives each run its own group, even when two runs came from the same one', () => {
    const list = withPastLinks([ex('a', 'g'), ex('b', 'g'), ex('c', 'g'), ex('d', 'g')], [true, false, true])
    expect(keys(pastBlocks(list))).toEqual(['a+b', 'c+d'])
    expect(list[1].group).not.toBe(list[2].group)
  })
})
