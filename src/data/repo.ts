// All reads and writes of app data go through here, so the UI never touches Dexie
// directly and the storage can be swapped (e.g. SQLite in a native app) later.
import type { Exercise, MuscleGroup, SetEntry, Workout, WorkoutExercise } from '../domain/types'
import { planMerge, type BackupData, type MergePlan } from '../domain/backup'
import type { Session } from '../domain/progress'
import { newId, type GymDB } from './db'

const alive = <T extends { deletedAt?: number }>(r: T | undefined): r is T => !!r && !r.deletedAt
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order

export class Repo {
  readonly db: GymDB
  constructor(db: GymDB) {
    this.db = db
  }

  // ---- exercises ----------------------------------------------------------

  async listExercises(): Promise<Exercise[]> {
    return (await this.db.exercises.toArray()).filter(alive)
  }

  async createExercise(input: { name: string; muscleGroup: MuscleGroup }): Promise<Exercise> {
    const now = Date.now()
    const exercise: Exercise = {
      id: newId(),
      name: input.name.trim(),
      muscleGroup: input.muscleGroup,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.exercises.add(exercise)
    return exercise
  }

  async updateExercise(id: string, patch: Partial<Pick<Exercise, 'name' | 'muscleGroup' | 'archived'>>) {
    await this.db.exercises.update(id, { ...patch, updatedAt: Date.now() })
  }

  // ---- workouts -----------------------------------------------------------

  async activeWorkout(): Promise<Workout | undefined> {
    const all = await this.db.workouts.toArray()
    return all.filter((w) => alive(w) && w.finishedAt === undefined).sort((a, b) => b.startedAt - a.startedAt)[0]
  }

  async finishedWorkouts(): Promise<Workout[]> {
    const all = await this.db.workouts.orderBy('startedAt').reverse().toArray()
    return all.filter((w) => alive(w) && w.finishedAt !== undefined)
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

  /** Finishes a workout. Sets left at 0 reps are dropped; a workout with no sets is discarded. */
  async finishWorkout(workoutId: string): Promise<'finished' | 'discarded'> {
    return this.db.transaction('rw', [this.db.workouts, this.db.workoutExercises, this.db.sets], async () => {
      const now = Date.now()
      const sets = (await this.db.sets.where({ workoutId }).toArray()).filter(alive)
      const empty = sets.filter((s) => s.reps <= 0)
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
      await this.db.workoutExercises.where({ workoutId }).modify(gone)
      await this.db.sets.where({ workoutId }).modify(gone)
    })
  }

  async workoutExercises(workoutId: string): Promise<WorkoutExercise[]> {
    return (await this.db.workoutExercises.where({ workoutId }).toArray()).filter(alive).sort(byOrder)
  }

  async workoutSets(workoutId: string): Promise<SetEntry[]> {
    return (await this.db.sets.where({ workoutId }).toArray()).filter(alive).sort(byOrder)
  }

  /** Exercises and sets of several workouts at once (for the history list), each in order. */
  async workoutContents(workoutIds: string[]): Promise<{ workoutExercises: WorkoutExercise[]; sets: SetEntry[] }> {
    const [workoutExercises, sets] = await Promise.all([
      this.db.workoutExercises.where('workoutId').anyOf(workoutIds).toArray(),
      this.db.sets.where('workoutId').anyOf(workoutIds).toArray(),
    ])
    return { workoutExercises: workoutExercises.filter(alive).sort(byOrder), sets: sets.filter(alive).sort(byOrder) }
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

  async removeWorkoutExercise(workoutExerciseId: string) {
    const now = Date.now()
    const gone = { deletedAt: now, updatedAt: now }
    await this.db.transaction('rw', [this.db.workoutExercises, this.db.sets], async () => {
      await this.db.workoutExercises.update(workoutExerciseId, gone)
      await this.db.sets.where({ workoutExerciseId }).modify(gone)
    })
  }

  // ---- sets ---------------------------------------------------------------

  /**
   * The sets logged for an exercise in the most recent other workout, in order
   * (what "Last time: …" shows and what a first new set is pre-filled from).
   */
  async previousSets(exerciseId: string, excludeWorkoutId?: string): Promise<SetEntry[]> {
    const sets = (await this.db.sets.where({ exerciseId }).toArray()).filter(
      (s) => alive(s) && s.workoutId !== excludeWorkoutId && s.reps > 0,
    )
    if (!sets.length) return []
    const latest = sets.reduce((a, b) => (b.createdAt > a.createdAt ? b : a))
    return sets.filter((s) => s.workoutId === latest.workoutId).sort(byOrder)
  }

  /** Every finished workout that has sets of this exercise, oldest first (for progress and records). */
  async exerciseSessions(exerciseId: string): Promise<Session[]> {
    const sets = (await this.db.sets.where({ exerciseId }).toArray()).filter(alive).sort(byOrder)
    const workoutIds = [...new Set(sets.map((s) => s.workoutId))]
    const workouts = (await this.db.workouts.bulkGet(workoutIds)).filter(
      (w): w is Workout => alive(w) && w.finishedAt !== undefined,
    )
    return workouts
      .map((w) => ({ workoutId: w.id, date: w.startedAt, sets: sets.filter((s) => s.workoutId === w.id) }))
      .sort((a, b) => a.date - b.date)
  }

  /** Adds a set, pre-filled from the previous set of this exercise in this workout, or else from last time. */
  async addSet(workoutExerciseId: string): Promise<SetEntry> {
    return this.db.transaction('rw', [this.db.workoutExercises, this.db.sets], async () => {
      const we = await this.db.workoutExercises.get(workoutExerciseId)
      if (!alive(we)) throw new Error('Exercise is no longer in the workout')
      const mine = (await this.db.sets.where({ workoutExerciseId }).toArray()).filter(alive).sort(byOrder)
      let template: Pick<SetEntry, 'weightKg' | 'reps'> | undefined = mine[mine.length - 1]
      if (!template) {
        const previous = await this.previousSets(we.exerciseId, we.workoutId)
        template = previous[0]
      }
      const now = Date.now()
      const set: SetEntry = {
        id: newId(),
        workoutId: we.workoutId,
        workoutExerciseId,
        exerciseId: we.exerciseId,
        order: mine.length ? mine[mine.length - 1].order + 1 : 0,
        weightKg: template?.weightKg ?? 0,
        reps: template?.reps ?? 0,
        createdAt: now,
        updatedAt: now,
      }
      await this.db.sets.add(set)
      return set
    })
  }

  async updateSet(id: string, patch: Partial<Pick<SetEntry, 'weightKg' | 'reps'>>) {
    await this.db.sets.update(id, { ...patch, updatedAt: Date.now() })
  }

  async deleteSet(id: string) {
    const now = Date.now()
    await this.db.sets.update(id, { deletedAt: now, updatedAt: now })
  }

  // ---- backup -------------------------------------------------------------

  /** Every record, deleted ones included, for a backup file. */
  async exportData(): Promise<BackupData> {
    return this.db.transaction('r', [this.db.exercises, this.db.workouts, this.db.workoutExercises, this.db.sets], async () => ({
      exercises: await this.db.exercises.toArray(),
      workouts: await this.db.workouts.toArray(),
      workoutExercises: await this.db.workoutExercises.toArray(),
      sets: await this.db.sets.toArray(),
    }))
  }

  /** Merges a backup into the database in one transaction (see planMerge); returns what changed. */
  async importData(incoming: BackupData): Promise<MergePlan['counts']> {
    const tables = [this.db.exercises, this.db.workouts, this.db.workoutExercises, this.db.sets]
    return this.db.transaction('rw', tables, async () => {
      const plan = planMerge(await this.exportData(), incoming)
      await this.db.exercises.bulkPut(plan.writes.exercises)
      await this.db.workouts.bulkPut(plan.writes.workouts)
      await this.db.workoutExercises.bulkPut(plan.writes.workoutExercises)
      await this.db.sets.bulkPut(plan.writes.sets)
      return plan.counts
    })
  }
}
