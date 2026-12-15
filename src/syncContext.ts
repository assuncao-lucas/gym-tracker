import { createContext, useContext } from 'react'
import type { SyncFailure } from './data/sync'

export interface SyncStatus {
  /** off: no account (or no project); otherAccount: this phone's data belongs to another account. */
  state: 'off' | 'idle' | 'syncing' | 'error' | 'otherAccount'
  lastSyncAt?: number
  error?: SyncFailure | 'unknown'
  /** With otherAccount: the e-mail of the account the data belongs to, when known. */
  ownerEmail?: string
}

export interface Sync {
  status: SyncStatus
  /** Local changes not sent yet. */
  pending: number
  syncNow(): void
  /** Sends every local change now; true when none is left waiting (false offline, or for another account's). */
  sendAll(): Promise<boolean>
  /** Replaces another account's data on this phone with the signed-in account's (it stays in the other account). */
  switchToThisAccount(): Promise<void>
}

export const SyncContext = createContext<Sync>({
  status: { state: 'off' },
  pending: 0,
  syncNow: () => {},
  sendAll: async () => false,
  switchToThisAccount: async () => {},
})

export function useSync(): Sync {
  return useContext(SyncContext)
}
