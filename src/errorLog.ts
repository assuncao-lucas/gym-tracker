/**
 * The last errors of the app on this phone, for whoever used it to send to the developer. Nothing
 * is sent by itself, and what could be somebody's data (texts quoted in a message, e-mails) is left
 * out. Kept in localStorage, which works even when the database is what failed.
 */

const KEY = 'gym-tracker.errors'
const MAX_ERRORS = 10
const MAX_STACK_LINES = 6

export interface LoggedError {
  at: number
  version: string
  /** Where it was caught: the screen's name, or "app", "event", "promise". */
  where: string
  message: string
  stack?: string
  /** How many times in a row, when more than once. */
  times?: number
}

/** Not worth telling: no network, a share sheet closed, a layout notice of the browser's. */
const NOISE = /fetch|network|load failed|abort|ResizeObserver/i

/** Without quoted texts (an exercise's name, a piece of a file); names of code ('finishedAt') stay. */
export function withoutData(text: string): string {
  return text
    .replace(/\S+@\S+\.\w+/g, '…')
    .replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, '"…"')
    .replace(/'([^'\n]*)'/g, (quoted: string, inner: string) => (/^[a-z_$][\w$.]*$/.test(inner) ? quoted : "'…'"))
    .slice(0, 300)
}

export function readErrors(): LoggedError[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? (list as LoggedError[]) : []
  } catch {
    return []
  }
}

/** Never throws: it runs while something else is already going wrong. */
export function logError(where: string, error: unknown): void {
  try {
    const { name, message, stack } = error instanceof Error ? error : new Error(String(error))
    const said = withoutData(`${name}: ${message}`)
    const errors = readErrors()
    const last = errors.at(-1)
    if (last && last.where === where && last.message === said && last.version === __APP_VERSION__) {
      last.times = (last.times ?? 1) + 1
      last.at = Date.now()
    } else {
      // only the places in the code: the first line repeats the message
      const places = (stack ?? '').split('\n').filter((l) => /:\d+:\d+/.test(l)).slice(0, MAX_STACK_LINES)
      errors.push({
        at: Date.now(),
        version: __APP_VERSION__,
        where,
        message: said,
        ...(places.length > 0 && { stack: places.map((l) => l.trim().replace(/https?:\/\/[^/]+/g, '')).join('\n') }),
      })
    }
    localStorage.setItem(KEY, JSON.stringify(errors.slice(-MAX_ERRORS)))
  } catch {
    // no room, or no storage: nothing to be done
  }
}

export function clearErrors(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // as above
  }
}

/** The errors as a text to send, with the phone's browser. */
export function errorReport(errors: readonly LoggedError[], browser: string): string {
  const entries = errors.map(
    (e) => `${new Date(e.at).toISOString()} v${e.version} [${e.where}]${e.times ? ` ×${e.times}` : ''}\n${e.message}${e.stack ? `\n${e.stack}` : ''}`,
  )
  return [`Pump ${__APP_VERSION__}`, browser, '', entries.reverse().join('\n\n')].join('\n')
}

/** Also logs the errors no screen catches (in a tap, a timer): those leave the app running. */
export function logUncaughtErrors(): void {
  const log = (where: string, error: unknown) => {
    if (!NOISE.test(String(error))) logError(where, error)
  }
  window.addEventListener('error', (e) => e.error && log('event', e.error))
  window.addEventListener('unhandledrejection', (e) => log('promise', e.reason))
}
