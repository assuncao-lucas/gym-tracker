import type { CSSProperties } from 'react'
import type { MessageKey } from '../i18n/en'
import { usePrefs } from '../prefsContext'

/** The loads on the sheet, each crossed out and replaced by the next (kg, and lb for lb users). */
const ROWS: { label: MessageKey; kg: number[]; lb: number[] }[] = [
  { label: 'hero.notes.bench', kg: [60, 65, 70], lb: [135, 145, 155] },
  { label: 'hero.notes.squat', kg: [80, 90], lb: [175, 195] },
  { label: 'hero.notes.row', kg: [50, 55], lb: [110, 120] },
]

/** When the sheet starts changing, after the start line's own correction (seconds). */
const START = 1.7
const STEP = 0.55

/**
 * A training log sheet beside the cat, in the same handwriting as the start line: each load is
 * struck through and a heavier one written after it, one row after the other. Decoration only.
 */
export function HeroNotes() {
  const { t, unit } = usePrefs()
  return (
    <div className="hero-notes" aria-hidden="true">
      <span className="hero-notes-unit">{unit}</span>
      <ul>
        {ROWS.map((row, r) => {
          const loads = unit === 'lb' ? row.lb : row.kg
          return (
            <li key={row.label}>
              <span className="hero-notes-ex">{t(row.label)}</span>
              <span className="hero-notes-loads">
                {loads.map((load, i) => {
                  // row r's i-th change: strike the old load, then write the new one
                  const at = START + r * 0.45 + (i - 1) * STEP * 2
                  const style = { '--write': `${at + STEP * 0.6}s`, '--strike': `${at + STEP * 2}s` } as CSSProperties
                  const classes = ['hero-notes-load', i > 0 && 'written', i < loads.length - 1 && 'struck'].filter(Boolean).join(' ')
                  return (
                    <span key={i} className={classes} style={style}>
                      {load}
                    </span>
                  )
                })}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
