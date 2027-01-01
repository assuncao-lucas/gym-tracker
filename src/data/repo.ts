// All reads and writes of app data go through here, so the UI never touches Dexie
// directly and the storage can be swapped (e.g. SQLite in a native app) later.
import { isDone, type Exercise, type ExerciseTarget, type MuscleGroup, type Routine, type SetEntry, type Workout, type WorkoutExercise } from '../domain/types'
import type { Ride } from '../domain/ride'
import { planMerge, type BackupData, type MergePlan } from '../domain/backup'
import { exerciseDigest, progressionsFromDigests, summarizeSessions, weekProgressFromDigests, weekRecordsFromDigests, type ExerciseDigest, type Progression, type Session, type SessionSummary, type WeekProgress, type WeekRecord } from '../domain/progress'
import { addDays, plannedInWeek, startOfWeek } from '../domain/weekdays'
import { planSets } from '../domain/planSets'
import { setsToSave, type PastExercise } from '../domain/pastWorkout'
import { programSummary, type ProgramSummary, type ProgramWorkout } from '../domain/programSummary'
import { summarizeWorkout, type WorkoutSummary } from '../domain/summary'
import { volumeKg } from '../domain/calc'
import { planChanges, targetFromSets, type PlanChange } from '../domain/planUpdate'
import { dropWeight, groupsFromLinks, linksFromGroups, linksFromSupersetIds, supersetIdsFor } from '../domain/superset'
import { findExerciseNamed } from '../i18n/translate'
import { newId, withoutPending, type GymDB } from './db'
import { clearDirty, dirtySnapshot } from './statsCache'

const alive = <T extends { deletedAt?: number }>(r: T | undefined): r is T => !!r && !r.deletedAt
/** A ride deleted for good: only its empty row is left. */
const isErased = (r: Ride) => r.distanceM === 0 && r.track.length === 0
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order

/**
 * Runs `fn` outside any Dexie live query (from a timer, which Dexie's zones do not follow): a live
 * query may not write, and what it reads there does not make it rerun.
 */
function outsideLiveQuery<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => setTimeout(() => fn().then(resolve, reject)))
}

/** A week's training, added up. */
export interface WeekTotals {
  workouts: number
  sets: number
  volumeKg: number
}

/** One week of training, for its summary screen. */
export interface WeekSummary {
  from: number
  totals: WeekTotals
  records: WeekRecord[]
  /** The week's finished workouts, oldest first. */
  workouts: { workout: Workout; routineIds: string[]; sets: number }[]
  /** Whether any workout was done before this week. */
  earlier: boolean
}

export class Repo {
  readonly db: GymDB
  constructor(db: GymDB) {
    this.db = db
  }

  // ---- exercises ----------------------------------------------------------

  async listExercises(): Promise<Exercise[]> {
    return (await this.db.exercises.toArray()).filter(alive)
  }

  /**
   * A new exercise, unless one with the same name exists already (in any language, ignoring case
   * and accents): then that one, so a double tap on Create, or a sheet naming a new exercise twice,
   * never makes two. The forms say so before; this is the last guard.
   */
  async createExercise(input: { name: string; muscleGroup: MuscleGroup }): Promise<Exercise> {
    return (await this.exerciseNamedOrNew(input)).exercise
  }

  /** As createExercise, telling whether it was made now (`isNew`) or already there. */
  async exerciseNamedOrNew(input: { name: string; muscleGroup: MuscleGroup }): Promise<{ exercise: Exercise; isNew: boolean }> {
    const name = input.name.trim()
    // in one transaction, so two calls at once see each other
    return this.db.transaction('rw', this.db.exercises, async () => {
      const existing = findExerciseNamed((await this.db.exercises.toArray()).filter(alive), name)
      if (existing) return { exercise: existing, isNew: false }
      const now = Date.now()
      const exercise: Exercise = { id: newId(), name, muscleGroup: input.muscleGroup, createdAt: now, updatedAt: now }
      await this.db.exercises.add(exercise)
      return { exercise, isNew: true }
    })
  }

  async updateExercise(id: string, patch: Partial<Pick<Exercise, 'name' | 'muscleGroup' | 'archived'>>) {
    await this.db.exercises.update(id, { ...patch, updatedAt: Date.now() })
  }

  /** How many workouts and routines use an exercise (what a merge would move). */
  async exerciseUsage(exerciseId: string): Promise<{ workouts: number; routines: number }> {
    const entries = (await this.db.workoutExercises.where({ exerciseId }).toArray()).filter(alive)
    const workouts = (await this.db.workouts.bulkGet([...new Set(entries.map((we) => we.workoutId))])).filter(alive)
    const routines = (await this.listRoutines()).filter((r) => r.exerciseIds.includes(exerciseId))
    return { workouts: workouts.length, routines: routines.length }
  }

  /**
   * Merges two exercises that are the same one: everything recorded or planned for `fromId` moves
   * to `intoId`, which keeps its name, and `fromId` is deleted. A workout with both gets one entry
   * (the sets of `fromId` after the others); a routine with both keeps the first one's place and
   * prescription. A built-in exercise is never merged away into one of the user's; merged into
   * another built-in, it is archived instead of deleted (its key stays, and it can be restored).
   * Only exercises of the same muscle group merge.
   */
  async mergeExercises(fromId: string, intoId: string): Promise<void> {
    const tables = [this.db.exercises, this.db.workouts, this.db.workoutExercises, this.db.sets, this.db.routines]
    await this.db.transaction('rw', tables, async () => {
      const [from, into] = await this.db.exercises.bulkGet([fromId, intoId])
      if (fromId === intoId || !alive(from) || !alive(into)) throw new Error('Cannot merge these exercises')
      if (from.builtinKey && !into.builtinKey) throw new Error('A built-in exercise cannot be merged away')
      if (from.muscleGroup !== into.muscleGroup) throw new Error('Only exercises of the same muscle group merge')
      const now = Date.now()

      for (const we of (await this.db.workoutExercises.where({ exerciseId: fromId }).toArray()).filter(alive)) {
        const twin = (await this.db.workoutExercises.where({ workoutId: we.workoutId }).toArray()).find(
          (x) => alive(x) && x.exerciseId === intoId,
        )
        if (!twin) {
          await this.db.workoutExercises.update(we.id, { exerciseId: intoId, updatedAt: now })
          continue
        }
        const twinSets = (await this.db.sets.where({ workoutExerciseId: twin.id }).toArray()).filter(alive)
        let order = twinSets.reduce((max, s) => Math.max(max, s.order + 1), 0)
        const own = (await this.db.sets.where({ workoutExerciseId: we.id }).toArray()).filter(alive).sort(byOrder)
        for (const s of own) await this.db.sets.update(s.id, { workoutExerciseId: twin.id, exerciseId: intoId, order: order++, updatedAt: now })
        await this.db.workoutExercises.update(we.id, { deletedAt: now, updatedAt: now })
      }
      await this.db.sets
        .where({ exerciseId: fromId })
        .filter(alive)
        .modify({ exerciseId: intoId, updatedAt: now })

      for (const r of await this.listRoutines()) {
        if (!r.exerciseIds.includes(fromId)) continue
        const rename = (id: string) => (id === fromId ? intoId : id)
        const exerciseIds = [...new Set(r.exerciseIds.map(rename))]
        const targets: Record<string, ExerciseTarget> = {}
        for (const id of r.exerciseIds) {
          const target = r.targets?.[id]
          if (target && !targets[rename(id)]) targets[rename(id)] = target
        }
        const groups = r.supersets?.map((g) => [...new Set(g.map(rename))])
        const supersets = groupsFromLinks(exerciseIds, linksFromGroups(exerciseIds, groups))
        const imported = r.importedExerciseIds?.filter((id) => id !== fromId)
        await this.db.routines.put({
          ...r,
          exerciseIds,
          targets: Object.keys(targets).length ? targets : undefined,
          supersets: supersets.length ? supersets : undefined,
          importedExerciseIds: imported?.length ? imported : undefined,
          updatedAt: now,
        })
      }

      // the kept exercise stays visible unless both were archived
      await this.db.exercises.update(intoId, { archived: into.archived && from.archived ? true : undefined, updatedAt: now })
      // a built-in merged into another stays in the catalogue, archived, with nothing left in it
      if (from.builtinKey) await this.db.exercises.update(fromId, { archived: true, updatedAt: now })
      else await this.db.exercises.update(fromId, { deletedAt: now, updatedAt: now })
    })
  }

