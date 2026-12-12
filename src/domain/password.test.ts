import { describe, expect, it } from 'vitest'
import { missingPasswordRules } from './password'

describe('missingPasswordRules', () => {
  it('lists every rule for an empty password', () => {
    expect(missingPasswordRules('')).toEqual(['length', 'lower', 'upper', 'digit', 'special'])
  })

  it('accepts a password that meets them all', () => {
    expect(missingPasswordRules('Pump#1')).toEqual([])
    expect(missingPasswordRules('Força-2026')).toEqual([])
  })

  it('names what is missing', () => {
    expect(missingPasswordRules('pump#1')).toEqual(['upper'])
    expect(missingPasswordRules('PUMP#1')).toEqual(['lower'])
    expect(missingPasswordRules('Pump#a')).toEqual(['digit'])
    expect(missingPasswordRules('Pump12')).toEqual(['special'])
    expect(missingPasswordRules('Pu#1')).toEqual(['length'])
  })

  it('counts accented letters as letters, and a space is not special', () => {
    expect(missingPasswordRules('ÉLAN1é')).toEqual(['special'])
    expect(missingPasswordRules('Pump 12')).toEqual(['special'])
  })
})
