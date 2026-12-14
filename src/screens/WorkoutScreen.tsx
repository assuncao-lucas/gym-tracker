import { UpdateNotice } from '../ui/UpdateNotice'
import { InstallNotice } from '../ui/InstallGuide'
import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { repo } from '../data/instance'
import { workoutsNeedingBackup } from '../domain/backup'
import { fromDisplayWeight, toDisplayWeight, WEIGHT_STEP } from '../domain/calc'
import { markPersonalRecords, personalRecords, recordTargets, summarizeSession, summarizeSessions, type PrKind } from '../domain/progress'
import { isDone, type Exercise, type MuscleGroup, type Routine, type SetEntry, type Workout, type WorkoutExercise } from '../domain/types'
import { requestSignUp, useAccount } from '../accountContext'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { useRestTimer } from '../restTimerContext'
import { NumberField, Sheet } from '../ui/common'
import { ExercisePicker } from '../ui/ExercisePicker'
import { ChevronIcon, DumbbellIcon, PencilIcon, TrashIcon } from '../ui/icons'
import { Cat } from '../ui/Cat'
import { HeroNotes } from '../ui/HeroNotes'
import { correctedText, parseCorrection } from '../ui/correction'
import { useSync } from '../syncContext'
import { DeleteRoutineSheet, RoutineEditor } from '../ui/RoutineEditor'
import { RoutineImport, type ImportSource } from '../ui/RoutineImport'
import { SheetImport } from '../ui/SheetImport'
import { Prescription } from '../ui/Prescription'
import { WorkoutSummary } from '../ui/WorkoutSummary'
import { filterByGroup, routinesForDay, startOfDay, weekdayName } from '../domain/weekdays'
import { RoutineChips } from '../ui/RoutineChips'
import { RoutineDetails, RoutinePlan } from '../ui/RoutineDetails'
import { TodayCard, WeekPlanner } from '../ui/WeekPlan'
import { unlockAudio } from '../bell'
import { groupsFromLinks, linksFromSupersetIds, restSecondsAfter, restsAfter, supersetPlaces, type SupersetPlace } from '../domain/superset'
import { askConfirm } from '../dialog'
import { blocksOf, doneToTop, exerciseDone, moveBlock } from '../domain/workoutOrder'
import { useToast } from '../ui/useToast'

export function WorkoutScreen() {
  // undefined while loading, null when there is no workout in progress
  const workout = useLiveQuery(async () => (await repo.activeWorkout()) ?? null, [])
  // the workout just finished, whose summary is showing
  const [finished, setFinished] = useState<string>()
  if (workout === undefined) return null
  return (
    <>
      {workout === null ? <StartScreen /> : <ActiveWorkout workout={workout} onFinished={setFinished} />}
      {finished && <WorkoutSummary workoutId={finished} celebrate onClose={() => setFinished(undefined)} />}
    </>
  )
}

/**
 * The start screen's line, signed with a handwritten ":)". When the language has a handwritten
 * correction ("Bora [treinar|subir carga] hoje?"), the old word is struck through and the new one
 * written over it first.
 */
function HeroLine({ text }: { text: string }) {
  const c = parseCorrection(text)
  const smile = (
    <span className="hand-smile" aria-hidden="true">
      :)
    </span>
  )
  if (!c)
    return (
      <p className="hero-line">
        {text}
        {smile}
      </p>
    )
  return (
    <p className="hero-line" aria-label={correctedText(text)}>
      <span aria-hidden="true">
        {c.before}
        <span className="pun">
          <span className="pun-old">{c.old}</span>
          <span className="pun-fix">{c.fix}</span>
        </span>
        {c.after}
      </span>
      {smile}
    </p>
  )
}

/** Whether the start screen's handwriting has played since the app was opened. */
let introPlayed = false

/**
 * Whether the start screen's handwriting plays (the correction, the log sheet): the first time the
 * screen shows after the app is opened; coming back to it later shows it already written. The cat
 * keeps lifting either way.
 */
function useIntro(): boolean {
  const [play] = useState(() => !introPlayed)
  useEffect(() => {
    introPlayed = true
    localStorage.removeItem('gym-tracker.introDay') // the once-a-day flag of v0.11.0
  }, [])
  return play
}