  // ---- workouts -----------------------------------------------------------

  async activeWorkout(): Promise<Workout | undefined> {
    const all = await this.db.workouts.toArray()
    return all.filter((w) => alive(w) && w.finishedAt === undefined).sort((a, b) => b.startedAt - a.startedAt)[0]
  }

  async finishedWorkouts(): Promise<Workout[]> {
    // one read, sorted here: walking the index backwards goes row by row, slow in Safari
    const all = await this.db.workouts.toArray()
    return all.filter((w) => alive(w) && w.finishedAt !== undefined).sort((a, b) => b.startedAt - a.startedAt)
  }

  /**
   * The workouts finished since `since` (epoch ms), oldest first, each with the routines it was
   * loaded from and its exercises in order.
   */
  async finishedSince(since: number): Promise<{ workout: Workout; routineIds: string[]; exerciseIds: string[] }[]> {
    const workouts = (await this.db.workouts.where('startedAt').aboveOrEqual(since).toArray())
      .filter((w) => alive(w) && w.finishedAt !== undefined)
      .sort((a, b) => a.startedAt - b.startedAt)
    return Promise.all(
      workouts.map(async (workout) => {
        const wes = (await this.db.workoutExercises.where({ workoutId: workout.id }).toArray()).filter(alive).sort(byOrder)
        return {
          workout,
          routineIds: [...new Set(wes.map((we) => we.routineId).filter((id): id is string => !!id))],
          exerciseIds: wes.map((we) => we.exerciseId),
        }
      }),
    )
  }

  /** A workout's routines (those it was loaded from) and how many of its sets are done, of all. */
  async workoutState(workoutId: string): Promise<{ routineIds: string[]; done: number; total: number }> {
    const [wes, sets] = await Promise.all([
      this.db.workoutExercises.where({ workoutId }).toArray(),
      this.db.sets.where({ workoutId }).toArray(),
    ])
    const live = sets.filter(alive)
    return {
      routineIds: [...new Set(wes.filter(alive).sort(byOrder).map((we) => we.routineId).filter((id): id is string => !!id))],
      done: live.filter(isDone).length,
      total: live.length,
    }
  }

  /** Returns the workout in progress, starting one if there is none. */
  async startWorkout(): Promise<Workout> {
    return this.db.transaction('rw', this.db.workouts, async () => {
      const active = await this.activeWorkout()
      if (active) return active
      const now = Date.now()
      const workout: Workout = { id: newId(), startedAt: now, updatedAt: now }
      await this.db.workouts.add(workout)
      return workout
    })
  }

  /**
   * Finishes a workout. Sets not ticked off as done (or left at 0 reps) are dropped; a workout
   * with no done sets is discarded.
   */
  async finishWorkout(workoutId: string): Promise<'finished' | 'discarded'> {
    return this.db.transaction('rw', [this.db.workouts, this.db.workoutExercises, this.db.sets], async () => {
      const now = Date.now()
      const sets = (await this.db.sets.where({ workoutId }).toArray()).filter(alive)
      const empty = sets.filter((s) => !isDone(s))
      await Promise.all(empty.map((s) => this.db.sets.update(s.id, { deletedAt: now, updatedAt: now })))
      if (sets.length === empty.length) {
        await this.deleteWorkout(workoutId)
        return 'discarded'
      }
      await this.db.workouts.update(workoutId, { finishedAt: now, updatedAt: now })
      return 'finished'
    })
  }

  async deleteWorkout(workoutId: string) {
    const now = Date.now()
    const gone = { deletedAt: now, updatedAt: now }
    await this.db.transaction('rw', [this.db.workouts, this.db.workoutExercises, this.db.sets], async () => {
      await this.db.workouts.update(workoutId, gone)
      // what is still there: sets dropped earlier (left undone at the end) keep their own time, so
      // restoring the workout from the trash does not bring them back
      await this.db.workoutExercises.where({ workoutId }).filter(alive).modify(gone)
      await this.db.sets.where({ workoutId }).filter(alive).modify(gone)
    })
  }

  /**
   * The trash: finished workouts deleted since `since` (epoch ms), the latest deleted first, each
   * with what its deletion took (the exercises in order and the sets done). A workout discarded
   * with no set done, or one never finished, is not in it.
   */
  async deletedWorkouts(since: number): Promise<{ workout: Workout; exerciseIds: string[]; sets: number }[]> {
    const gone = (await this.db.workouts.toArray()).filter(
      (w) => w.deletedAt !== undefined && w.deletedAt >= since && w.finishedAt !== undefined,
    )
    if (gone.length === 0) return []
    const ids = gone.map((w) => w.id)
    const [wes, sets] = await Promise.all([
      this.db.workoutExercises.where('workoutId').anyOf(ids).toArray(),
      this.db.sets.where('workoutId').anyOf(ids).toArray(),
    ])
    return gone
      .map((workout) => {
        // what went with it: deleted at the same moment (sets left empty at its end went earlier)
        const took = <T extends { workoutId: string; deletedAt?: number }>(r: T) => r.workoutId === workout.id && r.deletedAt === workout.deletedAt
        const done = sets.filter((s) => took(s) && isDone(s))
        const exerciseIds = [...new Set(wes.filter(took).sort(byOrder).map((we) => we.exerciseId))].filter((id) =>
          done.some((s) => s.exerciseId === id),
        )
        return { workout, exerciseIds, sets: done.length }
      })
      .filter((d) => d.sets > 0)
      .sort((a, b) => b.workout.deletedAt! - a.workout.deletedAt!)
  }

  /** Brings a deleted workout back (see deletedWorkouts): it, its exercises and its sets. */
  async restoreWorkout(workoutId: string): Promise<void> {
    await this.db.transaction('rw', [this.db.workouts, this.db.workoutExercises, this.db.sets], async () => {
      const workout = await this.db.workouts.get(workoutId)
      if (!workout?.deletedAt) return
      const gone = workout.deletedAt
      // only sets done: workouts deleted before the trash also stamped those dropped undone at the end
      const sets = this.db.sets.where({ workoutId }).filter((s) => s.deletedAt === gone && isDone(s))
      if ((await sets.count()) === 0) return // deleted for good: nothing to bring back
      const back = { deletedAt: undefined, updatedAt: Date.now() }
      await this.db.workoutExercises.where({ workoutId }).filter((we) => we.deletedAt === gone).modify(back)
      await sets.modify(back)
      await this.db.workouts.update(workoutId, back)
    })
  }

  /**
   * Deletes for good workouts in the trash: what they held (loads, reps, notes) is erased. Their
   * rows stay, empty and deleted, as the sync needs them to carry this to the account's other phones
   * (the server keeps no deletes); with no set left done, they are no longer in the trash.
   */
  async purgeWorkouts(workoutIds: readonly string[]): Promise<void> {
    await this.db.transaction('rw', [this.db.workouts, this.db.sets], async () => {
      const now = Date.now()
      for (const workoutId of workoutIds) {
        const workout = await this.db.workouts.get(workoutId)
        if (!workout?.deletedAt) continue // only from the trash
        await this.db.sets.where({ workoutId }).modify({ weightKg: 0, reps: 0, updatedAt: now })
        await this.db.workouts.update(workoutId, { notes: undefined, updatedAt: now })
      }
    })
  }

  async deleteRide(rideId: string): Promise<void> {
    const now = Date.now()
    await this.db.rides.update(rideId, { deletedAt: now, updatedAt: now })
  }

