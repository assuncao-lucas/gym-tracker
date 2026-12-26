import { useState } from 'react'
import type { Routine } from '../domain/types'
import { RIDE_ICON, rideApproximate, rideKind } from '../domain/ride'
import { weekdayName } from '../domain/weekdays'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { RideSummary } from './RideSummary'
import { useRide } from '../rideTracker'
import type { TodayPlan, TodayRow } from './useTodayPlan'

/** Today's card heading: the weekday, and how many workouts are planned and done today ("Planned: 1 | Done: 2"). */
export function TodayHeading({ label, plan, count = true }: { label: string; plan: TodayPlan; count?: boolean }) {
  const { t, lang } = usePrefs()
  return (
    <p className="today-title today-heading">
      <span>
        {label}, {weekdayName(lang, new Date(plan.dayStart).getDay())}
      </span>
      {count && (plan.planned > 0 || plan.done > 0) && (
        <span className="today-count">
          {[
            plan.planned > 0 && (plan.planned === 1 ? t('week.plannedOne') : t('week.planned', { count: plan.planned })),
            plan.done === 1 ? t('week.doneOne') : t('week.done', { count: plan.done }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
    </p>
  )
}

/**
 * Today's routines as a checklist: a done one has a filled check and the time it was done (a tap
 * opens its summary); one still to do, an empty circle and Start. Once every planned routine is
 * done, a line says so. Cardio comes last: the day's rides and runs, or the planned one still to do
 * (its Start opens the Cardio tab, where one picks which).
 */
export function TodayRows({
  rows,
  plan,
  onStart,
  onOpen,
  onSummary,
}: {
  rows: TodayRow[]
  plan: TodayPlan
  onStart(routineId: string): void
  onOpen?(routine: Routine): void
  onSummary?(workoutId: string): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const { openTab } = useNav()
  const [rideOpen, setRideOpen] = useState<string>()
  // the planned cardio already going on: back to it, not a new one
  const riding = useRide() !== null
  return (
    <>
      <ul className="today-rows">
        {rows.map((row) => (
          <li key={row.key} className={row.done ? 'today-row done' : 'today-row'}>
            <span className="today-mark" aria-hidden="true">
              {row.done ? '✓' : ''}
            </span>
            {row.done && onSummary ? (
              <button
                className="link-button today-row-name"
                onClick={() => onSummary(row.done!.workoutId)}
                aria-label={t('week.openSummary', { name: row.name })}
              >
                {/* done: with the dumbbell, as in History (and a ride with its bike) */}
                🏋️ {row.name}
              </button>
            ) : !row.done && row.routine && onOpen ? (
              <button className="link-button today-row-name" onClick={() => onOpen(row.routine!)}>
                {row.name}
              </button>
            ) : (
              <span className="today-row-name">
                {row.done && '🏋️ '}
                {row.name}
              </span>
            )}
            {row.done ? (
              <span className="today-done-at">{t('week.doneAt', { time: prefs.time(row.done.startedAt) })}</span>
            ) : (
              row.routine && (
                <button className="button primary small" onClick={() => onStart(row.routine!.id)}>
                  {t('routines.start')}
                </button>
              )
            )}
          </li>
        ))}
        {plan.cardioPending && (
          <li className="today-row">
            <span className="today-mark" aria-hidden="true" />
            <span className="today-row-name">{t('tab.cardio')}</span>
            <button
              className="button primary small"
              onClick={() => openTab('cardio')}
              aria-label={riding ? undefined : t('home.start', { name: t('tab.cardio') })}
            >
              {riding ? t('ride.resume') : t('routines.start')}
            </button>
          </li>
        )}
        {plan.rides.map((ride) => {
          const name = t(`ride.kind.${rideKind(ride)}`)
          return (
            <li key={ride.id} className="today-row done">
              <span className="today-mark" aria-hidden="true">
                ✓
              </span>
              <button className="link-button today-row-name" onClick={() => setRideOpen(ride.id)} aria-label={t('week.openSummary', { name })}>
                {RIDE_ICON[rideKind(ride)]} {name} ·{' '}
                <span className="nowrap">
                  {rideApproximate(ride) && '≈ '}
                  {prefs.num(ride.distanceM / 1000, 2)} km
                </span>
              </button>
              <span className="today-done-at">{t('week.doneAt', { time: prefs.time(ride.startedAt) })}</span>
            </li>
          )
        })}
      </ul>
      {plan.planned > 0 && plan.plannedDone === plan.planned && <p className="today-all-done">{t('week.allDone')}</p>}
      {rideOpen && <RideSummary rideId={rideOpen} onClose={() => setRideOpen(undefined)} />}
    </>
  )
}
