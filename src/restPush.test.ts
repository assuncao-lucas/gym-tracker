import { describe, expect, it } from 'vitest'
import { pickPhrase, restPushAvailability, restPushOffer, leadFor, LEAD_MAX_MS, LEAD_MIN_MS, screenCancelDelay } from './restPush'

describe('restPushAvailability', () => {
  const env = { hasPush: true, installed: true, ios: true, permission: 'default' as const }
  it('works on an iPhone only from the home-screen app', () => {
    expect(restPushAvailability(env)).toBe('ok')
    expect(restPushAvailability({ ...env, installed: false })).toBe('install')
    // elsewhere a browser tab is enough
    expect(restPushAvailability({ ...env, ios: false, installed: false })).toBe('ok')
  })
  it('needs push and notifications in the browser', () => {
    expect(restPushAvailability({ ...env, hasPush: false })).toBe('unsupported')
    expect(restPushAvailability({ ...env, permission: 'none' })).toBe('unsupported')
  })
  it('says when notifications were refused', () => {
    expect(restPushAvailability({ ...env, permission: 'denied' })).toBe('blocked')
    expect(restPushAvailability({ ...env, permission: 'granted' })).toBe('ok')
  })
})

describe('screenCancelDelay', () => {
  it('calls the push off a little before the end of the rest', () => {
    expect(screenCancelDelay(100_000, 10_000, 4000)).toBe(86_000)
  })
  it('at once when the end is already that near (or past)', () => {
    expect(screenCancelDelay(100_000, 99_000, 4000)).toBe(0)
    expect(screenCancelDelay(100_000, 120_000, 4000)).toBe(0)
  })
})

describe('restPushOffer', () => {
  const env = { offered: false, on: false, availability: 'ok' as const, permission: 'default' as const }
  it('asks once, when notifications were never asked for', () => {
    expect(restPushOffer(env)).toBe('ask')
    expect(restPushOffer({ ...env, offered: true })).toBe('none')
  })
  it('just turns on when notifications are already allowed', () => {
    expect(restPushOffer({ ...env, permission: 'granted' })).toBe('enable')
  })
  it('leaves it alone when on, or when it cannot work here yet', () => {
    expect(restPushOffer({ ...env, on: true })).toBe('none')
    expect(restPushOffer({ ...env, availability: 'install' })).toBe('none')
    expect(restPushOffer({ ...env, availability: 'blocked', permission: 'denied' })).toBe('none')
  })
})

describe('pickPhrase', () => {
  it('picks one line of the list', () => {
    expect(pickPhrase('a\nb\nc', 0)).toBe('a')
    expect(pickPhrase('a\nb\nc', 0.5)).toBe('b')
    expect(pickPhrase('a\nb\nc', 0.9999)).toBe('c')
    expect(pickPhrase('only', 0.7)).toBe('only')
  })
})

describe('leadFor', () => {
  it('calls the push off earlier the slower the network, within limits', () => {
    expect(leadFor(200)).toBe(LEAD_MIN_MS)
    expect(leadFor(3000)).toBe(8000)
    expect(leadFor(60_000)).toBe(LEAD_MAX_MS)
  })
})
