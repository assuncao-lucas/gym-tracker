import { describe, expect, it } from 'vitest'
import { restPushAvailability, screenCancelDelay, SCREEN_LEAD_MS } from './restPush'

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
    expect(screenCancelDelay(100_000, 10_000)).toBe(90_000 - SCREEN_LEAD_MS)
  })
  it('at once when the end is already that near (or past)', () => {
    expect(screenCancelDelay(100_000, 99_000)).toBe(0)
    expect(screenCancelDelay(100_000, 120_000)).toBe(0)
  })
})
