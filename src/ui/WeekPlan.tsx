import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { repo } from '../data/instance'
import type { Routine } from '../domain/types'
import { startOfDay, WEEK_FROM_SUNDAY, WEEK_ORDER, weekdayName, type DayPlan } from '../domain/weekdays'
import { usePrefs } from '../prefsContext'
import { saveCardioPlan, useCardioPlan } from './cardioPlan'
import { Sheet } from './common'
import { saveWeekStart, useWeekStart } from './weekStart'
import { askConfirm } from '../dialog'
import { TabIcon, TrashLabel } from './icons'

/** At most this many routines on one day of the plan. */
const MAX_PER_DAY = 3

/** Cardio among the items of the plan (routines' ids are random). */
const CARDIO = 'cardio'

/** What a day can hold: routines, and cardio besides them (it does not count for their maximum). */
interface PlanItem {
  id: string
  name: string
  routine?: Routine
}

/** How long a finger rests on a routine before it can be dragged to another day (as exercise cards in a workout). */
const HOLD_MS = 400

/** A routine being dragged from one day to another: where the finger is, and the day under it. */
interface DayDrag {
  id: string
  name: string
  from: number
  x: number
  y: number
  over: number | null
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)

/** "2026-12-31" for a date input, from the start of a day. */
const dateValue = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** The start of the day a date input holds. */
const fromDateValue = (value: string) => {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

/** The planned days of each routine and of cardio, for comparing drafts. */
const daysOf = (routines: readonly Routine[], cardio: DayPlan | undefined): Record<string, number[]> =>
  Object.fromEntries([...routines.map((r) => [r.id, r.weekdays ?? []]), [CARDIO, cardio?.weekdays ?? []]])

/**
 * The week plan: which routines, and cardio, on each day of the week, repeated every week (or until a date).
 * A draft until Save; Clear (asked first, below the repeat choice) empties the saved plan. Close
 * and Save stay at the bottom while the days scroll.
 */
export function WeekPlanner({ routines, onOpen, onClose }: { routines: Routine[]; onOpen(routine: Routine): void; onClose(): void }) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const [now] = useState(Date.now)
  const cardio = useCardioPlan()
  const items: PlanItem[] = [...routines.map((routine) => ({ id: routine.id, name: routine.name, routine })), { id: CARDIO, name: t('tab.cardio') }]
  // the first day of the week: part of the draft too
  const savedStart = useWeekStart()
  const [weekStart, setWeekStart] = useState(savedStart)
  // the saved plan when opened (or last saved), and the draft
  const [saved, setSaved] = useState(() => ({
    days: daysOf(routines, cardio),
    // the plan's end is the same for everything planned
    until: [...routines, cardio ?? {}].find((r) => r.weekdays?.length && r.planUntil !== undefined)?.planUntil,
  }))
  const [days, setDays] = useState<Record<string, number[]>>(saved.days)
  const [until, setUntil] = useState(saved.until)
  const on = (r: PlanItem, day: number) => (days[r.id] ?? []).includes(day)
  const plan = (r: PlanItem, day: number, planned: boolean) =>
    setDays((before) => {
      const current = before[r.id] ?? []
      const next = planned ? [...current, day].sort((x, y) => x - y) : current.filter((d) => d !== day)
      return { ...before, [r.id]: next }
    })
  const full = (day: number) => items.filter((r) => r.routine && on(r, day)).length >= MAX_PER_DAY
  // Hold a routine, then drag it to another day: it moves there (not onto a day that has it, or is full).
  const [drag, setDragState] = useState<DayDrag | null>(null)
  const dragRef = useRef<DayDrag | null>(null)
  const setDrag = (next: DayDrag | null) => {
    dragRef.current = next
    setDragState(next)
  }
  // a hold that became a drag is not also a tap on the routine's name
  const dragged = useRef(false)
  const canDrop = (id: string, from: number, to: number | null): to is number =>
    to !== null && to !== from && !(days[id] ?? []).includes(to) && (id === CARDIO || !full(to))
  const holdToDrag = (r: PlanItem, day: number, e: React.TouchEvent<HTMLElement>) => {
    dragged.current = false
    if (e.touches.length !== 1 || (e.target as Element).closest('.week-remove')) return
    const scroller = e.currentTarget.closest('.sheet-body')
    const startX = e.touches[0].clientX
    const startY = e.touches[0].clientY
    let active = false
    let lastY = startY
    let scrolling = 0
    const dayAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('.week-day')
      return el ? Number(el.dataset.day) : null
    }
    const hold = setTimeout(() => {
      active = true
      dragged.current = true
      navigator.vibrate?.(15)
      setDrag({ id: r.id, name: r.name, from: day, x: startX, y: startY, over: day })
      // near the top or bottom of the sheet, the days scroll by themselves
      scrolling = window.setInterval(() => {
        if (!scroller) return
        const box = scroller.getBoundingClientRect()
        if (lastY < box.top + 56) scroller.scrollTop -= 10
        else if (lastY > box.bottom - 56) scroller.scrollTop += 10
      }, 16)
    }, HOLD_MS)
    const move = (ev: TouchEvent) => {
      const touch = ev.touches[0]
      if (active) {
        ev.preventDefault() // the sheet does not scroll under the finger while dragging
        lastY = touch.clientY
        const current = dragRef.current
        if (current) setDrag({ ...current, x: touch.clientX, y: touch.clientY, over: dayAt(touch.clientX, touch.clientY) })
      } else if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 8) {
        stop() // a swipe: scrolling, not dragging
      }
    }
    const stop = () => {
      clearTimeout(hold)
      clearInterval(scrolling)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', end)
      window.removeEventListener('touchcancel', end)
    }
    const end = () => {
      stop()
      const current = dragRef.current
      if (current && canDrop(current.id, current.from, current.over)) {
        const to = current.over
        setDays((before) => ({
          ...before,
          [current.id]: [...(before[current.id] ?? []).filter((d) => d !== current.from), to].sort((x, y) => x - y),
        }))
      }
      setDrag(null)
    }
    window.addEventListener('touchmove', move, { passive: false })
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', end)
  }

  const anyPlanned = items.some((r) => (days[r.id] ?? []).length > 0)
  const changed = weekStart !== savedStart || JSON.stringify([days, anyPlanned ? until : undefined]) !== JSON.stringify([saved.days, saved.until])
  const ended = until !== undefined && startOfDay(now) > until

  // after Save: "Plan saved" for a moment in place of the buttons; the sheet stays open (Close or ✕ closes it)
  const [justSaved, setJustSaved] = useState(false)
  useEffect(() => {
    if (!justSaved) return
    const timer = setTimeout(() => setJustSaved(false), 1800)
    return () => clearTimeout(timer)
  }, [justSaved])
  const save = async () => {
    await repo.savePlan(days, until)
    saveCardioPlan(days[CARDIO], until)
    if (weekStart !== savedStart) saveWeekStart(weekStart)
    setSaved({ days, until })
    setJustSaved(true)
  }
  const clear = async () => {
    if (!(await askConfirm(t('week.confirmClear'), { confirmLabel: t('common.clear') }))) return
    const empty = Object.fromEntries(items.map((r) => [r.id, [] as number[]]))
    await repo.savePlan(empty, undefined)
    saveCardioPlan([], undefined)
    setSaved({ days: empty, until: undefined })
    setDays(empty)
    setUntil(undefined)
  }
  const close = async () => {
    if (!changed || (await askConfirm(t('week.discardEdits'), { confirmLabel: t('common.discard') }))) onClose()
  }

  return (
    <Sheet title={t('week.title')} onClose={close}>
      {drag &&
        createPortal(
          <div className="week-drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
            {drag.name}
          </div>,
          document.body,
        )}
      <div className="week-plan">
        <p className="muted small">{t('week.hint')}</p>
        <label className="week-from-sunday">
          <input
            type="checkbox"
            checked={weekStart === 1}
            onChange={(e) => setWeekStart(e.target.checked ? 1 : 0)}
          />
          {t('week.fromMonday')}
        </label>
        <ol className="week-days">
          {(weekStart === 0 ? WEEK_FROM_SUNDAY : WEEK_ORDER).map((day) => {
            const onDay = items.filter((r) => on(r, day))
            const others = items.filter((r) => !on(r, day) && (!r.routine || !full(day)))
            const name = capitalize(weekdayName(lang, day))
            return (
              <li
                key={day}
                data-day={day}
                className={[
                  'week-day',
                  day === new Date(now).getDay() && 'today',
                  // while dragging, a day that cannot take the routine (full, or has it already) is not a target at all
                  drag && day !== drag.from && (canDrop(drag.id, drag.from, day) ? (drag.over === day ? 'drop-ok' : 'drop-target') : 'drop-no'),
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <strong>{name}</strong>
                <div className="week-day-routines">
                  {onDay.length === 0 && <span className="muted small">{t('week.rest')}</span>}
                  {onDay.map((r) => (
                    <span
                      key={r.id}
                      className={drag && drag.id === r.id && drag.from === day ? 'week-routine dragging' : 'week-routine'}
                      onTouchStart={(e) => holdToDrag(r, day, e)}
                    >
                      {r.routine ? (
                        <button
                          type="button"
                          className="week-routine-name"
                          onClick={() => {
                            if (dragged.current) dragged.current = false
                            else onOpen(r.routine!)
                          }}
                        >
                          {r.name}
                        </button>
                      ) : (
                        <span className="week-cardio">
                          <TabIcon tab="cardio" /> {r.name}
                        </span>
                      )}
                      <button
                        type="button"
                        className="week-remove"
                        aria-label={t('week.remove', {
                          name: r.name,
                          day: name,
                        })}
                        onClick={() => plan(r, day, false)}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                  {full(day) && <span className="muted small">{t('week.max', { count: MAX_PER_DAY })}</span>}
                  {others.length > 0 && (
                    <select
                      className="week-add"
                      aria-label={t('week.addTo', { day: name })}
                      value=""
                      onChange={(e) => {
                        const r = others.find((x) => x.id === e.target.value)
                        if (r) plan(r, day, true)
                      }}
                    >
                      <option value="">+ {t('week.add')}</option>
                      {others.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </li>
            )
          })}
        </ol>

        <fieldset className="week-repeat">
          <legend>{t('week.repeat')}</legend>
          <div className="segmented">
            <button type="button" className={until === undefined ? 'selected' : undefined} aria-pressed={until === undefined} onClick={() => setUntil(undefined)}>
              {t('week.always')}
            </button>
            <button
              type="button"
              className={until !== undefined ? 'selected' : undefined}
              aria-pressed={until !== undefined}
              // four weeks from today, to start with
              onClick={() => until === undefined && setUntil(startOfDay(now) + 27 * 86400000)}
            >
              {t('week.until')}
            </button>
          </div>
          {until !== undefined && (
            <label>
              {t('week.lastDay')}
              <input type="date" value={dateValue(until)} min={dateValue(startOfDay(now))} onChange={(e) => e.target.value && setUntil(fromDateValue(e.target.value))} />
            </label>
          )}
          {ended && <p className="error small">{t('week.ended', { date: prefs.date(until) })}</p>}
          {!anyPlanned && <p className="muted small">{t('week.empty')}</p>}
        </fieldset>
        <button type="button" className="button danger-text week-clear" disabled={!items.some((r) => (saved.days[r.id] ?? []).length > 0)} onClick={() => void clear()}>
          <TrashLabel>{t('week.clear')}</TrashLabel>
        </button>
      </div>
      {justSaved ? (
        <div className="sheet-actions">
          <p className="sheet-saved" role="status">
            ✓ {t('week.saved')}
          </p>
        </div>
      ) : (
        <div className="sheet-actions">
          <button type="button" className="button" onClick={() => void close()}>
            {t('common.close')}
          </button>
          <button type="button" className="button primary" disabled={!changed} onClick={() => void save()}>
            {t('week.save')}
          </button>
        </div>
      )}
    </Sheet>
  )
}
