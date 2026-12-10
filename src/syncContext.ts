import { createContext, useContext } from 'react'
import type { SyncFailure } from './data/sync'

export interface SyncStatus {
  /** off: no account (or no project); otherAccount: this phone's data belongs to another account. */
  state: 'off' | 'idle' | 'syncing' | 'error' | 'otherAccount'
  lastSyncAt?: number
  error?: SyncFailure | 'unknown'
}

export interface Sync {
  status: SyncStatus
  /** Local changes not sent yet. */
  pending: number
  syncNow(): void
}

export const SyncContext = createContext<Sync>({ status: { state: 'off' }, pending: 0, syncNow: () => {} })

export function useSync(): Sync {
  return useContext(SyncContext)
}
