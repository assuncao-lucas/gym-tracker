// Per-exercise progress: what one workout achieved for an exercise, and personal records.
import { estimatedOneRepMax, tenRepMax, volumeKg } from './calc'
import type { SetEntry } from './types'

type Lift = Pick<SetEntry, 'weightKg' | 'reps'>

/** One exercise in one finished workout. */
export interface Session {
  workoutId: string
  date: number // workout start, epoch ms
  sets: Lift[] // in order, only sets with reps > 0
}

export interface SessionSummary extends Session {
  /** Heaviest weight lifted, and the most reps done at that weight. */
  topWeightKg: number
  topWeightReps: number
  /** Best estimated one-rep max over the sets, and the set that gave it. */
  /** 0 and no set when no set with a load had MIN_RECORD_REPS reps (bodyweight has no 1RM). */
  bestE1rmKg: number
  bestE1rmSet?: Lift
  /** The most weight × reps in one set, and that set. */
  bestSetKg: number
  bestSet: Lift
  volumeKg: number
}

export const METRICS = ['e1rm', 'topWeight', 'bestSet', 'volume'] as const
export type Metric = (typeof METRICS)[number]

export function metricValue(s: SessionSummary, metric: Metric): number {
  return metric === 'e1rm' ? s.bestE1rmKg : metric === 'topWeight' ? s.topWeightKg : metric === 'bestSet' ? s.bestSetKg : s.volumeKg
}

/**
 * The fewest reps for a set to count for the estimated 10RM (its records, chart and hints): a few
 * reps estimate 10 poorly, and a heavy single is no progress to aim at.
 */
export const MIN_RECORD_REPS = 5

/** Returns undefined for a session with no completed sets. */
export function summarizeSession(session: Session): SessionSummary | undefined {
  const sets = session.sets.filter((s) => s.reps > 0)
  if (sets.length === 0) return undefined
  let top = sets[0]
  let best: Lift | undefined
  let bestSet = sets[0]
  for (const s of sets) {
    if (s.weightKg > top.weightKg || (s.weightKg === top.weightKg && s.reps > top.reps)) top = s
    if (s.weightKg > 0 && s.reps >= MIN_RECORD_REPS && (!best || estimatedOneRepMax(s.weightKg, s.reps) > estimatedOneRepMax(best.weightKg, best.reps))) best = s
    if (moreWork(s, bestSet)) bestSet = s
  }
  return {
    ...session,
    sets,
    topWeightKg: top.weightKg,
    topWeightReps: top.reps,
    bestE1rmKg: best ? estimatedOneRepMax(best.weightKg, best.reps) : 0,
    bestE1rmSet: best,
    bestSetKg: bestSet.weightKg * bestSet.reps,
    bestSet,
    volumeKg: volumeKg(sets),
  }
}

/** More weight × reps than the other set, or as much in more reps (0 kg × 24 beats 0 kg × 22). */
function moreWork(a: Lift, b: Lift): boolean {
  const wa = a.weightKg * a.reps
  const wb = b.weightKg * b.reps
  return wa > wb || (wa === wb && a.reps > b.reps)
}

/** Summaries in chronological order, skipping sessions with no completed sets. */
export function summarizeSessions(sessions: readonly Session[]): SessionSummary[] {
  return sessions
    .map(summarizeSession)
    .filter((s): s is SessionSummary => !!s)
    .sort((a, b) => a.date - b.date)
}

export interface PersonalRecords {
  heaviest?: { weightKg: number; reps: number; date: number }
  bestE1rm?: { valueKg: number; set: Lift; date: number }
  mostVolume?: { volumeKg: number; date: number }
  /** The most reps at each weight ever lifted, heaviest first. */
  reps?: RepsRecord[]
  /** The most weight × reps in one set. */
  bestSet?: { set: Lift; date: number }
}

/** The most reps done at a weight, and when. */
export interface RepsRecord {
  weightKg: number
  reps: number
  date: number
}

// A small tolerance so a float round-off never counts as a heavier load.
const EPS = 1e-9

const sameWeight = (a: number, b: number) => Math.abs(a - b) < EPS

