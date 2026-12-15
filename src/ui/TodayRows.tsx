import type { Routine } from '../domain/types'
import { weekdayName } from '../domain/weekdays'
import { usePrefs } from '../prefsContext'
import type { TodayPlan, TodayRow } from './useTodayPlan'

/** Today's card heading: the weekday, and how much of the plan is done ("1 of 2 done"). */
export function TodayHeading({ label, plan, count = true }: { label: string; plan: TodayPlan; count?: boolean }) {
  const { t, lang } = usePrefs()
  const allDone = plan.planned > 0 && plan.plannedDone === plan.planned
  return (
    <p className="today-title today-heading">
      <span>
        {label}, {weekdayName(lang, new Date(plan.dayStart).getDay())}
      </span>
      {count && plan.planned > 0 && (
        <span className={allDone ? 'today-count all-done' : 'today-count'}>
          {t('week.progress', { done: plan.plannedDone, total: plan.planned })}
        </span>
      )}
    </p>
  )
}

/**
 * Today's routines as a checklist: a done one has a filled check and the time it was done (a tap
 * opens its summary); one still to do, an empty circle and Start. Once every planned routine is
 * done, a line says so.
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
                {row.name}
              </button>
            ) : !row.done && row.routine && onOpen ? (
              <button className="link-button today-row-name" onClick={() => onOpen(row.routine!)}>
                {row.name}
              </button>
            ) : (
              <span className="today-row-name">{row.name}</span>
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
      </ul>
      {plan.planned > 0 && plan.plannedDone === plan.planned && <p className="today-all-done">{t('week.allDone')}</p>}
    </>
  )
}
