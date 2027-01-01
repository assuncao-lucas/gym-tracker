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
import { useProgramSheets } from './programSheets'
import { activePrograms, placeId } from '../domain/programs'
import { saveProgram } from './programs'
import type { Routine } from '../domain/types'

/** How long a finger rests on a routine before it can be dragged (as an exercise in a workout). */
const HOLD_MS = 400

/**
 * A routine being dragged: from its section (a plan's id, or '' for the routines in none) and place
 * there, to the section and place it would be dropped at (among the others), how far it moved, its height.
 */
interface Drag {
  id: string
  fromSection: string
  from: number
  section: string
  to: number
  dy: number
  height: number
  /** Dropped in another section, the sections' heights grow and shrink: how far that moved the card dragged. */
  lift: number
  /** Each section's height when the drag began. */
  heights: ReadonlyMap<string, number>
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
  // the active plans, each with its routines in its order; the routines in none below them
  const programSheets = useProgramSheets(routines)
  const programs = activePrograms(programSheets.programs)
  const archivedCount = programSheets.programs.length - programs.length
  const inPlan = new Set(programs.flatMap((p) => p.routineIds))
  const filteredIds = new Set(filtered.routines.map((r) => r.id))
  const routineById = new Map(routines.map((r) => [r.id, r]))
  const groups = programs
    .map((p) => ({ program: p, routines: p.routineIds.flatMap((id) => (filteredIds.has(id) ? [routineById.get(id)!] : [])) }))
    .filter((g) => g.routines.length > 0 || group === undefined)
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

