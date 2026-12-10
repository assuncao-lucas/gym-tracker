import { createContext, useContext } from 'react'

export interface Nav {
  /** Shows the progress page of an exercise. */
  openExercise(exerciseId: string): void
}

export const NavContext = createContext<Nav>({ openExercise: () => {} })

export const useNav = () => useContext(NavContext)
