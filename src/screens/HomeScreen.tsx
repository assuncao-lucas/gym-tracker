import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { requestSignUp, useAccount } from '../accountContext'
import { repo } from '../data/instance'
import { BACKUP_REMINDER_DAYS, workoutsNeedingBackup } from '../domain/backup'
import { fromDisplayWeight, WEIGHT_STEP } from '../domain/calc'
import type { Routine, Workout } from '../domain/types'
import { planRuns } from '../domain/weekdays'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { useSync } from '../syncContext'
import { Cat } from '../ui/Cat'
import { useHeaderSlot } from '../ui/headerSlot'
import { AccountIcon, CloseIcon } from '../ui/icons'
import { correctedText, parseCorrection } from '../ui/correction'
import { HeroNotes } from '../ui/HeroNotes'
import { InstallNotice } from '../ui/InstallGuide'
import { AccountNudge } from '../ui/AccountGateSheet'
import { guardStart } from '../ui/accountGate'
import { useRoutineSheets } from '../ui/routineSheets'
import { useWorkoutName } from '../ui/routineNames'
import { showRoutinesNext } from '../ui/catalogScroll'
import { startRoutineFolded } from '../ui/collapsed'
import { useCardioPlan } from '../ui/cardioPlan'
import { useRide } from '../rideTracker'
import { RIDE_ICON, rideElapsedMs, rideKind, type Ride } from '../domain/ride'
import { UpdateNotice } from '../ui/UpdateNotice'
import { WeekPlanner } from '../ui/WeekPlan'
import { WeekProgressLine } from '../ui/WeekProgressLine'
import { WorkoutSummary } from '../ui/WorkoutSummary'
import { TodayHeading, TodayRows } from '../ui/TodayRows'
import { useTodayPlan, type TodayPlan } from '../ui/useTodayPlan'
import { usePrograms } from '../ui/programs'
import { activePrograms, nextRoutineId, type Program } from '../domain/programs'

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
  // a ride or a run going on (the app was left, or another tab opened, while it records)
  const riding = useRide()?.ride
  const [planning, setPlanning] = useState(false)
  const routineNames = useWorkoutName()
  // today: the planned routines, ticked off once done, and the other workouts finished today
  const plan = useTodayPlan(routines, routineNames)
  const [summaryOf, setSummaryOf] = useState<string>()
  // someone may only do cardio, with no routine at all
  const cardioPlan = useCardioPlan()
  const anyRide = useLiveQuery(async () => (await repo.db.rides.limit(1).count()) > 0, [], false)
  // with no weekly schedule, the plan's next routine: the one after the last done (the plan
  // started last, if there are more)
  const programs = usePrograms()
  const recent = useLiveQuery(() => repo.recentRoutineIds(), [], [])
  const current = activePrograms(programs).sort((a, b) => b.startedAt - a.startedAt)[0]
  const nextId = current && nextRoutineId(current, recent, new Set(routines.map((r) => r.id)))
  const suggested = current && nextId ? { program: current, routine: routines.find((r) => r.id === nextId)! } : undefined
  // a workout started here opens in the Workout tab
  // (without an account, only the first one: then it asks for one)
  const begin = (start: () => Promise<unknown>) => {
    if (guardStart()) void start().then(() => nav.openTab('workout'))
  }
  const startRoutine = (id: string) => begin(() => startRoutineFolded(id, fromDisplayWeight(WEIGHT_STEP[prefs.unit], prefs.unit)))
  const startFree = () => begin(() => repo.startWorkout())
  // a workout running takes no other start (it would load into it)
  const sheets = useRoutineSheets(routines, exerciseById, active === null ? startRoutine : undefined)
  const intro = useIntro()
  const account = useAccount()
  const signedOut = account.available && account.user === null && !account.termsNeeded

  return (
    <div className="start-screen">
      <AccountButton />
      <UpdateNotice tab="home" />
      <BackupReminder />
      <AccountNudge />
      <InstallNotice />
      <div className={intro ? 'hero' : 'hero no-intro'}>
        <div className="hero-art">
          <Cat cat={prefs.cat} pose="lift" className="hero-cat" plates={1} />
          <HeroNotes />
        </div>
        <HeroLine text={t('workout.heroLine')} />
        <WeekProgressLine />
      </div>
      {(routines.length > 0 || cardioPlan || anyRide) && (
        <button className="button week-plan-button" onClick={() => setPlanning(true)}>
          📅 {t('week.title')}
        </button>
      )}
      {active === undefined ? null : active || riding ? (
        <>
          {active && <RunningCard workout={active} routineNames={routineNames} onContinue={() => nav.openTab('workout')} />}
          {riding && <RideRunningCard ride={riding} tour={!active} onContinue={() => nav.openTab('cardio')} />}
        </>
      ) : routines.length === 0 ? (
        <>
          {(plan.cardioPlanned || plan.rides.length > 0) && (
            <section className="card today-card" aria-label={t('week.todayTitle')}>
              <TodayHeading label={t('week.todayTitle')} plan={plan} />
              <TodayRows rows={plan.rows} plan={plan} onStart={startRoutine} onSummary={setSummaryOf} />
            </section>
          )}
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
        </>
      ) : (
        <NextCard
          plan={plan}
          planned={[...routines, cardioPlan ?? {}].some((r) => planRuns(r, plan.dayStart))}
          suggested={suggested}
          onOpen={sheets.open}
          onStart={startRoutine}
          onOpenTab={() => nav.openTab('workout')}
          onChoose={() => {
            showRoutinesNext()
            nav.openTab('workout')
          }}
          onFree={startFree}
          onOpenWorkout={setSummaryOf}
          onCardio={() => nav.openTab('cardio')}
        />
      )}

      {summaryOf && <WorkoutSummary workoutId={summaryOf} onClose={() => setSummaryOf(undefined)} />}
      {planning && <WeekPlanner routines={routines} onOpen={sheets.open} onClose={() => setPlanning(false)} />}
      {sheets.sheets}
    </div>
  )
}