  /** The bike rides in the trash, as deletedWorkouts. */
  async deletedRides(since: number): Promise<Ride[]> {
    return (await this.db.rides.toArray())
      .filter((r) => r.deletedAt !== undefined && r.deletedAt >= since && !isErased(r))
      .sort((a, b) => b.deletedAt! - a.deletedAt!)
  }

  async restoreRide(rideId: string): Promise<void> {
    const ride = await this.db.rides.get(rideId)
    if (ride?.deletedAt && !isErased(ride)) await this.db.rides.update(rideId, { deletedAt: undefined, updatedAt: Date.now() })
  }

  /** Deletes for good rides in the trash: the route and the numbers are erased, as purgeWorkouts. */
  async purgeRides(rideIds: readonly string[]): Promise<void> {
    const erased = { track: [], distanceM: 0, movingMs: 0, gapM: 0, updatedAt: Date.now() }
    await this.db.rides.where('id').anyOf(rideIds).filter((r) => r.deletedAt !== undefined).modify(erased)
  }

  async workoutExercises(workoutId: string): Promise<WorkoutExercise[]> {
    return (await this.db.workoutExercises.where({ workoutId }).toArray()).filter(alive).sort(byOrder)
  }

  /**
   * A workout as a routine to save: all its exercises in order (each once) and its supersets, each
   * prescribed as it was done (sets, reps, loads, drops), with those that had no set done (kept,
   * but pointed out). Also whether every exercise came from a saved routine (then saving it again
   * would only copy that routine).
   */
  async routineDraftFromWorkout(workoutId: string): Promise<{
    exerciseIds: string[]
    supersets: string[][]
    targets: Record<string, ExerciseTarget>
    notDone: string[]
    fromRoutines: boolean
  }> {
    const [wes, sets] = await Promise.all([this.workoutExercises(workoutId), this.workoutSets(workoutId)])
    const doneExercises = new Set(sets.filter(isDone).map((s) => s.exerciseId))
    const seen = new Set<string>()
    const unique = wes.filter((we) => !seen.has(we.exerciseId) && !!seen.add(we.exerciseId))
    const exerciseIds = unique.map((we) => we.exerciseId)
    return {
      exerciseIds,
      supersets: groupsFromLinks(exerciseIds, linksFromSupersetIds(unique)),
      targets: Object.fromEntries(
        unique.flatMap((we) => {
          const target = targetFromSets(sets.filter((s) => s.workoutExerciseId === we.id), we.target)
          return target ? [[we.exerciseId, target]] : []
        }),
      ),
      notDone: exerciseIds.filter((id) => !doneExercises.has(id)),
      fromRoutines: wes.length > 0 && wes.every((we) => we.routineId !== undefined),
    }
  }

  async workoutSets(workoutId: string): Promise<SetEntry[]> {
    return (await this.db.sets.where({ workoutId }).toArray()).filter(alive).sort(byOrder)
  }

  /** Exercises and sets of several workouts at once (for the history list), each in order. */
  async workoutContents(workoutIds: string[]): Promise<{ workoutExercises: WorkoutExercise[]; sets: SetEntry[] }> {
    // for many workouts (History asks for all of them), one read of the whole table and a filter is
    // far faster than an index lookup per workout
    const ids = new Set(workoutIds)
    const many = workoutIds.length > 50
    const [workoutExercises, sets] = await Promise.all([
      many ? this.db.workoutExercises.toArray() : this.db.workoutExercises.where('workoutId').anyOf(workoutIds).toArray(),
      many ? this.db.sets.toArray() : this.db.sets.where('workoutId').anyOf(workoutIds).toArray(),
    ])
    const wanted = <T extends { workoutId: string; deletedAt?: number }>(r: T) => alive(r) && ids.has(r.workoutId)
    return { workoutExercises: workoutExercises.filter(wanted).sort(byOrder), sets: sets.filter(wanted).sort(byOrder) }
  }

  /** Adds an exercise to a workout; returns the existing entry if it is already there. */
  async addExerciseToWorkout(workoutId: string, exerciseId: string): Promise<WorkoutExercise> {
    return this.db.transaction('rw', this.db.workoutExercises, async () => {
      const current = await this.workoutExercises(workoutId)
      const existing = current.find((we) => we.exerciseId === exerciseId)
      if (existing) return existing
      const we: WorkoutExercise = {
        id: newId(),
        workoutId,
        exerciseId,
        order: current.length ? current[current.length - 1].order + 1 : 0,
        updatedAt: Date.now(),
      }
      await this.db.workoutExercises.add(we)
      return we
    })
  }

  /** Adds an exercise to the workout in progress, starting a workout if needed. */
  async addExerciseToActiveWorkout(exerciseId: string): Promise<WorkoutExercise> {
    const workout = await this.startWorkout()
    return this.addExerciseToWorkout(workout.id, exerciseId)
  }

  /** Puts a workout's exercises in this order (ids not given keep their place after them). */
  async reorderWorkoutExercises(workoutId: string, ids: readonly string[]) {
    await this.db.transaction('rw', this.db.workoutExercises, async () => {
      const all = await this.workoutExercises(workoutId)
      const rank = new Map(ids.map((id, i) => [id, i]))
      const ordered = [...all].sort((a, b) => (rank.get(a.id) ?? ids.length + a.order) - (rank.get(b.id) ?? ids.length + b.order))
      const now = Date.now()
      for (const [order, we] of ordered.entries()) {
        if (we.order !== order) await this.db.workoutExercises.update(we.id, { order, updatedAt: now })
      }
    })
  }

  /**
   * Takes an exercise out of its superset; the others stay together. It goes right after them (or
   * stays put when first or last), on its own.
   */
  async leaveSuperset(workoutExerciseId: string) {
    await this.db.transaction('rw', this.db.workoutExercises, async () => {
      const we = await this.db.workoutExercises.get(workoutExerciseId)
      if (!alive(we)) return
      const all = await this.workoutExercises(we.workoutId)
      const i = all.findIndex((x) => x.id === workoutExerciseId)
      const links = linksFromSupersetIds(all)
      if (i < 0 || !(links[i - 1] || links[i])) return
      let last = i
      while (links[last]) last++
      const ordered = all.filter((x) => x.id !== workoutExerciseId)
      // first in its superset: it stays first, before the others; otherwise right after them
      const at = links[i - 1] ? last : i
      ordered.splice(at, 0, all[i])
      const newLinks = linksFromSupersetIds(ordered)
      if (at > 0) newLinks[at - 1] = false
      if (at < newLinks.length) newLinks[at] = false
      const ids = supersetIdsFor(ordered, newLinks, newId)
      const now = Date.now()
      for (const [order, x] of ordered.entries()) {
        const supersetId = ids.get(x.id)
        if (x.order !== order || x.supersetId !== supersetId) await this.db.workoutExercises.update(x.id, { order, supersetId, updatedAt: now })
      }
    })
  }

  /** Joins an exercise with the next one in a superset, or separates them. */
  async linkWithNext(workoutExerciseId: string, linked: boolean) {
    await this.db.transaction('rw', this.db.workoutExercises, async () => {
      const we = await this.db.workoutExercises.get(workoutExerciseId)
      if (!alive(we)) return
      const all = await this.workoutExercises(we.workoutId)
      const index = all.findIndex((x) => x.id === workoutExerciseId)
      if (index < 0 || index === all.length - 1) return
      const links = linksFromSupersetIds(all)
      links[index] = linked
      const now = Date.now()
      for (const [id, supersetId] of supersetIdsFor(all, links, newId)) {
        const current = all.find((x) => x.id === id)!
        if (current.supersetId !== supersetId) await this.db.workoutExercises.update(id, { supersetId, updatedAt: now })
      }
    })
  }

  async removeWorkoutExercise(workoutExerciseId: string) {
    const now = Date.now()
    const gone = { deletedAt: now, updatedAt: now }
    await this.db.transaction('rw', [this.db.workoutExercises, this.db.sets], async () => {
      await this.db.workoutExercises.update(workoutExerciseId, gone)
      await this.db.sets.where({ workoutExerciseId }).modify(gone)
    })
  }

