import { UpdateNotice } from '../ui/UpdateNotice'
import { InstallNotice } from '../ui/InstallGuide'
import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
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
import { DumbbellIcon, PencilIcon, TrashIcon } from '../ui/icons'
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

function ActiveWorkout({ workout, onFinished }: { workout: Workout; onFinished(workoutId: string): void }) {
  const { t, time, unit } = usePrefs()
  const timer = useRestTimer()
  const [picking, setPicking] = useState(false)
  const [savingRoutine, setSavingRoutine] = useState(false)
  const workoutExercises = useLiveQuery(() => repo.workoutExercises(workout.id), [workout.id], [])
  const sets = useLiveQuery(() => repo.workoutSets(workout.id), [workout.id], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  const links = linksFromSupersetIds(workoutExercises)
  const places = supersetPlaces(links)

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
          <button className="button small" onClick={() => timer.start()} aria-label={t('rest.startManual')}>
            ⏱ {t('rest.label')}
          </button>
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

      {workoutExercises.map((we, i) => {
        const exercise = exerciseById.get(we.exerciseId)
        if (!exercise) return null
        return (
          <div key={we.id} className="exercise-slot">
            <ExerciseCard
              workoutExercise={we}
              exercise={exercise}
              sets={sets.filter((s) => s.workoutExerciseId === we.id)}
              place={places[i]}
              workoutSets={sets}
              workoutExercises={workoutExercises}
            />
            {i < workoutExercises.length - 1 && (
              <button
                className={links[i] ? 'superset-link linked' : 'superset-link'}
                aria-pressed={links[i]}
                onClick={() => void repo.linkWithNext(we.id, !links[i])}
              >
                {links[i] ? t('superset.unlink') : t('superset.link')}
              </button>
            )}
          </div>
        )
      })}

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
}: {
  workoutExercise: WorkoutExercise
  exercise: Exercise
  sets: SetEntry[]
  /** Where the exercise sits in its superset, if it is in one. */
  place?: SupersetPlace
  /** Every set and exercise of the workout, to know when rest starts. */
  workoutSets: SetEntry[]
  workoutExercises: WorkoutExercise[]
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

  const cardClass = ['card', place && 'superset', place?.first && 'superset-first', place?.last && 'superset-last']
    .filter(Boolean)
    .join(' ')
  const stepKg = fromDisplayWeight(WEIGHT_STEP[unit], unit)
  // a drop set shows the number of the set it follows
  const numbers: number[] = []
  for (const s of sets) numbers.push((numbers.at(-1) ?? 0) + (s.drop ? 0 : 1))

  return (
    <section className={cardClass}>
      {place?.first && <span className="superset-tag">{t('superset.label')}</span>}
      <div className="card-header">
        <h2>
          <button className="link-button" onClick={() => openExercise(exercise.id)}>
            {name}
          </button>
        </h2>
        <button className="button small danger-text" onClick={() => void remove()}>
          {t('workout.removeExercise')}
        </button>
      </div>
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
