import { useRef, useState } from 'react'

/** How long a finger rests on an exercise before it can be dragged (as in a workout). */
const HOLD_MS = 400

/** A block (an exercise, or a superset) being dragged: from and to (block indices), how far it moved, its height. */
export interface Drag {
  from: number
  to: number
  dy: number
  height: number
}

/**
 * Dragging blocks (an exercise, or a superset kept together) in a list inside a sheet, as in a
 * workout: by the handle at once (or the arrow keys), or holding a finger on the card. The others
 * make room as it passes them, the sheet scrolls along near its edges, and `onMove(from, to)` says
 * where it was dropped (block indices).
 */
export function useSheetDrag(count: number, onMove: (from: number, to: number) => void) {
  const blockEls = useRef<(HTMLElement | null)[]>([])
  const [drag, setDrag] = useState<Drag | null>(null)

  const beginDrag = (from: number, clientY: number): { move(clientY: number): void; end(): void } | null => {
    const els = blockEls.current.slice(0, count)
    const scroller = els[0]?.closest<HTMLElement>('.sheet-body')
    const rects = els.map((el) => el?.getBoundingClientRect())
    if (!scroller || rects.some((r) => !r)) return null
    const scrolled = () => scroller.scrollTop
    const s0 = scrolled()
    const mids = rects.map((r) => r!.top + r!.height / 2 + s0)
    const top = rects[from]!.top + s0
    const height = rects[from]!.height + 8
    const start = clientY + s0
    let pointerY = clientY
    let current: Drag = { from, to: from, dy: 0, height }
    let frame = 0
    const update = () => {
      const dy = pointerY + scrolled() - start
      // a block above goes below once the dragged top passes its middle; one below, once the dragged bottom does
      const to = mids.filter((m, j) => (j < from ? m < top + dy : j > from && m < top + dy + height - 8)).length
      current = { from, to, dy, height }
      setDrag(current)
    }
    // near the top or bottom of the sheet, the list scrolls along
    const scroll = () => {
      const box = scroller.getBoundingClientRect()
      const step = pointerY < box.top + 60 ? -10 : pointerY > box.bottom - 90 ? 10 : 0
      if (step) {
        scroller.scrollTop += step
        update()
      }
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)
    setDrag(current)
    return {
      move(y) {
        pointerY = y
        update()
      },
      end() {
        cancelAnimationFrame(frame)
        if (current.to !== current.from) onMove(current.from, current.to)
        setDrag(null)
      },
    }
  }

  return {
    drag,
    /** The ref for block `k`'s element. */
    blockRef: (k: number) => (el: HTMLElement | null) => {
      blockEls.current[k] = el
    },
    /** The handle: drags at once (mouse or finger). */
    startDrag(from: number, e: React.PointerEvent<HTMLElement>) {
      if (e.button !== 0 || count < 2) return
      e.preventDefault()
      const handle = e.currentTarget
      handle.setPointerCapture(e.pointerId)
      const session = beginDrag(from, e.clientY)
      if (!session) return
      const move = (ev: PointerEvent) => session.move(ev.clientY)
      const end = () => {
        handle.removeEventListener('pointermove', move)
        handle.removeEventListener('pointerup', end)
        handle.removeEventListener('pointercancel', end)
        session.end()
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', end)
      handle.addEventListener('pointercancel', end)
    },
    /** The handle also moves with the arrow keys. */
    moveByKey(k: number, e: React.KeyboardEvent) {
      const to = e.key === 'ArrowUp' ? k - 1 : e.key === 'ArrowDown' ? k + 1 : -1
      if (to < 0 || to >= count) return
      e.preventDefault()
      onMove(k, to)
    },
    /** Anywhere else on the card: hold the finger still for a moment, then drag (a swipe still scrolls; fields and buttons keep their taps). */
    holdToDrag(k: number, e: React.TouchEvent<HTMLElement>) {
      if (drag || e.touches.length !== 1 || count < 2) return
      if ((e.target as Element).closest('input, select, textarea, button:not(.routine-exercise-name > *), a, label, .drag-handle')) return
      const startX = e.touches[0].clientX
      const startY = e.touches[0].clientY
      let session: ReturnType<typeof beginDrag> = null
      const hold = setTimeout(() => {
        session = beginDrag(k, startY)
        if (session) navigator.vibrate?.(15)
      }, HOLD_MS)
      const move = (ev: TouchEvent) => {
        const touch = ev.touches[0]
        if (session) {
          ev.preventDefault() // the sheet does not scroll under the finger while dragging
          session.move(touch.clientY)
        } else if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 8) {
          stop() // a swipe: scrolling, not dragging
        }
      }
      const stop = () => {
        clearTimeout(hold)
        window.removeEventListener('touchmove', move)
        window.removeEventListener('touchend', end)
        window.removeEventListener('touchcancel', end)
      }
      const end = (ev: TouchEvent) => {
        stop()
        if (!session) return
        if (ev.cancelable) ev.preventDefault() // held, not tapped: the name under the finger does not open
        session.end()
      }
      window.addEventListener('touchmove', move, { passive: false })
      window.addEventListener('touchend', end)
      window.addEventListener('touchcancel', end)
    },
    /** How far block `k` is shifted while another one is dragged past it (or it is the one dragged). */
    shiftOf(k: number): number {
      if (!drag) return 0
      if (k === drag.from) return drag.dy
      if (drag.from < drag.to && k > drag.from && k <= drag.to) return -drag.height
      if (drag.to < drag.from && k >= drag.to && k < drag.from) return drag.height
      return 0
    },
  }
}
