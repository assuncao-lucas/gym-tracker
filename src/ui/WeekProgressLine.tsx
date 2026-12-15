import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useState } from 'react'
import { repo } from '../data/instance'
import { weekStartFor } from '../domain/weekdays'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'

type LineData = { progress: Awaited<ReturnType<typeof repo.weekProgress>>; names: Map<string, string> }

/** The last line drawn, kept for the session so coming back to the start screen shows it at once. */
let lastData: LineData | undefined

/**
 * One line under the start screen's greeting on the week's training: workouts (out of the weekly
 * plan's, if any), records and the largest load rise, e.g. "This week: 3 of 4 workouts · 2 records ·
 * Bench Press +5 kg". Last week's when nothing was done this week yet; nothing before any workout.
 * Tapping it opens the history.
 */
export function WeekProgressLine() {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const { openTab } = useNav()
  const [now] = useState(() => Date.now())
  const data = useLiveQuery(
    async () => {
      const [progress, exercises] = await Promise.all([repo.weekProgress(now, weekStartFor(lang)), repo.listExercises()])
      return (lastData = { progress, names: new Map(exercises.map((e) => [e.id, prefs.exName(e)])) })
    },
    [now, lang],
    lastData,
  )
  const progress = data?.progress
  if (!progress) return null

  const { workouts: count, planned, records, jump } = progress
  const parts = [
    planned > 0 && count <= planned
      ? t(planned === 1 ? 'progress.week.workoutsOf.one' : 'progress.week.workoutsOf', { count, planned })
      : t(count === 1 ? 'progress.week.workouts.one' : 'progress.week.workouts', { count }),
  ]
  const recordsAt = records > 0 ? parts.length : -1
  if (records > 0) parts.push(t(records === 1 ? 'progress.week.records.one' : 'progress.week.records', { count: records }))
  const name = jump && data.names.get(jump.exerciseId)
  if (jump && name) parts.push(t('progress.week.jump', { name, weight: prefs.weight(jump.kg, 1) }))

  return (
    <button className="week-progress" onClick={() => openTab('history')}>
      <span className="week-progress-label">{t(progress.lastWeek ? 'progress.week.lastWeek' : 'progress.week.thisWeek')}</span>{' '}
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          <span className="week-progress-part">
            {part}
            {i === recordsAt && (
              <span className="week-progress-star" aria-hidden="true">
                {' '}★
              </span>
            )}
          </span>
        </Fragment>
      ))}
    </button>
  )
}
