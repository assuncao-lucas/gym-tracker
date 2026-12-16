// The order of a workout's exercises on screen: blocks (an exercise, or a superset kept together),
// when an exercise counts as done, and how blocks move (dragged, or done ones to the top).
import { linksFromSupersetIds } from './superset'
import { isDone, type SetEntry, type WorkoutExercise } from './types'

/**
 * An exercise is done when at least one of its sets is done and no planned set is left (a planned
 * set has reps; an empty extra row does not hold it back). It follows the sets only: unticking a
 * set makes it not done again.
 */
export function exerciseDone(sets: readonly Pick<SetEntry, 'pending' | 'reps'>[]): boolean {
  return sets.some(isDone) && !sets.some((s) => s.pending && s.reps > 0)
}

/**
 * Whether ticking off `ticked` (set ids) leaves every exercise of the workout done: then no rest
 * follows, the workout is ready to finish.
 */
export function workoutDoneAfter(
  sets: readonly Pick<SetEntry, 'id' | 'workoutExerciseId' | 'pending' | 'reps'>[],
  workoutExercises: readonly Pick<WorkoutExercise, 'id'>[],
  ticked: readonly string[],
): boolean {
  if (workoutExercises.length === 0) return false
  const now = sets.map((s) => (ticked.includes(s.id) ? { ...s, pending: false } : s))
  return workoutExercises.every((we) => exerciseDone(now.filter((s) => s.workoutExerciseId === we.id)))
}

/** The workout's exercises (in order) as blocks: a superset is one block, any other exercise its own. */
export function blocksOf<T extends Pick<WorkoutExercise, 'id' | 'supersetId'>>(ordered: readonly T[]): T[][] {
  const links = linksFromSupersetIds(ordered)
  const blocks: T[][] = []
  ordered.forEach((we, i) => {
    if (i > 0 && links[i - 1]) blocks[blocks.length - 1].push(we)
    else blocks.push([we])
  })
  return blocks
}

/** The ids in order after moving the block at `from` to the place `to` (indices of blocks). */
export function moveBlock(blocks: readonly (readonly { id: string }[])[], from: number, to: number): string[] {
  const list = [...blocks]
  const [moved] = list.splice(from, 1)
  list.splice(Math.max(0, Math.min(to, list.length)), 0, moved)
  return list.flat().map((we) => we.id)
}

/**
 * The ids in order after a block was finished, or opened again: the blocks done stay on top, that
 * block goes right after them (last of the done ones, or first of the ones left), and the others
 * follow in their order.
 */
export function doneToTop(blocks: readonly (readonly { id: string }[])[], isBlockDone: (block: readonly { id: string }[]) => boolean, justDone: number): string[] {
  const finished = blocks[justDone]
  const done = blocks.filter((b, k) => k !== justDone && isBlockDone(b))
  const rest = blocks.filter((b, k) => k !== justDone && !isBlockDone(b))
  return [...done, finished, ...rest].flat().map((we) => we.id)
}
