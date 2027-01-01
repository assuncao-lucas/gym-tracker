// Plans ("fichas"): a trainer's routines grouped, in the order they are done each week, from the
// day the plan started. They are kept with the account's settings (see syncedPrefs.ts), as a list.

export interface Program {
  id: string
  name: string
  /** Its routines, in the order they are done (a routine is in one active plan at most). */
  routineIds: string[]
  /** The day it started (epoch ms, the start of that day, local time). */
  startedAt: number
  /** Archived (replaced by another plan): kept for its summary, out of the Workout tab. */
  archivedAt?: number
}

/** The plans as stored: anything unreadable is left out rather than breaking the app. */
export function parsePrograms(raw: string | null): Program[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(list)) return []
    return list.flatMap((p: Partial<Program>) => {
      if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || typeof p.startedAt !== 'number' || !Array.isArray(p.routineIds)) return []
      const program: Program = { id: p.id, name: p.name, routineIds: p.routineIds.filter((id): id is string => typeof id === 'string'), startedAt: p.startedAt }
      if (typeof p.archivedAt === 'number') program.archivedAt = p.archivedAt
      return [program]
    })
  } catch {
    return []
  }
}

export const activePrograms = (programs: readonly Program[]) => programs.filter((p) => p.archivedAt === undefined)

/** The active plan a routine is in, if any. */
export function programOf(programs: readonly Program[], routineId: string): Program | undefined {
  return activePrograms(programs).find((p) => p.routineIds.includes(routineId))
}

/**
 * The plans with this one saved (added, or put in place of the one with its id). Its routines
 * leave any other active plan: a routine is in one at most. Archived plans keep theirs, for their
 * summaries.
 */
export function withProgram(programs: readonly Program[], program: Program): Program[] {
  const mine = new Set(program.routineIds)
  const others = programs
    .filter((p) => p.id !== program.id)
    .map((p) => (p.archivedAt === undefined && p.routineIds.some((id) => mine.has(id)) ? { ...p, routineIds: p.routineIds.filter((id) => !mine.has(id)) } : p))
  const at = programs.findIndex((p) => p.id === program.id)
  if (at < 0) return [...others, program]
  const out = [...others]
  out.splice(at, 0, program)
  return out
}

/**
 * The plan's routine to do next: the one after the last done (by the workouts with its routines,
 * newest first), or its first. Undefined for a plan with no routine left.
 */
export function nextRoutineId(program: Program, workoutsNewestFirst: readonly { routineIds: readonly string[] }[], alive: ReadonlySet<string>): string | undefined {
  const ids = program.routineIds.filter((id) => alive.has(id))
  if (ids.length === 0) return undefined
  for (const w of workoutsNewestFirst) {
    const done = ids.findIndex((id) => w.routineIds.includes(id))
    if (done >= 0) return ids[(done + 1) % ids.length]
  }
  return ids[0]
}

/** The period a plan's summary covers: since the plan started, or the last weeks (one or more). */
export type ProgramPeriod = 'start' | number

const DAY = 86_400_000
const WEEK = 7 * DAY

/**
 * How many weeks back a summary can go: the whole weeks from the plan's start to now (or to the
 * day it was archived). A plan started three weeks ago has no "last 4 weeks".
 */
export function maxWeeksBack(program: Program, now: number): number {
  const to = Math.min(now, program.archivedAt ?? now)
  return Math.max(0, Math.floor((to - program.startedAt) / WEEK))
}

/**
 * The period's bounds [from, to): up to now, or to the day the plan was archived. Weeks count back
 * from there, but never before the plan started.
 */
export function periodBounds(program: Program, period: ProgramPeriod, now: number): { from: number; to: number } {
  const to = Math.min(now, program.archivedAt ?? now)
  if (period === 'start') return { from: program.startedAt, to }
  return { from: Math.max(program.startedAt, to - period * WEEK), to }
}

/**
 * The ids with `id` moved: before `before`, or else right after `after`, or else at the end (a
 * routine dropped in the catalogue, among the ones shown: a muscle group may hide others).
 */
export function placeId(ids: readonly string[], id: string, before?: string, after?: string): string[] {
  const out = ids.filter((x) => x !== id)
  const b = before === undefined ? -1 : out.indexOf(before)
  const a = after === undefined ? -1 : out.indexOf(after)
  out.splice(b >= 0 ? b : a >= 0 ? a + 1 : out.length, 0, id)
  return out
}
