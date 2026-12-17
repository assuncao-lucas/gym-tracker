import { useState } from 'react'
import { fromDisplayWeight, oneRepMaxFromTen, roundToStep, tenRepMax, toDisplayWeight, WEIGHT_STEP, weightForReps } from '../domain/calc'
import { usePrefs } from '../prefsContext'
import { NumberField } from './common'

// no near-maximal loads (1 to 4 reps): the table is for everyday training
const REPS = [5, 6, 8, 10, 12, 15]

type Base = 'latest' | 'best' | 'manual'

/**
 * Suggested weight for each number of reps, from a 10RM: the latest workout's estimate, the best
 * ever, or one typed in. Takes estimated 1RMs (as the records keep them) and shows them as 10RMs;
 * the same (Epley) formula throughout, so a set at the suggested weight for N reps estimates back
 * to the same 10RM.
 */
export function LoadEstimate({ latestKg, bestKg }: { latestKg?: number; bestKg?: number }) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const [base, setBase] = useState<Base>(latestKg ? 'latest' : 'manual')
  const [manualKg, setManualKg] = useState(0)

  const baseKg = base === 'latest' ? (latestKg ?? 0) : base === 'best' ? (bestKg ?? 0) : manualKg
  const step = WEIGHT_STEP[unit]

  return (
    <section className="card">
      <h2>{t('estimate.title')}</h2>
      {latestKg !== undefined && bestKg !== undefined && (
        <div className="segmented small" role="group" aria-label={t('estimate.base')}>
          {(['latest', 'best', 'manual'] as const).map((b) => (
            <button key={b} className={b === base ? 'selected' : undefined} aria-pressed={b === base} onClick={() => setBase(b)}>
              {t(`estimate.${b}`)}
            </button>
          ))}
        </div>
      )}
      <label className="estimate-base">
        <span>{t('estimate.base')}</span>
        <span className="estimate-input">
          <NumberField
            ariaLabel={`${t('estimate.base')} (${unit})`}
            value={toDisplayWeight(tenRepMax(baseKg), unit)}
            format={(v) => prefs.num(v)}
            onCommit={(v) => {
              setManualKg(oneRepMaxFromTen(fromDisplayWeight(v, unit)))
              setBase('manual')
            }}
          />
          {unit}
        </span>
      </label>

      {baseKg > 0 ? (
        <table className="data-table estimate-table">
          <thead>
            <tr>
              <th>{t('estimate.col.reps')}</th>
              <th className="num">{t('estimate.col.weight')}</th>
              <th className="num">{t('estimate.col.percent')}</th>
            </tr>
          </thead>
          <tbody>
            {REPS.map((reps) => (
              <tr key={reps}>
                <td>{reps}</td>
                <td className="num strong">
                  {prefs.num(roundToStep(toDisplayWeight(weightForReps(baseKg, reps), unit), step))} {unit}
                </td>
                <td className="num muted">{prefs.num(Math.round((100 * weightForReps(baseKg, reps)) / tenRepMax(baseKg)), 0)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted small">{t('estimate.enter')}</p>
      )}
      <p className="muted small">{t('estimate.help', { step: `${prefs.num(step)}\u00a0${unit}` })}</p>
    </section>
  )
}
