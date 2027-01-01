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
import { CardioScreen } from './screens/CardioScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { WeekScreen } from './screens/WeekScreen'
import { HomeScreen } from './screens/HomeScreen'
import { WorkoutScreen } from './screens/WorkoutScreen'
import { TabIcon } from './ui/icons'
import { TermsGate } from './ui/Terms'
import { RestPushOffer } from './ui/RestPushOffer'
import { Tour } from './ui/Tour'
import { markNewsSeen, unseenNews, type TourStep } from './ui/tourSteps'
import { TOUR_DONE_KEY, TourContext } from './tourContext'
import { takeUpdateResult } from './update'
import { CrashBoundary } from './ui/CrashBoundary'
import { DialogHost } from './ui/DialogHost'
import { AccountGateHost } from './ui/AccountGateSheet'
import { measureHeader, setHeaderSlot } from './ui/headerSlot'

const TABS = [
  { id: 'home', label: 'tab.home', Screen: HomeScreen },
  { id: 'workout', label: 'tab.workout', Screen: WorkoutScreen },
  { id: 'cardio', label: 'tab.cardio', Screen: CardioScreen },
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
  const current = TABS.find((x) => x.id === tab) ?? TABS[0]
  const [touring, setTouring] = useState(false)
  // what's new since the last version, shown once by the cat to someone already using the app
  const [news, setNews] = useState<TourStep[] | null>(null)

  const startTour = useCallback(() => {
    setTab('home')
    setExerciseId(null)
    setWeekFrom(null)
    window.scrollTo(0, 0)
    setTouring(true)
  }, [])
  const endTour = useCallback(() => {
    localStorage.setItem(TOUR_DONE_KEY, '1')
    markNewsSeen()
    setTouring(false)
    window.scrollTo(0, 0)
  }, [])
  const endNews = useCallback(() => {
    markNewsSeen()
    setNews(null)
    window.scrollTo(0, 0)
  }, [])
  const goToTab = useCallback((id: TabId) => {
    setTab(id)
    setExerciseId(null)
    setWeekFrom(null)
    window.scrollTo(0, 0)
  }, [])

  // Opening the app with a ride or a run going goes straight back to it: the phone closed the app on
  // it, and it must go on recording. And so with a workout.
  useEffect(() => {
    void (async () => {
      if (await restoreRide()) setTab('cardio')
      else if (!updated && (await repo.activeWorkout())) setTab('workout')
    })()
  }, [updated])

  useEffect(() => {
    if (!showUpdated) return
    const timer = setTimeout(() => setShowUpdated(false), 4000)
    return () => clearTimeout(timer)
  }, [showUpdated])

  // The tour opens by itself once, for someone with nothing recorded yet (who needs no news). Someone
  // already using the app gets what's new since their last version instead, once, when no workout,
  // ride or run is under way (else the next time the app opens).
  useEffect(() => {
    void (async () => {
      const [workouts, active, routines, rides] = await Promise.all([repo.finishedWorkouts(), repo.activeWorkout(), repo.listRoutines(), repo.db.rides.toArray()])
      if (!localStorage.getItem(TOUR_DONE_KEY)) {
        if (!workouts.length && !active && !routines.length) {
          markNewsSeen()
          setTouring(true)
          return
        }
        localStorage.setItem(TOUR_DONE_KEY, '1')
      }
      if (active || rides.some((r) => r.finishedAt === undefined)) return
      const steps = unseenNews()
      if (steps.length) setNews(steps)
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
            <header className="app-header" ref={measureHeader}>
              <h1>{t(current.label)}</h1>
              {/* a screen may put an action here, level with its title */}
              <div className="header-slot" ref={setHeaderSlot} />
            </header>
            <main className="app-main">
              <CrashBoundary key={current.id} where={current.id}>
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
              className={x.id === current.id && !exerciseId && weekFrom === null ? 'tab selected' : 'tab'}
              aria-current={x.id === current.id ? 'page' : undefined}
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
                {x.id === 'workout' && <WorkoutBadge />}
                {x.id === 'cardio' && <CardioBadge />}
              </span>
              {t(x.label)}
            </button>
          ))}
        </nav>
      </div>
      {touring && <Tour onDone={endTour} />}
      {news && !touring && <Tour steps={news} title="news.title" onTab={goToTab} onDone={endNews} />}
      <TermsGate />
      <RestPushOffer touring={touring} />
      <AccountGateHost />
      <DialogHost />
      </TourContext.Provider>
    </NavContext.Provider>
  )
}

/** On the Workout tab while a workout runs, so one left open is noticed. */
function WorkoutBadge() {
  const workout = useLiveQuery(() => repo.activeWorkout(), [])
  return workout ? <MinutesBadge elapsed={(now) => now - workout.startedAt} /> : null
}

/** The same on the Cardio tab. */
function CardioBadge() {
  const ride = useRide()?.ride
  return ride ? <MinutesBadge elapsed={(now) => rideElapsedMs(ride, now)} /> : null
}

/** The minutes so far. */
function MinutesBadge({ elapsed }: { elapsed(now: number): number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(tick)
  }, [])
  return <span className="tab-badge">{Math.max(0, Math.floor(elapsed(now) / 60000))}'</span>
}
