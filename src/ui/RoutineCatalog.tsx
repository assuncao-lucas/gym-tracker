import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { repo } from '../data/instance'
import type { MuscleGroup } from '../domain/types'
import { filterByGroup, routinesForDay } from '../domain/weekdays'
import { usePrefs } from '../prefsContext'
import { RoutineChips } from './RoutineChips'
import { RoutinePlan } from './RoutineDetails'
import { useRoutineSheets } from './routineSheets'
import { WeekPlanner } from './WeekPlan'
import { useToday } from './today'
import { takeRoutinesRequest } from './catalogScroll'
import { saveRoutineOrder, useRoutineOrder } from './routineOrder'

/** How long a finger rests on a routine before it can be dragged (as an exercise in a workout). */
const HOLD_MS = 400

interface Drag {
  from: number
  to: number
  dy: number
  height: number
}

/**
 * The routines, in the Workout tab when no workout runs: import or create one, filter by muscle
 * group, start one. Those planned for today are tagged.
 */
export function RoutineCatalog({ onStart, beforeRoutines }: { onStart(routineId: string): void; beforeRoutines?: ReactNode }) {
  const { t } = usePrefs()
  const byName = useLiveQuery(() => repo.listRoutines(), [], [])
  // in the order dragged to (the week plan and the routine sheets get them in it too)
  const routines = useRoutineOrder(byName)
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  // the muscle group the list shows (a routine is under each group it works)
  const [group, setGroup] = useState<MuscleGroup>()
  const filtered = filterByGroup(routines, exerciseById, group)
  const today = new Set(routinesForDay(routines, useToday()).map((r) => r.id))
  const sheets = useRoutineSheets(routines, exerciseById, onStart)
  const [planning, setPlanning] = useState(false)
  // opened from elsewhere to pick a routine: the screen goes down to them, once they are drawn
  const section = useRef<HTMLElement>(null)
  const [scrollTo, setScrollTo] = useState(takeRoutinesRequest)
  useEffect(() => {
    if (!scrollTo) return
    const frame = requestAnimationFrame(() => {
      section.current?.scrollIntoView({ block: 'start' })
      if (routines.length > 0) setScrollTo(false)
    })
    return () => cancelAnimationFrame(frame)
  }, [scrollTo, routines.length])

  // Hold a routine (or pull its handle), then drag it to another place, as an exercise in a workout.
  // With a muscle group chosen, the routines shown swap places among themselves.
  const shown = filtered.routines
  const cardEls = useRef<(HTMLLIElement | null)[]>([])
  const [drag, setDrag] = useState<Drag | null>(null)
  const reorder = (from: number, to: number) => {
    const moved = shown.map((r) => r.id)
    const [id] = moved.splice(from, 1)
    moved.splice(to, 0, id)
    const inView = new Set(moved)
    let next = 0
    saveRoutineOrder(routines.map((r) => (inView.has(r.id) ? moved[next++] : r.id)))
  }
  const beginDrag = (from: number, clientY: number): { move(clientY: number): void; end(): void } | null => {
    const rects = cardEls.current.slice(0, shown.length).map((el) => el?.getBoundingClientRect())
    if (rects.some((r) => !r)) return null
    const s0 = window.scrollY
    const mids = rects.map((r) => r!.top + r!.height / 2 + s0)
    const gap = 12
    const top = rects[from]!.top + s0
    const height = rects[from]!.height + gap
    const start = clientY + s0
    let pointerY = clientY
    let current: Drag = { from, to: from, dy: 0, height }
    let frame = 0
    const update = () => {
      const dy = pointerY + window.scrollY - start
      // a card above goes below once the dragged top passes its middle; one below, once the dragged bottom does
      const to = mids.filter((m, j) => (j < from ? m < top + dy : j > from && m < top + dy + height - gap)).length
      current = { from, to, dy, height }
      setDrag(current)
    }
    // near the header or the tab bar, the page scrolls along
    const scroll = () => {
      const headerBottom = document.querySelector('.app-header')?.getBoundingClientRect().bottom ?? 0
      const footerTop = document.querySelector('.tab-bar')?.getBoundingClientRect().top ?? window.innerHeight
      const step = pointerY < headerBottom + 40 ? -10 : pointerY > footerTop - 40 ? 10 : 0
      if (step) {
        window.scrollBy(0, step)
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
        if (current.to !== current.from) reorder(current.from, current.to)
        setDrag(null)
      },
    }
  }
  // the handle: drags at once (mouse or finger), and moves with the arrow keys
  const startDrag = (from: number, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || shown.length < 2) return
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
  }
  const moveByKey = (k: number, e: React.KeyboardEvent) => {
    const to = e.key === 'ArrowUp' ? k - 1 : e.key === 'ArrowDown' ? k + 1 : -1
    if (to < 0 || to >= shown.length) return
    e.preventDefault()
    reorder(k, to)
  }
  const holdToDrag = (k: number, e: React.TouchEvent<HTMLElement>) => {
    if (drag || e.touches.length !== 1 || shown.length < 2) return
    if ((e.target as Element).closest('.button, .drag-handle')) return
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
        ev.preventDefault() // the page does not scroll under the finger while dragging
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
      if (ev.cancelable) ev.preventDefault() // held, not tapped: the routine does not open
      session.end()
    }
    window.addEventListener('touchmove', move, { passive: false })
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', end)
  }
  const shiftOf = (k: number): number => {
    if (!drag) return 0
    if (k === drag.from) return drag.dy
    if (drag.from < drag.to && k > drag.from && k <= drag.to) return -drag.height
    if (drag.to < drag.from && k >= drag.to && k < drag.from) return drag.height
    return 0
  }

  return (
    <>
    {/* the weekly plan, above the routines it is made of */}
    {routines.length > 0 && (
      <button className="button week-plan-button" onClick={() => setPlanning(true)}>
        📅 {t('week.title')}
      </button>
    )}
    {beforeRoutines}
    {planning && <WeekPlanner routines={routines} onOpen={sheets.open} onClose={() => setPlanning(false)} />}
    <section className="routine-catalog" ref={section}>
      <h3 className="group-title">{t('routines.title')}</h3>
      <div className="routine-actions" data-tour="routines">
        <button className="routine-action" onClick={sheets.openImport}>
          <span className="ai-badge">✨ {t('routines.aiBadge')}</span>
          <span className="routine-action-title">📄 {t('routines.import')}</span>
          <span className="routine-action-hint">{t('routines.importHint')}</span>
        </button>
        <button className="routine-action" onClick={sheets.openNew}>
          <span className="routine-action-title">+ {t('routines.new')}</span>
          <span className="routine-action-hint">{t('routines.newHint')}</span>
        </button>
      </div>
      {routines.length === 0 && <p className="muted small">{t('routines.empty')}</p>}
      <RoutineChips groups={filtered.groups} shown={filtered.shown} onChange={setGroup} />
      <ul className="routine-list">
        {shown.map((r, k) => (
          // a tap anywhere on the card opens the routine (its name is the button, for keyboards and readers)
          <li
            key={r.id}
            ref={(el) => {
              cardEls.current[k] = el
            }}
            className={['card routine-card', drag && (drag.from === k ? 'dragging' : 'making-room')].filter(Boolean).join(' ')}
            style={drag ? { transform: `translateY(${shiftOf(k)}px)` } : undefined}
            onClick={() => sheets.open(r)}
            onTouchStart={(e) => holdToDrag(k, e)}
          >
            <div className="card-header">
              {shown.length > 1 && (
                <button
                  type="button"
                  className="icon-button drag-handle"
                  aria-label={t('routines.dragHandle', { name: r.name })}
                  title={t('routines.dragHandle', { name: r.name })}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => startDrag(k, e)}
                  onKeyDown={(e) => moveByKey(k, e)}
                >
                  <span aria-hidden="true">⠿</span>
                </button>
              )}
              <h2>
                {/* the routine's sheet has Edit and Delete */}
                <button
                  className="link-button"
                  onClick={(e) => {
                    e.stopPropagation()
                    sheets.open(r)
                  }}
                >
                  {r.name}
                  <span className="routine-chevron" aria-hidden="true">
                    {' '}
                    ›
                  </span>
                </button>
                {today.has(r.id) && <span className="tag today-tag">{t('week.todayTitle')}</span>}
              </h2>
              <button
                className="button primary small"
                onClick={(e) => {
                  e.stopPropagation()
                  onStart(r.id)
                }}
              >
                {t('routines.start')}
              </button>
            </div>
            <RoutinePlan routine={r} exerciseById={exerciseById} />
          </li>
        ))}
      </ul>
      {sheets.sheets}
    </section>
    </>
  )
}
