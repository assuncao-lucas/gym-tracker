/** A calendar month, counted like Date months (0 = January). */
export interface Month {
  year: number
  month: number
}

export function monthOf(epochMs: number): Month {
  const d = new Date(epochMs)
  return { year: d.getFullYear(), month: d.getMonth() }
}

export function addMonths({ year, month }: Month, delta: number): Month {
  const d = new Date(year, month + delta, 1)
  return { year: d.getFullYear(), month: d.getMonth() }
}

export function compareMonths(a: Month, b: Month): number {
  return a.year - b.year || a.month - b.month
}

/** A local-time day key such as "2026-12-05". */
export function dayKey(epochMs: number): string {
  const d = new Date(epochMs)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * The weeks of a month as rows of 7 cells, each a day's local midnight or null
 * for the padding before the 1st and after the last day.
 * @param weekStart 0 = weeks start on Sunday, 1 = on Monday
 */
export function monthGrid({ year, month }: Month, weekStart: 0 | 1): (number | null)[][] {
  const lead = (new Date(year, month, 1).getDay() - weekStart + 7) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= days; day++) cells.push(new Date(year, month, day).getTime())
  while (cells.length % 7) cells.push(null)
  const weeks: (number | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}
