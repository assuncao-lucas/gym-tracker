// Which exercises' start-screen digests (ExerciseDigest in domain/progress) are out of date.
//
// The digests are kept in the local-only exerciseStats table, so opening the app does not read
// every set ever done. Every write to sets, workouts or exercises (by the app, by sync, by a backup
// import) marks what it touches here, from Dexie hooks (see db.ts), before it is committed; the next
// read computes only those exercises again. Marking too much only costs a recomputation, marking
// too little would show stale numbers, so anything unclear marks everything.
//
// The marks live in localStorage, apart from IndexedDB, so a mark is never lost with the write's
// transaction (a write that then fails leaves a needless mark, which is harmless). Without
// localStorage (tests) they are kept in memory.

/** Bumped whenever ExerciseDigest or how it is computed changes: every digest is then recomputed. */
const VERSION = 2

/** More dirty workouts than this, and everything is recomputed in one read instead. */
const MAX_WORKOUTS = 200

export interface Dirty {
  version: number
  /** A counter: each mark records its value, so clearing never drops a mark made meanwhile. */
  gen: number
  /** Everything is out of date (set when there are no digests yet). */
  all?: number
  exercises: Record<string, number>
  workouts: Record<string, number>
}

const memory = new Map<string, Dirty>()
const scheduled = new Set<string>()
// databases whose marks could not be saved: their marks in memory are the only ones left
const unsaved = new Set<string>()

function storage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

const key = (dbName: string) => `gym-tracker.statsDirty.${dbName}`

function fresh(): Dirty {
  return { version: VERSION, gen: 1, all: 1, exercises: {}, workouts: {} }
}

// Read again from localStorage except within a burst of marks, so another tab's marks are kept.
function current(dbName: string): Dirty {
  let dirty = memory.get(dbName)
  if (!dirty || (storage() && !scheduled.has(dbName) && !unsaved.has(dbName))) {
    try {
      const raw = storage()?.getItem(key(dbName))
      const parsed = raw ? (JSON.parse(raw) as Dirty) : undefined
      dirty = parsed?.version === VERSION ? parsed : fresh()
    } catch {
      dirty = fresh()
    }
    memory.set(dbName, dirty)
  }
  return dirty
}

// Written once per burst of marks (a bulk write marks many rows in a row), still before the
// write's transaction can commit.
function save(dbName: string) {
  if (scheduled.has(dbName)) return
  scheduled.add(dbName)
  queueMicrotask(() => {
    const dirty = memory.get(dbName)
    scheduled.delete(dbName)
    try {
      storage()?.setItem(key(dbName), JSON.stringify(dirty))
      unsaved.delete(dbName)
    } catch {
      // full or unavailable: the marks stay in memory for this session
      unsaved.add(dbName)
    }
  })
}

export function markExercises(dbName: string, ids: readonly unknown[]) {
  const dirty = current(dbName)
  for (const id of ids) if (typeof id === 'string') dirty.exercises[id] = ++dirty.gen
  save(dbName)
}

export function markWorkout(dbName: string, id: unknown) {
  const dirty = current(dbName)
  if (typeof id !== 'string') return markAll(dbName)
  dirty.workouts[id] = ++dirty.gen
  if (Object.keys(dirty.workouts).length > MAX_WORKOUTS) return markAll(dbName)
  save(dbName)
}

export function markAll(dbName: string) {
  const dirty = current(dbName)
  dirty.all = ++dirty.gen
  dirty.exercises = {}
  dirty.workouts = {}
  save(dbName)
}

/** A copy of the marks, to pass back to clearDirty once what they name is computed again. */
export function dirtySnapshot(dbName: string): Dirty {
  return structuredClone(current(dbName))
}

/** Drops the marks of a snapshot that were not made again since. */
export function clearDirty(dbName: string, snapshot: Dirty) {
  const dirty = current(dbName)
  if (snapshot.all !== undefined && dirty.all === snapshot.all) delete dirty.all
  for (const [id, gen] of Object.entries(snapshot.exercises)) if (dirty.exercises[id] === gen) delete dirty.exercises[id]
  for (const [id, gen] of Object.entries(snapshot.workouts)) if (dirty.workouts[id] === gen) delete dirty.workouts[id]
  save(dbName)
}
