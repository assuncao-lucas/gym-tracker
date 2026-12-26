import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { repo } from '../data/instance'
import { summarizeSets, tenRepMax, toDisplayWeight } from '../domain/calc'
import {
  METRICS,
  metricValue,
  personalRecords,
  recordWorkoutIds,
  repsFrontier,
  summarizeSessions,
  type Metric,
  type SessionSummary,
} from '../domain/progress'
import { usePrefs } from '../prefsContext'
import { LineChart } from '../ui/chart/LineChart'
import { byDay } from '../ui/chart/scale'
import { ExerciseEditSheet } from '../ui/ExerciseEditSheet'
import { MergeExerciseSheet } from '../ui/MergeExerciseSheet'
import { MergeIcon, PencilIcon } from '../ui/icons'
import { LoadEstimate } from '../ui/LoadEstimate'
import { useExercisesInWorkout } from '../ui/useExercisesInWorkout'
import { useToast } from '../ui/useToast'
import { guardNewWorkout } from '../ui/accountGate'
import { useNav } from '../nav'

const RANGES = ['3m', '6m', '1y', 'all'] as const
type Range = (typeof RANGES)[number]
const RANGE_MONTHS: Record<Range, number | undefined> = { '3m': 3, '6m': 6, '1y': 12, all: undefined }

function rangeStart(range: Range, now = new Date()): number {
  const months = RANGE_MONTHS[range]
  if (months === undefined) return -Infinity
  const d = new Date(now)
  d.setMonth(d.getMonth() - months)
  return d.getTime()
}

/** Progress of one exercise: personal records, a chart over time and the list of workouts. */
/** How many workouts the list under the chart shows at first, and adds with each "show more". */
const SESSIONS_PAGE = 10

