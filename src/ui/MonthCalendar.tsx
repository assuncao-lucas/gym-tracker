import { useMemo } from 'react'
import { addMonths, compareMonths, dayKey, monthGrid, type Month } from '../domain/calendar'
import { usePrefs } from '../prefsContext'

export interface TrainedDay {
  workouts: number
  record: boolean
}

/** A month of days; trained days carry a dot (a star on record days) and can be tapped. */
export function MonthCalendar({
  month,
  first,
  last,
  today,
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
  days: ReadonlyMap<string, TrainedDay>
  onMonth(month: Month): void
  onPick(dayMs: number): void
}) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const weekStart = lang === 'fr' || lang === 'es' ? 1 : 0
  const { title, weekdays } = useMemo(() => {
    const long = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(month.year, month.month, 1))
    const narrow = new Intl.DateTimeFormat(lang, { weekday: 'narrow' })
    // 4 January 2026 was a Sunday.
    const names = Array.from({ length: 7 }, (_, i) => narrow.format(new Date(2026, 0, 4 + weekStart + i)))
    return { title: long.charAt(0).toUpperCase() + long.slice(1), weekdays: names }
  }, [lang, month, weekStart])
  const weeks = monthGrid(month, weekStart)
  const todayKey = dayKey(today)
  const count = weeks.flat().reduce<number>((n, d) => n + (d === null ? 0 : (days.get(dayKey(d))?.workouts ?? 0)), 0)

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
          const className = ['calendar-day', trained && 'trained', trained?.record && 'record', key === todayKey && 'today']
            .filter(Boolean)
            .join(' ')
          return trained ? (
            <button key={key} className={className} onClick={() => onPick(d)} aria-label={prefs.date(d)}>
              {label}
              <span className="calendar-mark" aria-hidden="true">
                {trained.record ? '★' : ''}
              </span>
            </button>
          ) : (
            <span key={key} className={className}>
              {label}
            </span>
          )
        })}
      </div>
      <p className="muted small center">{t('history.monthCount', { count })}</p>
    </section>
  )
}
