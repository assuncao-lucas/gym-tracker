import { describe, expect, it } from 'vitest'
import { nearestIndex, niceScale, placeEndLabel, timeTicks, byDay } from './scale'

describe('niceScale', () => {
  it('covers the data with round ticks', () => {
    expect(niceScale(83, 117)).toEqual({ min: 80, max: 120, ticks: [80, 90, 100, 110, 120] })
    expect(niceScale(0, 2600).ticks).toEqual([0, 1000, 2000, 3000])
    expect(niceScale(61.2, 63.9).ticks).toEqual([61, 62, 63, 64])
  })

  it('gives a flat series room around its value', () => {
    const s = niceScale(100, 100)
    expect(s.min).toBeLessThan(100)
    expect(s.max).toBeGreaterThan(100)
    expect(niceScale(0, 0).ticks.length).toBeGreaterThan(1)
  })

  it('has no float drift in tick values', () => {
    for (const t of niceScale(0.1, 0.7).ticks) expect(String(t).length).toBeLessThan(6)
  })
})

describe('timeTicks', () => {
  it('spreads ticks evenly from first to last', () => {
    expect(timeTicks(0, 300, 4)).toEqual([0, 100, 200, 300])
    expect(timeTicks(5, 5, 4)).toEqual([5])
    expect(timeTicks(0, 10, 1)).toEqual([0])
  })
})

describe('nearestIndex', () => {
  it('finds the closest x', () => {
    expect(nearestIndex([0, 10, 20], 14)).toBe(1)
    expect(nearestIndex([0, 10, 20], 16)).toBe(2)
    expect(nearestIndex([0, 10, 20], -5)).toBe(0)
  })
})

describe('placeEndLabel', () => {
  const plot = { left: 40, right: 340, top: 50, bottom: 200 }

  it('puts the label above a point reached from below', () => {
    expect(placeEndLabel([{ x: 300, y: 180 }, { x: 340, y: 100 }], 50, plot)).toEqual({ x: 340, y: 88, anchor: 'end' })
  })

  it('puts it below a point reached from above when there is room', () => {
    const c = placeEndLabel([{ x: 300, y: 60 }, { x: 340, y: 120 }], 50, plot)
    expect(c.y).toBe(142)
  })

  it('puts it to the left when the line comes from above and the point is at the bottom', () => {
    const c = placeEndLabel([{ x: 300, y: 120 }, { x: 340, y: 195 }], 50, plot)
    expect(c).toEqual({ x: 327, y: 200, anchor: 'end' })
  })

  it('keeps clear of a steep last segment ending near the bottom (seen in the app)', () => {
    const c = placeEndLabel(
      [{ x: 244, y: 122 }, { x: 277.2, y: 163.6 }, { x: 310, y: 205.4 }],
      45,
      { left: 52, right: 310, top: 56, bottom: 222 },
    )
    expect(c).toEqual({ x: 297, y: 210.4, anchor: 'end' })
  })

  it('goes up and right when a line comes down to the bottom-right corner (seen in the app)', () => {
    // 2 points, from top-left to bottom-right: above, below, left and right all touch the line or the edges
    const c = placeEndLabel([{ x: 62, y: 112 }, { x: 340, y: 240 }], 37.5, { left: 62, right: 340, top: 56, bottom: 240 })
    expect(c).toEqual({ x: 354, y: 222, anchor: 'end' })
  })
})

describe('byDay', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime()
  const midnight = (day: number) => new Date(2026, 11, day).getTime()

  it('puts sessions of one day on the same x, in time order', () => {
    expect(byDay([{ x: at(1, 8), y: 50 }, { x: at(3, 7), y: 60 }, { x: at(3, 19), y: 70 }, { x: at(5, 9), y: 65 }])).toEqual([
      { x: midnight(1), y: 50 },
      { x: midnight(3), y: 60 },
      { x: midnight(3), y: 70 },
      { x: midnight(5), y: 65 },
    ])
  })

  it('draws a value repeated on the same day once', () => {
    expect(byDay([{ x: at(3, 7), y: 60 }, { x: at(3, 19), y: 60 }])).toEqual([{ x: midnight(3), y: 60 }])
  })

  it('keeps the same value on different days', () => {
    expect(byDay([{ x: at(3, 7), y: 60 }, { x: at(4, 7), y: 60 }])).toHaveLength(2)
  })
})