export function ExerciseProgressScreen({
  exerciseId,
  onBack,
  onMerged,
}: {
  exerciseId: string
  onBack(): void
  /** Merged here with another exercise: the one kept (its page is to show next) and the one gone. */
  onMerged?(keptId: string, goneId: string): void
}) {
  const prefs = usePrefs()
  const { t, unit, lang } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const sessions = useLiveQuery(() => repo.exerciseSessions(exerciseId), [exerciseId])
  const inWorkout = useExercisesInWorkout()
  const [metric, setMetric] = useState<Metric>('e1rm')
  const [range, setRange] = useState<Range>('all')
  const [editing, setEditing] = useState(false)
  const [merging, setMerging] = useState(false)
  // the workouts listed under the chart, newest first: a page at a time
  const [shown, setShown] = useState(SESSIONS_PAGE)
  const [toast, setToast] = useToast()
  const nav = useNav()

  const summaries = useMemo(() => summarizeSessions(sessions ?? []), [sessions])
  const records = useMemo(() => personalRecords(summaries), [summaries])
  const recordIds = useMemo(() => recordWorkoutIds(summaries), [summaries])
  // the heaviest weight for each number of reps, fewest reps first: a count drops out once as
  // much was lifted for more reps
  const repsRecords = useMemo(() => repsFrontier(records.reps), [records])

  const exercise = exercises.find((e) => e.id === exerciseId)
  if (!exercise) return null

  const name = prefs.exName(exercise)
  const start = rangeStart(range)
  const inRange = summaries.filter((s) => s.date >= start)
  const display = (kg: number) => toDisplayWeight(kg, unit)
  // the estimated 1RM inside is shown as a 10RM (the weight for 10 reps)
  const shownValue = (s: SessionSummary) => (metric === 'e1rm' ? tenRepMax(s.bestE1rmKg) : metricValue(s, metric))
  // the set behind the value: the best set (10RM, or weight × reps), or the reps at the top weight
  const noteSet = (s: SessionSummary) =>
    metric === 'e1rm' ? s.bestE1rmSet : metric === 'bestSet' ? s.bestSet : metric === 'topWeight' ? { weightKg: s.topWeightKg, reps: s.topWeightReps } : undefined
  // the best set reads as its weight × reps, its volume only in the tooltip (a tap on its dumbbell)
  const pointText = (s: SessionSummary) =>
    metric === 'bestSet'
      ? { label: `${prefs.weight(s.bestSet.weightKg)} × ${s.bestSet.reps}`, note: t('progress.setVolume', { volume: prefs.weight(s.bestSetKg) }) }
      : { note: setNote(s) }
  const setNote = (s: SessionSummary) => {
    const set = noteSet(s)
    return set && (metric === 'topWeight' ? t('progress.repsShort', { reps: set.reps }) : `${prefs.weight(set.weightKg)} × ${set.reps}`)
  }
  // the 10RM counts sets of MIN_RECORD_REPS reps or more: a workout without one has no point
  const charted = metric === 'e1rm' ? inRange.filter((s) => s.bestE1rmSet) : inRange
  const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 })
  const shortDate = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' })
  const monthYear = new Intl.DateTimeFormat(lang, { month: 'short', year: '2-digit' })
  const fullDate = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' })
  const metricName = t(`progress.metric.${metric}`)
  const helpKey = metric === 'e1rm' ? 'progress.e1rmHelp' : metric === 'topWeight' ? 'progress.topWeightHelp' : metric === 'bestSet' ? 'progress.bestSetHelp' : 'progress.volumeHelp'

  const addToWorkout = async () => {
    if (!(await guardNewWorkout())) return
    await repo.addExerciseToActiveWorkout(exercise.id)
    setToast(t('exercises.addedToWorkout'))
  }

  return (
    <>
      <header className="app-header detail-header">
        <button className="back-button" onClick={onBack}>
          ‹ {t('common.back')}
        </button>
        <h1>{name}</h1>
        <p className="muted small">{t(`muscle.${exercise.muscleGroup}`)}</p>
      </header>

      <main className="app-main progress">
        <div className="action-row exercise-actions-row">
          <div className="action-buttons">
            <button className="button" onClick={() => setEditing(true)}>
              <PencilIcon /> {t('common.edit')}
            </button>
            <button className="button" onClick={() => setMerging(true)}>
              <MergeIcon /> {t('exercises.merge')}
            </button>
          </div>
          {exercise.archived ? (
            <span className="tag">{t('exercises.archived')}</span>
          ) : inWorkout.has(exercise.id) ? (
            <span className="tag">{t('picker.inWorkout')}</span>
          ) : (
            <button className="button primary" onClick={() => void addToWorkout()}>
              + {t('exercises.addToWorkout')}
            </button>
          )}
        </div>

        {/* no history yet: nothing to estimate loads from (the estimate shows once there is) */}
        {sessions && summaries.length === 0 && <p className="muted center">{t('progress.empty')}</p>}

        {summaries.length > 0 && (
          <>
            <section aria-label={t('progress.records')}>
              <h3 className="group-title">{t('progress.records')}</h3>
              <div className="stat-row">
                {records.heaviest && (
                  <div className="stat-tile">
                    <span className="stat-label">{t('progress.pr.heaviest')}</span>
                    <span className="stat-value">{prefs.weight(records.heaviest.weightKg)}</span>
                    <span className="stat-sub">
                      {t('progress.repsShort', { reps: records.heaviest.reps })} · {shortDate.format(records.heaviest.date)}
                    </span>
                  </div>
                )}
                {records.bestE1rm && (
                  <div className="stat-tile">
                    <span className="stat-label">{t('progress.pr.e1rm')}</span>
                    <span className="stat-value">{prefs.weight(tenRepMax(records.bestE1rm.valueKg))}</span>
                    <span className="stat-sub">
                      {prefs.weight(records.bestE1rm.set.weightKg)} {t('progress.repsShort', { reps: records.bestE1rm.set.reps })}
                    </span>
                  </div>
                )}
                {records.mostVolume && (
                  <div className="stat-tile">
                    <span className="stat-label">{t('progress.pr.volume')}</span>
                    <span className="stat-value">{prefs.weight(records.mostVolume.volumeKg)}</span>
                    <span className="stat-sub">{shortDate.format(records.mostVolume.date)}</span>
                  </div>
                )}
              </div>
              {records.bestE1rm && (
                <details className="info-details">
                  <summary>{t('tenRm.title')}</summary>
                  <p>{t('tenRm.what')}</p>
                  <p>{t('tenRm.why')}</p>
                </details>
              )}
            </section>

            {repsRecords.length > 0 && (
              <section aria-labelledby="reps-records">
                <h3 className="group-title" id="reps-records">
                  {t('progress.repsRecords')}
                </h3>
                <table className="data-table reps-records">
                  <thead>
                    <tr>
                      <th>{t('estimate.col.reps')}</th>
                      <th className="num">{t('estimate.col.weight')}</th>
                      <th className="num">{t('progress.col.date')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {repsRecords.map((r) => (
                      <tr key={r.weightKg}>
                        <td>{r.reps}</td>
                        <td className="num">{prefs.weight(r.weightKg)}</td>
                        <td className="num nowrap">{shortDate.format(r.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="muted small">{t('progress.repsRecordsHelp')}</p>
              </section>
            )}

            <div className="segmented range-filter" role="group" aria-label={t('progress.rangeLabel')}>
              {RANGES.map((r) => (
                <button key={r} className={r === range ? 'selected' : undefined} aria-pressed={r === range} onClick={() => setRange(r)}>
                  {t(`progress.range.${r}`)}
                </button>
              ))}
            </div>

            <section className="card">
              <h2>{t('progress.chartTitle', { metric: metricName })}</h2>
              <div className="segmented small" role="group" aria-label={t('progress.metricLabel')}>
                {METRICS.map((m) => (
                  <button key={m} className={m === metric ? 'selected' : undefined} aria-pressed={m === metric} onClick={() => setMetric(m)}>
                    {t(`progress.metric.${m}`)}
                  </button>
                ))}
              </div>
              {charted.length === 0 ? (
                <p className="muted center chart-empty">{t('progress.noneInRange')}</p>
              ) : (
                <LineChart
                  points={byDay(charted.map((s) => ({ x: s.date, y: display(shownValue(s)), ...pointText(s) })))}
                  ariaLabel={`${t('progress.chartTitle', { metric: metricName })} (${unit})`}
                  formatY={(v) => `${prefs.num(v)}\u00a0${unit}`}
                  formatAxisY={(v) => (Math.abs(v) >= 10000 ? compact.format(v) : prefs.num(v))}
                  formatAxisX={(x, span) => (span > 300 * 86400000 ? monthYear : shortDate).format(x)}
                  formatDate={(x) => fullDate.format(x)}
                />
              )}
              {summaries.length === 1 && <p className="muted small">{t('progress.onePoint')}</p>}
              <p className="muted small">{t(helpKey)}</p>
            </section>

            <LoadEstimate
              latestKg={summaries[summaries.length - 1].bestE1rmKg}
              bestKg={records.bestE1rm?.valueKg}
            />

            {inRange.length > 0 && (
              <section>
                <h3 className="group-title">{t('progress.sessions')}</h3>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t('progress.col.date')}</th>
                      <th>{t('progress.col.sets')}</th>
                      <th className="num">{metricName}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...inRange].reverse().slice(0, shown).map((s) => (
                      <tr key={s.workoutId}>
                        <td className="nowrap">
                          {fullDate.format(s.date)}
                          {recordIds.has(s.workoutId) && (
                            <span className="tag pr" title={t('pr.session')}>
                              {t('pr.badge')}
                            </span>
                          )}
                        </td>
                        <td>{summarizeSets(s.sets, (kg) => prefs.weight(kg))}</td>
                        <td className="num nowrap">
                          {metric === 'bestSet'
                            ? `${prefs.num(display(s.bestSet.weightKg))} × ${s.bestSet.reps}`
                            : metric === 'e1rm' && !s.bestE1rmSet
                              ? '–'
                              : prefs.num(display(shownValue(s)))}
                          {/* the set behind it, without the unit (the column stays narrow) */}
                          {metric !== 'bestSet' && noteSet(s) && (
                            <span className="muted small cell-note">
                              {metric === 'topWeight' ? '' : prefs.num(display(noteSet(s)!.weightKg)) + ' '}× {noteSet(s)!.reps}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {inRange.length > shown && (
                  <button className="button show-more" onClick={() => setShown(shown + SESSIONS_PAGE)}>
                    {t('progress.showMore', { n: Math.min(SESSIONS_PAGE, inRange.length - shown) })}
                  </button>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {editing && (
        <ExerciseEditSheet
          exercise={exercise}
          allExercises={exercises}
          onClose={() => setEditing(false)}
        />
      )}
      {merging && (
        <MergeExerciseSheet
          exercise={exercise}
          allExercises={exercises}
          onClose={() => setMerging(false)}
          onMerged={(keptId, goneId) => {
            setMerging(false)
            onMerged?.(keptId, goneId)
            if (keptId === exerciseId) setToast(t('merge.done'))
            else if (!onMerged) nav.openExercise(keptId)
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </>
  )
}
