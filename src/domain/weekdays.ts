import { MUSCLE_GROUPS, type Exercise, type MuscleGroup, type Routine } from './types'

/** Days of the week as Date.getDay numbers: 0 Sunday … 6 Saturday. */

/** The week starting on Sunday, as Date.getDay counts it. */
export const WEEK_FROM_SUNDAY = [0, 1, 2, 3, 4, 5, 6] as const

/** The week as shown, Monday first. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

/** Days of the week (0–6, sorted, no repeats) from untrusted data; undefined when there are none. */
export function safeWeekdays(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined
  const days = [...new Set(value.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
  return days.length ? days : undefined
}

/** A day's name in a language, e.g. weekdayName('pt-BR', 1) → "segunda-feira". */
export function weekdayName(lang: string, day: number, width: 'long' | 'short' = 'long'): string {
  // 2026-01-04 was a Sunday
  return new Intl.DateTimeFormat(lang, { weekday: width, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 4 + day)))
}

/** The start of a day, local time, in ms. */
export function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** The days something is planned for, every week or until a day: a routine's, or the cardio's. */
export type DayPlan = Pick<Routine, 'weekdays' | 'planUntil'>

/** The cardio's plan from where it is stored (as text); undefined when there is none. */
export function parseDayPlan(text: string | null): DayPlan | undefined {
  try {
    const value = JSON.parse(text ?? 'null') as { weekdays?: unknown; planUntil?: unknown } | null
    const weekdays = safeWeekdays(value?.weekdays)
    if (!weekdays) return undefined
    const until = value?.planUntil
    return { weekdays, ...(typeof until === 'number' && { planUntil: until }) }
  } catch {
    return undefined
  }
}

/** Whether a weekly plan still runs on the given day. */
export function planRuns(routine: DayPlan, now: number): boolean {
  return !!routine.weekdays?.length && (routine.planUntil === undefined || startOfDay(now) <= routine.planUntil)
}

/** The routines planned for the given day (today by default). */
export function routinesForDay<T extends DayPlan>(routines: readonly T[], now = Date.now()): T[] {
  const day = new Date(now).getDay()
  return routines.filter((r) => planRuns(r, now) && r.weekdays!.includes(day))
}

/** The muscle groups a routine works, in the app's order ("other" last). */
export function routineGroups(routine: Routine, exerciseById: ReadonlyMap<string, Exercise>): MuscleGroup[] {
  const groups = new Set(routine.exerciseIds.map((id) => exerciseById.get(id)?.muscleGroup).filter((g): g is MuscleGroup => !!g))
  return MUSCLE_GROUPS.filter((g) => groups.has(g))
}

/**
 * The routine list filtered by muscle group: the groups the routines work (in the app's order),
 * the group shown (none when the chosen one is no longer there) and the routines under it.
 */
export function filterByGroup(routines: readonly Routine[], exerciseById: ReadonlyMap<string, Exercise>, group: MuscleGroup | undefined) {
  const groupsOf = new Map(routines.map((r) => [r.id, routineGroups(r, exerciseById)]))
  const groups = MUSCLE_GROUPS.filter((g) => routines.some((r) => groupsOf.get(r.id)!.includes(g)))
  const shown = group && groups.includes(group) ? group : undefined
  return { groups, shown, routines: shown ? routines.filter((r) => groupsOf.get(r.id)!.includes(shown)) : [...routines] }
}

/** The first day of the week in a language: Monday for French and Spanish, else Sunday (as the calendar shows it). */
export function weekStartFor(lang: string): 0 | 1 {
  return lang === 'fr' || lang === 'es' ? 1 : 0
}

/** The start of the week holding `ms`, local time, in ms; `weekStart` 0 = Sunday, 1 = Monday. */
export function startOfWeek(ms: number, weekStart: 0 | 1): number {
  const d = new Date(startOfDay(ms))
  d.setDate(d.getDate() - ((d.getDay() - weekStart + 7) % 7))
  return d.getTime()
}

/** `ms` moved by whole days, local time (so a daylight-saving change keeps it at midnight). */
export function addDays(ms: number, days: number): number {
  const d = new Date(ms)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

/** How many workouts the weekly plans hold in the week starting at `weekStartMs`: one per routine per planned day. */
export function plannedInWeek(routines: readonly DayPlan[], weekStartMs: number): number {
  let count = 0
  for (let i = 0; i < 7; i++) count += routinesForDay(routines, addDays(weekStartMs, i)).length
  return count
}
