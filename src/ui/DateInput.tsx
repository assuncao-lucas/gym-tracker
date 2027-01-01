import { useState, type InputHTMLAttributes } from 'react'
import { addMonths, compareMonths, dayKey, monthGrid, monthOf, type Month } from '../domain/calendar'
import { weekStartFor } from '../domain/weekdays'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { useToday } from './today'

/** A day as the date fields keep it (YYYY-MM-DD), at local midnight; NaN when not filled in. */
function dayOf(text: string): number {
  const [y, m, d] = text.split('-').map(Number)
  return [y, m, d].every(Number.isFinite) ? new Date(y, m - 1, d).getTime() : NaN
}

/**
 * A date field (YYYY-MM-DD) with the app's own calendar, in the app's language: the phone's
 * calendar speaks the phone's ("Today", "Clear"), whatever the app is set to.
 */
export function DateInput({ label, value, min, max, onChange }: { label: string; value: string; min?: string; max?: string; onChange(value: string): void }) {
  const { lang } = usePrefs()
  const [open, setOpen] = useState(false)
  const day = dayOf(value)
  const text = Number.isNaN(day) ? '—' : new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(day)
  return (
    <>
      <button type="button" className="date-input" aria-label={`${label}: ${text}`} onClick={() => setOpen(true)}>
        {text}
      </button>
      {open && (
        <DayPicker
          title={label}
          value={value}
          min={min}
          max={max}
          onPick={(picked) => {
            onChange(picked)
            setOpen(false)
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

/** A month of days to pick one from, between `min` and `max` (YYYY-MM-DD, both optional). */
function DayPicker({ title, value, min, max, onPick, onClose }: { title: string; value: string; min?: string; max?: string; onPick(value: string): void; onClose(): void }) {
  const { t, lang } = usePrefs()
  const today = useToday()
  const picked = dayOf(value)
  const [month, setMonth] = useState<Month>(() => monthOf(Number.isNaN(picked) ? today : picked))
  const allowed = (key: string) => (!min || key >= min) && (!max || key <= max)
  const first = min ? monthOf(dayOf(min)) : undefined
  const last = max ? monthOf(dayOf(max)) : undefined
  const weekStart = weekStartFor(lang)
  const long = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(month.year, month.month, 1))
  const narrow = new Intl.DateTimeFormat(lang, { weekday: 'narrow' })
  // 4 January 2026 was a Sunday
  const weekdays = Array.from({ length: 7 }, (_, i) => narrow.format(new Date(2026, 0, 4 + weekStart + i)))
  const todayKey = dayKey(today)
  const full = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="day-picker" data-month={`${month.year}-${String(month.month + 1).padStart(2, '0')}`}>
        <div className="calendar-header">
          <button className="icon-button" onClick={() => setMonth(addMonths(month, -1))} disabled={!!first && compareMonths(month, first) <= 0} aria-label={t('history.prevMonth')}>
            ‹
          </button>
          <h2>{long.charAt(0).toUpperCase() + long.slice(1)}</h2>
          <button className="icon-button" onClick={() => setMonth(addMonths(month, 1))} disabled={!!last && compareMonths(month, last) >= 0} aria-label={t('history.nextMonth')}>
            ›
          </button>
        </div>
        <div className="day-picker-grid">
          {weekdays.map((name, i) => (
            <span key={`w${i}`} className="calendar-weekday" aria-hidden="true">
              {name}
            </span>
          ))}
          {monthGrid(month, weekStart)
            .flat()
            .map((d, i) => {
              if (d === null) return <span key={`e${i}`} />
              const key = dayKey(d)
              return (
                <button
                  key={key}
                  data-day={key}
                  className={['day-picker-day', key === todayKey && 'today', key === value && 'selected'].filter(Boolean).join(' ')}
                  disabled={!allowed(key)}
                  aria-pressed={key === value}
                  aria-label={full.format(d)}
                  onClick={() => onPick(key)}
                >
                  {new Date(d).getDate()}
                </button>
              )
            })}
        </div>
        {allowed(todayKey) && (
          <button className="button day-picker-today" onClick={() => onPick(todayKey)}>
            {t('date.today')}
          </button>
        )}
      </div>
    </Sheet>
  )
}

/**
 * A time field (HH:MM) that shows its value in the app's language (the phone's own field writes
 * it in the phone's: "3:00 PM"). The phone's field is still the one tapped, under the text, so its
 * picker opens as usual. Give it an aria-label: the text shown would otherwise join its label's name.
 */
export function TimeInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { value: string }) {
  const { lang } = usePrefs()
  const [h, m] = props.value.split(':').map(Number)
  const text = Number.isFinite(h) && Number.isFinite(m) ? new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m)) : '—'
  return (
    <span className="time-input">
      <input {...props} type="time" />
      <span className="time-input-text" aria-hidden="true">
        {text}
      </span>
    </span>
  )
}