/**
 * In the title bar, as in many apps: "Sign in" with the cat while signed out, the cat as an avatar
 * once signed in; either opens Settings → Account (the sign-in form when signed out).
 */
function AccountButton() {
  const { t } = usePrefs()
  const account = useAccount()
  const nav = useNav()
  const slot = useHeaderSlot()
  if (!slot || !account.available) return null
  const signedIn = Boolean(account.user || account.termsNeeded)
  return createPortal(
    <button
      className={signedIn ? 'account-button avatar' : 'account-button'}
      aria-label={signedIn ? t('account.title') : undefined}
      onClick={() => {
        requestSignUp('signIn')
        nav.openTab('settings')
      }}
    >
      <AccountIcon signedIn={signedIn} />
      {!signedIn && t('account.signIn')}
    </button>,
    slot,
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
 * With routines and no workout running: today as a checklist of the weekly plan (each routine
 * ticked off once done, with the workouts done outside it), then what to do next. Without a plan,
 * no guess (an old routine may be long out of use): the button opens the list to pick from. The
 * day's rides and runs are listed too; they do the cardio of the plan, never a routine.
 */
function NextCard({
  plan,
  planned,
  suggested,
  onOpen,
  onStart,
  onOpenTab,
  onChoose,
  onFree,
  onOpenWorkout,
  onCardio,
}: {
  plan: TodayPlan
  planned: boolean
  /** The plan's next routine, offered when nothing is scheduled at all. */
  suggested?: { program: Program; routine: Routine }
  onOpen(routine: Routine): void
  onStart(id: string): void
  /** The Workout tab, from its top. */
  onOpenTab(): void
  /** The Workout tab, down at its routines. */
  onChoose(): void
  onFree(): void
  onOpenWorkout(id: string): void
  onCardio(): void
}) {
  const { t } = usePrefs()
  // the day's only routine, not done yet: shown big, with its own Start
  const single = plan.rows.length === 1 && !plan.rows[0].done && !plan.cardioPending ? plan.pending[0] : undefined
  // the same when the day only has cardio
  const onlyCardio = plan.rows.length === 0 && plan.cardioPending
  const hasRides = plan.rides.length > 0
  return (
    <section className="card next-card today-card" data-tour="next" aria-label={t('week.todayTitle')}>
      <TodayHeading label={t('week.todayTitle')} plan={plan} count={!(single || onlyCardio) || hasRides} />
      {single ? (
        <>
          <button className="link-button today-routine-name next-routine" onClick={() => onOpen(single)}>
            {single.name}
          </button>
          <button className="button primary large" onClick={() => onStart(single.id)}>
            {t('home.start', { name: single.name })}
          </button>
        </>
      ) : onlyCardio ? (
        <button className="button primary large" onClick={onCardio}>
          {t('home.start', { name: t('tab.cardio') })}
        </button>
      ) : (
        (plan.rows.length > 0 || hasRides) && <TodayRows rows={plan.rows} plan={plan} onStart={onStart} onOpen={onOpen} onSummary={onOpenWorkout} />
      )}
      {single && hasRides && <TodayRows rows={[]} plan={plan} onStart={onStart} />}
      {plan.rows.length === 0 && !plan.cardioPlanned && !planned && suggested ? (
        <>
          <p className="next-note">{t('programs.next', { name: suggested.program.name })}</p>
          <button className="link-button today-routine-name next-routine" onClick={() => onOpen(suggested.routine)}>
            {suggested.routine.name}
          </button>
          <button className="button primary large" onClick={() => onStart(suggested.routine.id)}>
            {t('home.start', { name: suggested.routine.name })}
          </button>
          <button className="link-button" onClick={onChoose}>
            {t('home.otherRoutine')}
          </button>
        </>
      ) : (
        plan.rows.length === 0 &&
        !plan.cardioPlanned && (
          <>
            <p className="next-note">{t(planned ? 'home.restDay' : 'home.pick')}</p>
            <button className={planned ? 'button large' : 'button primary large'} onClick={onOpenTab}>
              {t('home.choose')}
            </button>
          </>
        )
      )}
      <div className="next-links">
        {(plan.rows.length > 0 || plan.cardioPlanned) && (
          <button className="link-button" onClick={onChoose}>
            {t(plan.pending.length === 0 ? 'home.another' : 'home.otherRoutine')}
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

/** A ride or a run going on: how long and how far so far, and the way back to it. */
function RideRunningCard({ ride, tour, onContinue }: { ride: Ride; tour: boolean; onContinue(): void }) {
  const { t, num } = usePrefs()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(tick)
  }, [])
  const kind = rideKind(ride)
  const name = t(`ride.kind.${kind}`)
  return (
    <section className="card next-card today-card running-card" data-tour={tour ? 'next' : undefined} aria-label={t('home.running')}>
      <p className="today-title">
        {t('home.running')} · {t('home.minutes', { min: Math.floor(rideElapsedMs(ride, now) / 60000) })}
      </p>
      <p className="next-running">
        <strong>
          {RIDE_ICON[kind]} {name}
        </strong>
        <span className="muted"> · {num(ride.distanceM / 1000, 2)} km{ride.pausedAt !== undefined && ` · ${t('ride.paused')}`}</span>
      </p>
      <button className="button primary large" onClick={onContinue}>
        {t('home.continueCardio', { kind: name.toLowerCase() })}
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
  // closed with ✕: away for as long as after a backup, then back if there is still none
  const [hiddenAt, setHiddenAt] = useState(() => Number(localStorage.getItem(BACKUP_HIDDEN_KEY)) || 0)
  const count = useLiveQuery(async () => {
    const now = Date.now()
    if (now - hiddenAt < BACKUP_REMINDER_DAYS * 86400000) return undefined
    const finished = (await repo.finishedWorkouts()).map((w) => w.finishedAt!)
    return workoutsNeedingBackup(finished, safeUntil, now)
  }, [safeUntil, hiddenAt])
  if (!count) return null
  return (
    <div className="notice install-notice" role="status">
      <p>{t('backup.reminder', { count })}</p>
      <button className="button small" onClick={() => openTab('settings')}>
        {t('backup.export')}
      </button>
      <button
        className="icon-button"
        aria-label={t('install.hide')}
        onClick={() => {
          const now = Date.now()
          localStorage.setItem(BACKUP_HIDDEN_KEY, String(now))
          setHiddenAt(now)
        }}
      >
        <CloseIcon />
      </button>
    </div>
  )
}

/** When the start screen's backup reminder was closed. */
const BACKUP_HIDDEN_KEY = 'gym-tracker.backupReminderHiddenAt'

