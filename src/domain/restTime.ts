// The default rest between sets: the lengths offered in Settings, and one typed in.

/** The rest lengths offered in Settings, in seconds; any other comes from "Other". */
export const REST_OPTIONS = [30, 60, 90, 120] as const

/** The longest rest that can be typed in: 30 minutes. */
export const MAX_REST_SECONDS = 30 * 60

/** A saved default rest, if it is usable: whole seconds, more than zero, up to the maximum. */
export function validRest(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= MAX_REST_SECONDS
}

/**
 * A rest typed in Settings: "2:30" (minutes and seconds) or "45" (seconds). Null when it is not a
 * time, or not more than zero, or longer than the maximum.
 */
export function parseRest(text: string): number | null {
  const t = text.trim()
  let seconds: number
  const clock = /^(\d{1,2}):(\d{1,2})$/.exec(t)
  if (clock) {
    if (Number(clock[2]) >= 60) return null
    seconds = Number(clock[1]) * 60 + Number(clock[2])
  } else if (/^\d{1,4}$/.test(t)) {
    seconds = Number(t)
  } else {
    return null
  }
  return validRest(seconds) ? seconds : null
}

/** A rest as Settings shows it: "30 s", "1 min", "1:30". */
export function formatRest(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  if (seconds % 60 === 0) return `${seconds / 60} min`
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