/** The most reps at each weight with one more set. Heaviest first; ties keep the earliest. */
export function addRepsAt(list: readonly RepsRecord[], set: Lift, date: number): RepsRecord[] {
  if (set.reps <= 0) return [...list]
  const at = list.find((r) => sameWeight(r.weightKg, set.weightKg))
  if (at && at.reps >= set.reps) return [...list]
  return [...list.filter((r) => r !== at), { weightKg: set.weightKg, reps: set.reps, date }].sort((a, b) => b.weightKg - a.weightKg)
}

/**
 * The reps records still standing: a weight whose most reps were never matched with more weight
 * (65×11 drops out once 70×12 is done). Heaviest first, so the reps go up down the list.
 */
export function repsFrontier(list: readonly RepsRecord[] | undefined): RepsRecord[] {
  const out: RepsRecord[] = []
  for (const r of list ?? []) if (out.every((o) => o.reps < r.reps)) out.push(r)
  return out
}

/**
 * The reps record a set at this weight has to beat: the most reps done at it or heavier. Only at
 * a weight lifted before: a first time at a weight is no reps record (and a heavier one than ever
 * is a weight record instead).
 */
export function repsToBeat(list: readonly RepsRecord[] | undefined, weightKg: number): RepsRecord | undefined {
  const all = list ?? []
  if (!all.some((r) => sameWeight(r.weightKg, weightKg))) return undefined
  let best: RepsRecord | undefined
  for (const r of all) if (r.weightKg >= weightKg - EPS && (!best || r.reps > best.reps)) best = r
  return best
}

/**
 * The records after one more session, later than every one already in them. A new object: the
 * records given are left as they were, so a caller walking through the sessions in order can keep
 * the records before each one at no cost (linear, instead of recomputing them for every prefix).
 */
export function withSession(before: PersonalRecords, s: SessionSummary): PersonalRecords {
  const records = { ...before }
  const h = records.heaviest
  if (!h || s.topWeightKg > h.weightKg || (s.topWeightKg === h.weightKg && s.topWeightReps > h.reps)) {
    records.heaviest = { weightKg: s.topWeightKg, reps: s.topWeightReps, date: s.date }
  }
  if (s.bestE1rmSet && (!records.bestE1rm || s.bestE1rmKg > records.bestE1rm.valueKg)) {
    records.bestE1rm = { valueKg: s.bestE1rmKg, set: s.bestE1rmSet, date: s.date }
  }
  if (!records.mostVolume || s.volumeKg > records.mostVolume.volumeKg) {
    records.mostVolume = { volumeKg: s.volumeKg, date: s.date }
  }
  for (const set of s.sets) records.reps = addRepsAt(records.reps ?? [], set, s.date)
  if (!records.bestSet || moreWork(s.bestSet, records.bestSet.set)) {
    records.bestSet = { set: s.bestSet, date: s.date }
  }
  return records
}

/**
 * The record an exercise's card names: its estimated-10RM record, or for an exercise only ever done
 * without a load (no 10RM), the most reps done.
 */
export function headlineRecord(records: PersonalRecords): Lift | undefined {
  if (records.bestE1rm) return records.bestE1rm.set
  const h = records.heaviest
  return h && h.weightKg <= 0 ? { weightKg: h.weightKg, reps: h.reps } : undefined
}

/**
 * The records with the sets done so far in a workout (`date`: when it started), so a record set
 * earlier in the workout is the one to beat in its later sets. The records as they were when
 * nothing counts yet.
 */
export function withSets(records: PersonalRecords, sets: readonly Lift[], date: number): PersonalRecords {
  const session = summarizeSession({ workoutId: '', date, sets: [...sets] })
  return session ? withSession(records, session) : records
}

/** All-time bests over the sessions. Ties keep the earliest, which is when the record was set. */
export function personalRecords(summaries: readonly SessionSummary[]): PersonalRecords {
  return [...summaries].sort((a, b) => a.date - b.date).reduce(withSession, {})
}

/**
 * Each session in date order with the records from before it (empty before the first one), in one
 * pass over the sessions.
 */
