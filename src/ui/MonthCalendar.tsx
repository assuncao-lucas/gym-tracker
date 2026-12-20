import { useMemo } from 'react'
import { addMonths, compareMonths, dayKey, monthGrid, type Month } from '../domain/calendar'
import { usePrefs } from '../prefsContext'
import { weekStartFor } from '../domain/weekdays'

export interface TrainedDay {
  workouts: number
  record: boolean
  /** Whether each of the day's workouts, earliest first, set a record. */
  records: readonly boolean[]
  /** Rides and runs, marked by a ring after the workouts' dots. */
  rides?: number
}

/** Most workouts a day shows as dots; busier days get a ring instead. */
const MAX_DOTS = 3

/** A month of days; trained days carry one dot per workout (a star for a workout with a record) and can be tapped. */
export function MonthCalendar({
  month,
  first,
  last,
  today,
  selected,
  days,
  onMonth,
  onPick,
}: {
  month: Month
  /** The earliest and latest months that can be shown. */
  first: Month
  last: Month
  /** Today's local midnight or any time today. */
  today: number
  /** Any time on the day whose workouts are on screen, marked apart from today. */
  selected?: number
  days: ReadonlyMap<string, TrainedDay>
  onMonth(month: Month): void
  onPick(dayMs: number): void
}) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const weekStart = weekStartFor(lang)
  const { title, weekdays } = useMemo(() => {
    const long = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(month.year, month.month, 1))
    const narrow = new Intl.DateTimeFormat(lang, { weekday: 'narrow' })
    // 4 January 2026 was a Sunday.
    const names = Array.from({ length: 7 }, (_, i) => narrow.format(new Date(2026, 0, 4 + weekStart + i)))
    return { title: long.charAt(0).toUpperCase() + long.slice(1), weekdays: names }
  }, [lang, month, weekStart])
  const weeks = monthGrid(month, weekStart)
  const todayKey = dayKey(today)
  const selectedKey = selected === undefined ? undefined : dayKey(selected)
  const count = weeks.flat().reduce<number>((n, d) => n + (d === null ? 0 : (days.get(dayKey(d))?.workouts ?? 0)), 0)

  const rides = weeks.flat().reduce<number>((n, d) => n + (d === null ? 0 : (days.get(dayKey(d))?.rides ?? 0)), 0)
  // in any month, so the legend stays the same from one to the next
  const anyRides = [...days.values()].some((d) => d.rides)

  return (
    <section className="card calendar">
      <div className="calendar-header">
        <button
          className="icon-button"
          onClick={() => onMonth(addMonths(month, -1))}
          disabled={compareMonths(month, first) <= 0}
          aria-label={t('history.prevMonth')}
        >
          ‹
        </button>
        <h2>{title}</h2>
        <button
          className="icon-button"
          onClick={() => onMonth(addMonths(month, 1))}
          disabled={compareMonths(month, last) >= 0}
          aria-label={t('history.nextMonth')}
        >
          ›
        </button>
      </div>
      <div className="calendar-grid" role="grid">
        {weekdays.map((name, i) => (
          <span key={`w${i}`} className="calendar-weekday" aria-hidden="true">
            {name}
          </span>
        ))}
        {weeks.flat().map((d, i) => {
          if (d === null) return <span key={`e${i}`} />
          const key = dayKey(d)
          const trained = days.get(key)
          const label = new Date(d).getDate()
          const many = trained !== undefined && trained.workouts > MAX_DOTS
          const className = [
            'calendar-day',
            trained && 'trained',
            trained?.record && 'record',
            many && 'many',
            key === todayKey && 'today',
            key === selectedKey && 'selected',
          ]
            .filter(Boolean)
            .join(' ')
          return trained ? (
            <button
              key={key}
              className={className}
              onClick={() => onPick(d)}
              aria-pressed={key === selectedKey}
              aria-label={trained.workouts > 1 ? `${prefs.date(d)} · ${t('history.dayCount', { count: trained.workouts })}` : prefs.date(d)}
            >
              {label}
              <span className="calendar-mark" aria-hidden="true">
                {many
                  ? trained.record && <span className="calendar-star">★</span>
                  : trained.records.map((record, n) =>
                      record ? (
                        <span key={n} className="calendar-star">
                          ★
                        </span>
                      ) : (
                        <span key={n} className="calendar-dot" />
                      ),
                    )}
                {trained.rides && <span className="calendar-ride" />}
              </span>
            </button>
          ) : (
            <span key={key} className={className}>
              {label}
            </span>
          )
        })}
      </div>
      <p className="calendar-legend">
        <span>
          <span className="calendar-dot" aria-hidden="true" /> {t('history.legend.workout')}
        </span>
        <span>
          <span className="calendar-star" aria-hidden="true">
            ★
          </span>{' '}
          {t('history.legend.record')}
        </span>
        {anyRides && (
          <span>
            <span className="calendar-ride" aria-hidden="true" /> {t('tab.cardio')}
          </span>
        )}
      </p>
      <p className="muted small center">
        {t('history.monthCount', { count })}
        {rides > 0 && <> · {t('ride.monthCount', { count: rides })}</>}
      </p>
    </section>
  )
}
