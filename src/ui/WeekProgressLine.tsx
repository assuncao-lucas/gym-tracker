import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useState } from 'react'
import { repo } from '../data/instance'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { addDays } from '../domain/weekdays'
import { useFinishedRides } from './rides'
import { useWeekStart } from './weekStart'

type LineData = { progress: Awaited<ReturnType<typeof repo.weekProgress>> }

/** The last line drawn, kept for the session so coming back to the start screen shows it at once. */
let lastData: LineData | undefined

/**
 * One line under the start screen's greeting on the week's training: workouts (out of the weekly
 * plan's, if any) and records, e.g. "This week: 3 of 4 workouts · 2 records", and under
 * it the name of what it opens. Last week's when
 * nothing was done this week yet; nothing before any workout. Tapping it opens the week's summary.
 */
export function WeekProgressLine() {
  const { t } = usePrefs()
  const weekStart = useWeekStart()
  const { openWeek } = useNav()
  const [now] = useState(() => Date.now())
  const data = useLiveQuery(
    async () => (lastData = { progress: await repo.weekProgress(now, weekStart) }),
    [now, weekStart],
    lastData,
  )
  const allRides = useFinishedRides()
  const progress = data?.progress
  if (!progress) return null

  const { workouts: count, planned, records } = progress
  const parts = [
    planned > 0 && count <= planned
      ? t(planned === 1 ? 'progress.week.workoutsOf.one' : 'progress.week.workoutsOf', { count, planned })
      : t(count === 1 ? 'progress.week.workouts.one' : 'progress.week.workouts', { count }),
  ]
  const recordsAt = records > 0 ? parts.length : -1
  if (records > 0) parts.push(t(records === 1 ? 'progress.week.records.one' : 'progress.week.records', { count: records }))

  const rides = (allRides ?? []).filter((r) => r.startedAt >= progress.from && r.startedAt < addDays(progress.from, 7)).length
  if (rides > 0) parts.push(t(rides === 1 ? 'ride.count.one' : 'ride.count', { count: rides }))

  return (
    <button className="week-progress" onClick={() => openWeek(progress.from)}>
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
      <span className="week-progress-open">
        {t('weekSummary.title')} <span aria-hidden="true">›</span>
      </span>
    </button>
  )
}
