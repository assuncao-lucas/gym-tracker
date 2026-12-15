import { createContext, useContext } from 'react'

export type TabId = 'home' | 'workout' | 'history' | 'exercises' | 'settings'

export interface Nav {
  /** Shows the progress page of an exercise. */
  openExercise(exerciseId: string): void
  /** Switches to a tab (closing an exercise page). */
  openTab(tab: TabId): void
}

export const NavContext = createContext<Nav>({ openExercise: () => {}, openTab: () => {} })

export const useNav = () => useContext(NavContext)
