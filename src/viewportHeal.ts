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
 *
 * Short is judged three ways, as the bug has fooled the first alone: the screen shorter than it
 * has been; the visible part (visualViewport) not the whole screen or moved down; the tab bar's
 * foot away from the foot of the screen. And while that is being sorted out, the sizes a moment
 * after each time the keyboard goes are noted in the error log (the same ones again only counted).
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

/** The visible part is not the whole screen, or has moved down (the keyboard is away). */
function visibleOff(): boolean {
  const view = window.visualViewport
  if (!view || typing()) return false
  return view.offsetTop > SLACK || window.innerHeight - view.height > SLACK
}

/** The tab bar's foot is not at the foot of the screen (the keyboard is away). */
function barOff(): boolean {
  const bar = document.querySelector('.tab-bar')
  if (!bar || typing()) return false
  return Math.abs(bar.getBoundingClientRect().bottom - window.innerHeight) > SLACK
}

const broken = () => shortBy() > 0 || visibleOff() || barOff()

/** The sizes that tell what went wrong, with no data of the person's. */
function sizes(): string {
  const view = window.visualViewport
  const bar = document.querySelector('.tab-bar')?.getBoundingClientRect()
  return (
    `height ${window.innerHeight} (tallest ${tallest.get(window.innerWidth) ?? '?'}, page ${document.documentElement.clientHeight}, screen ${window.screen.height}), ` +
    `visible ${view ? `${Math.round(view.height)} at ${Math.round(view.offsetTop)}` : '?'}, ` +
    `tab bar ${bar ? `${Math.round(bar.top)}-${Math.round(bar.bottom)}` : '?'}`
  )
}

let reported = false

/**
 * Tries since the keyboard last went (or the app came back): two at most, so a check fooled some
 * other way never has the page laid out again and nudged at every scroll.
 */
let tries = 0

function heal() {
  if (tries >= 2 || !broken()) return
  tries++
  const root = document.getElementById('root')
  if (!root) return
  // all within one frame, so nothing is drawn in between: laid out again, and scrolled a pixel
  // and back (which makes WebKit place the visible part and the fixed bars afresh)
  const y = window.scrollY
  root.style.display = 'none'
  void root.offsetHeight
  root.style.display = ''
  window.scrollTo(0, y + 1)
  window.scrollTo(0, y)
  // still off a moment later: say so once, with the sizes, to find another way
  setTimeout(() => {
    if (!broken() || reported) return
    reported = true
    logError('viewport', new Error(`Screen still off after laying out again: ${sizes()}, scrolled ${Math.round(window.scrollY)}`))
  }, 300)
}

/** The sizes a moment after the keyboard went (see above); not while another field is in use. */
function noteAfterKeyboard() {
  if (typing()) return
  logError('viewport', new Error(`After the keyboard: ${sizes()}${broken() ? ' (off)' : ''}`))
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
    tries = 0
    for (const ms of [150, 600, 1500]) setTimeout(look, ms)
  }
  document.addEventListener('focusout', (e) => {
    soon()
    const field = e.target
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) setTimeout(noteAfterKeyboard, 2000)
  })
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