export function withRecordsBefore(summaries: readonly SessionSummary[]): { session: SessionSummary; before: PersonalRecords }[] {
  let records: PersonalRecords = {}
  return [...summaries]
    .sort((a, b) => a.date - b.date)
    .map((session) => {
      const before = records
      records = withSession(records, session)
      return { session, before }
    })
}

export type PrKind = 'e1rm' | 'reps'

/**
 * The load that ties the best estimated 10RM at these reps, as the hints show it (to 0.01 kg):
 * only a heavier load beats the record, so doing exactly the load a hint shows is never one, even
 * when rounding put it a hair above the exact tie.
 */
export function recordTieKg(bestE1rmKg: number, reps: number): number {
  return Math.round((bestE1rmKg / (1 + reps / 30)) * 100) / 100
}

/**
 * Which sets of a workout beat the records so far: the best estimated 10RM ever, from a set of at
 * least MIN_RECORD_REPS reps (a heavier load alone is no record: 10×10 → 15×2 is not progress),
 * or more reps than ever at that weight or heavier, at a weight lifted before (a reps record:
 * 65×10 → 65×11, but not 65×11 after 70×12, nor a first time at a weight). Earlier sets of the
 * same workout count, so only the set that actually raised a record is marked. Nothing is marked
 * without previous history: a first session is not a record, nor is the first set of enough reps.
 */
export function markPersonalRecords(sets: readonly Lift[], before: PersonalRecords): PrKind[][] {
  if (!before.heaviest) return sets.map(() => [])
  let bestE1rm = before.bestE1rm?.valueKg
  let repsAt = before.reps ?? []
  return sets.map((s) => {
    const kinds: PrKind[] = []
    if (s.reps <= 0) return kinds
    if (s.weightKg > 0 && s.reps >= MIN_RECORD_REPS) {
      const e1rm = estimatedOneRepMax(s.weightKg, s.reps)
      // A small tolerance so a float round-off is never shown as a record.
      if (bestE1rm !== undefined && e1rm > bestE1rm + EPS && s.weightKg > recordTieKg(bestE1rm, s.reps) + EPS) kinds.push('e1rm')
      if (bestE1rm === undefined || e1rm > bestE1rm) bestE1rm = e1rm
    }
    const toBeat = repsToBeat(repsAt, s.weightKg)
    if (toBeat && s.reps > toBeat.reps) kinds.push('reps')
    repsAt = addRepsAt(repsAt, s, 0)
    return kinds
  })
}

/** The workouts in which this exercise set a new estimated-10RM or reps record (never the first one). */
export function recordWorkoutIds(summaries: readonly SessionSummary[]): Set<string> {
  const ids = new Set<string>()
  for (const { session, before } of withRecordsBefore(summaries)) {
    if (markPersonalRecords(session.sets, before).some((k) => k.length > 0)) ids.add(session.workoutId)
  }
  return ids
}

/**
 * The fewest reps at each weight that would beat the best estimated 1RM (a new record):
 * the smallest r with w × (1 + r/30) > best. Weights needing more than `maxReps` are left out,
 * and so are weights so heavy that fewer than MIN_RECORD_REPS would do (no near-maximal sets).
 */
export function recordTargets(
  bestE1rmKg: number,
  weightsKg: readonly number[],
  maxReps = 15,
): { weightKg: number; reps: number }[] {
  const targets: { weightKg: number; reps: number }[] = []
  for (const w of new Set(weightsKg)) {
    if (w <= 0) continue
    const reps = Math.floor(30 * (bestE1rmKg / w - 1) + 1e-9) + 1
    if (reps >= MIN_RECORD_REPS && reps <= maxReps) targets.push({ weightKg: w, reps })
  }
  return targets
}

/**
 * Ways to beat the best estimated 1RM: one for each number of reps the sets have (in set order,
 * MIN_RECORD_REPS or more: fewer make no record), the load that ties the record at those reps,
 * marked `above` (any load above it beats it). With no such sets, up to `count` ways from the
 * record's weight: more reps at it, or a plate step or two above it (recordTargets), one per load.
 */
