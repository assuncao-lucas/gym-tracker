// A workout logged after the fact (from paper, or forgotten): a draft kept apart from the
// database until it is finished, so it is never mistaken for the workout in progress.
import type { PlannedSet } from './planSets'
import type { ExerciseTarget } from './types'

export interface PastExercise {
  /** Tells the draft's exercises apart (one may be there twice). */
  key: string
  exerciseId: string
  target?: ExerciseTarget
  routineId?: string
  /** Exercises next to each other with the same group were a superset in their routine. */
  group?: string
  sets: PlannedSet[]
}

export interface PastWorkoutDraft {
  /** The day, as YYYY-MM-DD (local), and the start time, as HH:MM. */
  date: string
  time: string
  /** How long it lasted. */
  minutes: number
  exercises: PastExercise[]
}

const pad = (n: number) => String(n).padStart(2, '0')

/** A day as YYYY-MM-DD, local time. */
export function dayText(at: number): string {
  const d = new Date(at)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** A new draft: today, started an hour ago (to the quarter hour), one hour long, no exercises. */
export function newPastDraft(now: number): PastWorkoutDraft {
  const start = new Date(now - 60 * 60_000)
  start.setMinutes(Math.floor(start.getMinutes() / 15) * 15, 0, 0)
  return { date: dayText(start.getTime()), time: `${pad(start.getHours())}:${pad(start.getMinutes())}`, minutes: 60, exercises: [] }
}

/** When the draft's workout started (epoch ms, local time); NaN for a date or time not filled in. */
export function pastStart(draft: Pick<PastWorkoutDraft, 'date' | 'time'>): number {
  const [y, m, d] = draft.date.split('-').map(Number)
  const [h, min] = draft.time.split(':').map(Number)
  if (![y, m, d, h, min].every(Number.isFinite)) return NaN
  return new Date(y, m - 1, d, h, min).getTime()
}

/** The sets to save: only those with reps; a drop with no set before it counts as a set. */
export function setsToSave(sets: readonly PlannedSet[]): PlannedSet[] {
  const out: PlannedSet[] = []
  for (const s of sets) {
    if (s.reps <= 0) continue
    out.push(s.drop && out.length === 0 ? { weightKg: s.weightKg, reps: s.reps } : { ...s })
  }
  return out
}

/** What stops the draft from being finished, if anything. */
export function pastDraftProblem(draft: PastWorkoutDraft, now: number): 'noDate' | 'future' | 'noSets' | undefined {
  const start = pastStart(draft)
  if (Number.isNaN(start)) return 'noDate'
  if (start > now) return 'future'
  if (!draft.exercises.some((e) => setsToSave(e.sets).length > 0)) return 'noSets'
  return undefined
}

/** Whether each exercise of the draft is joined in a superset with the next one. */
export function pastLinks(exercises: readonly PastExercise[]): boolean[] {
  return exercises.slice(1).map((e, i) => e.group !== undefined && e.group === exercises[i].group)
}

/** The exercises with their supersets set from `links`: each run of two or more joined ones shares a group. */
export function withPastLinks(exercises: readonly PastExercise[], links: readonly boolean[]): PastExercise[] {
  let group: string | undefined
  return exercises.map((e, i) => {
    if (!(i > 0 && links[i - 1])) group = links[i] ? e.key : undefined
    const { group: _old, ...rest } = e
    return group ? { ...rest, group } : rest
  })
}

/** The draft's exercises as blocks: a superset is one block, any other exercise its own. */
export function pastBlocks(exercises: readonly PastExercise[]): PastExercise[][] {
  const links = pastLinks(exercises)
  const blocks: PastExercise[][] = []
  exercises.forEach((e, i) => (i > 0 && links[i - 1] ? blocks[blocks.length - 1].push(e) : blocks.push([e])))
  return blocks
}
