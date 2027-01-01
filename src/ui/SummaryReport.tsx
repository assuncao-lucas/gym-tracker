import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import { toDisplayWeight } from '../domain/calc'
import { dayText } from '../domain/pastWorkout'
import type { ExerciseProgress, ProgramSummary } from '../domain/programSummary'
import { cardioTotals, RIDE_ICON } from '../domain/ride'
import { addDays, startOfWeek } from '../domain/weekdays'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { ridePace } from './rideClock'
import { useToday } from './today'
import { useWeekStart } from './weekStart'
import { DateInput } from './DateInput'

/**
 * A summary's report: the workouts, how many a week, and each exercise
 * from its first workout in the period to its last, under its routine (with a plan) and then the
 * others, the largest rise first.
 */
export function SummaryReport({
  summary,
  names,
  routineNames,
  extra,
  onOpenExercise,
}: {
  summary: ProgramSummary
  names: ReadonlyMap<string, string>
  routineNames?: ReadonlyMap<string, string>
  /** Said after the workouts a week (e.g. how many routines the plan has). */
  extra?: string
  onOpenExercise(id: string): void
}) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const load = (l: { weightKg: number; reps: number }) => `${prefs.num(toDisplayWeight(l.weightKg, unit))}×${l.reps}`
  const trend = (e: ExerciseProgress) =>
    e.records > 0 ? 'record' : e.changePct === undefined ? 'first' : e.changePct > 0.05 ? 'up' : e.changePct < -0.05 ? 'down' : 'same'
  const ICON = { record: '★', first: '•', up: '↑', down: '↓', same: '=' } as const
  const perWeek = t(Math.round(summary.perWeek * 10) === 10 ? 'programs.perWeek.one' : 'programs.perWeek', { count: prefs.num(summary.perWeek, 1) })
  const list = (exercises: readonly ExerciseProgress[]) => (
    <ul className="summary-exercises">
      {exercises.map((e) => (
        <li key={e.exerciseId} className={`change-${trend(e)}`}>
          <span className="summary-icon" aria-hidden="true">
            {ICON[trend(e)]}
          </span>
          <span className="summary-name">
            <button className="link-button" onClick={() => onOpenExercise(e.exerciseId)}>
              {names.get(e.exerciseId)}
            </button>
          </span>
          <span className="summary-load">
            {e.sessions === 0 ? (
              <span className="muted">{t('programs.notDone')}</span>
            ) : e.first && e.last && e.changePct !== undefined ? (
              <>
                {`${load(e.first)} → ${load(e.last)}\u00a0${unit}`}
                <span className="summary-change">
                  {e.changePct > 0 ? '+' : ''}
                  {prefs.num(e.changePct, 0)}%{e.kind === 'reps' ? ` ${t('workout.reps').toLowerCase()}` : ''}
                </span>
              </>
            ) : (
              <>
                {e.last && `${load(e.last)}\u00a0${unit}`}
                <span className="summary-change">{t('programs.oneSession')}</span>
              </>
            )}
          </span>
          {/* on its own line, under the name: beside it, there is little room */}
          {e.records > 0 && <span className="summary-sets">{t(e.records === 1 ? 'progress.week.records.one' : 'progress.week.records', { count: e.records })}</span>}
        </li>
      ))}
    </ul>
  )
  const { totals } = summary
  return (
    <>
      <dl className="summary-stats week-stats">
        <div>
          <dt>{t('weekSummary.workouts')}</dt>
          <dd>
            {totals.workouts}
          </dd>
        </div>
        <div>
          <dt>{t('summary.sets')}</dt>
          <dd>
            {totals.sets}
          </dd>
        </div>
        <div>
          <dt>{t('summary.volume')}</dt>
          <dd>
            {prefs.num(toDisplayWeight(totals.volumeKg, unit), 0)} <span className="summary-unit">{unit}</span>
          </dd>
        </div>
      </dl>
      <p className="small">{extra ? `${perWeek} · ${extra}` : perWeek}</p>
      {summary.routines.map((r) => (
        <section key={r.routineId}>
          <h3 className="summary-heading">{routineNames?.get(r.routineId)}</h3>
          {list(r.exercises)}
        </section>
      ))}
      {summary.others.length > 0 && (
        <section>
          {/* with no plan, they are all the exercises */}
          <h3 className="summary-heading">{t(summary.routines.length > 0 ? 'programs.otherExercises' : 'period.exercises')}</h3>
          {list(summary.others)}
        </section>
      )}
      {totals.workouts > 0 && <p className="muted small">{t('summary.tenRmNote')}</p>}
    </>
  )
}

