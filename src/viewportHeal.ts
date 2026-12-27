import { logError } from './errorLog'

/**
 * iPhone, app added to the home screen: after the keyboard closes, the screen may keep the height
 * it had with the keyboard up, until the app is quit, so the tab bar and the rest bar float in the
 * middle of the screen over the workout (a WebKit bug in standalone mode). Laying the page out
 * again from scratch gives it back its full height, so that is done whenever the keyboard is away
 * and the screen is shorter than it has been at that width.
 *
 * When to look: the keyboard can take its time to go (and the page may scroll meanwhile), so a few
 * times after a field loses focus, and then again at the next touch, scroll or return to the app,
 * so a screen left short is mended as soon as the person does anything. Looking costs two numbers.
 * If laying the page out again does not mend it, that is noted once in the error log (with the
 * sizes), for the person to send.
 */

const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true

/** The tallest the screen has been, for each width (upright and sideways differ). */
const tallest = new Map<number, number>()

/** How much shorter than its tallest the screen may be (rounding) before it counts as short. */
const SLACK = 4

const typing = () => {
  const el = document.activeElement
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)
}

function measure() {
  if (typing()) return // the keyboard may be up
  const width = window.innerWidth
  tallest.set(width, Math.max(tallest.get(width) ?? 0, window.innerHeight))
}

/** By how much the screen is short now (0 if it is not, or if the keyboard may be up). */
function shortBy(): number {
  if (typing()) return 0
  const full = tallest.get(window.innerWidth) ?? 0
  const missing = full - window.innerHeight
  return missing > SLACK ? missing : 0
}

let reported = false

function heal() {
  if (shortBy() === 0) return
  const root = document.getElementById('root')
  if (!root) return
  // all within one frame, so nothing is drawn in between
  const y = window.scrollY
  root.style.display = 'none'
  void root.offsetHeight
  root.style.display = ''
  window.scrollTo(0, y)
  // still short a moment later: say so once, with the sizes, to find another way
  setTimeout(() => {
    const missing = shortBy()
    if (missing === 0 || reported) return
    reported = true
    const view = window.visualViewport
    logError(
      'viewport',
      new Error(
        `Screen still short after laying out again: ${window.innerHeight} of ${window.innerHeight + missing} px high, ` +
          `visible ${view ? `${Math.round(view.height)} at ${Math.round(view.offsetTop)}` : '?'}, scrolled ${Math.round(window.scrollY)}`,
      ),
    )
  }, 300)
}

/** Look on the next frame, at most once per frame however many events come. */
let looking = false
function look() {
  if (looking) return
  looking = true
  requestAnimationFrame(() => {
    looking = false
    heal()
  })
}

export function installViewportHeal() {
  if (!standalone) return
  measure()
  window.addEventListener('resize', measure)
  // the keyboard takes a moment to slide away; look again later in case it was slow
  const soon = () => {
    for (const ms of [150, 600, 1500]) setTimeout(look, ms)
  }
  document.addEventListener('focusout', soon)
  window.visualViewport?.addEventListener('resize', soon)
  // and whenever the person does something, in case it was slower still
  const passive = { passive: true, capture: true }
  document.addEventListener('touchend', look, passive)
  window.addEventListener('scroll', look, passive)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') soon()
  })
  window.addEventListener('pageshow', soon)
}
