import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearErrors, errorReport, logError, readErrors, withoutData } from './errorLog'

const stored = new Map<string, string>()
beforeEach(() => {
  stored.clear()
  vi.stubGlobal('__APP_VERSION__', '1.2.3')
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
  })
})

describe('error log', () => {
  it('leaves out what may be somebody’s data, and keeps names of the code', () => {
    expect(withoutData(`Unexpected token 'S', "Supino reto"... is not valid JSON`)).toBe(`Unexpected token '…', "…"... is not valid JSON`)
    expect(withoutData("Cannot read properties of undefined (reading 'finishedAt')")).toContain("'finishedAt'")
    expect(withoutData('no account for ana@example.com here')).toBe('no account for … here')
  })

  it('keeps the last ten, and counts one repeated in a row', () => {
    for (let i = 0; i < 14; i++) logError('history', new Error(`e${i}`))
    logError('history', new Error('e13'))
    const errors = readErrors()
    expect(errors).toHaveLength(10)
    expect(errors.at(-1)).toMatchObject({ message: 'Error: e13', times: 2, where: 'history', version: '1.2.3' })
    expect(errorReport(errors, 'iPhone')).toMatch(/^Pump 1\.2\.3\niPhone\n\n.*×2\nError: e13/)
    clearErrors()
    expect(readErrors()).toEqual([])
  })

  it('never throws, whatever is thrown and however broken the storage', () => {
    logError('app', undefined)
    logError('app', 'a text')
    expect(readErrors()).toHaveLength(2)
    stored.set('gym-tracker.errors', '{oops')
    expect(readErrors()).toEqual([])
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } })
    expect(() => logError('app', new Error('x'))).not.toThrow()
  })
})
