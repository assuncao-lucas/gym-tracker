import { useEffect } from 'react'
import { useAccount } from './accountContext'
import { supabase } from './data/supabase'
import {
  localPrefValues,
  PREFS_ACCOUNT_KEY,
  PREFS_CHANGED_EVENT,
  PREFS_PULLED_EVENT,
  PREFS_UPDATED_KEY,
  prefsDirection,
  readRemotePrefs,
  SYNCED_PREF_KEYS,
} from './domain/syncedPrefs'

/** After a setting changes, wait this long for more before sending (a theme is often tried twice). */
const PUSH_DELAY_MS = 1_500

/**
 * Keeps the settings with the account while someone is signed in (see syncedPrefs): when the app
 * opens or comes back to the foreground it takes the account's or sends this phone's, whichever
 * changed last, and a change made here is sent shortly after. Without an account they stay on the
 * phone only.
 */
export function PrefsSync() {
  const { user } = useAccount()

  useEffect(() => {
    if (!supabase || !user) return
    const client = supabase
    let stopped = false
    let pushTimer: ReturnType<typeof setTimeout> | undefined

    const push = async () => {
      const updatedAt = Number(localStorage.getItem(PREFS_UPDATED_KEY)) || Date.now()
      const { error } = await client.auth.updateUser({ data: { prefs: { values: localPrefValues(localStorage), updatedAt } } })
      if (error || stopped) return // offline: sent at the next reconcile, as this phone's are newer
      localStorage.setItem(PREFS_UPDATED_KEY, String(updatedAt))
      localStorage.setItem(PREFS_ACCOUNT_KEY, user.id)
    }

    const reconcile = async () => {
      const { data, error } = await client.auth.getUser()
      if (error || stopped || data.user?.id !== user.id) return
      const remote = readRemotePrefs(data.user.user_metadata)
      const local = {
        updatedAt: Number(localStorage.getItem(PREFS_UPDATED_KEY)) || undefined,
        account: localStorage.getItem(PREFS_ACCOUNT_KEY) ?? undefined,
      }
      const direction = prefsDirection(local, remote, user.id)
      if (direction === 'push') await push()
      if (direction !== 'pull' || !remote) return
      for (const key of SYNCED_PREF_KEYS) {
        if (key in remote.values) localStorage.setItem(key, remote.values[key])
        else localStorage.removeItem(key)
      }
      localStorage.setItem(PREFS_UPDATED_KEY, String(remote.updatedAt))
      localStorage.setItem(PREFS_ACCOUNT_KEY, user.id)
      window.dispatchEvent(new Event(PREFS_PULLED_EVENT))
    }

    void reconcile()
    const onChange = () => {
      clearTimeout(pushTimer)
      pushTimer = setTimeout(() => void push(), PUSH_DELAY_MS)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reconcile()
    }
    window.addEventListener(PREFS_CHANGED_EVENT, onChange)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearTimeout(pushTimer)
      window.removeEventListener(PREFS_CHANGED_EVENT, onChange)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [user])

  return null
}
