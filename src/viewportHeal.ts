/**
 * iPhone, app added to the home screen: after the keyboard closes, the screen may keep the height
 * it had with the keyboard up, until the app is quit, so the tab bar and the rest bar float in the
 * middle of the screen over the workout (a WebKit bug in standalone mode). Laying the page out
 * again from scratch gives it back its full height, so that is done once the keyboard is away and
 * the screen is shorter than it has been at that width.
 */

const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true

/** The tallest the screen has been, for each width (upright and sideways differ). */
const tallest = new Map<number, number>()

const typing = () => {
  const el = document.activeElement
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)
}

function measure() {
  if (typing()) return // the keyboard may be up
  const width = window.innerWidth
  tallest.set(width, Math.max(tallest.get(width) ?? 0, window.innerHeight))
}

function heal() {
  if (typing()) return
  const full = tallest.get(window.innerWidth) ?? 0
  if (full - window.innerHeight <= 4) return
  const root = document.getElementById('root')
  if (!root) return
  // all within one frame, so nothing is drawn in between
  const y = window.scrollY
  root.style.display = 'none'
  void root.offsetHeight
  root.style.display = ''
  window.scrollTo(0, y)
}

export function installViewportHeal() {
  if (!standalone) return
  measure()
  window.addEventListener('resize', measure)
  // the keyboard takes a moment to slide away; try again a little later in case it was slow
  const soon = () => {
    setTimeout(heal, 150)
    setTimeout(heal, 600)
  }
  document.addEventListener('focusout', soon)
  window.visualViewport?.addEventListener('resize', soon)
}
