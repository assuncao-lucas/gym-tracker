import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearDirty, dirtySnapshot, markAll, markExercises, markWorkout } from './statsCache'

// a localStorage shared by two "tabs" (the module's state stands for one tab)
let stored: Map<string, string>
beforeEach(() => {
  stored = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve))
let n = 0
const name = () => `stats-test-${++n}`

describe('statsCache', () => {
  it('starts with everything out of date, and clears only what a snapshot held', async () => {
    const db = name()
    const first = dirtySnapshot(db)
    expect(first.all).toBeDefined()
    markExercises(db, ['a', 'b'])
    await tick()
    clearDirty(db, first)
    await tick()
    // the marks made after the snapshot are still there, the "all" is gone
    const next = dirtySnapshot(db)
    expect(next.all).toBeUndefined()
    expect(Object.keys(next.exercises).sort()).toEqual(['a', 'b'])
    markExercises(db, ['a']) // marked again while being computed
    await tick()
    clearDirty(db, next)
    await tick()
    expect(Object.keys(dirtySnapshot(db).exercises)).toEqual(['a'])
  })

  it('keeps every mark of a burst, and the marks another tab saved meanwhile', async () => {
    const db = name()
    clearDirty(db, dirtySnapshot(db))
    await tick()
    markExercises(db, ['a'])
    markExercises(db, ['b'])
    markWorkout(db, 'w1')
    await tick()
    // another tab adds its own mark to what is saved
    const saved = JSON.parse(stored.get(`gym-tracker.statsDirty.${db}`)!)
    saved.exercises.c = ++saved.gen
    stored.set(`gym-tracker.statsDirty.${db}`, JSON.stringify(saved))
    markExercises(db, ['d'])
    await tick()
    const snap = dirtySnapshot(db)
    expect(Object.keys(snap.exercises).sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(Object.keys(snap.workouts)).toEqual(['w1'])
  })

  it('marks everything after too many workouts, or a workout without an id', async () => {
    const db = name()
    clearDirty(db, dirtySnapshot(db))
    await tick()
    for (let i = 0; i <= 200; i++) markWorkout(db, `w${i}`)
    await tick()
    expect(dirtySnapshot(db).all).toBeDefined()
    clearDirty(db, dirtySnapshot(db))
    await tick()
    markWorkout(db, undefined)
    await tick()
    expect(dirtySnapshot(db).all).toBeDefined()
    markAll(db)
  })
})