/** No workout running: start an empty one, or one from a routine. */
function StartScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  // null: closed; 'new': creating; a routine: editing it
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)
  // the import sheet (template, AI table, file), then the review of what it read
  const [choosingImport, setChoosingImport] = useState(false)
  const [importing, setImporting] = useState<ImportSource | null>(null)
  const [deleting, setDeleting] = useState<Routine | null>(null)
  // "Start workout" asks what to start: a free workout or one of the routines
  const [choosingStart, setChoosingStart] = useState(false)
  const [planning, setPlanning] = useState(false)
  // the routine opened from a list (its summary, with Start, Edit and Delete)
  const [viewingId, setViewingId] = useState<string>()
  const viewing = routines.find((r) => r.id === viewingId)
  // the muscle group the routine list shows (a routine is under each group it works)
  const [group, setGroup] = useState<MuscleGroup>()
  const filtered = filterByGroup(routines, exerciseById, group)
  // today: the workouts already finished (to open their summary), and the planned routines not done yet
  const [dayStart] = useState(() => startOfDay(Date.now()))
  const finishedToday = useLiveQuery(() => repo.finishedSince(dayStart), [dayStart], [])
  const doneRoutineIds = new Set(finishedToday.flatMap((f) => f.routineIds))
  const today = routinesForDay(routines).filter((r) => !doneRoutineIds.has(r.id))
  const doneToday = finishedToday.map((f) => ({
    id: f.workout.id,
    label: f.routineIds.map((id) => routines.find((r) => r.id === id)?.name).filter(Boolean).join(' + ') || t('firstSteps.free'),
    startedAt: f.workout.startedAt,
  }))
  const [summaryOf, setSummaryOf] = useState<string>()
  const startRoutine = (id: string) => void repo.startRoutine(id, fromDisplayWeight(WEIGHT_STEP[prefs.unit], prefs.unit))
  const intro = useIntro()
  // Nothing recorded yet: show where to start instead of the routines' explanation.
  const newcomer = useLiveQuery(async () => (await repo.finishedWorkouts()).length === 0, [], false) && routines.length === 0
  const account = useAccount()
  const nav = useNav()
  const signedOut = account.available && account.user === null && !account.termsNeeded

  return (
    <div className="start-screen">
      <UpdateNotice tab="workout" />
      <BackupReminder />
      <InstallNotice />
      <div className={intro ? 'hero' : 'hero no-intro'}>
        <div className="hero-art">
          <Cat cat={prefs.cat} pose="lift" className="hero-cat" plates={1} />
          <HeroNotes />
        </div>
        <HeroLine text={t('workout.heroLine')} />
      </div>
      <TodayCard routines={today} done={doneToday} onOpen={(r) => setViewingId(r.id)} onStart={startRoutine} onOpenWorkout={setSummaryOf} />
      <button className="button primary large" data-tour="start" onClick={() => setChoosingStart(true)}>
        {t('workout.startNew')}
      </button>

      <section>
        {routines.length > 0 && (
          <button className="button week-plan-button" onClick={() => setPlanning(true)}>
            📅 {t('week.title')}
          </button>
        )}
        <div className="section-header">
          <h3 className="group-title">{t('routines.title')}</h3>
          <div className="header-actions" data-tour="routines">
            <button className="button small" onClick={() => setChoosingImport(true)}>
              {t('routines.import')}
            </button>
            <button className="button small" onClick={() => setEditing('new')}>
              + {t('routines.new')}
            </button>
          </div>
        </div>
        {newcomer ? (
          <div className="first-steps" data-tour="first-steps">
            <p className="first-steps-title">{t('firstSteps.title')}</p>
            {signedOut && (
              <button
                className="card first-step"
                onClick={() => {
                  requestSignUp()
                  nav.openTab('settings')
                }}
              >
                <span className="first-step-icon" aria-hidden="true">👤</span>
                <span>
                  <strong>{t('firstSteps.account')}</strong>
                  <span className="muted small">{t('firstSteps.accountHint')}</span>
                </span>
              </button>
            )}
            <button className="card first-step" onClick={() => setChoosingImport(true)}>
              <span className="first-step-icon" aria-hidden="true">📄</span>
              <span>
                <strong>{t('firstSteps.import')}</strong>
                <span className="muted small">{t('firstSteps.importHint')}</span>
              </span>
            </button>
            <button className="card first-step" onClick={() => setEditing('new')}>
              <span className="first-step-icon" aria-hidden="true">📝</span>
              <span>
                <strong>{t('firstSteps.routine')}</strong>
                <span className="muted small">{t('firstSteps.routineHint')}</span>
              </span>
            </button>
            <button className="card first-step" onClick={() => void repo.startWorkout()}>
              <span className="first-step-icon" aria-hidden="true">🏋️</span>
              <span>
                <strong>{t('firstSteps.free')}</strong>
                <span className="muted small">{t('firstSteps.freeHint')}</span>
              </span>
            </button>
          </div>
        ) : (
          routines.length === 0 && <p className="muted small">{t('routines.empty')}</p>
        )}
        <RoutineChips groups={filtered.groups} shown={filtered.shown} onChange={setGroup} />
        <ul className="routine-list">
          {filtered.routines.map((r) => (
            <li key={r.id} className="card routine-card">
              <div className="card-header">
                <h2>
                  <button className="link-button" onClick={() => setViewingId(r.id)}>
                    {r.name}
                  </button>
                </h2>
                <button className="button primary small" onClick={() => startRoutine(r.id)}>
                  {t('routines.start')}
                </button>
              </div>
              <RoutinePlan routine={r} exerciseById={exerciseById} />
              <div className="routine-card-footer">
                <button className="icon-button" onClick={() => setEditing(r)} aria-label={t('routines.edit')}>
                  <PencilIcon />
                </button>
                <button className="icon-button danger-text" onClick={() => setDeleting(r)} aria-label={t('routines.delete')}>
                  <TrashIcon />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {choosingStart && (
        <StartChooser
          routines={routines}
          today={today}
          exerciseById={exerciseById}
          onFree={() => void repo.startWorkout()}
          onRoutine={startRoutine}
          onOpen={(r) => setViewingId(r.id)}
          onImport={() => {
            setChoosingStart(false)
            setChoosingImport(true)
          }}
          onNewRoutine={() => {
            setChoosingStart(false)
            setEditing('new')
          }}
          onClose={() => setChoosingStart(false)}
        />
      )}
      {choosingImport && (
        <SheetImport
          onClose={() => setChoosingImport(false)}
          onImport={(source) => {
            setChoosingImport(false)
            setImporting(source)
          }}
        />
      )}
      {importing && <RoutineImport source={importing} onClose={() => setImporting(null)} />}
      {summaryOf && <WorkoutSummary workoutId={summaryOf} onClose={() => setSummaryOf(undefined)} />}
      {planning && <WeekPlanner routines={routines} onOpen={(r) => setViewingId(r.id)} onClose={() => setPlanning(false)} />}
      {viewing && (
        <RoutineDetails
          routine={viewing}
          exerciseById={exerciseById}
          onStart={() => startRoutine(viewing.id)}
          onEdit={() => {
            setViewingId(undefined)
            setEditing(viewing)
          }}
          onDelete={() => {
            setViewingId(undefined)
            setDeleting(viewing)
          }}
          onClose={() => setViewingId(undefined)}
        />
      )}
      {editing && (
        <RoutineEditor routine={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
      {deleting && <DeleteRoutineSheet routine={deleting} onClose={() => setDeleting(null)} onDeleted={() => setDeleting(null)} />}
    </div>
  )
}

/** What "Start workout" starts: a free workout (on top, highlighted) or one of the routines. */
function StartChooser({
  routines,
  today,
  exerciseById,
  onFree,
  onRoutine,
  onOpen,
  onImport,
  onNewRoutine,
  onClose,
}: {
  routines: Routine[]
  today: Routine[]
  exerciseById: Map<string, Exercise>
  onFree(): void
  onRoutine(id: string): void
  onOpen(routine: Routine): void
  onImport(): void
  onNewRoutine(): void
  onClose(): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const [day] = useState(() => new Date().getDay())
  const [group, setGroup] = useState<MuscleGroup>()
  // today's planned routines first, the others below, by muscle group like the start screen
  const filtered = filterByGroup(routines.filter((r) => !today.includes(r)), exerciseById, group)
  const others = filtered.routines
  const item = (r: Routine) => {
    const names = r.exerciseIds.map((id) => exerciseById.get(id)).filter((e): e is Exercise => !!e)
    return (
      <li key={r.id}>
      <div className="card start-chooser-routine">
          <button type="button" className="start-chooser-open" onClick={() => onOpen(r)}>
            <strong>{r.name}</strong>
            <span className="muted small">
              {t(names.length === 1 ? 'startChooser.oneExercise' : 'startChooser.exercises', { count: names.length })}
              {names.length > 0 && ` · ${names.slice(0, 3).map((e) => prefs.exName(e)).join(', ')}${names.length > 3 ? '…' : ''}`}
            </span>
          </button>
          <button type="button" className="button primary small" onClick={() => onRoutine(r.id)}>
            {t('routines.start')}
          </button>
        </div>
      </li>
    )
  }
  return (
    <Sheet title={t('workout.startNew')} onClose={onClose}>
      <div className="start-chooser">
        <button className="card first-step start-free" onClick={onFree}>
          <span className="first-step-icon" aria-hidden="true">🏋️</span>
          <span>
            <strong>{t('firstSteps.free')}</strong>
            <span className="small">{t('firstSteps.freeHint')}</span>
          </span>
        </button>
        {today.length > 0 && (
          <>
            <p className="first-steps-title">
              {t('week.today')}, {weekdayName(prefs.lang, day)}
            </p>
            <ul className="start-chooser-list">{today.map(item)}</ul>
          </>
        )}
        {(others.length > 0 || routines.length === 0) && <p className="first-steps-title">{t(today.length > 0 ? 'startChooser.otherRoutines' : 'startChooser.routines')}</p>}
        <RoutineChips groups={filtered.groups} shown={filtered.shown} onChange={setGroup} />
        {routines.length === 0 ? (
          <>
            <p className="muted small">{t('startChooser.noRoutines')}</p>
            <div className="button-row">
              <button className="button" onClick={onImport}>
                {t('routines.import')}
              </button>
              <button className="button" onClick={onNewRoutine}>
                + {t('routines.new')}
              </button>
            </div>
          </>
        ) : (
          others.length > 0 && <ul className="start-chooser-list">{others.map(item)}</ul>
        )}
      </div>
    </Sheet>
  )
}

/** A nudge to save a backup when finished workouts exist only on this phone. */
function BackupReminder() {
  const { t, lastBackupAt } = usePrefs()
  const { openTab } = useNav()
  // A workout already synced to the account is as safe as one in a backup file.
  const { lastSyncAt } = useSync().status
  const safeUntil = Math.max(lastBackupAt ?? 0, lastSyncAt ?? 0) || undefined
  const count = useLiveQuery(async () => {
    const finished = (await repo.finishedWorkouts()).map((w) => w.finishedAt!)
    return workoutsNeedingBackup(finished, safeUntil, Date.now())
  }, [safeUntil])
  if (!count) return null
  return (
    <div className="notice" role="status">
      <p>{t('backup.reminder', { count })}</p>
      <button className="button small" onClick={() => openTab('settings')}>
        {t('backup.reminderAction')}
      </button>
    </div>
  )
}

const COLLAPSED_KEY = 'gym-tracker.collapsed'
const SCROLL_KEY = 'gym-tracker.workoutScroll'
const NO_EXERCISES: WorkoutExercise[] = []
const NO_SETS: SetEntry[] = []
/** How long a finger rests on an exercise card before it can be dragged. */
const HOLD_MS = 400

/** The folded exercises of the workout in progress (kept when leaving the tab or closing the app). */
function loadCollapsed(workoutId: string): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? 'null') as { workoutId: string; ids: string[] } | null
    return new Set(saved?.workoutId === workoutId ? saved.ids : [])
  } catch {
    return new Set()
  }
}

/** Where the workout screen was: the exercise at the top of the screen, and how far down it sat. */
interface ScrollAnchor {
  workoutId: string
  id: string
  offset: number
}

function readAnchor(workoutId: string): ScrollAnchor | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SCROLL_KEY) ?? 'null') as ScrollAnchor | null
    return saved?.workoutId === workoutId ? saved : null
  } catch {
    return null
  }
}

