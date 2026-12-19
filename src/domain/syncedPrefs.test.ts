import { describe, expect, it } from 'vitest'
import { localPrefValues, PREFS_ACCOUNT_KEY, PREFS_UPDATED_KEY, prefsDirection, readRemotePrefs, restorePrefsFromSession } from './syncedPrefs'

describe('prefsDirection', () => {
  const remote = { values: { 'gym-tracker.theme': 'blue' }, updatedAt: 100 }
  it('sends this phone’s settings to an account that has none', () => {
    expect(prefsDirection({}, undefined, 'u1')).toBe('push')
  })
  it('takes the account’s on a phone installed again or used by another account', () => {
    expect(prefsDirection({}, remote, 'u1')).toBe('pull')
    expect(prefsDirection({ account: 'u2', updatedAt: 500 }, remote, 'u1')).toBe('pull')
  })
  it('otherwise the newest change wins', () => {
    expect(prefsDirection({ account: 'u1', updatedAt: 200 }, remote, 'u1')).toBe('push')
    expect(prefsDirection({ account: 'u1', updatedAt: 50 }, remote, 'u1')).toBe('pull')
    expect(prefsDirection({ account: 'u1', updatedAt: 100 }, remote, 'u1')).toBe('none')
  })
  it('takes back a setting lost here, unless this phone changed something later', () => {
    expect(prefsDirection({ account: 'u1', updatedAt: 100, values: {} }, remote, 'u1')).toBe('pull')
    expect(prefsDirection({ account: 'u1', updatedAt: 100, values: { 'gym-tracker.theme': 'red' } }, remote, 'u1')).toBe('none')
    expect(prefsDirection({ account: 'u1', updatedAt: 200, values: {} }, remote, 'u1')).toBe('push')
  })
})

describe('readRemotePrefs', () => {
  it('keeps only known settings with text values', () => {
    const read = readRemotePrefs({ terms_version: 2, prefs: { updatedAt: 7, values: { 'gym-tracker.cat': 'tux', 'gym-tracker.auth': 'x', 'gym-tracker.unit': 3 } } })
    expect(read).toEqual({ updatedAt: 7, values: { 'gym-tracker.cat': 'tux' } })
  })
  it('ignores missing or malformed data', () => {
    expect(readRemotePrefs(undefined)).toBeUndefined()
    expect(readRemotePrefs({ prefs: { values: {} } })).toBeUndefined()
  })
})

describe('localPrefValues', () => {
  it('reads the synced settings that are set', () => {
    const store = new Map([['gym-tracker.theme', 'green'], ['gym-tracker.auth', 'secret']])
    expect(localPrefValues({ getItem: (k) => store.get(k) ?? null })).toEqual({ 'gym-tracker.theme': 'green' })
  })
})

describe('restorePrefsFromSession', () => {
  const storage = (entries: Record<string, string>) => {
    const store = new Map(Object.entries(entries))
    return {
      store,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }
  }
  const session = JSON.stringify({ user: { id: 'u1', user_metadata: { prefs: { updatedAt: 100, values: { 'gym-tracker.theme': 'blue' } } } } })
  it('brings the settings back from the saved sign-in when the phone lost them', () => {
    const s = storage({ auth: session })
    restorePrefsFromSession(s, 'auth')
    expect(s.getItem('gym-tracker.theme')).toBe('blue')
    expect(s.getItem(PREFS_ACCOUNT_KEY)).toBe('u1')
    expect(s.getItem(PREFS_UPDATED_KEY)).toBe('100')
  })
  it('leaves newer settings of this phone alone', () => {
    const s = storage({ auth: session, 'gym-tracker.theme': 'red', [PREFS_ACCOUNT_KEY]: 'u1', [PREFS_UPDATED_KEY]: '200' })
    restorePrefsFromSession(s, 'auth')
    expect(s.getItem('gym-tracker.theme')).toBe('red')
  })
  it('does nothing signed out or with an unreadable sign-in', () => {
    for (const auth of [undefined, 'null', '{oops', '{}']) {
      const s = storage(auth === undefined ? {} : { auth })
      const size = s.store.size
      restorePrefsFromSession(s, 'auth')
      expect(s.store.size).toBe(size)
    }
  })
})
