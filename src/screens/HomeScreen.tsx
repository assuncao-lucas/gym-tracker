import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { requestSignUp, useAccount } from '../accountContext'
import { repo } from '../data/instance'
import { workoutsNeedingBackup } from '../domain/backup'
import { fromDisplayWeight, WEIGHT_STEP } from '../domain/calc'
import type { Exercise, MuscleGroup, Routine, Workout } from '../domain/types'
import { filterByGroup, planRuns, routinesForDay, startOfDay, weekdayName } from '../domain/weekdays'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { useSync } from '../syncContext'
import { Cat } from '../ui/Cat'
import { Sheet } from '../ui/common'
import { correctedText, parseCorrection } from '../ui/correction'
import { HeroNotes } from '../ui/HeroNotes'
import { PencilIcon, TrashIcon } from '../ui/icons'
import { InstallNotice } from '../ui/InstallGuide'
import { DeleteRoutineSheet, RoutineEditor } from '../ui/RoutineEditor'
import { RoutineChips } from '../ui/RoutineChips'
import { RoutineDetails, RoutinePlan } from '../ui/RoutineDetails'
import { RoutineImport, type ImportSource } from '../ui/RoutineImport'
import { SheetImport } from '../ui/SheetImport'
import { UpdateNotice } from '../ui/UpdateNotice'
import { WeekPlanner } from '../ui/WeekPlan'
import { WeekProgressLine } from '../ui/WeekProgressLine'
import { WorkoutSummary } from '../ui/WorkoutSummary'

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

/** The app's first tab: the cat, the week's progress, the next step and the routines. */
export function HomeScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const nav = useNav()
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  // undefined while loading, null when no workout is running
  const active = useLiveQuery(async () => (await repo.activeWorkout()) ?? null, [])
  // null: closed; 'new': creating; a routine: editing it
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)
  // the import sheet (template, AI table, file), then the review of what it read
  const [choosingImport, setChoosingImport] = useState(false)
  const [importing, setImporting] = useState<ImportSource | null>(null)
  const [deleting, setDeleting] = useState<Routine | null>(null)
  // "Start a workout" asks what to start: a free workout or one of the routines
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
  const routineNames = (ids: readonly string[]) =>
    ids.map((id) => routines.find((r) => r.id === id)?.name).filter(Boolean).join(' + ') || t('firstSteps.free')
  const doneToday = finishedToday.map((f) => ({ id: f.workout.id, label: routineNames(f.routineIds), startedAt: f.workout.startedAt }))
  const [summaryOf, setSummaryOf] = useState<string>()
  // a workout started here opens in the Workout tab
  const begin = (start: Promise<unknown>) => void start.then(() => nav.openTab('workout'))
  const startRoutine = (id: string) => begin(repo.startRoutine(id, fromDisplayWeight(WEIGHT_STEP[prefs.unit], prefs.unit)))
  const startFree = () => begin(repo.startWorkout())
  const intro = useIntro()
  const account = useAccount()
  const signedOut = account.available && account.user === null && !account.termsNeeded

  return (
    <div className="start-screen">
      <UpdateNotice tab="home" />
      <BackupReminder />
      <InstallNotice />
      <div className={intro ? 'hero' : 'hero no-intro'}>
        <div className="hero-art">
          <Cat cat={prefs.cat} pose="lift" className="hero-cat" plates={1} />
          <HeroNotes />
        </div>
        <HeroLine text={t('workout.heroLine')} />
        <WeekProgressLine />
      </div>
      {active === undefined ? null : active ? (
        <RunningCard workout={active} routineNames={routineNames} onContinue={() => nav.openTab('workout')} />
      ) : routines.length === 0 ? (
        <FirstSteps
          signedOut={signedOut}
          onImport={() => setChoosingImport(true)}
          onNew={() => setEditing('new')}
          onFree={startFree}
          onAccount={() => {
            requestSignUp()
            nav.openTab('settings')
          }}
        />
      ) : (
        <NextCard
          today={today}
          done={doneToday}
          planned={routines.some((r) => planRuns(r, dayStart))}
          onOpen={(r) => setViewingId(r.id)}
          onStart={startRoutine}
          onChoose={() => setChoosingStart(true)}
          onFree={startFree}
          onPlan={() => setPlanning(true)}
          onOpenWorkout={setSummaryOf}
        />
      )}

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
        {routines.length === 0 && <p className="muted small">{t('routines.empty')}</p>}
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
                {/* a workout running takes no other start (it would load into it) */}
                {active === null && (
                  <button className="button primary small" onClick={() => startRoutine(r.id)}>
                    {t('routines.start')}
                  </button>
                )}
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
          onFree={startFree}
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
          onStart={active === null ? () => startRoutine(viewing.id) : undefined}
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
      {editing && <RoutineEditor routine={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteRoutineSheet routine={deleting} onClose={() => setDeleting(null)} onDeleted={() => setDeleting(null)} />}
    </div>
  )
}

