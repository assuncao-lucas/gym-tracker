import { describe, expect, it } from 'vitest'
import { localPrefValues, prefsDirection, readRemotePrefs } from './syncedPrefs'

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