  /**
   * Swaps an exercise of the workout for another one (the machine is taken). With no set done, the
   * entry just changes exercise: its sets (how many, their reps and drops) and prescription stay, at
   * the new exercise's loads of last time (empty without any). With sets done, those stay with the
   * old exercise, for its history and records, and the sets still to do move to a new entry of the
   * new exercise, right after it, or right after its superset: a superset's rounds pair sets by
   * position, so the new one goes on its own. The routine is not changed. The new exercise may
   * already be in the workout (done now, here, as well): it then has two entries. Returns the entry
   * that now holds the new exercise.
   *
   * `mode: 'all'` is a correction (the exercise done was the other one, by mistake): the entry
   * changes exercise in place, superset and all, its sets done keep their loads and reps, and those
   * still to do take the new exercise's loads of last time.
   */
  async swapWorkoutExercise(workoutExerciseId: string, exerciseId: string, mode: 'rest' | 'all' = 'rest'): Promise<WorkoutExercise | undefined> {
    return this.db.transaction('rw', [this.db.workoutExercises, this.db.sets], async () => {
      const we = await this.db.workoutExercises.get(workoutExerciseId)
      if (!alive(we)) return undefined
      if (we.exerciseId === exerciseId) return we
      const all = await this.workoutExercises(we.workoutId)
      const sets = (await this.db.sets.where({ workoutExerciseId }).toArray()).filter(alive).sort(byOrder)
      // a set and its drops go together (one check)
      const groups: SetEntry[][] = []
      for (const s of sets) {
        const last = groups.at(-1)
        if (s.drop && last) last.push(s)
        else groups.push([s])
      }
      const done = groups.filter((g) => g.every((s) => !s.pending))
      const toDo = groups.filter((g) => g.some((s) => s.pending))
      // the new exercise's loads of last time, set by set, each with its drops
      const rounds: { set: SetEntry; drops: SetEntry[] }[] = []
      for (const p of await this.previousSets(exerciseId, we.workoutId)) {
        if (p.drop && rounds.length) rounds[rounds.length - 1].drops.push(p)
        else rounds.push({ set: p, drops: [] })
      }
      const load = (i: number, k: number) => {
        const round = rounds[Math.min(i, rounds.length - 1)]
        return (k === 0 ? round?.set.weightKg : round?.drops[k - 1]?.weightKg) ?? 0
      }
      // the prescription stays, without the old exercise's planned loads
      const target = we.target && (({ weightsPlan: _old, ...rest }) => rest)(we.target)
      const now = Date.now()
      const move = async (holder: WorkoutExercise) => {
        let order = 0
        for (const [i, group] of toDo.entries()) {
          for (const [k, s] of group.entries()) {
            await this.db.sets.update(s.id, { workoutExerciseId: holder.id, exerciseId, weightKg: load(i, k), order: order++, updatedAt: now })
          }
        }
      }
      if (done.length === 0) {
        const swapped: WorkoutExercise = { ...we, exerciseId, target, updatedAt: now }
        await this.db.workoutExercises.put(swapped)
        await move(swapped)
        return swapped
      }
      if (mode === 'all') {
        // a correction (the other exercise was the one done): in place, every set done as it was,
        // with its loads and reps; those still to do take the new exercise's loads of last time
        const swapped: WorkoutExercise = { ...we, exerciseId, target, updatedAt: now }
        await this.db.workoutExercises.put(swapped)
        for (const group of done) for (const s of group) await this.db.sets.update(s.id, { exerciseId, updatedAt: now })
        for (const [i, group] of toDo.entries()) {
          for (const [k, s] of group.entries()) await this.db.sets.update(s.id, { exerciseId, weightKg: load(done.length + i, k), updatedAt: now })
        }
        return swapped
      }
      const links = linksFromSupersetIds(all)
      let at = all.findIndex((x) => x.id === we.id)
      while (links[at]) at++
      const fresh: WorkoutExercise = {
        id: newId(),
        workoutId: we.workoutId,
        exerciseId,
        order: 0,
        ...(target && { target }),
        ...(we.routineId && { routineId: we.routineId }),
        updatedAt: now,
      }
      const ordered = [...all]
      ordered.splice(at + 1, 0, fresh)
      for (const [order, x] of ordered.entries()) {
        if (x === fresh) await this.db.workoutExercises.add({ ...fresh, order })
        else if (x.order !== order) await this.db.workoutExercises.update(x.id, { order, updatedAt: now })
      }
      await move(fresh)
      return { ...fresh, order: at + 1 }
    })
  }

  // ---- sets ---------------------------------------------------------------

  /**
   * The sets logged for an exercise in the most recent other workout, in order
   * (what "Last time: …" shows and what a first new set is pre-filled from).
   */
  async previousSets(exerciseId: string, excludeWorkoutId?: string): Promise<SetEntry[]> {
    const sets = (await this.db.sets.where({ exerciseId }).toArray()).filter(
      (s) => alive(s) && s.workoutId !== excludeWorkoutId && isDone(s),
    )
    if (!sets.length) return []
    const latest = sets.reduce((a, b) => (b.createdAt > a.createdAt ? b : a))
    return sets.filter((s) => s.workoutId === latest.workoutId).sort(byOrder)
  }

  /** Every finished workout that has sets of this exercise, oldest first (for progress and records). */
  async exerciseSessions(exerciseId: string): Promise<Session[]> {
    const byWorkout = new Map<string, SetEntry[]>()
    for (const s of (await this.db.sets.where({ exerciseId }).toArray()).filter((s) => alive(s) && isDone(s)).sort(byOrder)) {
      const sets = byWorkout.get(s.workoutId)
      if (sets) sets.push(s)
      else byWorkout.set(s.workoutId, [s])
    }
    const workouts = (await this.db.workouts.bulkGet([...byWorkout.keys()])).filter(
      (w): w is Workout => alive(w) && w.finishedAt !== undefined,
    )
    return workouts.map((w) => ({ workoutId: w.id, date: w.startedAt, sets: byWorkout.get(w.id)! })).sort((a, b) => a.date - b.date)
  }

  /** How a workout would raise the planned loads and reps of the routines it came from. */
  async planChanges(workoutId: string): Promise<PlanChange[]> {
    const [wes, sets] = await Promise.all([
      this.db.workoutExercises.where({ workoutId }).toArray().then((rows) => rows.filter(alive)),
      this.db.sets.where({ workoutId }).toArray().then((rows) => rows.filter(alive)),
    ])
    const ids = [...new Set(wes.map((we) => we.routineId).filter((id): id is string => !!id))]
    const routines = (await this.db.routines.bulkGet(ids)).filter((r): r is Routine => !!r)
    return planChanges(wes, sets, new Map(routines.map((r) => [r.id, r])))
  }

  /** Writes plan changes (see planChanges) into their routines. */
  async applyPlanChanges(changes: readonly PlanChange[]): Promise<void> {
    await this.db.transaction('rw', this.db.routines, async () => {
      const now = Date.now()
      for (const routineId of new Set(changes.map((c) => c.routineId))) {
        const routine = await this.db.routines.get(routineId)
        if (!alive(routine) || !routine.targets) continue
        const targets = { ...routine.targets }
        for (const c of changes.filter((c) => c.routineId === routineId)) {
          if (targets[c.exerciseId]) targets[c.exerciseId] = { ...targets[c.exerciseId], [c.field]: c.after }
        }
        await this.db.routines.put({ ...routine, targets, updatedAt: now })
      }
    })
  }

