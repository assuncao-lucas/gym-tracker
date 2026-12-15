import { useEffect, useState } from 'react'
import { repo } from '../data/instance'
import type { Routine } from '../domain/types'
import { startOfDay, WEEK_FROM_SUNDAY, WEEK_ORDER, weekdayName } from '../domain/weekdays'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { askConfirm } from '../dialog'

/** Where this phone keeps whether the planned week starts on Sunday (the default) or Monday. */
const SUNDAY_KEY = 'gym-tracker.weekFromSunday'
const readFromSunday = () => {
  try {
    return localStorage.getItem(SUNDAY_KEY) !== '0'
  } catch {
    return true
  }
}

/** At most this many routines on one day of the plan. */
const MAX_PER_DAY = 3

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

/** A routine's planned days, for comparing drafts. */
const daysOf = (routines: readonly Routine[]) => Object.fromEntries(routines.map((r) => [r.id, r.weekdays ?? []]))

/**
 * The week plan: which routines on each day of the week, repeated every week (or until a date).
 * A draft until Save; Clear (asked first, below the repeat choice) empties the saved plan. Close
 * and Save stay at the bottom while the days scroll.
 */
export function WeekPlanner({ routines, onOpen, onClose }: { routines: Routine[]; onOpen(routine: Routine): void; onClose(): void }) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const [now] = useState(Date.now)
  const [fromSunday, setFromSunday] = useState(readFromSunday)
  // the saved plan when opened (or last saved), and the draft
  const [saved, setSaved] = useState(() => ({
    days: daysOf(routines),
    // the plan's end is the same for every planned routine
    until: routines.find((r) => r.weekdays?.length && r.planUntil !== undefined)?.planUntil,
  }))
  const [days, setDays] = useState<Record<string, number[]>>(saved.days)
  const [until, setUntil] = useState(saved.until)
  const on = (r: Routine, day: number) => (days[r.id] ?? []).includes(day)
  const plan = (r: Routine, day: number, planned: boolean) =>
    setDays((before) => {
      const current = before[r.id] ?? []
      const next = planned ? [...current, day].sort((x, y) => x - y) : current.filter((d) => d !== day)
      return { ...before, [r.id]: next }
    })
  const anyPlanned = routines.some((r) => (days[r.id] ?? []).length > 0)
  const changed = JSON.stringify([days, anyPlanned ? until : undefined]) !== JSON.stringify([saved.days, saved.until])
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
    setSaved({ days, until })
    setJustSaved(true)
  }
  const clear = async () => {
    if (!(await askConfirm(t('week.confirmClear'), { confirmLabel: t('common.clear') }))) return
    const empty = Object.fromEntries(routines.map((r) => [r.id, [] as number[]]))
    await repo.savePlan(empty, undefined)
    setSaved({ days: empty, until: undefined })
    setDays(empty)
    setUntil(undefined)
  }
  const close = async () => {
    if (!changed || (await askConfirm(t('week.discardEdits'), { confirmLabel: t('common.discard') }))) onClose()
  }

  return (
    <Sheet title={t('week.title')} onClose={close}>
      <div className="week-plan">
        <p className="muted small">{t('week.hint')}</p>
        <label className="week-from-sunday">
          <input
            type="checkbox"
            checked={!fromSunday}
            onChange={(e) => {
              setFromSunday(!e.target.checked)
              try {
                localStorage.setItem(SUNDAY_KEY, e.target.checked ? '0' : '1')
              } catch {
                // private mode: just for now
              }
            }}
          />
          {t('week.fromMonday')}
        </label>
        <ol className="week-days">
          {(fromSunday ? WEEK_FROM_SUNDAY : WEEK_ORDER).map((day) => {
            const onDay = routines.filter((r) => on(r, day))
            const others = routines.filter((r) => !on(r, day))
            const name = capitalize(weekdayName(lang, day))
            return (
              <li key={day} className={day === new Date(now).getDay() ? 'week-day today' : 'week-day'}>
                <strong>{name}</strong>
                <div className="week-day-routines">
                  {onDay.length === 0 && <span className="muted small">{t('week.rest')}</span>}
                  {onDay.map((r) => (
                    <span key={r.id} className="week-routine">
                      <button type="button" className="week-routine-name" onClick={() => onOpen(r)}>
                        {r.name}
                      </button>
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
                  {onDay.length >= MAX_PER_DAY && <span className="muted small">{t('week.max', { count: MAX_PER_DAY })}</span>}
                  {others.length > 0 && onDay.length < MAX_PER_DAY && (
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
        <button type="button" className="button danger-text week-clear" disabled={!routines.some((r) => (saved.days[r.id] ?? []).length > 0)} onClick={() => void clear()}>
          {t('week.clear')}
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

/** A workout finished today, for the start screen. */
export interface DoneToday {
  id: string
  /** Its routines' names, or "free workout". */
  label: string
  startedAt: number
}

/**
 * Today on the start screen: the workouts already finished today (each opens its summary), then
 * the routines planned for today and not done yet, each with Start.
 */
export function TodayCard({
  routines,
  done,
  onOpen,
  onStart,
  onOpenWorkout,
}: {
  routines: Routine[]
  done: DoneToday[]
  onOpen(routine: Routine): void
  onStart(id: string): void
  onOpenWorkout(id: string): void
}) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const [day] = useState(() => new Date().getDay())
  if (routines.length === 0 && done.length === 0) return null
  const dayName = weekdayName(lang, day)
  return (
    <section className="card today-card" aria-label={done.length ? t('week.todayTitle') : t('week.today')}>
      <p className="today-title">
        {done.length ? t('week.todayTitle') : t('week.today')}, {dayName}
      </p>
      {done.map((w) => (
        <button key={w.id} className="today-done" onClick={() => onOpenWorkout(w.id)} aria-label={t('week.openSummary', { name: w.label })}>
          <span className="today-check" aria-hidden="true">
            ✓
          </span>
          <span className="today-done-name">{w.label}</span>
          <span className="muted small">{prefs.time(w.startedAt)}</span>
        </button>
      ))}
      {done.length > 0 && routines.length > 0 && <p className="today-subtitle">{t('week.plannedLabel')}</p>}
      {routines.map((r) => (
        <div key={r.id} className="today-routine">
          <button className="link-button today-routine-name" onClick={() => onOpen(r)}>
            {r.name}
          </button>
          <button className="button primary small" onClick={() => onStart(r.id)}>
            {t('routines.start')}
          </button>
        </div>
      ))}
    </section>
  )
}
