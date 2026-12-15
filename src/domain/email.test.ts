import { describe, expect, it } from 'vitest'
import { maskEmail } from './email'

describe('maskEmail', () => {
  it('keeps the first letters and the domain', () => {
    expect(maskEmail('lucas@gmail.com')).toBe('lu•••@gmail.com')
    expect(maskEmail('ab@x.org')).toBe('a•••@x.org')
    expect(maskEmail('a@x.org')).toBe('a•••@x.org')
    expect(maskEmail('nope')).toBe('•••')
  })
})