  /** What a finished workout achieved, against the workouts before it (see summarizeWorkout). */
  async workoutSummary(workoutId: string): Promise<WorkoutSummary | undefined> {
    const workout = await this.db.workouts.get(workoutId)
    if (!alive(workout) || workout.finishedAt === undefined) return undefined
    const [wes, sets, exercises] = await Promise.all([
      this.workoutExercises(workoutId),
      this.workoutSets(workoutId),
      this.db.exercises.toArray(),
    ])
    const byId = new Map(exercises.map((e) => [e.id, e]))
    const before = new Map<string, Session[]>()
    for (const we of wes) {
      const sessions = await this.exerciseSessions(we.exerciseId)
      before.set(we.exerciseId, sessions.filter((s) => s.date < workout.startedAt))
    }
    // an exercise done in two places (swapped in while already in the workout) counts once
    const entries = new Map<string, { exerciseId: string; muscleGroup: MuscleGroup; sets: SetEntry[] }>()
    for (const we of wes) {
      const exercise = byId.get(we.exerciseId)
      if (!exercise) continue
      const entry = entries.get(we.exerciseId) ?? { exerciseId: we.exerciseId, muscleGroup: exercise.muscleGroup, sets: [] }
      entries.set(we.exerciseId, entry)
      entry.sets.push(...sets.filter((s) => s.workoutExerciseId === we.id && isDone(s)))
    }
    return summarizeWorkout(workout, [...entries.values()], before)
  }

  /** The exercises with the most recent records, for the start screen (see recentProgressions). */
  async recentProgressions(): Promise<Progression[]> {
    return progressionsFromDigests((await this.exerciseDigests()).digests)
  }

  /**
   * The start screen's summary line: the progress of the week holding `now` (weekProgress) and the
   * workouts its weekly plans hold. The week before when nothing was done this week yet; undefined
   * when neither has a workout, a ride or a run.
   */
  async weekProgress(now: number, weekStart: 0 | 1): Promise<(WeekProgress & { from: number; planned: number; rides: number; lastWeek: boolean }) | undefined> {
    const [{ digests, workoutStarts }, routines] = await Promise.all([this.exerciseDigests(), this.listRoutines()])
    const thisWeek = startOfWeek(now, weekStart)
    for (const [from, lastWeek] of [[thisWeek, false], [addDays(thisWeek, -7), true]] as const) {
      const progress = weekProgressFromDigests(digests, workoutStarts, from, addDays(from, 7))
      const rides = (await this.ridesSince(from, addDays(from, 7))).length
      if (progress.workouts + rides > 0) return { ...progress, from, rides, planned: plannedInWeek(routines, from), lastWeek }
    }
    return undefined
  }

  /** The finished rides and runs started in the period, oldest first. */
  async ridesSince(since: number, until = Infinity): Promise<Ride[]> {
    return (await this.db.rides.where('startedAt').between(since, until).toArray()).filter((r) => alive(r) && r.finishedAt !== undefined)
  }

  /** The week starting at `from` (a startOfWeek): its totals, records and workouts. */
  async weekSummary(from: number): Promise<WeekSummary> {
    const to = addDays(from, 7)
    const [{ digests }, finished] = await Promise.all([this.exerciseDigests(), this.finishedWorkouts()])
    const recent = finished.filter((w) => w.startedAt >= from && w.startedAt < to)
    const { workoutExercises, sets } = await this.workoutContents(recent.map((w) => w.id))
    const done = sets.filter(isDone)
    return {
      from,
      totals: { workouts: recent.length, sets: done.length, volumeKg: volumeKg(done) },
      records: weekRecordsFromDigests(digests, from, to),
      workouts: recent
        .reverse()
        .map((workout) => ({
          workout,
          routineIds: [...new Set(workoutExercises.filter((we) => we.workoutId === workout.id).flatMap((we) => we.routineId ?? []))],
          sets: done.filter((s) => s.workoutId === workout.id).length,
        })),
      earlier: finished.some((w) => w.startedAt < from),
    }
  }

  /** For each exercise, the workouts in which it set a record (History's tags and calendar stars). */
  async recordWorkouts(): Promise<Map<string, Set<string>>> {
    const { digests } = await this.exerciseDigests()
    return new Map([...digests].map(([exerciseId, d]) => [exerciseId, new Set(d.recordWorkoutIds)]))
  }

  // the read in progress, shared: the start screen's week line and notebook both ask at once
  private digestsLoading?: Promise<{ digests: Map<string, ExerciseDigest>; workoutStarts: number[] }>

  /**
   * Every exercise's start-screen digest, and the finished workouts' start times. The digests are
   * kept in the exerciseStats table; only the exercises written to since (statsCache.ts) are
   * computed again, or all of them in one read when there are none yet.
   */
  private exerciseDigests(): Promise<{ digests: Map<string, ExerciseDigest>; workoutStarts: number[] }> {
    this.digestsLoading ??= this.loadExerciseDigests().finally(() => (this.digestsLoading = undefined))
    return this.digestsLoading
  }

  private async loadExerciseDigests(): Promise<{ digests: Map<string, ExerciseDigest>; workoutStarts: number[] }> {
    const dirty = dirtySnapshot(this.db.name)
    // the start screen reads this inside live queries: they rerun on any change to the sets
    // (counting them reads none), the workouts and the exercises, never on the digests' own table
    const [workouts, exercises] = await Promise.all([this.db.workouts.toArray(), this.listExercises(), this.db.sets.count()])
    const workoutStarts = workouts.filter((w) => alive(w) && w.finishedAt !== undefined).map((w) => w.startedAt)
    const fresh = new Map<string, ExerciseDigest | undefined>() // undefined: no history any more
    if (dirty.all !== undefined) {
      for (const [exerciseId, summaries] of await this.allExerciseSummaries()) fresh.set(exerciseId, exerciseDigest(summaries))
    } else {
      const ids = new Set(Object.keys(dirty.exercises))
      const workoutIds = Object.keys(dirty.workouts)
      if (workoutIds.length) for (const set of await this.db.sets.where('workoutId').anyOf(workoutIds).toArray()) ids.add(set.exerciseId)
      for (const exerciseId of ids) {
        const summaries = summarizeSessions(await this.exerciseSessions(exerciseId))
        fresh.set(exerciseId, summaries.length ? exerciseDigest(summaries) : undefined)
      }
    }
    const kept = await outsideLiveQuery(async () => {
      const table = this.db.exerciseStats
      if (dirty.all !== undefined) await table.clear()
      if (fresh.size) {
        await table.bulkPut([...fresh].flatMap(([exerciseId, d]) => (d ? [{ exerciseId, ...d }] : [])))
        await table.bulkDelete([...fresh].flatMap(([exerciseId, d]) => (d ? [] : [exerciseId])))
      }
      return table.toArray()
    })
    clearDirty(this.db.name, dirty)
    const shown = new Set(exercises.map((e) => e.id))
    const digests = new Map<string, ExerciseDigest>()
    for (const { exerciseId, ...digest } of kept) if (shown.has(exerciseId)) digests.set(exerciseId, digest)
    return { digests, workoutStarts }
  }

  /** Every exercise's sessions over the finished workouts, in one read of all sets. */
  private async allExerciseSummaries(): Promise<Map<string, SessionSummary[]>> {
    const workouts = new Map(
      (await this.db.workouts.toArray()).filter((w) => alive(w) && w.finishedAt !== undefined).map((w) => [w.id, w]),
    )
    const sessions = new Map<string, Map<string, Session>>()
    // in each workout's order, as exerciseSessions gives them (records within a workout follow it)
    for (const set of (await this.db.sets.toArray()).sort(byOrder)) {
      const workout = workouts.get(set.workoutId)
      if (!workout || !alive(set) || !isDone(set)) continue
      const byWorkout = sessions.get(set.exerciseId) ?? new Map<string, Session>()
      sessions.set(set.exerciseId, byWorkout)
      const session = byWorkout.get(workout.id) ?? { workoutId: workout.id, date: workout.startedAt, sets: [] }
      byWorkout.set(workout.id, session)
      session.sets.push(set)
    }
    return new Map([...sessions].map(([id, byWorkout]) => [id, summarizeSessions([...byWorkout.values()])]))
  }