  // Hold a routine (or pull its handle), then drag it to another place, as an exercise in a workout:
  // in the routines in no plan, in a plan (its order), or from one to the other. With a muscle group
  // chosen, it goes among the routines shown.
  const shown = filtered.routines.filter((r) => !inPlan.has(r.id))
  // the sections, top to bottom: the plans shown, then the routines in none
  const sections: { key: string; routines: Routine[] }[] = [...groups.map((g) => ({ key: g.program.id, routines: g.routines })), { key: '', routines: shown }]
  const cardCount = sections.reduce((n, sec) => n + sec.routines.length, 0)
  const cardEls = useRef(new Map<string, HTMLLIElement>())
  const sectionEls = useRef(new Map<string, HTMLElement>())
  const [drag, setDrag] = useState<Drag | null>(null)
  const drop = (d: Drag) => {
    const id = d.id
    const others = sections.find((sec) => sec.key === d.section)!.routines.filter((r) => r.id !== id)
    const before = others[d.to]?.id
    const after = others[d.to - 1]?.id
    if (d.section) {
      // into a plan, at that place (it leaves any other plan)
      const program = programs.find((p) => p.id === d.section)!
      saveProgram({ ...program, routineIds: placeId(program.routineIds, id, before, after) })
      return
    }
    // out of its plan, or moved among the routines in none
    const from = programs.find((p) => p.id === d.fromSection)
    if (from) saveProgram({ ...from, routineIds: from.routineIds.filter((x) => x !== id) })
    saveRoutineOrder(placeId(routines.map((r) => r.id), id, before, after))
  }
  const beginDrag = (id: string, clientY: number): { move(clientY: number): void; end(): void } | null => {
    const s0 = window.scrollY
    const rectOf = (el: Element | undefined) => {
      const r = el?.getBoundingClientRect()
      return r && { top: r.top + s0, bottom: r.bottom + s0 }
    }
    const boxes = sections.map((sec) => ({ key: sec.key, box: rectOf(sectionEls.current.get(sec.key)), cards: sec.routines.map((r) => ({ id: r.id, box: rectOf(cardEls.current.get(r.id)) })) }))
    const homeAt = boxes.findIndex((b) => b.cards.some((c) => c.id === id))
    const home = boxes[homeAt]
    const own = home?.cards.find((c) => c.id === id)?.box
    if (!home || !own) return null
    const heights = new Map(boxes.map((b) => [b.key, b.box ? b.box.bottom - b.box.top : 0]))
    const gap = 12
    const height = own.bottom - own.top + gap
    const start = clientY + s0
    let pointerY = clientY
    const from = home.cards.findIndex((c) => c.id === id)
    let current: Drag = { id, fromSection: home.key, from, section: home.key, to: from, dy: 0, height, lift: 0, heights }
    let frame = 0
    // With it in another section, that one grows by its height and its own shrinks: what is below
    // moves. How much section `i` grows, and how far down it starts, with it in section `t`.
    const growth = (i: number, t: number) => (t === homeAt ? 0 : i === t ? height : i === homeAt ? -height : 0)
    const offset = (i: number, t: number) => boxes.slice(0, i).reduce((sum, _, j) => sum + growth(j, t), 0)
    const mid = (box: { top: number; bottom: number }) => (box.top + box.bottom) / 2
    const update = () => {
      const dy = pointerY + window.scrollY - start
      const center = (own.top + own.bottom) / 2 + dy
      const top = own.top + dy
      const bottom = own.bottom + dy
      // the section under it (or the nearest one), as laid out now
      const now = boxes.findIndex((b) => b.key === current.section)
      const distance = (i: number) => {
        const box = boxes[i].box
        if (!box) return Infinity
        const from = box.top + offset(i, now)
        const to = box.bottom + offset(i, now) + growth(i, now)
        return center < from ? from - center : center > to ? center - to : 0
      }
      const t = boxes.reduce((best, _, i) => (distance(i) < distance(best) ? i : best), now)
      // its place there: after the cards whose middle it passed (going up, its top passes them; going down, its bottom)
      const to = boxes[t].cards.filter((c) => {
        if (c.id === id || !c.box) return false
        const m = mid(c.box) + offset(t, t)
        return m < (mid(c.box) < mid(own) ? top : bottom)
      }).length
      current = { ...current, section: boxes[t].key, to, dy, lift: offset(homeAt, t) }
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
        if (current.section !== current.fromSection || current.to !== current.from) drop(current)
        setDrag(null)
      },
    }
  }
  // the handle: drags at once (mouse or finger), and moves with the arrow keys (within its section)
  const startDrag = (id: string, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || cardCount < 2) return
    e.preventDefault()
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    const session = beginDrag(id, e.clientY)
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
  const moveByKey = (section: string, k: number, e: React.KeyboardEvent) => {
    const list = sections.find((sec) => sec.key === section)!.routines
    const to = e.key === 'ArrowUp' ? k - 1 : e.key === 'ArrowDown' ? k + 1 : -1
    if (to < 0 || to >= list.length) return
    e.preventDefault()
    drop({ id: list[k].id, fromSection: section, from: k, section, to, dy: 0, height: 0, lift: 0, heights: new Map() })
  }
  const holdToDrag = (id: string, e: React.TouchEvent<HTMLElement>) => {
    if (drag || e.touches.length !== 1 || cardCount < 2) return
    if ((e.target as Element).closest('.button, .drag-handle')) return
    const startX = e.touches[0].clientX
    const startY = e.touches[0].clientY
    let session: ReturnType<typeof beginDrag> = null
    const hold = setTimeout(() => {
      session = beginDrag(id, startY)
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
  // the cards after it in its section close up; those at its new place make room
  const shiftOf = (section: string, k: number, id: string): number => {
    if (!drag) return 0
    if (id === drag.id) return drag.dy - drag.lift
    let shift = 0
    let rest = k
    if (section === drag.fromSection && k > drag.from) {
      shift -= drag.height
      rest = k - 1
    }
    if (section === drag.section && rest >= drag.to) shift += drag.height
    return shift
  }

  // dragged from another section, a section grows to make room; its own shrinks
  const sectionStyle = (section: string) => {
    if (!drag || drag.section === drag.fromSection) return undefined
    const base = drag.heights.get(section)
    if (base === undefined) return undefined
    if (section === drag.section) return { height: base + drag.height }
    if (section === drag.fromSection) return { height: base - drag.height }
    return undefined
  }

  // a routine's card, the `k`th of its section
  const card = (r: Routine, section: string, k: number) => (
    <li
      key={r.id}
      ref={(el) => {
        if (el) cardEls.current.set(r.id, el)
        else cardEls.current.delete(r.id)
      }}
      className={['card routine-card', drag && (drag.id === r.id ? 'dragging' : 'making-room')].filter(Boolean).join(' ')}
      style={drag ? { transform: `translateY(${shiftOf(section, k, r.id)}px)` } : undefined}
      onClick={() => sheets.open(r)}
      onTouchStart={(e) => holdToDrag(r.id, e)}
    >
      <div className="card-header">
        {cardCount > 1 && (
          <button
            type="button"
            className="icon-button drag-handle"
            aria-label={t('routines.dragHandle', { name: r.name })}
            title={t('routines.dragHandle', { name: r.name })}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => startDrag(r.id, e)}
            onKeyDown={(e) => moveByKey(section, k, e)}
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
  )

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
        <button className="routine-action" data-tour="import" onClick={sheets.openImport}>
          <span className="ai-badge">✨ {t('routines.aiBadge')}</span>
          <span className="routine-action-title">📄 {t('routines.import')}</span>
          <span className="routine-action-hint">{t('routines.importHint')}</span>
        </button>
        <button className="routine-action" onClick={sheets.openNew}>
          <span className="routine-action-title">+ {t('routines.new')}</span>
          <span className="routine-action-hint">{t('routines.newHint')}</span>
        </button>
      </div>
      {routines.length > 0 && (
        <button className="button program-new-button" data-tour="program-new" onClick={() => programSheets.openNew()}>
          📑 {t('programs.new')}
        </button>
      )}
      {routines.length === 0 && <p className="muted small">{t('routines.empty')}</p>}
      <RoutineChips groups={filtered.groups} shown={filtered.shown} onChange={setGroup} />
      <ul className="routine-list">
        {groups.map(({ program, routines: mine }) => (
          <li
            key={program.id}
            ref={(el) => {
              if (el) sectionEls.current.set(program.id, el)
            }}
            className="program-group"
            style={sectionStyle(program.id)}
          >
            <div className="program-group-head">
              <button className="link-button program-group-name" aria-label={t('programs.open', { name: program.name })} onClick={() => programSheets.open(program)}>
                📑 {program.name}
                <span className="routine-chevron" aria-hidden="true">
                  {' '}
                  ›
                </span>
              </button>
              <button className="link-button small" onClick={() => programSheets.openSummary(program)}>
                📊 {t('programs.summary')}
              </button>
            </div>
            <ul className="routine-list">{mine.map((r, k) => card(r, program.id, k))}</ul>
            {mine.length === 0 && <p className="muted small program-empty">{t('programs.dropIn')}</p>}
          </li>
        ))}
      </ul>
      {/* the routines in no plan: where one dragged out of a plan goes */}
      <ul
        className="routine-list free-routines"
        style={sectionStyle('')}
        ref={(el) => {
          if (el) sectionEls.current.set('', el)
        }}
      >
        {groups.length > 0 && (shown.length > 0 || group === undefined) && <li className="group-title program-others-title">{t('programs.otherRoutines')}</li>}
        {groups.length > 0 && shown.length === 0 && group === undefined && <li className="muted small program-empty">{t('programs.dropOut')}</li>}
        {shown.map((r, k) => card(r, '', k))}
      </ul>
      {archivedCount > 0 && (
        <button className="link-button small program-archived-link" onClick={programSheets.openArchived}>
          {t('programs.archived', { count: archivedCount })}
        </button>
      )}
      {sheets.sheets}
      {programSheets.sheets}
    </section>
    </>
  )
}