/** The day picked in a date field, at local midnight; NaN when not filled in. */
function dayStart(text: string): number {
  const [y, m, d] = text.split('-').map(Number)
  return [y, m, d].every(Number.isFinite) ? new Date(y, m - 1, d).getTime() : NaN
}

/**
 * The summary of any period picked, with no plan (in the Summaries screen): all the workouts in it,
 * and every exercise done. Four weeks to start with.
 */
export function PeriodSummary() {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const { openExercise } = useNav()
  const now = useToday()
  const weekStart = useWeekStart()
  const [fromText, setFrom] = useState(() => dayText(addDays(startOfWeek(now, weekStart), -21)))
  const [toText, setTo] = useState(() => dayText(now))
  const today = dayText(now)
  const picked = { from: dayStart(fromText), to: dayStart(toText) }
  const valid = Number.isFinite(picked.from) && Number.isFinite(picked.to) && picked.from <= picked.to
  // to the end of the last day
  const from = valid ? picked.from : NaN
  const to = valid ? addDays(picked.to, 1) : NaN
  const data = useLiveQuery(async () => {
    if (!valid) return undefined
    const [summary, exercises, rides] = await Promise.all([repo.periodSummary(from, to, weekStart), repo.listExercises(), repo.ridesSince(from, to)])
    return { summary, names: new Map(exercises.map((e) => [e.id, prefs.exName(e)])), cardio: cardioTotals(rides) }
  }, [valid, from, to, lang, weekStart])
  const duration = (ms: number) => {
    const minutes = Math.max(1, Math.round(ms / 60_000))
    return minutes < 60 ? t('history.duration', { minutes }) : t('period.duration', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
  }
  return (
    <div className="program-summary">
      <div className="period-fields">
        <label>
          {t('period.from')}
          <DateInput label={t('period.from')} max={toText < today ? toText : today} value={fromText} onChange={setFrom} />
        </label>
        <label>
          {t('period.to')}
          <DateInput label={t('period.to')} min={fromText} max={today} value={toText} onChange={setTo} />
        </label>
      </div>
      {!valid ? (
        <p className="error small">{t('period.invalid')}</p>
      ) : (
        data &&
        (data.summary.totals.workouts === 0 && data.cardio.length === 0 ? (
          <p className="muted center">{t('period.empty')}</p>
        ) : (
          <>
            {data.summary.totals.workouts > 0 && <SummaryReport summary={data.summary} names={data.names} onOpenExercise={openExercise} />}
            {data.cardio.length > 0 && (
              <section>
                <h3 className="summary-heading">{t('tab.cardio')}</h3>
                <ul className="summary-exercises">
                  {data.cardio.map((c) => {
                    const kmh = c.movingMs > 0 ? c.distanceM / 1000 / (c.movingMs / 3_600_000) : undefined
                    return (
                      <li key={c.kind}>
                        <span className="summary-icon" aria-hidden="true">
                          {RIDE_ICON[c.kind]}
                        </span>
                        <span className="summary-name">{t(c.kind === 'run' ? (c.count === 1 ? 'period.run.one' : 'period.run') : c.count === 1 ? 'period.bike.one' : 'period.bike', { count: c.count })}</span>
                        <span className="summary-load">
                          {prefs.num(c.distanceM / 1000, 1)} km
                          <span className="summary-change">
                            {duration(c.movingMs)} · {c.kind === 'run' ? `${ridePace(kmh)} min/km` : `${prefs.num(kmh ?? 0, 1)} km/h`}
                          </span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </>
        ))
      )}
    </div>
  )
}
