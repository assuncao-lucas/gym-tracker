import { useLiveQuery } from 'dexie-react-hooks'
import { repo } from '../data/instance'
import type { Ride } from '../domain/ride'

/** The finished rides and runs, newest first; undefined while loading. */
export function useFinishedRides(): readonly Ride[] | undefined {
  return useLiveQuery(async () => (await repo.ridesSince(0)).reverse(), [])
}
