import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MessageKey } from '../i18n/en'
import type { TabId } from '../nav'
import { useAccount } from '../accountContext'
import { usePrefs } from '../prefsContext'
import { Cat } from './Cat'
import { TOUR_STEPS, TOUR_STEPS_NO_ACCOUNT, type TourStep } from './tourSteps'

const PAD = 6
const GAP = 12

interface Box {
  top: number
  left: number
  width: number
  height: number
}

function findTarget(name: string | undefined): HTMLElement | null {
  return name ? document.querySelector<HTMLElement>(`[data-tour="${name}"]`) : null
}

/**
 * A guided tour over the real screen: each step dims the page, cuts out the element it talks about
 * and puts the cat's speech bubble next to it. Taps outside the bubble do nothing. The first tour
 * by default; or other steps (what's new), which may go to the tab their element is on.
 */
export function Tour({
  steps: given,
  title = 'tour.title',
  onTab,
  onDone,
}: {
  steps?: readonly TourStep[]
  title?: MessageKey
  onTab?(tab: TabId): void
  onDone(): void
}) {
  const { t, cat } = usePrefs()
  const account = useAccount()
  // Chosen once, so signing in from another tab mid-tour does not reshuffle the steps.
  const [steps] = useState(() => given ?? (account.available && account.user === null ? TOUR_STEPS_NO_ACCOUNT : TOUR_STEPS))
  const [index, setIndex] = useState(0)
  // a step on another tab goes there first
  const goTo = (i: number) => {
    const tab = steps[i].tab
    if (tab) onTab?.(tab)
    setIndex(i)
  }
  const [hole, setHole] = useState<Box | null>(null)
  const [bubbleHeight, setBubbleHeight] = useState(0)
  const bubble = useRef<HTMLDivElement>(null)
  const step = steps[index]
  const last = index === steps.length - 1

  // Measure the target (after scrolling it into view) whenever the step or the layout changes.
  useLayoutEffect(() => {
    let frame = 0
    // a tab just opened may draw its element a moment later: looked for again, for up to a second
    let tries = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = findTarget(step.target)
        if (!el) {
          if (step.target && tries++ < 60) measure()
          return setHole(null)
        }
        if (tries > 0 && !el.closest('.tab-bar')) {
          tries = 0
          el.scrollIntoView({ block: 'center' })
        }
        const r = el.getBoundingClientRect()
        const top = Math.max(0, r.top - PAD)
        const bottom = Math.min(window.innerHeight, r.bottom + PAD)
        setHole({ top, left: r.left - PAD, width: r.width + 2 * PAD, height: bottom - top })
      })
    }
    const el = findTarget(step.target)
    if (el && !el.closest('.tab-bar')) el.scrollIntoView({ block: 'center' })
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [step.target])

  useLayoutEffect(() => {
    const el = bubble.current
    if (!el) return
    const observer = new ResizeObserver(() => setBubbleHeight(el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onDone()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onDone])

  // The bubble goes below the highlight when it fits there, else above it; centred without one.
  let bubbleStyle: React.CSSProperties
  if (!hole) {
    bubbleStyle = { top: `max(16px, calc(50% - ${bubbleHeight / 2}px))` }
  } else if (hole.top + hole.height + GAP + bubbleHeight < window.innerHeight - 8) {
    bubbleStyle = { top: hole.top + hole.height + GAP }
  } else {
    bubbleStyle = { top: Math.max(8, hole.top - GAP - bubbleHeight) }
  }

  return createPortal(
    <div className="tour" role="dialog" aria-modal="true" aria-label={t(title)}>
      {hole ? (
        <div
          className="tour-hole"
          style={{ top: hole.top, left: hole.left, width: hole.width, height: hole.height }}
        />
      ) : (
        <div className="tour-dim" />
      )}
      <div ref={bubble} className="tour-bubble" style={bubbleStyle} aria-live="polite">
        <div className="tour-text">
          <Cat cat={cat} pose="face" className="tour-cat" />
          <p>{t(step.text)}</p>
        </div>
        <div className="tour-actions">
          <span className="muted small">
            {index + 1}/{steps.length}
          </span>
          {!last && (
            <button className="button small" onClick={onDone}>
              {t('tour.skip')}
            </button>
          )}
          {index > 0 && (
            <button className="button small" onClick={() => goTo(index - 1)}>
              {t('tour.back')}
            </button>
          )}
          <button className="button small primary" onClick={() => (last ? onDone() : goTo(index + 1))}>
            {last ? t('tour.done') : t('tour.next')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
