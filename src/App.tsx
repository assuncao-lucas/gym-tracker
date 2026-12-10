import { useState } from 'react'
import type { MessageKey } from './i18n/en'
import { usePrefs } from './prefsContext'
import { ExercisesScreen } from './screens/ExercisesScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { WorkoutScreen } from './screens/WorkoutScreen'

const TABS = [
  { id: 'workout', label: 'tab.workout', icon: '🏋️', Screen: WorkoutScreen },
  { id: 'history', label: 'tab.history', icon: '📅', Screen: HistoryScreen },
  { id: 'exercises', label: 'tab.exercises', icon: '📋', Screen: ExercisesScreen },
  { id: 'settings', label: 'tab.settings', icon: '⚙️', Screen: SettingsScreen },
] as const satisfies readonly { id: string; label: MessageKey; icon: string; Screen: () => unknown }[]

type TabId = (typeof TABS)[number]['id']

export default function App() {
  const { t } = usePrefs()
  const [tab, setTab] = useState<TabId>('workout')
  const current = TABS.find((x) => x.id === tab)!

  return (
    <div className="app">
      <header className="app-header">
        <h1>{t(current.label)}</h1>
      </header>
      <main className="app-main">
        <current.Screen />
      </main>
      <nav className="tab-bar">
        {TABS.map((x) => (
          <button
            key={x.id}
            className={x.id === tab ? 'tab selected' : 'tab'}
            aria-current={x.id === tab ? 'page' : undefined}
            onClick={() => setTab(x.id)}
          >
            <span className="tab-icon" aria-hidden="true">
              {x.icon}
            </span>
            {t(x.label)}
          </button>
        ))}
      </nav>
    </div>
  )
}