/** No routine yet: the way through the app, step by step (make a routine, train, see the progress). */
function FirstSteps({
  signedOut,
  onImport,
  onNew,
  onFree,
  onAccount,
}: {
  signedOut: boolean
  onImport(): void
  onNew(): void
  onFree(): void
  onAccount(): void
}) {
  const { t } = usePrefs()
  return (
    <section className="card next-card steps-card" data-tour="next" aria-label={t('firstSteps.title')}>
      <p className="today-title">{t('firstSteps.title')}</p>
      <ol className="steps">
        <li className="step current">
          <span className="step-number" aria-hidden="true">1</span>
          <div className="step-body">
            <strong>{t('home.step.routine')}</strong>
            <span className="muted small">{t('home.step.routineHint')}</span>
            <div className="button-row">
              <button className="button primary small" onClick={onImport}>
                📄 {t('routines.import')}
              </button>
              <button className="button small" onClick={onNew}>
                + {t('home.step.create')}
              </button>
            </div>
          </div>
        </li>
        <li className="step">
          <span className="step-number" aria-hidden="true">2</span>
          <div className="step-body">
            <strong>{t('home.step.train')}</strong>
            <span className="muted small">{t('home.step.trainHint')}</span>
          </div>
        </li>
        <li className="step">
          <span className="step-number" aria-hidden="true">3</span>
          <div className="step-body">
            <strong>{t('home.step.progress')}</strong>
            <span className="muted small">{t('home.step.progressHint')}</span>
          </div>
        </li>
      </ol>
      <div className="next-links">
        <button className="link-button" onClick={onFree}>
          {t('home.orFree')}
        </button>
        {signedOut && (
          <button className="link-button" onClick={onAccount}>
            {t('firstSteps.account')}
          </button>
        )}
      </div>
    </section>
  )
}

/**
 * With routines and no workout running: today's finished workouts, then what to do next. The weekly
 * plan's routines for today when there is a plan (or a rest day); without a plan, no guess (an old
 * routine may be long out of use): the button opens the list to pick from.
 */
function NextCard({
  today,
  done,
  planned,
  onOpen,
  onStart,
  onChoose,
  onFree,
  onPlan,
  onOpenWorkout,
}: {
  today: Routine[]
  done: { id: string; label: string; startedAt: number }[]
  planned: boolean
  onOpen(routine: Routine): void
  onStart(id: string): void
  onChoose(): void
  onFree(): void
  onPlan(): void
  onOpenWorkout(id: string): void
}) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const [day] = useState(() => new Date().getDay())
  const single = today.length === 1 ? today[0] : undefined
  return (
    <section className="card next-card today-card" data-tour="next" aria-label={t('week.todayTitle')}>
      <p className="today-title">
        {t('week.todayTitle')}, {weekdayName(lang, day)}
      </p>
      {done.map((w) => (
        <button key={w.id} className="today-done" onClick={() => onOpenWorkout(w.id)} aria-label={t('week.openSummary', { name: w.label })}>
          <span className="today-check" aria-hidden="true">
            ✓
          </span>
          <span className="today-done-name">{w.label}</span>
          <span className="muted small">{prefs.time(w.startedAt)}</span>
        </button>
      ))}
      {done.length > 0 && today.length > 0 && <p className="today-subtitle">{t('week.plannedLabel')}</p>}
      {single ? (
        <>
          <button className="link-button today-routine-name next-routine" onClick={() => onOpen(single)}>
            {single.name}
          </button>
          <button className="button primary large" onClick={() => onStart(single.id)}>
            {t('home.start', { name: single.name })}
          </button>
        </>
      ) : (
        today.map((r) => (
          <div key={r.id} className="today-routine">
            <button className="link-button today-routine-name" onClick={() => onOpen(r)}>
              {r.name}
            </button>
            <button className="button primary small" onClick={() => onStart(r.id)}>
              {t('routines.start')}
            </button>
          </div>
        ))
      )}
      {today.length === 0 && done.length === 0 && (
        <>
          <p className="next-note">{t(planned ? 'home.restDay' : 'home.pick')}</p>
          <button className={planned ? 'button large' : 'button primary large'} onClick={onChoose}>
            {t('home.choose')}
          </button>
        </>
      )}
      <div className="next-links">
        {(today.length > 0 || done.length > 0) && (
          <button className="link-button" onClick={onChoose}>
            {t(done.length > 0 && today.length === 0 ? 'home.another' : 'home.otherRoutine')}
          </button>
        )}
        <button className="link-button" onClick={onFree}>
          {t('firstSteps.free')}
        </button>
        {!planned && (
          <button className="link-button" onClick={onPlan}>
            {t('home.planHint')}
          </button>
        )}
      </div>
    </section>
  )
}

/** A workout is running: where it stands, and the way back to it. */
function RunningCard({
  workout,
  routineNames,
  onContinue,
}: {
  workout: Workout
  routineNames(ids: readonly string[]): string
  onContinue(): void
}) {
  const { t } = usePrefs()
  const state = useLiveQuery(() => repo.workoutState(workout.id), [workout.id])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(tick)
  }, [])
  const minutes = Math.max(0, Math.floor((now - workout.startedAt) / 60000))
  return (
    <section className="card next-card today-card running-card" data-tour="next" aria-label={t('home.running')}>
      <p className="today-title">
        {t('home.running')} · {t('home.minutes', { min: minutes })}
      </p>
      {state && (
        <p className="next-running">
          <strong>{routineNames(state.routineIds)}</strong>
          {state.total > 0 && <span className="muted"> · {t('home.setsDone', { done: state.done, total: state.total })}</span>}
        </p>
      )}
      <button className="button primary large" onClick={onContinue}>
        {t('home.continue')}
      </button>
    </section>
  )
}

/** What "Start workout" starts: a free workout (on top, highlighted) or one of the routines. */
export function StartChooser({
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