  /**
   * Adds a planned set, pre-filled from the previous set of this exercise in this workout, or
   * else from the same set last time. It counts once ticked off (setDone).
   */
  async addSet(workoutExerciseId: string): Promise<SetEntry> {
    return this.db.transaction('rw', [this.db.workoutExercises, this.db.sets], async () => {
      const we = await this.db.workoutExercises.get(workoutExerciseId)
      if (!alive(we)) throw new Error('Exercise is no longer in the workout')
      const mine = (await this.db.sets.where({ workoutExerciseId }).toArray()).filter(alive).sort(byOrder)
      let template: Pick<SetEntry, 'weightKg' | 'reps'> | undefined = mine.filter((s) => !s.drop).at(-1)
      if (!template) template = (await this.previousSets(we.exerciseId, we.workoutId))[0]
      const now = Date.now()
      const set: SetEntry = {
        id: newId(),
        workoutId: we.workoutId,
        workoutExerciseId,
        exerciseId: we.exerciseId,
        order: mine.length ? mine[mine.length - 1].order + 1 : 0,
        weightKg: template?.weightKg ?? 0,
        reps: template?.reps ?? 0,
        pending: true,
        createdAt: now,
        updatedAt: now,
      }
      await this.db.sets.add(set)
      return set
    })
  }

  /**
   * Adds a planned drop set right after a set and the drops already following it: about 20%
   * lighter than the one before (see dropWeight), the same reps. The sets after it move down.
   */
  async addDropAfter(setId: string, stepKg: number): Promise<SetEntry | undefined> {
    return this.db.transaction('rw', [this.db.workoutExercises, this.db.sets], async () => {
      const set = await this.db.sets.get(setId)
      if (!alive(set)) return undefined
      const mine = (await this.db.sets.where({ workoutExerciseId: set.workoutExerciseId }).toArray()).filter(alive).sort(byOrder)
      let at = mine.findIndex((s) => s.id === setId)
      while (mine[at + 1]?.drop) at++
      const last = mine[at]
      const now = Date.now()
      for (const later of mine.slice(at + 1)) await this.db.sets.update(later.id, { order: later.order + 1, updatedAt: now })
      const drop: SetEntry = {
        id: newId(),
        workoutId: set.workoutId,
        workoutExerciseId: set.workoutExerciseId,
        exerciseId: set.exerciseId,
        order: last.order + 1,
        weightKg: dropWeight(last.weightKg, stepKg),
        reps: last.reps,
        pending: true,
        drop: true,
        createdAt: now,
        updatedAt: now,
      }
      await this.db.sets.add(drop)
      return drop
    })
  }

  /**
   * Changes a set. A new weight also goes to the planned sets below it in the same exercise that
   * were still empty or at this set's old weight (not to done sets, nor to a pyramid's other weights).
   */
  async updateSet(id: string, patch: Partial<Pick<SetEntry, 'weightKg' | 'reps'>>) {
    await this.db.transaction('rw', this.db.sets, async () => {
      const set = await this.db.sets.get(id)
      if (!alive(set)) return
      const now = Date.now()
      await this.db.sets.update(id, { ...patch, updatedAt: now })
      const weightKg = patch.weightKg
      if (weightKg === undefined || weightKg === set.weightKg || set.drop) return
      const below = (await this.db.sets.where({ workoutExerciseId: set.workoutExerciseId }).toArray()).filter(
        (s) => alive(s) && s.pending && !s.drop && s.order > set.order && (s.weightKg === 0 || s.weightKg === set.weightKg),
      )
      for (const s of below) await this.db.sets.update(s.id, { weightKg, updatedAt: now })
    })
  }

  /**
   * Saves the corrections to a finished workout in one go: sets changed, deleted, and added (as done
   * sets, after the exercise's last one).
   */
  async correctSets(changes: {
    update: { id: string; weightKg: number; reps: number }[]
    remove: string[]
    add: { workoutExerciseId: string; weightKg: number; reps: number }[]
  }) {
    await this.db.transaction('rw', [this.db.workoutExercises, this.db.sets], async () => {
      const now = Date.now()
      for (const { id, weightKg, reps } of changes.update) await this.db.sets.update(id, { weightKg, reps, updatedAt: now })
      for (const id of changes.remove) await this.db.sets.update(id, { deletedAt: now, updatedAt: now })
      for (const [i, a] of changes.add.entries()) {
        const we = await this.db.workoutExercises.get(a.workoutExerciseId)
        if (!alive(we)) continue
        const mine = (await this.db.sets.where({ workoutExerciseId: we.id }).toArray()).filter(alive)
        await this.db.sets.add({
          id: newId(),
          workoutId: we.workoutId,
          workoutExerciseId: we.id,
          exerciseId: we.exerciseId,
          order: mine.length ? Math.max(...mine.map((s) => s.order)) + 1 : 0,
          weightKg: a.weightKg,
          reps: a.reps,
          createdAt: now + i,
          updatedAt: now,
        })
      }
    })
  }

  /** Ticks a set off as done (or back to planned). */
  async setDone(id: string, done: boolean) {
    await this.db.sets.update(id, { pending: done ? undefined : true, updatedAt: Date.now() })
  }

  /** Ticks off (or unticks) several sets at once, such as a superset's round. */
  async setManyDone(ids: readonly string[], done: boolean) {
    await this.db.transaction('rw', this.db.sets, async () => {
      const now = Date.now()
      for (const id of ids) await this.db.sets.update(id, { pending: done ? undefined : true, updatedAt: now })
    })
  }

  async deleteSet(id: string) {
    const now = Date.now()
    await this.db.sets.update(id, { deletedAt: now, updatedAt: now })
  }

  // ---- routines -----------------------------------------------------------

  /** Every routine's name, deleted ones too: the workouts done from one keep showing it. */
  async routineNames(): Promise<Map<string, string>> {
    return new Map((await this.db.routines.toArray()).map((r) => [r.id, r.name]))
  }

  async listRoutines(): Promise<Routine[]> {
    const all = (await this.db.routines.toArray()).filter(alive)
    return all.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
  }

