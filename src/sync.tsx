import { Dexie } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAccount } from './accountContext'
import { PENDING } from './data/db'
import { repo } from './data/instance'
import { clearLocalData, readSyncState, SyncEngine, SyncError, supabaseRemote } from './data/sync'
import { supabase } from './data/supabase'
import { SYNC_TABLE_NAMES } from './domain/syncRows'
import { useRidesEnabled } from './ui/rides'
import { SyncContext, type Sync, type SyncStatus } from './syncContext'

/** After a local change, wait this long for more before sending (a set is often edited twice). */
const PUSH_DELAY_MS = 2_000
/** While the app is open, look for changes from other devices this often. */
const PULL_EVERY_MS = 5 * 60_000
const WITHOUT_RIDES = SYNC_TABLE_NAMES.filter((t) => t !== 'rides')
const retryDelay = (failures: number) => Math.min(10 * 60_000, 30_000 * 2 ** failures)

/**
 * Runs the sync engine while someone is signed in: a full sync when the app opens, comes back to
 * the foreground or back online, and every few minutes; a push shortly after each local change.
 * One run at a time; failures are retried with a growing delay.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { user } = useAccount()
  const tables = useRidesEnabled() ? SYNC_TABLE_NAMES : WITHOUT_RIDES
  const [status, setStatus] = useState<SyncStatus>({ state: 'off' })
  const syncNowRef = useRef<() => void>(() => {})
  const sendAllRef = useRef<() => Promise<boolean>>(async () => false)

  const pending = useLiveQuery(async () => {
    let n = 0
    for (const t of tables) n += await repo.db.table(t).where(PENDING).equals(1).count()
    return n
  }, [tables])

  useEffect(() => {
    if (!supabase || !user) return
    const engine = new SyncEngine(repo.db, supabaseRemote(supabase, user.id), user.id, user.email, tables)
    let stopped = false
    let running = false
    let queued: 'full' | 'push' | null = null
    let failures = 0
    let pushTimer: ReturnType<typeof setTimeout> | undefined
    let retryTimer: ReturnType<typeof setTimeout> | undefined

    void readSyncState(repo.db).then(({ lastSyncAt }) => {
      if (!stopped) setStatus((s) => ({ ...s, state: s.state === 'off' ? 'idle' : s.state, lastSyncAt }))
    })

    async function run(kind: 'full' | 'push') {
      if (stopped) return
      if (running) {
        queued = queued === 'full' || kind === 'full' ? 'full' : 'push'
        return
      }
      if (kind === 'push' && (await engine.pendingCount()) === 0) return
      running = true
      clearTimeout(retryTimer)
      setStatus((s) => ({ ...s, state: 'syncing' }))
      try {
        const result = await engine.run({ pull: kind === 'full' })
        failures = 0
        const { lastSyncAt } = await readSyncState(repo.db)
        const { ownerEmail } = await readSyncState(repo.db)
        if (!stopped) setStatus(result === 'otherAccount' ? { state: 'otherAccount', ownerEmail } : { state: 'idle', lastSyncAt })
      } catch (e) {
        const error = e instanceof SyncError ? e.kind : 'unknown'
        console.warn('sync failed', e)
        if (!stopped) setStatus((s) => ({ ...s, state: 'error', error }))
        retryTimer = setTimeout(() => void run('full'), retryDelay(failures++))
      } finally {
        running = false
      }
      if (queued && !stopped) {
        const next = queued
        queued = null
        void run(next)
      }
    }

    const full = () => void run('full')
    const onVisible = () => document.visibilityState === 'visible' && full()
    // Any write to IndexedDB (ours or the engine's own; the engine's leave nothing pending).
    const onChange = () => {
      clearTimeout(pushTimer)
      pushTimer = setTimeout(() => void run('push'), PUSH_DELAY_MS)
    }
    const every = setInterval(() => document.visibilityState === 'visible' && full(), PULL_EVERY_MS)
    syncNowRef.current = full
    sendAllRef.current = async () => {
      // after the run under way, if any (it may be sending them already)
      for (let i = 0; running && i < 50; i++) await new Promise((r) => setTimeout(r, 200))
      await run('push')
      return (await engine.pendingCount()) === 0
    }

    full()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', full)
    Dexie.on('storagemutated', onChange)
    return () => {
      stopped = true
      clearTimeout(pushTimer)
      clearTimeout(retryTimer)
      clearInterval(every)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', full)
      Dexie.on('storagemutated').unsubscribe(onChange)
      syncNowRef.current = () => {}
      sendAllRef.current = async () => false
    }
  }, [user, tables])

  const active = supabase !== null && !!user
  const sync = useMemo<Sync>(
    () => ({
      status: active ? status : { state: 'off' },
      pending: pending ?? 0,
      syncNow: () => syncNowRef.current(),
      sendAll: () => sendAllRef.current(),
      async switchToThisAccount() {
        // the other account's data leaves the phone; the next sync is this account's first here
        await clearLocalData(repo.db)
        syncNowRef.current()
      },
    }),
    [active, status, pending],
  )
  return <SyncContext.Provider value={sync}>{children}</SyncContext.Provider>
}