/**
 * Coming back to the Workout tab (or reopening the app) returns to where the user was: the same
 * exercise at the same height. Cards grow a little as their history loads, so the place is held
 * for a moment, until the user touches the screen.
 */
function useScrollMemory(workoutId: string, ready: boolean) {
  useEffect(() => {
    let frame = 0
    const save = () => {
      for (const el of document.querySelectorAll<HTMLElement>('.exercise-slot')) {
        const top = el.getBoundingClientRect().top
        if (el.getBoundingClientRect().bottom > 80) {
          localStorage.setItem(SCROLL_KEY, JSON.stringify({ workoutId, id: el.dataset.id, offset: top } satisfies Partial<ScrollAnchor>))
          return
        }
      }
    }
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(save)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
    }
  }, [workoutId])

  const restored = useRef(false)
  useLayoutEffect(() => {
    if (restored.current || !ready) return
    restored.current = true
    const anchor = readAnchor(workoutId)
    if (!anchor) return
    const align = () => {
      const el = document.querySelector(`.exercise-slot[data-id="${anchor.id}"]`)
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - anchor.offset)
    }
    align()
    let stopped = false
    const stop = () => (stopped = true)
    window.addEventListener('touchstart', stop, { once: true, passive: true })
    window.addEventListener('wheel', stop, { once: true, passive: true })
    const until = performance.now() + 800
    const hold = () => {
      if (stopped || performance.now() > until) return
      align()
      requestAnimationFrame(hold)
    }
    requestAnimationFrame(hold)
  }, [workoutId, ready])
}

