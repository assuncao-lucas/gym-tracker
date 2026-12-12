// Axis helpers for the progress chart. Pure functions, unit-tested.

export interface NiceScale {
  min: number
  max: number
  ticks: number[]
}

/**
 * A y-axis covering [lo, hi] with about `count` round ticks (steps of 1, 2, 2.5 or 5 × 10^n).
 * A flat series gets some room around its value.
 */
export function niceScale(lo: number, hi: number, count = 4): NiceScale {
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.1 || 1
    lo -= pad
    hi += pad
  }
  const rawStep = (hi - lo) / Math.max(1, count)
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep)!
  const min = Math.floor(lo / step) * step
  const max = Math.ceil(hi / step) * step
  const ticks: number[] = []
  // Rounded to kill float drift (0.1 + 0.2 …), keeping enough digits for tiny steps.
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + 2)
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Number(v.toFixed(digits)))
  return { min, max, ticks }
}

/** Up to `maxTicks` evenly spaced times from first to last (one when they are equal). */
export function timeTicks(first: number, last: number, maxTicks: number): number[] {
  if (first === last || maxTicks < 2) return [first]
  const n = Math.max(2, Math.floor(maxTicks))
  return Array.from({ length: n }, (_, i) => first + ((last - first) * i) / (n - 1))
}

/** Index of the point whose x is closest to `x` (points sorted by x). */
export function nearestIndex(xs: readonly number[], x: number): number {
  let best = 0
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i
  return best
}

export interface LabelPlacement {
  x: number
  y: number // text baseline
  anchor: 'start' | 'middle' | 'end'
}

/**
 * Where to print the value of the last point so the text does not sit on the line: above the
 * point, below it, to its left (level or lower) or to its right, whichever comes first that keeps
 * clear of the line and inside the chart. `line` is the polyline in screen coordinates, ending at the labelled point.
 */
export function placeEndLabel(
  line: readonly { x: number; y: number }[],
  textWidth: number,
  plot: { left: number; right: number; top: number; bottom: number },
  textHeight = 14,
): LabelPlacement {
  const p = line[line.length - 1]
  const centredAnchor: LabelPlacement['anchor'] =
    p.x > plot.right - textWidth / 2 ? 'end' : p.x < plot.left + textWidth / 2 ? 'start' : 'middle'
  const candidates: LabelPlacement[] = [
    { x: p.x, y: p.y - 12, anchor: centredAnchor },
    { x: p.x, y: p.y + 22, anchor: centredAnchor },
    { x: p.x - 13, y: p.y + 5, anchor: 'end' },
    { x: p.x - 10, y: p.y + 18, anchor: 'end' },
    { x: p.x + 13, y: p.y + 5, anchor: 'start' },
    // further up and nudged right: clears a line that comes down to the last point from the left
    { x: p.x + 14, y: p.y - 18, anchor: 'end' },
    { x: p.x, y: p.y - 26, anchor: centredAnchor },
  ]
  const box = (c: LabelPlacement) => {
    const x0 = c.anchor === 'start' ? c.x : c.anchor === 'end' ? c.x - textWidth : c.x - textWidth / 2
    return { x0: x0 - 3, x1: x0 + textWidth + 3, y0: c.y - textHeight - 2, y1: c.y + 4 }
  }
  // Points along the last segments of the line (the only part near the label).
  const samples: { x: number; y: number }[] = []
  for (let i = Math.max(1, line.length - 3); i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    for (let t = 0; t <= 1; t += 0.05) samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  }
  samples.push(p)
  const fits = (c: LabelPlacement) => {
    const b = box(c)
    // May use the band above the plot, and a few px under it (the x-axis labels start lower).
    if (b.y0 < plot.top - 24 || b.y1 > plot.bottom + 8) return false
    if (b.x0 < plot.left || b.x1 > plot.right + 18) return false
    return !samples.some((s) => s.x >= b.x0 && s.x <= b.x1 && s.y >= b.y0 && s.y <= b.y1)
  }
  return candidates.find(fits) ?? candidates[0]
}

/**
 * Sessions on the same day share one x (the day's local midnight), in time order, so two workouts
 * of one day stand one above the other, joined by the line. A value repeated on the same day is
 * drawn once.
 */
export function byDay<P extends { x: number; y: number }>(points: readonly P[]): P[] {
  const out: P[] = []
  for (const p of points) {
    const day = new Date(p.x).setHours(0, 0, 0, 0)
    if (out.some((q) => q.x === day && q.y === p.y)) continue
    out.push({ ...p, x: day })
  }
  return out
}
