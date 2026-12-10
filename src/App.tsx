import { useMemo, useState } from 'react'
import type { MessageKey } from './i18n/en'
import { NavContext, type Nav, type TabId } from './nav'
import { usePrefs } from './prefsContext'
import { RestTimerBar } from './restTimer'
import { ExerciseProgressScreen } from './screens/ExerciseProgressScreen'
import { ExercisesScreen } from './screens/ExercisesScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { WorkoutScreen } from './screens/WorkoutScreen'

const TABS = [
  { id: 'workout', label: 'tab.workout', icon: '🏋️', Screen: WorkoutScreen },
  { id: 'history', label: 'tab.history', icon: '📅', Screen: HistoryScreen },
  { id: 'exercises', label: 'tab.exercises', icon: '📋', Screen: ExercisesScreen },
  { id: 'settings', label: 'tab.settings', icon: '⚙️', Screen: SettingsScreen },
] as const satisfies readonly { id: TabId; label: MessageKey; icon: string; Screen: () => unknown }[]

export default function App() {
  const { t } = usePrefs()
  const [tab, setTab] = useState<TabId>('workout')
  // An exercise's progress page, shown over the current tab; Back returns to the tab.
  const [exerciseId, setExerciseId] = useState<string | null>(null)
  const current = TABS.find((x) => x.id === tab)!

  const nav = useMemo<Nav>(
    () => ({
      openExercise(id) {
        setExerciseId(id)
        window.scrollTo(0, 0)
      },
      openTab(id) {
        setTab(id)
        setExerciseId(null)
        window.scrollTo(0, 0)
      },
    }),
    [],
  )

  return (
    <NavContext.Provider value={nav}>
      <div className="app">
        {exerciseId ? (
          <ExerciseProgressScreen key={exerciseId} exerciseId={exerciseId} onBack={() => setExerciseId(null)} />
        ) : (
          <>
            <header className="app-header">
              <h1>{t(current.label)}</h1>
            </header>
            <main className="app-main">
              <current.Screen />
            </main>
          </>
        )}
        <RestTimerBar />
        <nav className="tab-bar">
          {TABS.map((x) => (
            <button
              key={x.id}
              className={x.id === tab && !exerciseId ? 'tab selected' : 'tab'}
              aria-current={x.id === tab ? 'page' : undefined}
              onClick={() => {
                setTab(x.id)
                setExerciseId(null)
              }}
            >
              <span className="tab-icon" aria-hidden="true">
                {x.icon}
              </span>
              {t(x.label)}
            </button>
          ))}
        </nav>
      </div>
    </NavContext.Provider>
  )
}
