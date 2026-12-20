import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { repo } from './data/instance'
import type { MessageKey } from './i18n/en'
import { NavContext, type Nav, type TabId } from './nav'
import { usePrefs } from './prefsContext'
import { RestTimerBar } from './restTimer'
import { restoreRide, useRide } from './rideTracker'
import { rideElapsedMs } from './domain/ride'
import { ExerciseProgressScreen } from './screens/ExerciseProgressScreen'
import { ExercisesScreen } from './screens/ExercisesScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { WeekScreen } from './screens/WeekScreen'
import { HomeScreen } from './screens/HomeScreen'
import { WorkoutScreen } from './screens/WorkoutScreen'
import { TabIcon } from './ui/icons'
import { TermsGate } from './ui/Terms'
import { RestPushOffer } from './ui/RestPushOffer'
import { Tour } from './ui/Tour'
import { TOUR_DONE_KEY, TourContext } from './tourContext'
import { takeUpdateResult } from './update'
import { CrashBoundary } from './ui/CrashBoundary'
import { DialogHost } from './ui/DialogHost'
import { setHeaderSlot } from './ui/headerSlot'

const TABS = [
  { id: 'home', label: 'tab.home', Screen: HomeScreen },
  { id: 'workout', label: 'tab.workout', Screen: WorkoutScreen },
  { id: 'history', label: 'tab.history', Screen: HistoryScreen },
  { id: 'exercises', label: 'tab.exercises', Screen: ExercisesScreen },
  { id: 'settings', label: 'tab.settings', Screen: SettingsScreen },
] as const satisfies readonly { id: TabId; label: MessageKey; Screen: () => unknown }[]

export default function App() {
  const { t } = usePrefs()
  // After an update the app reloads: back to the tab it was on, saying what changed.
  const [updated] = useState(takeUpdateResult)
  const [showUpdated, setShowUpdated] = useState(updated !== null)
  const [tab, setTab] = useState<TabId>(updated?.tab ?? 'home')
  // An exercise's progress page, shown over the current tab; Back returns to the tab.
  const [exerciseId, setExerciseId] = useState<string | null>(null)
  // The week summed up over the current tab, under an exercise opened from it.
  const [weekFrom, setWeekFrom] = useState<number | null>(null)
  const current = TABS.find((x) => x.id === tab)!
  const [touring, setTouring] = useState(false)

  const startTour = useCallback(() => {
    setTab('home')
    setExerciseId(null)
    setWeekFrom(null)
    window.scrollTo(0, 0)
    setTouring(true)
  }, [])
  const endTour = useCallback(() => {
    localStorage.setItem(TOUR_DONE_KEY, '1')
    setTouring(false)
    window.scrollTo(0, 0)
  }, [])

  // Opening the app with a workout running goes straight back to it.
  useEffect(() => {
    if (updated) return
    void repo.activeWorkout().then((active) => active && setTab('workout'))
  }, [updated])

  // ...and so with a bike ride: the phone closed the app on it, and it must go on recording.
  useEffect(() => {
    void restoreRide().then((found) => found && setTab('workout'))
  }, [])

  useEffect(() => {
    if (!showUpdated) return
    const timer = setTimeout(() => setShowUpdated(false), 4000)
    return () => clearTimeout(timer)
  }, [showUpdated])

  // The tour opens by itself once, for someone with nothing recorded yet.
  useEffect(() => {
    if (localStorage.getItem(TOUR_DONE_KEY)) return
    void (async () => {
      const [workouts, active, routines] = await Promise.all([repo.finishedWorkouts(), repo.activeWorkout(), repo.listRoutines()])
      if (workouts.length || active || routines.length) localStorage.setItem(TOUR_DONE_KEY, '1')
      else setTouring(true)
    })()
  }, [])

  const nav = useMemo<Nav>(
    () => ({
      openExercise(id) {
        setExerciseId(id)
        window.scrollTo(0, 0)
      },
      openWeek(from) {
        setWeekFrom(from)
        window.scrollTo(0, 0)
      },
      openTab(id) {
        setTab(id)
        setExerciseId(null)
        setWeekFrom(null)
        window.scrollTo(0, 0)
      },
    }),
    [],
  )

  return (
    <NavContext.Provider value={nav}>
      <TourContext.Provider value={startTour}>
      <div className="app">
        {/* a solid strip behind the status bar: with it, iOS 26 edges the top of the screen cleanly
            instead of dimming and blurring what lies under it, the screen's title among it */}
        <div className="status-bar-cover" aria-hidden="true" />
        {exerciseId ? (
          <CrashBoundary key={exerciseId} where="exercise">
            <ExerciseProgressScreen exerciseId={exerciseId} onBack={() => setExerciseId(null)} />
          </CrashBoundary>
        ) : weekFrom !== null ? (
          <CrashBoundary key="week" where="week">
            <WeekScreen from={weekFrom} onWeek={setWeekFrom} onBack={() => setWeekFrom(null)} />
          </CrashBoundary>
        ) : (
          <>
            <header className="app-header">
              <h1>{t(current.label)}</h1>
              {/* a screen may put an action here, level with its title */}
              <div className="header-slot" ref={setHeaderSlot} />
            </header>
            <main className="app-main">
              <CrashBoundary key={tab} where={tab}>
                <current.Screen />
              </CrashBoundary>
            </main>
          </>
        )}
        {showUpdated && updated && (
          <div className="toast wrap" role="status">
            {updated.from === __APP_VERSION__ ? t('update.latest') : t('update.done', { version: __APP_VERSION__ })}
          </div>
        )}
        <RestTimerBar onWorkoutTab={tab === 'workout' && !exerciseId} />
        <nav className="tab-bar">
          {TABS.map((x) => (
            <button
              key={x.id}
              data-tour={`tab-${x.id}`}
              className={x.id === tab && !exerciseId && weekFrom === null ? 'tab selected' : 'tab'}
              aria-current={x.id === tab ? 'page' : undefined}
              onClick={() => {
                setTab(x.id)
                setExerciseId(null)
                setWeekFrom(null)
                // Each tab opens at its top (the Workout tab then returns to its exercise). Left
                // scrolled down, a shorter page leaves iOS drawing the tab bar above the bottom.
                window.scrollTo(0, 0)
              }}
            >
              <span className="tab-icon-wrap">
                <TabIcon tab={x.id} />
                {x.id === 'workout' && <RunningBadge />}
              </span>
              {t(x.label)}
            </button>
          ))}
        </nav>
      </div>
      {touring && <Tour onDone={endTour} />}
      <TermsGate />
      <RestPushOffer touring={touring} />
      <DialogHost />
      </TourContext.Provider>
    </NavContext.Provider>
  )
}

/** On the Workout tab while a workout runs: its minutes so far, so a workout left open is noticed. */
function RunningBadge() {
  const workout = useLiveQuery(() => repo.activeWorkout(), [])
  const ride = useRide()?.ride
  const running = workout !== undefined || ride !== undefined
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const tick = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(tick)
  }, [running])
  if (ride) return <span className="tab-badge">{Math.floor(rideElapsedMs(ride, now) / 60000)}'</span>
  if (!workout) return null
  const minutes = Math.max(0, Math.floor((Math.max(now, workout.startedAt) - workout.startedAt) / 60000))
  return <span className="tab-badge">{minutes}'</span>
}
