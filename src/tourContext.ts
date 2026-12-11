import { createContext, useContext } from 'react'

export const TOUR_DONE_KEY = 'gym-tracker.tourDone'

/** Starts the guided tour (from Settings). */
export const TourContext = createContext<() => void>(() => {})

export const useStartTour = () => useContext(TourContext)