/** The last set ticked: its exercise and where that card was on the screen at the tap. */
let lastTick: { id: string; spot: number; at: number } | null = null

/** Where an exercise's card sits on the screen now (its top, kept within the upper part of the screen). */
function screenSpot(id: string): number {
  const top = document.querySelector(`.exercise-slot[data-id="${id}"]`)?.getBoundingClientRect().top ?? 80
  return Math.min(Math.max(top, 80), window.innerHeight * 0.4)
}

/**
 * The screen follows an exercise just finished: folded and moved up, its card comes back to the
 * spot it had, so the person does not lose it (and the next exercise sits right below it).
 */
function follow(id: string, spot: number) {
  const el = document.querySelector(`.exercise-slot[data-id="${id}"]`)
  if (!el) return
  window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - spot), behavior: 'smooth' })
}

/** A block (an exercise, or a superset) being dragged to another place. */
interface Drag {
  from: number
  to: number
  /** How far the block has moved, in px. */
  dy: number
  /** The room it takes, to shift the others by. */
  height: number
}

function ActiveWorkout({ workout, onFinished }: { workout: Workout; onFinished(workoutId: string): void }) {
  const { t, time, unit, exName, doneToTop: moveDoneUp } = usePrefs()
  const timer = useRestTimer()
  const [picking, setPicking] = useState(false)
  const [savingRoutine, setSavingRoutine] = useState(false)
  const loadedExercises = useLiveQuery(() => repo.workoutExercises(workout.id), [workout.id])
  const loadedSets = useLiveQuery(() => repo.workoutSets(workout.id), [workout.id])
  const workoutExercises = loadedExercises ?? NO_EXERCISES
  const sets = loadedSets ?? NO_SETS
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  const links = linksFromSupersetIds(workoutExercises)
  const places = supersetPlaces(links)
  const blocks = blocksOf(workoutExercises)
  const indexOf = new Map(workoutExercises.map((we, i) => [we.id, i]))
  const ready = loadedExercises !== undefined && loadedSets !== undefined && exercises.length > 0
  useScrollMemory(workout.id, ready)

  // done exercises: every planned set ticked off (it follows the sets, never ticked by hand)
  const doneKey = workoutExercises
    .filter((we) => exerciseDone(sets.filter((s) => s.workoutExerciseId === we.id)))
    .map((we) => we.id)
    .join(',')
  const doneIds = useMemo(() => new Set(doneKey ? doneKey.split(',') : []), [doneKey])

  // the done exercises grouped at the top (the blocks done before the first one left)
  const firstOpen = blocks.findIndex((block) => !block.every((we) => doneIds.has(we.id)))
  const doneOnTop = moveDoneUp ? blocks.slice(0, firstOpen < 0 ? blocks.length : firstOpen).flat().length : 0
  const toDo = moveDoneUp && firstOpen >= 0 ? workoutExercises.filter((we) => !doneIds.has(we.id)).length : 0

  const [collapsed, setCollapsedState] = useState(() => loadCollapsed(workout.id))
  const setCollapsed = (next: Set<string>) => {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify({ workoutId: workout.id, ids: [...next] }))
    setCollapsedState(next)
  }
  const toggle = (id: string) => {
    const next = new Set(collapsed)
    if (!next.delete(id)) next.add(id)
    setCollapsed(next)
  }
  const [toast, showToast] = useToast()

  // An exercise just finished folds up with a notice; with the setting on, its block (when the
  // whole superset is done) moves up after the ones already done. The screen follows it there.
  const before = useRef<Set<string> | null>(null)
  // the exercise the screen follows, for a moment, as it folds and moves up (each new layout of the list)
  const following = useRef<{ id: string; spot: number; until: number } | null>(null)
  const order = workoutExercises.map((we) => we.id).join(',')
  useEffect(() => {
    const f = following.current
    if (!f) return
    if (Date.now() > f.until) {
      following.current = null
      return
    }
    const frame = requestAnimationFrame(() => follow(f.id, f.spot))
    return () => cancelAnimationFrame(frame)
  }, [order, collapsed, doneKey])
  useEffect(() => {
    if (!ready) return
    const previous = before.current
    before.current = doneIds
    if (!previous) return
    const isBlockDone = (block: readonly { id: string }[]) => block.every((we) => doneIds.has(we.id))
    const wasBlockDone = (block: readonly { id: string }[]) => block.every((we) => previous.has(we.id))
    const tickedSpot = (id: string) => {
      const tapped = lastTick?.id === id && Date.now() - lastTick.at < 3000 ? lastTick.spot : undefined
      return tapped ?? screenSpot(id)
    }
    const fresh = [...doneIds].filter((id) => !previous.has(id))
    if (fresh.length > 0) {
      const next = new Set(collapsed)
      for (const id of fresh) next.add(id)
      setCollapsed(next)
      const finished = workoutExercises.find((we) => we.id === fresh[0])
      const exercise = finished && exerciseById.get(finished.exerciseId)
      if (exercise) showToast(t('workout.exerciseDone', { name: exName(exercise) }))
      const k = blocks.findIndex((block) => block.some((we) => fresh.includes(we.id)) && isBlockDone(block))
      following.current = { id: fresh[0], spot: tickedSpot(fresh[0]), until: Date.now() + 1500 }
      if (moveDoneUp && k >= 0) void repo.reorderWorkoutExercises(workout.id, doneToTop(blocks, isBlockDone, k))
      return
    }
    // A set of a finished exercise unticked: it is open again, so it leaves the finished ones on top
    // and goes right below them, first of the ones left (the screen follows it there).
    const reopened = [...previous].filter((id) => !doneIds.has(id) && workoutExercises.some((we) => we.id === id))
    if (reopened.length === 0 || !moveDoneUp) return
    const k = blocks.findIndex((block) => block.some((we) => reopened.includes(we.id)) && wasBlockDone(block))
    if (k < 0) return
    following.current = { id: reopened[0], spot: tickedSpot(reopened[0]), until: Date.now() + 1500 }
    void repo.reorderWorkoutExercises(workout.id, doneToTop(blocks, isBlockDone, k))
    // only when the done exercises change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneIds, ready])

  // Dragging a block (by its handle, or holding a finger on the card): the others make room as it
  // passes them. Returns what the finger or mouse drives, or null when the blocks are not laid out.
  const blockEls = useRef<(HTMLDivElement | null)[]>([])
  const [drag, setDrag] = useState<Drag | null>(null)
  const beginDrag = (from: number, clientY: number): { move(clientY: number): void; end(): void } | null => {
    const rects = blockEls.current.slice(0, blocks.length).map((el) => el?.getBoundingClientRect())
    if (rects.some((r) => !r)) return null
    const mids = rects.map((r) => r!.top + window.scrollY + r!.height / 2)
    const top = rects[from]!.top + window.scrollY
    const height = rects[from]!.height + 8
    const start = clientY + window.scrollY
    let pointerY = clientY
    let current: Drag = { from, to: from, dy: 0, height }
    let frame = 0
    const update = () => {
      const dy = pointerY + window.scrollY - start
      // a block above goes below once the dragged top passes its middle; one below goes above
      // once the dragged bottom does (an open exercise is tall: its middle is far from the finger)
      const to = mids.filter((m, j) => (j < from ? m < top + dy : j > from && m < top + dy + height - 8)).length
      current = { from, to, dy, height }
      setDrag(current)
    }
    // near the top or bottom of the screen, the page scrolls along
    const scroll = () => {
      const step = pointerY < 90 ? -12 : pointerY > window.innerHeight - 200 ? 12 : 0
      if (step) {
        window.scrollBy(0, step)
        update()
      }
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)
    setDrag(current)
    return {
      move(y) {
        pointerY = y
        update()
      },
      end() {
        cancelAnimationFrame(frame)
        if (current.to !== current.from) void repo.reorderWorkoutExercises(workout.id, moveBlock(blocks, current.from, current.to)).then(() => setDrag(null))
        else setDrag(null)
      },
    }
  }
  // the handle: drags at once (mouse or finger)
  const startDrag = (from: number, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    const session = beginDrag(from, e.clientY)
    if (!session) return
    const move = (ev: PointerEvent) => session.move(ev.clientY)
    const end = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      session.end()
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }
  // anywhere else on the card: hold the finger still for a moment, then drag (a swipe still
  // scrolls the page; fields and buttons keep their own taps)
  const holdToDrag = (from: number, e: React.TouchEvent<HTMLElement>) => {
    if (drag || e.touches.length !== 1 || blocks.length < 2) return
    if ((e.target as Element).closest('input, select, textarea, button, a, label, .drag-handle')) return
    const startX = e.touches[0].clientX
    const startY = e.touches[0].clientY
    let session: ReturnType<typeof beginDrag> = null
    const hold = setTimeout(() => {
      session = beginDrag(from, startY)
      if (session) navigator.vibrate?.(15)
    }, HOLD_MS)
    const move = (ev: TouchEvent) => {
      const touch = ev.touches[0]
      if (session) {
        ev.preventDefault() // the page does not scroll while dragging
        session.move(touch.clientY)
      } else if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 8) {
        stop() // a swipe: scrolling, not dragging
      }
    }
    const stop = () => {
      clearTimeout(hold)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', end)
      window.removeEventListener('touchcancel', end)
    }
    const end = () => {
      stop()
      session?.end()
    }
    window.addEventListener('touchmove', move, { passive: false })
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', end)
  }
  // the handle also moves with the arrow keys
  const moveByKey = (k: number, e: React.KeyboardEvent) => {
    const to = e.key === 'ArrowUp' ? k - 1 : e.key === 'ArrowDown' ? k + 1 : -1
    if (to < 0 || to >= blocks.length) return
    e.preventDefault()
    void repo.reorderWorkoutExercises(workout.id, moveBlock(blocks, k, to))
  }
  // Join with the next exercise, or separate them. Joining a finished exercise (or one with a finished
  // one) makes no sense, nor separating a superset both finished: only one still being done can be.
  const linkButton = (i: number) => {
    if (i >= workoutExercises.length - 1) return null
    const here = doneIds.has(workoutExercises[i].id)
    const next = doneIds.has(workoutExercises[i + 1].id)
    if (links[i] ? here && next : here || next) return null
    return (
      <button
        className={links[i] ? 'superset-link linked' : 'superset-link'}
        aria-pressed={links[i]}
        onClick={() => void repo.linkWithNext(workoutExercises[i].id, !links[i])}
      >
        {links[i] ? t('superset.unlink') : t('superset.link')}
      </button>
    )
  }
  const shiftOf = (k: number): number => {
    if (!drag) return 0
    if (k === drag.from) return drag.dy
    if (drag.from < drag.to && k > drag.from && k <= drag.to) return -drag.height
    if (drag.to < drag.from && k >= drag.to && k < drag.from) return drag.height
    return 0
  }

  const finish = async () => {
    unlockAudio() // inside the tap, so that a record's celebration may sound
    const done = sets.filter(isDone).length
    const planned = sets.filter((s) => s.pending && s.reps > 0).length
    if (done === 0) {
      if (!(await askConfirm(t('workout.confirmFinishEmpty'), { confirmLabel: t('common.discard') }))) return
    } else if (!(await askConfirm(planned > 0 ? t('workout.confirmFinishPending', { count: planned }) : t('workout.confirmFinish'), { confirmLabel: t('common.finish') }))) {
      return
    }
    const result = await repo.finishWorkout(workout.id)
    timer.stop()
    if (result === 'finished') onFinished(workout.id)
  }
  const discard = async () => {
    if (await askConfirm(t('workout.confirmDiscard'), { confirmLabel: t('common.discard') })) {
      await repo.deleteWorkout(workout.id)
      timer.stop()
    }
  }

  return (
    <div className="workout">
      <div className="workout-header">
        <div className="workout-header-top">
          <span className="muted">{t('workout.startedAt', { time: time(workout.startedAt) })}</span>
          {/* also at the bottom; it asks before discarding */}
          <button className="link-button small discard-link" onClick={() => void discard()}>
            {t('workout.discard')}
          </button>
        </div>
        <div className="header-actions">
          {/* Rest is in the bar at the bottom, always there during the workout */}
          {/* "Finish workout", not just "Finish": it ends the whole workout, and asks first */}
          <button className="button primary finish-button" onClick={() => void finish()}>
            {t('workout.finish')}
          </button>
        </div>
      </div>

      {workoutExercises.length === 0 && <p className="muted center">{t('workout.empty')}</p>}
      {workoutExercises.length === 0 && routines.length > 0 && (
        <label className="load-routine">
          {t('workout.loadRoutine')}
          <select
            value=""
            onChange={(e) => e.target.value && void repo.loadRoutine(workout.id, e.target.value, fromDisplayWeight(WEIGHT_STEP[unit], unit))}
          >
            <option value="" disabled>
              {t('workout.chooseRoutine')}
            </option>
            {routines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* the finished exercises on top get a small title (only when they are grouped there) */}
      {doneOnTop > 0 && (
        <p className="group-title done-legend">
          <span aria-hidden="true">✓ </span>
          {t('workout.doneSection', { count: doneOnTop })}
        </p>
      )}
      {blocks.map((block, k) => (
        <Fragment key={block[0].id}>
        {k === firstOpen && toDo > 0 && (
          <p className="group-title done-legend">{t('workout.toDoSection', { count: toDo })}</p>
        )}
        <div
          ref={(el) => {
            blockEls.current[k] = el
          }}
          className={['exercise-block', k === blocks.length - 1 && 'last', drag && (drag.from === k ? 'dragging' : 'making-room')].filter(Boolean).join(' ')}
          style={drag ? { transform: `translateY(${shiftOf(k)}px)` } : undefined}
          onTouchStart={(e) => holdToDrag(k, e)}
        >
          {/* the exercises of a superset sit together, with one stripe along all of them */}
          <div className={block.length > 1 ? 'block-cards superset-block' : 'block-cards'}>
          {block.map((we, m) => {
            const i = indexOf.get(we.id)!
            const exercise = exerciseById.get(we.exerciseId)
            if (!exercise) return null
            const done = doneIds.has(we.id)
            return (
              <div key={we.id} className={done ? 'exercise-slot done' : 'exercise-slot'} data-id={we.id}>
                <ExerciseCard
                  workoutExercise={we}
                  exercise={exercise}
                  sets={sets.filter((s) => s.workoutExerciseId === we.id)}
                  place={places[i]}
                  workoutSets={sets}
                  workoutExercises={workoutExercises}
                  done={done}
                  collapsed={collapsed.has(we.id)}
                  onToggle={() => toggle(we.id)}
                  // a superset moves as one: its handle is on its first exercise
                  dragHandle={
                    m === 0 && blocks.length > 1
                      ? { onPointerDown: (e) => startDrag(k, e), onKeyDown: (e) => moveByKey(k, e) }
                      : undefined
                  }
                />
                {m < block.length - 1 && linkButton(i)}
              </div>
            )
          })}
          </div>
          {linkButton(indexOf.get(block[block.length - 1].id)!)}
        </div>
        </Fragment>
      ))}
      {toast && (
        <div className="toast wrap workout-toast" role="status">
          {toast}
        </div>
      )}

      <button className="button large" onClick={() => setPicking(true)}>
        + {t('workout.addExercise')}
      </button>
      {workoutExercises.length > 0 && (
        <button className="button" onClick={() => setSavingRoutine(true)}>
          {t('routines.saveFromWorkout')}
        </button>
      )}
      {workoutExercises.length > 0 && (
        <button className="button primary large" onClick={() => void finish()}>
          {t('workout.finish')}
        </button>
      )}
      <button className="button danger-text" onClick={() => void discard()}>
        {t('workout.discard')}
      </button>

      {picking && (
        <ExercisePicker
          inWorkout={new Set(workoutExercises.map((we) => we.exerciseId))}
          onClose={() => setPicking(false)}
          onPickMany={async (exerciseIds) => {
            setPicking(false)
            for (const exerciseId of exerciseIds) {
              const we = await repo.addExerciseToWorkout(workout.id, exerciseId)
              // Start each new exercise with one set ready to fill in.
              if (!sets.some((s) => s.workoutExerciseId === we.id)) await repo.addSet(we.id)
            }
          }}
        />
      )}
      {savingRoutine && (
        <SaveRoutineSheet
          exerciseIds={workoutExercises.map((we) => we.exerciseId)}
          supersets={groupsFromLinks(
            workoutExercises.map((we) => we.exerciseId),
            links,
          )}
          onClose={() => setSavingRoutine(false)}
        />
      )}
    </div>
  )
}

function SaveRoutineSheet({ exerciseIds, supersets, onClose }: { exerciseIds: string[]; supersets: string[][]; onClose(): void }) {
  const { t } = usePrefs()
  const [name, setName] = useState('')
  return (
    <Sheet title={t('routines.saveFromWorkout')} onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!name.trim()) return
          await repo.saveRoutine({ name, exerciseIds, supersets })
          onClose()
        }}
      >
        <label>
          {t('routines.name')}
          <input
            type="text"
            value={name}
            autoFocus
            placeholder={t('routines.namePlaceholder')}
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button className="button primary" type="submit" disabled={!name.trim()}>
          {t('common.save')}
        </button>
      </form>
    </Sheet>
  )
}