  /** Creates a routine, or updates it when `id` is given. */
  /** Creates or edits a routine; prescriptions are kept for the exercises it still has. */
  async saveRoutine(input: {
    id?: string
    name: string
    exerciseIds: string[]
    targets?: Record<string, ExerciseTarget>
    supersets?: string[][]
    importedExerciseIds?: string[]
  }): Promise<Routine> {
    const now = Date.now()
    const existing = input.id ? await this.db.routines.get(input.id) : undefined
    const exerciseIds = [...new Set(input.exerciseIds)]
    const given = input.targets ?? existing?.targets ?? {}
    const targets = Object.fromEntries(exerciseIds.filter((id) => given[id]).map((id) => [id, given[id]]))
    const imported = input.importedExerciseIds ?? existing?.importedExerciseIds
    const supersets = groupsFromLinks(exerciseIds, linksFromGroups(exerciseIds, input.supersets ?? existing?.supersets))
    const routine: Routine = {
      id: existing?.id ?? newId(),
      name: input.name.trim(),
      exerciseIds,
      ...(Object.keys(targets).length > 0 && { targets }),
      ...(supersets.length > 0 && { supersets }),
      ...(imported?.length && { importedExerciseIds: imported }),
      // editing a routine keeps the days it is planned for
      ...(existing?.weekdays?.length && { weekdays: existing.weekdays }),
      ...(existing?.planUntil !== undefined && { planUntil: existing.planUntil }),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await this.db.routines.put(routine)
    return routine
  }

  /**
   * Saves a routine read from a trainer's sheet: each item is an existing exercise or a new one to
   * create, with its prescription. An exercise listed twice keeps its first prescription.
   */
  async importRoutine(input: {
    name: string
    items: { exerciseId?: string; newExercise?: { name: string; muscleGroup: MuscleGroup }; target: ExerciseTarget }[]
    /** Supersets as runs of consecutive item indices. */
    supersets?: number[][]
  }): Promise<Routine> {
    return this.db.transaction('rw', [this.db.exercises, this.db.routines], async () => {
      const exerciseIds: string[] = []
      const idByIndex: (string | undefined)[] = []
      const created: string[] = []
      const targets: Record<string, ExerciseTarget> = {}
      for (const item of input.items) {
        let id = item.exerciseId
        if (!id && item.newExercise) {
          const { exercise, isNew } = await this.exerciseNamedOrNew(item.newExercise)
          id = exercise.id
          // only those made by this import are its own (deleted with the routine if asked)
          if (isNew) created.push(id)
        }
        idByIndex.push(id)
        if (!id) continue
        exerciseIds.push(id)
        if (Object.keys(item.target).length) targets[id] ??= item.target
      }
      const supersets = (input.supersets ?? []).map((run) => run.map((i) => idByIndex[i]).filter((id): id is string => !!id)).filter((run) => run.length > 1)
      return this.saveRoutine({ name: input.name, exerciseIds, targets, supersets, importedExerciseIds: created })
    })
  }

  /**
   * Saves the week plan: the days of each routine given (sorted, no repeats; none takes it out of
   * the plan) and, for every routine in the plan, until when it repeats (undefined: every week).
   * Routines not given keep their days.
   */
  async savePlan(days: Readonly<Record<string, readonly number[]>>, until: number | undefined): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', this.db.routines, async () => {
      for (const routine of await this.listRoutines()) {
        const weekdays = [...new Set(days[routine.id] ?? routine.weekdays ?? [])].sort((x, y) => x - y)
        const planUntil = weekdays.length ? until : undefined
        if (JSON.stringify(weekdays) === JSON.stringify(routine.weekdays ?? []) && planUntil === routine.planUntil) continue
        const { weekdays: _w, planUntil: _p, ...rest } = routine
        await this.db.routines.put({
          ...rest,
          ...(weekdays.length && { weekdays }),
          ...(planUntil !== undefined && { planUntil }),
          updatedAt: now,
        })
      }
    })
  }

  /** The exercises the routine's import created that still exist (custom ones only, never built-ins). */
  async importedExercises(routine: Routine): Promise<Exercise[]> {
    const ids = new Set(routine.importedExerciseIds ?? [])
    return (await this.listExercises()).filter((e) => ids.has(e.id) && !e.builtinKey)
  }

  /**
   * Deletes a routine, and optionally the exercises its import created. Such an exercise that is
   * in another routine stays; one with recorded sets is archived instead, so its history is kept.
   */
  async deleteRoutine(id: string, opts: { withImportedExercises?: boolean } = {}): Promise<{ deleted: number; archived: number }> {
    const tables = [this.db.routines, this.db.exercises, this.db.sets]
    return this.db.transaction('rw', tables, async () => {
      const now = Date.now()
      const routine = await this.db.routines.get(id)
      await this.db.routines.update(id, { deletedAt: now, updatedAt: now })
      const result = { deleted: 0, archived: 0 }
      if (!routine || !opts.withImportedExercises) return result
      const others = (await this.listRoutines()).filter((r) => r.id !== id)
      for (const exercise of await this.importedExercises(routine)) {
        if (others.some((r) => r.exerciseIds.includes(exercise.id))) continue
        const used = (await this.db.sets.where({ exerciseId: exercise.id }).filter(alive).count()) > 0
        if (used) {
          await this.db.exercises.update(exercise.id, { archived: true, updatedAt: now })
          result.archived++
        } else {
          await this.db.exercises.update(exercise.id, { deletedAt: now, updatedAt: now })
          result.deleted++
        }
      }
      return result
    })
  }

  /**
   * Starts a workout with the routine's exercises, each with its prescribed number of sets (or as
   * many as last time), pre-filled with last time's weight and reps, or else the prescribed reps.
   */
  /** Starts a workout from a routine (or adds the routine to the one already running). */
  async startRoutine(routineId: string, stepKg = 2.5): Promise<Workout> {
    const tables = [this.db.routines, this.db.exercises, this.db.workouts, this.db.workoutExercises, this.db.sets]
    return this.db.transaction('rw', tables, async () => {
      const workout = await this.startWorkout()
      await this.loadRoutine(workout.id, routineId, stepKg)
      return workout
    })
  }

  /**
   * Adds a routine's exercises to a workout, with its prescriptions, each planned with last time's
   * sets (or the prescribed ones); exercises already in the workout keep their sets.
   */
  async loadRoutine(workoutId: string, routineId: string, stepKg = 2.5): Promise<void> {
    const tables = [this.db.routines, this.db.exercises, this.db.workoutExercises, this.db.sets]
    await this.db.transaction('rw', tables, async () => {
      const routine = await this.db.routines.get(routineId)
      if (!alive(routine)) throw new Error('Routine not found')
      const exercises = new Map((await this.listExercises()).map((e) => [e.id, e]))
      const added = new Map<string, WorkoutExercise>()
      for (const exerciseId of routine.exerciseIds) {
        if (!exercises.has(exerciseId)) continue // deleted since the routine was saved
        const we = await this.addExerciseToWorkout(workoutId, exerciseId)
        added.set(exerciseId, we)
        const target = routine.targets?.[exerciseId]
        if ((target && !we.target) || !we.routineId)
          await this.db.workoutExercises.update(we.id, { ...(target && !we.target && { target }), ...(!we.routineId && { routineId }), updatedAt: Date.now() })
        if ((await this.db.sets.where({ workoutExerciseId: we.id }).filter(alive).count()) > 0) continue
        const previous = await this.previousSets(exerciseId, workoutId)
        const now = Date.now()
        const plan = planSets(target, previous, stepKg)
        await this.db.sets.bulkAdd(
          plan.map((p, i) => ({
            id: newId(),
            workoutId,
            workoutExerciseId: we.id,
            exerciseId,
            order: i,
            weightKg: p.weightKg,
            reps: p.reps,
            pending: true,
            ...(p.drop && { drop: true }),
            createdAt: now + i,
            updatedAt: now,
          })),
        )
      }
      // the routine's supersets, for exercises that came in with it and are not grouped yet
      for (const group of routine.supersets ?? []) {
        const members = group.map((id) => added.get(id)).filter((we): we is WorkoutExercise => !!we && !we.supersetId)
        if (members.length < 2) continue
        const supersetId = newId()
        for (const we of members) await this.db.workoutExercises.update(we.id, { supersetId, updatedAt: Date.now() })
      }
    })
  }

  // ---- plans ---------------------------------------------------------------

  /**
   * A plan's summary over [from, to) and the period as long before it: its routines (deleted ones
   * too, for the workouts done from them), each exercise's progress, and its workouts: those loaded
   * from its routines, or with some of its exercises (free ones, or from an older copy of a routine).
   */
  async programSummary(routineIds: readonly string[], from: number, to: number, weekStart: 0 | 1): Promise<ProgramSummary> {
    const mine = new Set(routineIds)
    const routines = await this.db.routines.bulkGet([...routineIds])
    const exercises = new Set(routines.flatMap((r) => r?.exerciseIds ?? []))
    return this.summaryOver(
      routines.flatMap((r) => (r ? [{ id: r.id, exerciseIds: r.exerciseIds }] : [])),
      (we) => (we.routineId !== undefined && mine.has(we.routineId)) || exercises.has(we.exerciseId),
      from,
      to,
      weekStart,
    )
  }

  /** Any period's summary, with no plan: all its workouts and every exercise done in them. */
  async periodSummary(from: number, to: number, weekStart: 0 | 1): Promise<ProgramSummary> {
    return this.summaryOver([], () => true, from, to, weekStart)
  }

  /**
   * The summary over [from, to) of the workouts with an exercise that `counts`, and of `routines`' exercises plus the others done in those workouts.
   */
  private async summaryOver(
    routines: readonly { id: string; exerciseIds: readonly string[] }[],
    counts: (we: WorkoutExercise) => boolean,
    from: number,
    to: number,
    weekStart: 0 | 1,
  ): Promise<ProgramSummary> {
    const mine = new Set(routines.map((r) => r.id))
    const [workouts, workoutExercises, summariesByExercise] = await Promise.all([
      this.db.workouts.where('startedAt').between(from, to, true, false).toArray(),
      this.db.workoutExercises.toArray(),
      this.allExerciseSummaries(),
    ])
    const finished = new Map(workouts.filter((w) => alive(w) && w.finishedAt !== undefined).map((w) => [w.id, w]))
    const byWorkout = new Map<string, WorkoutExercise[]>()
    for (const we of workoutExercises) {
      if (!alive(we) || !finished.has(we.workoutId)) continue
      byWorkout.set(we.workoutId, [...(byWorkout.get(we.workoutId) ?? []), we])
    }
    const summed: ProgramWorkout[] = []
    for (const [id, wes] of byWorkout) {
      if (!wes.some(counts)) continue
      const sets = (await this.db.sets.where({ workoutId: id }).toArray()).filter((s) => alive(s) && isDone(s))
      summed.push({
        startedAt: finished.get(id)!.startedAt,
        routineIds: [...new Set(wes.flatMap((we) => (we.routineId !== undefined && mine.has(we.routineId) ? [we.routineId] : [])))],
        exerciseIds: [...new Set(sets.map((s) => s.exerciseId))],
        sets: sets.length,
        volumeKg: volumeKg(sets),
      })
    }
    return programSummary({ routines, summariesByExercise, workouts: summed, from, to, weekStart })
  }

  /** The routines of the workouts finished, newest first (for the plan's next routine). */
  async recentRoutineIds(limit = 30): Promise<{ routineIds: string[] }[]> {
    const workouts = (await this.finishedWorkouts()).slice(0, limit)
    const wes = await this.db.workoutExercises.where('workoutId').anyOf(workouts.map((w) => w.id)).toArray()
    return workouts.map((w) => ({ routineIds: [...new Set(wes.filter((we) => alive(we) && we.workoutId === w.id).flatMap((we) => we.routineId ?? []))] }))
  }

  // ---- past workouts -------------------------------------------------------

  /** The sets of the last finished workout before `before` (epoch ms) with this exercise, in order. */
  async lastSetsBefore(exerciseId: string, before: number): Promise<SetEntry[]> {
    const byWorkout = new Map<string, SetEntry[]>()
    for (const s of (await this.db.sets.where({ exerciseId }).toArray()).filter((s) => alive(s) && isDone(s))) {
      byWorkout.set(s.workoutId, [...(byWorkout.get(s.workoutId) ?? []), s])
    }
    const workouts = (await this.db.workouts.bulkGet([...byWorkout.keys()])).filter(
      (w): w is Workout => alive(w) && w.finishedAt !== undefined && w.startedAt < before,
    )
    const last = workouts.sort((a, b) => b.startedAt - a.startedAt)[0]
    return last ? byWorkout.get(last.id)!.sort(byOrder) : []
  }

  /**
   * A routine's exercises for a workout logged after the fact, as it would have started then: each
   * planned with its last sets before `startedAt` (see planSets), its supersets kept.
   */
  async pastWorkoutPlan(routineId: string, startedAt: number, stepKg = 2.5): Promise<PastExercise[]> {
    const routine = await this.db.routines.get(routineId)
    if (!alive(routine)) return []
    const exercises = new Map((await this.listExercises()).map((e) => [e.id, e]))
    const groupOf = new Map<string, string>()
    for (const group of routine.supersets ?? []) for (const id of group) groupOf.set(id, `${routineId}:${group[0]}`)
    const out: PastExercise[] = []
    for (const exerciseId of new Set(routine.exerciseIds)) {
      if (!exercises.has(exerciseId)) continue
      const target = routine.targets?.[exerciseId]
      const sets = planSets(target, await this.lastSetsBefore(exerciseId, startedAt), stepKg)
      const group = groupOf.get(exerciseId)
      out.push({ key: newId(), exerciseId, routineId, sets, ...(target && { target }), ...(group && { group }) })
    }
    return out
  }

  /**
   * Saves a workout logged after the fact, finished, in one go: its exercises in order, with their
   * sets that have reps (all done). Exercises left with none are not kept. Returns its id, or
   * undefined when nothing was done (nothing is saved then).
   */
  async savePastWorkout(input: { startedAt: number; minutes: number; exercises: readonly PastExercise[] }): Promise<string | undefined> {
    const exercises = input.exercises.map((e) => ({ ...e, sets: setsToSave(e.sets) })).filter((e) => e.sets.length > 0)
    if (exercises.length === 0) return undefined
    const tables = [this.db.workouts, this.db.workoutExercises, this.db.sets]
    return this.db.transaction('rw', tables, async () => {
      const now = Date.now()
      const startedAt = Math.min(input.startedAt, now)
      const workout: Workout = { id: newId(), startedAt, finishedAt: startedAt + Math.max(1, Math.round(input.minutes)) * 60_000, updatedAt: now }
      await this.db.workouts.add(workout)
      // one superset id per run of the same group
      const supersetIds = new Map<string, string>()
      let created = 0
      for (const [order, e] of exercises.entries()) {
        const runs = e.group && (exercises[order - 1]?.group === e.group || exercises[order + 1]?.group === e.group)
        if (runs && !supersetIds.has(e.group!)) supersetIds.set(e.group!, newId())
        const we: WorkoutExercise = {
          id: newId(),
          workoutId: workout.id,
          exerciseId: e.exerciseId,
          order,
          ...(e.target && { target: e.target }),
          ...(runs && { supersetId: supersetIds.get(e.group!) }),
          ...(e.routineId && { routineId: e.routineId }),
          updatedAt: now,
        }
        await this.db.workoutExercises.add(we)
        await this.db.sets.bulkAdd(
          e.sets.map((set, i) => ({
            id: newId(),
            workoutId: workout.id,
            workoutExerciseId: we.id,
            exerciseId: e.exerciseId,
            order: i,
            weightKg: set.weightKg,
            reps: set.reps,
            ...(set.drop && { drop: true }),
            // in order, and before anything logged since: "last time" stays the latest workout
            createdAt: startedAt + created++,
            updatedAt: now,
          })),
        )
      }
      return workout.id
    })
  }

  // ---- backup -------------------------------------------------------------

  /** Every record, deleted ones included, for a backup file. */
  async exportData(): Promise<BackupData> {
    const tables = [this.db.exercises, this.db.workouts, this.db.workoutExercises, this.db.sets, this.db.routines, this.db.rides]
    const all = async <T extends object>(table: { toArray(): Promise<T[]> }) => (await table.toArray()).map(withoutPending)
    return this.db.transaction('r', tables, async () => ({
      exercises: await all(this.db.exercises),
      workouts: await all(this.db.workouts),
      workoutExercises: await all(this.db.workoutExercises),
      sets: await all(this.db.sets),
      routines: await all(this.db.routines),
      // not the one under way
      rides: (await all<Ride>(this.db.rides)).filter((r) => r.finishedAt !== undefined),
    }))
  }

  /** Merges a backup into the database in one transaction (see planMerge); returns what changed. */
  async importData(incoming: BackupData): Promise<MergePlan['counts']> {
    const tables = [this.db.exercises, this.db.workouts, this.db.workoutExercises, this.db.sets, this.db.routines, this.db.rides]
    return this.db.transaction('rw', tables, async () => {
      const plan = planMerge(await this.exportData(), incoming)
      await this.db.exercises.bulkPut(plan.writes.exercises)
      await this.db.workouts.bulkPut(plan.writes.workouts)
      await this.db.workoutExercises.bulkPut(plan.writes.workoutExercises)
      await this.db.sets.bulkPut(plan.writes.sets)
      await this.db.routines.bulkPut(plan.writes.routines)
      await this.db.rides.bulkPut(plan.writes.rides)
      return plan.counts
    })
  }
}
