import { createContext, useContext } from 'react'

export type TabId = 'home' | 'workout' | 'cardio' | 'history' | 'exercises' | 'settings'

export interface Nav {
  /** Shows the progress page of an exercise. */
  openExercise(exerciseId: string): void
  /** Shows the summary of the week starting at `from` (epoch ms). */
  openWeek(from: number): void
  /** Switches to a tab (closing an exercise's or a week's page). */
  openTab(tab: TabId): void
}

export const NavContext = createContext<Nav>({ openExercise: () => {}, openWeek: () => {}, openTab: () => {} })

export const useNav = () => useContext(NavContext)
