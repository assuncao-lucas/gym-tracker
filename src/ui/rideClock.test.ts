import { expect, it } from 'vitest'
import { ridePace } from './rideClock'

it('tells a speed as minutes per kilometre', () => {
  expect(ridePace(12)).toBe('5:00')
  expect(ridePace(10.9)).toBe('5:30')
  expect(ridePace(20)).toBe('3:00')
  expect(ridePace(0)).toBe('–')
  expect(ridePace(undefined)).toBe('–')
})