export function recordHints(
  bestE1rmKg: number,
  setReps: readonly number[],
  baseKg: number,
  stepKg: number,
  count = 3,
  maxReps = 15,
): { weightKg: number; reps: number; above?: boolean }[] {
  // the load that reaches the record at these reps: anything above it beats it
  const atSets = [...new Set(setReps.filter((r) => r >= MIN_RECORD_REPS))].map((reps) => ({
    weightKg: recordTieKg(bestE1rmKg, reps),
    reps,
    above: true,
  }))
  if (atSets.length) return atSets
  return recordTargets(bestE1rmKg, [baseKg, baseKg + stepKg, baseKg + 2 * stepKg], maxReps).slice(0, count)
}

/** A value on the start screen's log sheet: a load, or a set (load × reps) for a reps record. */
export interface NoteValue {
  weightKg: number
  /** Set for a reps record (a better estimated 1RM without a heavier load). */
  reps?: number
}

/** An exercise's latest records, as the start screen's log sheet writes them. */
export interface Progression {
  exerciseId: string
  /** The value before the records, then each record, oldest first. */
  values: NoteValue[]
  /** When the last record was set (workout start, epoch ms). */
  lastRaiseAt: number
}

/**
 * What the start screen needs of one exercise's history, small enough to keep between visits (see
 * the stats cache in data/statsCache.ts) instead of reading every set again: the record sessions,
 * what each of them beat, and its latest run of records.
 */
export interface ExerciseDigest {
  /** When each session that set a record (as recordWorkoutIds: never the first one) took place. */
  recordDates: number[]
  /** The workouts of those sessions, in the same order (History's record tags and stars). */
  recordWorkoutIds: string[]
  /** What each of those sessions beat, in the same order (the week's summary). */
  records: SessionRecord[]
  /** The latest run of records of the same kind (see recentProgressions). */
  progression?: { values: NoteValue[]; lastRaiseAt: number }
}

/**
 * A session's record: its best set of the 10RM record when it raised that, or else of the reps
 * record, and the set that was the record before.
 */
export interface SessionRecord {
  date: number
  kind: PrKind
  before: Lift
  now: Lift
}

/** One exercise's digest from its sessions (in any order), its progression up to `steps` values. */
export function exerciseDigest(summaries: readonly SessionSummary[], steps = 3): ExerciseDigest {
  const recordDates: number[] = []
  const recordWorkoutIds: string[] = []
  const sessionRecords: SessionRecord[] = []
  const events: { kind: PrKind; before: NoteValue; now: NoteValue; at: number }[] = []
  const lift = (l: Lift) => ({ weightKg: l.weightKg, reps: l.reps })
  const all = withRecordsBefore(summaries)
  for (const { session: s, before: records } of all) {
    const marks = markPersonalRecords(s.sets, records)
    if (marks.some((k) => k.length > 0)) {
      recordDates.push(s.date)
      recordWorkoutIds.push(s.workoutId)
    }
    if (marks.some((k) => k.includes('e1rm')) && records.bestE1rm) {
      const best = s.sets.filter((_, j) => marks[j].includes('e1rm')).at(-1)!
      sessionRecords.push({ date: s.date, kind: 'e1rm', before: lift(records.bestE1rm.set), now: lift(best) })
      events.push({ kind: 'e1rm', before: lift(records.bestE1rm.set), now: lift(best), at: s.date })
    } else if (marks.some((k) => k.includes('reps'))) {
      const at = marks.findLastIndex((k) => k.includes('reps'))
      const best = s.sets[at]
      const beaten = repsToBeat(records.reps, best.weightKg)
      // at a weight first lifted in this session, the record it beat was set earlier in it
      const before = beaten ?? repsToBeat(s.sets.slice(0, at).reduce((list, x) => addRepsAt(list, x, 0), records.reps ?? []), best.weightKg)
      if (before) sessionRecords.push({ date: s.date, kind: 'reps', before: lift(before), now: lift(best) })
      if (beaten) events.push({ kind: 'reps', before: { weightKg: beaten.weightKg, reps: beaten.reps }, now: { weightKg: best.weightKg, reps: best.reps }, at: s.date })
    }
  }
  const digest: ExerciseDigest = {
    recordDates,
    recordWorkoutIds,
    records: sessionRecords,
  }
  const last = events.at(-1)
  if (last) {
    let first = events.length - 1
    while (first > 0 && events[first - 1].kind === last.kind) first--
    const run = events.slice(first)
    digest.progression = { values: [run[0].before, ...run.map((e) => e.now)].slice(-steps), lastRaiseAt: last.at }
  }
  return digest
}

