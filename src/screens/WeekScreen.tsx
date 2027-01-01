import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import { toDisplayWeight } from '../domain/calc'
import type { WeekRecord } from '../domain/progress'
import { addDays, startOfWeek } from '../domain/weekdays'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { useWeekStart } from '../ui/weekStart'
import { WorkoutSummary } from '../ui/WorkoutSummary'
import { RideList, RideSummary } from '../ui/RideSummary'
import { PeriodSummary } from '../ui/SummaryReport'
import { useFinishedRides } from '../ui/rides'
import { useToday } from '../ui/today'
import { useWorkoutName } from '../ui/routineNames'

/** A 10RM rise under this (kg) would show as no change. */
const MIN_RISE = 0.05

/**
 * Summaries (opened from the start screen's week line): of a week, or of any period picked.
 * A week's: totals, each record, the largest 10RM rise first, and the workouts. The arrows go through the weeks.
 */
export function WeekScreen({ from, onWeek, onBack }: { from: number; onWeek(from: number): void; onBack(): void }) {
  const prefs = usePrefs()
  const { t, lang, unit } = prefs
  const { openExercise } = useNav()
  const now = useToday()
  const [summaryOf, setSummaryOf] = useState<string>()
  const [rideOpen, setRideOpen] = useState<string>()
  // a week, with arrows through the weeks, or any period picked
  const [mode, setMode] = useState<'week' | 'period'>('week')
  const allRides = useFinishedRides()
  const workoutName = useWorkoutName()
  const data = useLiveQuery(async () => {
    const [week, exercises] = await Promise.all([repo.weekSummary(from), repo.listExercises()])
    return { week, names: new Map(exercises.map((e) => [e.id, prefs.exName(e)])) }
  }, [from, now, lang])

  const thisWeek = startOfWeek(now, useWeekStart())
  const header = (
    <header className="app-header detail-header">
      <button className="back-button" onClick={onBack}>
        ‹ {t('common.back')}
      </button>
      <h1>{t('weekSummary.title')}</h1>
    </header>
  )
  const modes = (
    <div className="segmented" role="group" aria-label={t('weekSummary.title')}>
      {(['week', 'period'] as const).map((m) => (
        <button key={m} className={mode === m ? 'selected' : undefined} aria-pressed={mode === m} onClick={() => setMode(m)}>
          {t(m === 'week' ? 'weekSummary.week' : 'weekSummary.period')}
        </button>
      ))}
    </div>
  )
  if (mode === 'period')
    return (
      <>
        {header}
        <main className="app-main week-screen">
          {modes}
          <PeriodSummary />
        </main>
      </>
    )
  if (!data) return header

  // the week on screen: the one before, for a moment, while another loads
  const { week, names } = data
  const { totals, records, workouts } = week
  const rides = (allRides ?? []).filter((r) => r.startedAt >= week.from && r.startedAt < addDays(week.from, 7)).reverse()
  const earlier = week.earlier || (allRides ?? []).some((r) => r.startedAt < week.from)
  const range = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(week.from, addDays(week.from, 6))
  const label = week.from === thisWeek ? t('weekSummary.this') : week.from === addDays(thisWeek, -7) ? t('weekSummary.last') : undefined
  const weekday = (ms: number) => new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(ms)
  const load = (kg: number) => prefs.num(toDisplayWeight(kg, unit), 1)
  const change = (r: WeekRecord) =>
    r.kind === 'e1rm'
      ? `${load(r.fromKg)} → ${load(r.toKg)}\u00a0${unit}`
      : r.before.weightKg === r.now.weightKg
        ? `${prefs.weight(r.now.weightKg)} · ${t('summary.moreReps', { from: r.before.reps, to: r.now.reps }).replaceAll(' ', '\u00a0')}`
        : `${prefs.num(toDisplayWeight(r.before.weightKg, unit))}×${r.before.reps} → ${prefs.num(toDisplayWeight(r.now.weightKg, unit))}×${r.now.reps}\u00a0${unit}`

  return (
    <>
      {header}
      <main className="app-main week-screen">
        {modes}
        <div className="calendar-header week-nav">
          <button className="icon-button" onClick={() => onWeek(addDays(from, -7))} disabled={!earlier} aria-label={t('weekSummary.prev')}>
            ‹
          </button>
          <h2>
            {label ?? range}
            {label && <small>{range}</small>}
          </h2>
          <button className="icon-button" onClick={() => onWeek(addDays(from, 7))} disabled={from >= thisWeek} aria-label={t('weekSummary.next')}>
            ›
          </button>
        </div>

        {workouts.length === 0 ? (
          rides.length === 0 && <p className="muted center">{t('weekSummary.empty')}</p>
        ) : (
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

            <h3 className="summary-heading">
              {t('weekSummary.records')}
              {records.length > 0 && <span className="summary-count">{records.length}</span>}
            </h3>
            {records.length === 0 ? (
              <p className="muted">{t('weekSummary.noRecords')}</p>
            ) : (
              <ul className="summary-exercises">
                {records.map((r, i) => (
                  <li key={`${r.exerciseId}-${r.date}`} className="change-record">
                    <span className="summary-icon" aria-hidden="true">
                      ★
                    </span>
                    <span className="summary-name">
                      <button className="link-button" onClick={() => openExercise(r.exerciseId)}>
                        {names.get(r.exerciseId)}
                      </button>
                      <span className="summary-sets">{weekday(r.date)}</span>
                      {i === 0 && records.length > 1 && r.kind === 'e1rm' && r.toKg - r.fromKg >= MIN_RISE && (
                        <span className="week-best">{t('weekSummary.best')}</span>
                      )}
                    </span>
                    <span className="summary-load">
                      {change(r)}
                      <span className="summary-change">{t(r.kind === 'e1rm' ? 'summary.change.e1rmRecord' : 'summary.change.repsRecord')}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {records.some((r) => r.kind === 'e1rm') && <p className="muted small">{t('summary.tenRmNote')}</p>}

            <h3 className="summary-heading">{t('weekSummary.workoutsHeading')}</h3>
            <ul className="week-workouts">
              {workouts.map(({ workout: w, routineIds, sets }) => (
                <li key={w.id}>
                  <button onClick={() => setSummaryOf(w.id)}>
                    <span>
                      🏋️ {workoutName(routineIds)}
                      <span className="summary-sets">
                        {weekday(w.startedAt)} · {prefs.time(w.startedAt)} · <span className="nowrap">{t('history.sets', { count: sets })}</span>
                      </span>
                    </span>
                    <span className="muted" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {rides.length > 0 && (
          <>
            <h3 className="summary-heading">{t('ride.weekHeading')}</h3>
            <RideList rides={rides} when={(ms) => `${weekday(ms)} · ${prefs.time(ms)}`} onOpen={setRideOpen} />
          </>
        )}
      </main>
      {rideOpen && <RideSummary rideId={rideOpen} onClose={() => setRideOpen(undefined)} />}
      {summaryOf && <WorkoutSummary workoutId={summaryOf} onClose={() => setSummaryOf(undefined)} />}
    </>
  )
}