function ExerciseCard({
  workoutExercise,
  exercise,
  sets,
  place,
  workoutSets,
  workoutExercises,
  done,
  collapsed,
  onToggle,
  dragHandle,
}: {
  workoutExercise: WorkoutExercise
  exercise: Exercise
  sets: SetEntry[]
  /** Where the exercise sits in its superset, if it is in one. */
  place?: SupersetPlace
  /** Every set and exercise of the workout, to know when rest starts. */
  workoutSets: SetEntry[]
  workoutExercises: WorkoutExercise[]
  /** Every planned set ticked off (shown with a check; it follows the sets). */
  done: boolean
  /** Folded to its name and how many sets are done. */
  collapsed: boolean
  onToggle(): void
  /** The handle that moves the exercise (or its superset) up or down. */
  dragHandle?: { onPointerDown(e: React.PointerEvent<HTMLElement>): void; onKeyDown(e: React.KeyboardEvent): void }
}) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const previous = useLiveQuery(
    () => repo.previousSets(exercise.id, workoutExercise.workoutId),
    [exercise.id, workoutExercise.workoutId],
  )
  // Records from finished workouts; the done sets of this workout that beat them get a PR badge.
  const sessions = useLiveQuery(() => repo.exerciseSessions(exercise.id), [exercise.id])
  const records = useMemo(() => personalRecords(summarizeSessions(sessions ?? [])), [sessions])
  const prMarks = useMemo(
    () => markPersonalRecords(sets.map((s) => (isDone(s) ? s : { ...s, reps: 0 })), records),
    [sets, records],
  )
  const { openExercise } = useNav()
  const name = prefs.exName(exercise)

  // A set that newly beats a record (just ticked off, or its load raised) is celebrated in the rest
  // panel. Records already shown when the card appears are not; each set is celebrated once.
  const timer = useRestTimer()
  const celebrated = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (sessions === undefined) return // records not loaded yet: every mark would look new
    const marked = sets.filter((_, i) => prMarks[i].length > 0)
    if (celebrated.current === null) {
      celebrated.current = new Set(marked.map((s) => s.id))
      return
    }
    const fresh = marked.filter((s) => !celebrated.current?.has(s.id))
    for (const s of fresh) celebrated.current.add(s.id)
    const last = fresh.at(-1)
    if (last) timer.celebrate({ id: last.id, exercise: name, lift: `${prefs.weight(last.weightKg)} × ${last.reps}` })
  }, [sessions, sets, prMarks, timer, name, prefs])

  // Last time's best set (weight and reps together: the best estimated 1RM).
  const lastBest = useMemo(
    () => (previous?.length ? summarizeSession({ workoutId: '', date: 0, sets: previous })?.bestE1rmSet : undefined),
    [previous],
  )
  // Ways to beat the record (the best estimated 1RM): more reps at the record's weight, or a plate
  // step or two heavier with fewer reps.
  const hint = useMemo(() => {
    const best = records.bestE1rm
    if (!best || !previous?.length) return []
    const step = fromDisplayWeight(WEIGHT_STEP[unit], unit)
    const base = best.set.weightKg
    return recordTargets(best.valueKg, [base, base + step, base + 2 * step], 15)
  }, [records, previous, unit])
  const lift = (l: { weightKg: number; reps: number }) => `${prefs.weight(l.weightKg)} × ${l.reps}`

  const remove = async () => {
    if (sets.length === 0 || (await askConfirm(t('workout.confirmRemoveExercise', { name }), { confirmLabel: t('common.remove') }))) {
      await repo.removeWorkoutExercise(workoutExercise.id)
    }
  }

  const cardClass = ['card', place && 'superset', place?.first && 'superset-first', place?.last && 'superset-last', collapsed && 'collapsed']
    .filter(Boolean)
    .join(' ')
  const setsDone = sets.filter(isDone).length
  const setsPlanned = sets.filter((s) => !s.pending || s.reps > 0).length
  const stepKg = fromDisplayWeight(WEIGHT_STEP[unit], unit)
  // a drop set shows the number of the set it follows
  const numbers: number[] = []
  for (const s of sets) numbers.push((numbers.at(-1) ?? 0) + (s.drop ? 0 : 1))

  return (
    <section className={cardClass}>
      {place?.first && <span className="superset-tag">{t('superset.label')}</span>}
      <div className="card-header exercise-header">
        {dragHandle && (
          <button
            type="button"
            className="icon-button drag-handle"
            aria-label={t('workout.dragHandle', { name })}
            title={t('workout.dragHandle', { name })}
            onPointerDown={dragHandle.onPointerDown}
            onKeyDown={dragHandle.onKeyDown}
          >
            <span aria-hidden="true">⠿</span>
          </button>
        )}
        <h2>
          {done && (
            <span className="exercise-done" role="img" aria-label={t('workout.doneMark')} title={t('workout.doneMark')}>
              ✓
            </span>
          )}
          <button className="link-button" onClick={() => openExercise(exercise.id)}>
            {name}
          </button>
        </h2>
        {!collapsed && (
          <button className="button small danger-text" onClick={() => void remove()}>
            {t('workout.removeExercise')}
          </button>
        )}
        <button
          type="button"
          className="icon-button collapse-toggle"
          aria-expanded={!collapsed}
          aria-label={t(collapsed ? 'workout.expand' : 'workout.collapse', { name })}
          onClick={onToggle}
        >
          <ChevronIcon open={!collapsed} />
        </button>
      </div>
      {collapsed ? (
        setsPlanned > 0 && <p className="muted small collapsed-summary">{t('workout.setsDone', { done: setsDone, total: setsPlanned })}</p>
      ) : (
        <>
      {workoutExercise.target && <Prescription t={t} target={workoutExercise.target} weights={prefs} />}
      {previous && previous.length === 0 && <p className="muted small">{t('workout.firstTime')}</p>}
      {lastBest && (
        <p className="muted small">
          {t('workout.lastBest', { set: lift(lastBest) })}
          {records.bestE1rm && (
            <>
              <br />
              {t('workout.record', { set: lift(records.bestE1rm.set) })}
              {records.heaviest && records.heaviest.weightKg > records.bestE1rm.set.weightKg && (
                <> · {t('workout.heaviest', { set: lift(records.heaviest) })}</>
              )}
            </>
          )}
        </p>
      )}
      {hint.length > 0 && (
        <p className="hint small">
          <DumbbellIcon />
          <span>
            {t('workout.recordHint', { targets: '' })}
            {hint.map((h, i) => (
              <span key={h.weightKg} className="nowrap">
                {i > 0 && ' · '}
                {lift(h)}
              </span>
            ))}
          </span>
        </p>
      )}
      {sets.length > 0 && (
        <table className="sets">
          <thead>
            <tr>
              <th>{t('workout.set')}</th>
              <th>{prefs.unit}</th>
              <th>{t('workout.reps')}</th>
              <th>
                <span className="visually-hidden">{t('workout.done')}</span>
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sets.map((s, i) => (
              <Fragment key={s.id}>
                <SetRow
                  set={s}
                  index={numbers[i]}
                  pr={prMarks[i]}
                  locked={s.pending ? sets.slice(0, i).some((above) => above.pending) : sets.slice(i + 1).some((below) => !below.pending)}
                  rests={() => restsAfter(s, workoutSets, workoutExercises)}
                  restSeconds={restSecondsAfter(workoutExercise.id, workoutExercises)}
                />
                {/* after a set and its drops: where another drop would go */}
                {!sets[i + 1]?.drop && numbers[i] > 0 && (
                  <tr className="add-drop-row">
                    <td colSpan={5}>
                      <button
                        className="add-drop"
                        onClick={() => void repo.addDropAfter(s.id, stepKg)}
                        aria-label={t('workout.addDropAfter', { n: numbers[i] })}
                      >
                        ↳ {t('workout.addDropPrompt')}
                      </button>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
      <button className="button" onClick={() => void repo.addSet(workoutExercise.id)}>
        + {t('workout.addSet')}
      </button>
        </>
      )}
    </section>
  )
}

function SetRow({
  set,
  index,
  pr,
  locked,
  rests,
  restSeconds,
}: {
  set: SetEntry
  /** The set's number; a drop set shows the number of the set it follows. */
  index: number
  pr: PrKind[]
  /**
   * Sets of an exercise are ticked off in order: a pending set waits for the ones above it, and a
   * done set cannot be unticked while one below it is done.
   */
  locked: boolean
  /** Whether ticking this set off starts the rest (not before a drop or mid-superset). */
  rests(): boolean
  restSeconds?: number
}) {
  const prefs = usePrefs()
  const { t, unit, restAuto } = prefs
  const timer = useRestTimer()
  const done = !set.pending
  const label = `${t('workout.set')} ${index}${set.drop ? ` · ${t('workout.drop')}` : ''}`

  const toggle = () => {
    // Ticking off a set with no reps makes no sense; leave it planned. And it goes in order (locked).
    if (locked || (!done && set.reps <= 0)) return
    // where the card is at the tap, before anything moves: the screen keeps it there if it finishes
    lastTick = { id: set.workoutExerciseId, spot: screenSpot(set.workoutExerciseId), at: Date.now() }
    void repo.setDone(set.id, !done)
    if (!done && restAuto && rests()) timer.start(restSeconds) // the routine's rest, else the default
  }

  return (
    <tr className={[done && 'set-done', set.drop && 'set-drop'].filter(Boolean).join(' ') || undefined}>
      <td className="set-index">
        {set.drop ? (
          <span className="drop-mark" title={t('workout.drop')}>
            ↘<span className="drop-label">{t('workout.drop')}</span>
          </span>
        ) : (
          index
        )}
        {pr.length > 0 && (
          <span className="tag pr" title={pr.map((k) => t(k === 'weight' ? 'pr.weight' : 'pr.e1rm')).join(' · ')}>
            {t('pr.badge')}
          </span>
        )}
      </td>
      <td>
        <NumberField
          ariaLabel={`${label}: ${unit}`}
          value={toDisplayWeight(set.weightKg, unit)}
          format={(v) => prefs.num(v)}
          onCommit={(v) => void repo.updateSet(set.id, { weightKg: fromDisplayWeight(v, unit) })}
          live
        />
      </td>
      <td>
        <NumberField
          integer
          ariaLabel={`${label}: ${t('workout.reps')}`}
          value={set.reps}
          format={(v) => String(v)}
          onCommit={(v) => void repo.updateSet(set.id, { reps: v })}
          live
        />
      </td>
      <td>
        <button
          className={done ? 'check-button checked' : 'check-button'}
          aria-pressed={done}
          aria-label={`${label}: ${t('workout.done')}`}
          title={locked ? t(done ? 'workout.undoInOrder' : 'workout.doneInOrder') : undefined}
          disabled={locked || (!done && set.reps <= 0)}
          onClick={toggle}
        >
          ✓
        </button>
      </td>
      <td>
        <button className="icon-button small-icon" aria-label={t('workout.deleteSet')} onClick={() => void repo.deleteSet(set.id)}>
          ✕
        </button>
      </td>
    </tr>
  )
}
