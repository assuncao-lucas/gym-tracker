import { describe, expect, it } from 'vitest'
import { detectDevice } from './install'

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko)'

describe('detectDevice', () => {
  it('tells the iPhone browsers apart', () => {
    expect(detectDevice(`${IOS} Version/18.0 Mobile/15E148 Safari/604.1`)).toEqual({ platform: 'ios', browser: 'safari' })
    expect(detectDevice(`${IOS} CriOS/131.0 Mobile/15E148 Safari/604.1`).browser).toBe('chrome')
    expect(detectDevice(`${IOS} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`).browser).toBe('firefox')
    expect(detectDevice(`${IOS} EdgiOS/131.0 Mobile/15E148 Safari/605.1.15`).browser).toBe('edge')
  })

  it('takes an iPad that reports itself as a Mac for iOS', () => {
    const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
    expect(detectDevice(ua, 5).platform).toBe('ios')
    expect(detectDevice(ua, 0).platform).toBe('other')
  })

  it('tells the Android browsers apart', () => {
    expect(detectDevice(`${ANDROID} Chrome/131.0 Mobile Safari/537.36`)).toEqual({ platform: 'android', browser: 'chrome' })
    expect(detectDevice(`${ANDROID} SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36`).browser).toBe('samsung')
    expect(detectDevice(`${ANDROID} Chrome/131.0 Mobile Safari/537.36 EdgA/131.0`).browser).toBe('edge')
    expect(detectDevice('Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0').browser).toBe('firefox')
  })

  it('leaves computers as other', () => {
    expect(detectDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36')).toEqual({ platform: 'other', browser: 'other' })
  })
})