/**
 * The exercises with the most recent records, for the start screen's log sheet, by the same rules as
 * the workout summary: a better estimated 10RM, or else a reps record (40×8 → 40×10). Each gets its
 * latest run of records of the same kind: the value before it, then up to `steps` values in all.
 * Newest record first; never the first session.
 */
export function recentProgressions(
  summariesByExercise: ReadonlyMap<string, readonly SessionSummary[]>,
  max = 3,
  steps = 3,
): Progression[] {
  const digests = new Map([...summariesByExercise].map(([id, summaries]) => [id, exerciseDigest(summaries, steps)]))
  return progressionsFromDigests(digests, max)
}

/** recentProgressions from the exercises' digests. */
export function progressionsFromDigests(digests: ReadonlyMap<string, ExerciseDigest>, max = 3): Progression[] {
  const result: Progression[] = []
  for (const [exerciseId, { progression }] of digests) if (progression) result.push({ exerciseId, ...progression })
  return result.sort((a, b) => b.lastRaiseAt - a.lastRaiseAt).slice(0, max)
}

/** What a week of training achieved, for the start screen's summary line. */
export interface WeekProgress {
  /** Finished workouts started in the week. */
  workouts: number
  /** Exercise sessions in the week that set a record (as recordWorkoutIds: never the first one). */
  records: number
}

/**
 * The progress of the week [from, to): workouts and records. `workoutStarts`
 * are the start times of all finished workouts; the summaries are every exercise's sessions.
 */
export function weekProgress(
  summariesByExercise: ReadonlyMap<string, readonly SessionSummary[]>,
  workoutStarts: readonly number[],
  from: number,
  to: number,
): WeekProgress {
  const digests = new Map([...summariesByExercise].map(([id, summaries]) => [id, exerciseDigest(summaries)]))
  return weekProgressFromDigests(digests, workoutStarts, from, to)
}

/** weekProgress from the exercises' digests. */
export function weekProgressFromDigests(
  digests: ReadonlyMap<string, ExerciseDigest>,
  workoutStarts: readonly number[],
  from: number,
  to: number,
): WeekProgress {
  const inWeek = (ms: number) => ms >= from && ms < to
  let records = 0
  for (const digest of digests.values()) records += digest.recordDates.filter(inWeek).length
  return { workouts: workoutStarts.filter(inWeek).length, records }
}

/** A record of the week's summary. */
export interface WeekRecord extends SessionRecord {
  exerciseId: string
  /** The estimated 10RM (kg) of the record before and of the new one. */
  fromKg: number
  toKg: number
}

/**
 * The records set in [from, to), one per exercise and session (as weekProgress counts them): those
 * of the 10RM first, the largest rise first, then the reps records, most reps gained first.
 */
export function weekRecordsFromDigests(digests: ReadonlyMap<string, ExerciseDigest>, from: number, to: number): WeekRecord[] {
  const tenRm = (l: Lift) => tenRepMax(estimatedOneRepMax(l.weightKg, l.reps))
  const list: WeekRecord[] = []
  for (const [exerciseId, { records }] of digests)
    for (const r of records) if (r.date >= from && r.date < to) list.push({ ...r, exerciseId, fromKg: tenRm(r.before), toKg: tenRm(r.now) })
  const gain = (r: WeekRecord) => (r.kind === 'e1rm' ? r.toKg - r.fromKg : r.now.reps - r.before.reps)
  return list.sort((a, b) => (a.kind === b.kind ? gain(b) - gain(a) || a.date - b.date : a.kind === 'e1rm' ? -1 : 1))
}
