import { createContext, useContext } from 'react'

/** A set that just beat a record, celebrated in the rest panel. */
export interface RecordCelebration {
  /** The set's id (a new id starts a new celebration). */
  id: string
  exercise: string
  /** The set, e.g. "80 kg × 8". */
  lift: string
}

export interface RestTimer {
  /** When the current rest ends (epoch ms), or null when no rest is running. */
  endAt: number | null
  /** Length of the current rest, in seconds (for the progress bar). */
  duration: number
  /** Starts a rest (the default length when no seconds are given). Call it from a tap. */
  start(seconds?: number): void
  add(seconds: number): void
  stop(): void
  /** The record being celebrated, for a few seconds after the set was ticked off. */
  record: RecordCelebration | null
  celebrate(record: RecordCelebration): void
  dismissRecord(): void
}

export const RestTimerContext = createContext<RestTimer | null>(null)

export function useRestTimer(): RestTimer {
  const timer = useContext(RestTimerContext)
  if (!timer) throw new Error('useRestTimer must be used inside <RestTimerProvider>')
  return timer
}
