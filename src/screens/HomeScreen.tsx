import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { requestSignUp, useAccount } from '../accountContext'
import { repo } from '../data/instance'
import { workoutsNeedingBackup } from '../domain/backup'
import { fromDisplayWeight, WEIGHT_STEP } from '../domain/calc'
import type { Routine, Workout } from '../domain/types'
import { planRuns, routinesForDay, startOfDay, weekdayName } from '../domain/weekdays'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { useSync } from '../syncContext'
import { Cat } from '../ui/Cat'
import { correctedText, parseCorrection } from '../ui/correction'
import { HeroNotes } from '../ui/HeroNotes'
import { InstallNotice } from '../ui/InstallGuide'
import { useRoutineSheets } from '../ui/routineSheets'
import { startRoutineFolded } from '../ui/collapsed'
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

/** The app's first tab: the cat, the week's progress and the next step (the routines are in the Workout tab). */
export function HomeScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const nav = useNav()
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  // undefined while loading, null when no workout is running
  const active = useLiveQuery(async () => (await repo.activeWorkout()) ?? null, [])
  const [planning, setPlanning] = useState(false)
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
  const startRoutine = (id: string) => begin(startRoutineFolded(id, fromDisplayWeight(WEIGHT_STEP[prefs.unit], prefs.unit)))
  const startFree = () => begin(repo.startWorkout())
  // a workout running takes no other start (it would load into it)
  const sheets = useRoutineSheets(routines, exerciseById, active === null ? startRoutine : undefined)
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
      {routines.length > 0 && (
        <button className="button week-plan-button" onClick={() => setPlanning(true)}>
          📅 {t('week.title')}
        </button>
      )}
      {active === undefined ? null : active ? (
        <RunningCard workout={active} routineNames={routineNames} onContinue={() => nav.openTab('workout')} />
      ) : routines.length === 0 ? (
        <FirstSteps
          signedOut={signedOut}
          onImport={sheets.openImport}
          onNew={sheets.openNew}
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
          onOpen={sheets.open}
          onStart={startRoutine}
          onChoose={() => nav.openTab('workout')}
          onFree={startFree}
          onOpenWorkout={setSummaryOf}
        />
      )}

      {summaryOf && <WorkoutSummary workoutId={summaryOf} onClose={() => setSummaryOf(undefined)} />}
      {planning && <WeekPlanner routines={routines} onOpen={sheets.open} onClose={() => setPlanning(false)} />}
      {sheets.sheets}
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
  onOpenWorkout,
}: {
  today: Routine[]
  done: { id: string; label: string; startedAt: number }[]
  planned: boolean
  onOpen(routine: Routine): void
  onStart(id: string): void
  onChoose(): void
  onFree(): void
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
          {state.total > 0 && <span className="muted"> · {t(state.total === 1 ? 'home.setsDone.one' : 'home.setsDone', { done: state.done, total: state.total })}</span>}
        </p>
      )}
      <button className="button primary large" onClick={onContinue}>
        {t('home.continue')}
      </button>
    </section>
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

