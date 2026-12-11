import { describe, expect, it } from 'vitest'
import { correctedText, parseCorrection } from './correction'

describe('parseCorrection', () => {
  it('splits a message around its correction', () => {
    expect(parseCorrection('Bora [treinar|malhar] hoje?')).toEqual({
      before: 'Bora ',
      old: 'treinar',
      fix: 'malhar',
      after: ' hoje?',
    })
  })

  it('leaves messages without one alone', () => {
    expect(parseCorrection('Ready for today’s workout?')).toBeNull()
    expect(correctedText('Ready for today’s workout?')).toBe('Ready for today’s workout?')
  })

  it('reads the corrected text', () => {
    expect(correctedText('Bora [treinar|malhar] hoje?')).toBe('Bora malhar hoje?')
  })
})
