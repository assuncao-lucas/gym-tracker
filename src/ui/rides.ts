import { useLiveQuery } from 'dexie-react-hooks'
import { useAccount } from '../accountContext'
import { repo } from '../data/instance'
import type { Ride } from '../domain/ride'

const NO_RIDES: readonly Ride[] = []

/** Cardio (bike rides and runs) is for the owner only, for now. */
export function useRidesEnabled(): boolean {
  const { isAdmin } = useAccount()
  // a build made to look at the screens (never the published one) shows them without an account
  return isAdmin || import.meta.env.VITE_RIDES_PREVIEW === '1'
}

/** The finished rides and runs, newest first (none for who does not have them); undefined while loading. */
export function useFinishedRides(): readonly Ride[] | undefined {
  const enabled = useRidesEnabled()
  return useLiveQuery(
    async () => (enabled ? (await repo.db.rides.orderBy('startedAt').reverse().toArray()).filter((r) => r.finishedAt !== undefined && !r.deletedAt) : NO_RIDES),
    [enabled],
  )
}
