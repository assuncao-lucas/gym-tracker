// The cats dress up on holidays: a table of dates (fixed, or computed from Easter), checked against
// the phone's date, so each release carries the whole year. Plan: PLAN.md, "the cats dress up".

/**
 * What the cats wear. Only the drawn ones show (see DRAWN_COSTUMES); the others wait for their drawing.
 * `birthdayHat` is drawn but on no holiday: kept for the person's birthday, once an account can have one.
 */
export type Costume = 'santa' | 'tiara' | 'topHat' | 'birthdayHat' | 'carnivalMask' | 'bunnyEars' | 'strawHat' | 'witchHat'

/** The costumes already drawn (ui/Cat.tsx). */
export const DRAWN_COSTUMES: ReadonlySet<Costume> = new Set<Costume>(['santa', 'tiara', 'carnivalMask'])

export interface Holiday {
  costume: Costume
  /** First and last day, both included (local dates, at midnight). */
  from: Date
  to: Date
}

/** Easter Sunday of a year (Gregorian calendar; the anonymous algorithm, also known as Meeus/Jones/Butcher). */
export function easter(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

const day = (year: number, month: number, date: number) => new Date(year, month - 1, date)
const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** The holidays of a year, in order (New Year's starts on Dec 30 and ends on Jan 2 of the next). */
export function holidaysOf(year: number): Holiday[] {
  const sunday = easter(year)
  return [
    // Carnival: Saturday to Shrove Tuesday (47 days before Easter)
    { costume: 'carnivalMask', from: plusDays(sunday, -50), to: plusDays(sunday, -47) },
    // Easter: Good Friday to Easter Sunday
    { costume: 'bunnyEars', from: plusDays(sunday, -2), to: sunday },
    // Festa Junina: Saint Anthony (13) to Saint Peter (29)
    { costume: 'strawHat', from: day(year, 6, 13), to: day(year, 6, 29) },
    { costume: 'witchHat', from: day(year, 10, 29), to: day(year, 10, 31) },
    { costume: 'santa', from: day(year, 12, 18), to: day(year, 12, 26) },
    { costume: 'tiara', from: day(year, 12, 30), to: day(year + 1, 1, 2) },
  ]
}

/** The holiday on a date, if any (also one not drawn yet). */
export function holidayOn(date: Date): Holiday | undefined {
  const today = day(date.getFullYear(), date.getMonth() + 1, date.getDate())
  // last year's New Year's ends on Jan 2
  return [...holidaysOf(date.getFullYear() - 1), ...holidaysOf(date.getFullYear())].find((h) => h.from <= today && today <= h.to)
}

/** What the cats wear on a date: a drawn costume for its holiday, else nothing. */
export function costumeOn(date: Date): Costume | undefined {
  const costume = holidayOn(date)?.costume
  return costume && DRAWN_COSTUMES.has(costume) ? costume : undefined
}
