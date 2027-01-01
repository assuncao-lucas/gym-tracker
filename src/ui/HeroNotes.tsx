import { useLiveQuery } from 'dexie-react-hooks'
import type { CSSProperties } from 'react'
import { repo } from '../data/instance'
import { toDisplayWeight } from '../domain/calc'
import type { Exercise } from '../domain/types'
import type { Progression } from '../domain/progress'
import type { MessageKey } from '../i18n/en'
import { usePrefs } from '../prefsContext'
import { shortName } from './notesName'

/**
 * Shown until the user's own loads have gone up: kg, and lb for lb users. Records as load×reps, like
 * the real ones: heavier for fewer reps, more weight, or more reps with the same weight.
 */
const EXAMPLE: { label: MessageKey; kg: string[]; lb: string[] }[] = [
  { label: 'hero.notes.bench', kg: ['60×10', '65×8', '70×6'], lb: ['135×10', '145×8', '155×6'] },
  { label: 'hero.notes.row', kg: ['50×10', '50×12'], lb: ['110×10', '110×12'] },
]

/** The start screen's sheet is small: at most this many exercises. */
const MAX_ROWS = 2

/** And on each, the latest change only: the value struck through and the new one (a third ran off the screen). */
const MAX_LOADS = 2

/** When the sheet starts changing, after the start line's own correction (seconds). */
const START = 1.7
const STEP = 0.55

type SheetData = { progressions: Progression[]; exercises: Exercise[] }

/**
 * The last data the sheet was drawn from, kept for the rest of the session: coming back to the start
 * screen draws the sheet at once from it instead of waiting for the query, which then refreshes it.
 */
let lastData: SheetData | undefined

/**
 * A training log sheet beside the cat, in the same handwriting as the start line: each load is
 * struck through and a heavier one written after it, one row after the other. It shows the user's
 * own latest records (recentProgressions: heavier loads, or reps records as load×reps), or an
 * example before there are any. Decoration only.
 */
export function HeroNotes() {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const data = useLiveQuery(
    async () => {
      const [progressions, exercises] = await Promise.all([repo.recentProgressions(), repo.listExercises()])
      return (lastData = { progressions, exercises })
    },
    [],
    lastData,
  )
  if (!data) return null // first load of the session: no flash of the example
  const { progressions, exercises } = data

  const names = new Map(exercises.map((e) => [e.id, prefs.exName(e)]))
  const rows = progressions.length
    ? progressions.slice(0, MAX_ROWS).map((p) => ({
        key: p.exerciseId,
        label: names.get(p.exerciseId) ?? '',
        loads: p.values.slice(-MAX_LOADS).map((v) => prefs.num(toDisplayWeight(v.weightKg, unit)) + (v.reps ? `×${v.reps}` : '')),
      }))
    : EXAMPLE.map((row) => ({ key: row.label, label: t(row.label), loads: (unit === 'lb' ? row.lb : row.kg).slice(-MAX_LOADS) }))

  return <NotesSheet rows={rows.slice(0, MAX_ROWS)} unit={unit} start={START} />
}

export interface NotesRow {
  key: string
  label: string
  /** The loads written one after the other, each struck through before the next. */
  loads: string[]
}

/**
 * A handwritten log sheet: each row's loads are struck through and the next one written after it,
 * one row after the other, from `start` seconds. An optional title is written first, at the top.
 */
export function NotesSheet({ rows, unit, start, title }: { rows: NotesRow[]; unit: string; start: number; title?: string }) {
  const { t } = usePrefs()
  // "kg × reps" over loads written as load×reps
  const withReps = rows.some((row) => row.loads.some((load) => load.includes('×')))
  // long names (real exercises), or loads with reps, get a line of their own, with the loads below
  const stacked = withReps || rows.some((row) => row.label.length > 12)
  const classes = ['hero-notes', stacked && 'stacked', title && 'titled'].filter(Boolean).join(' ')
  return (
    <div className={classes} aria-hidden="true">
      {title && (
        <span className="hero-notes-title hero-notes-load written" style={{ '--write': `${start - STEP}s` } as CSSProperties}>
          {title}
        </span>
      )}
      <span className="hero-notes-unit">{withReps ? t('hero.notes.unitReps', { unit }) : unit}</span>
      <ul>
        {rows.map((row, r) => (
          <li key={row.key}>
            <span className="hero-notes-ex">{shortName(row.label)}</span>
            <span className="hero-notes-loads">
              {row.loads.map((load, i) => {
                // row r's i-th change: strike the old load, then write the new one
                const at = start + r * 0.45 + (i - 1) * STEP * 2
                const style = { '--write': `${at + STEP * 0.6}s`, '--strike': `${at + STEP * 2}s` } as CSSProperties
                const classes = ['hero-notes-load', i > 0 && 'written', i < row.loads.length - 1 && 'struck'].filter(Boolean).join(' ')
                return (
                  <span key={i} className={classes} style={style}>
                    {load}
                  </span>
                )
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
