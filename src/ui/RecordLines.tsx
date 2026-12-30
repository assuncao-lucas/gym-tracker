import { headlineRecord, type PersonalRecords } from '../domain/progress'
import { usePrefs } from '../prefsContext'

type Lift = { weightKg: number; reps: number }

const sameLift = (a: Lift, b: Lift) => Math.abs(a.weightKg - b.weightKg) < 1e-9 && a.reps === b.reps

/**
 * An exercise's records, to train or plan against: its estimated-10RM record, then its heaviest
 * load (when heavier) and its best set ever (weight × reps), the last two in passing. The best set
 * is left out when it is the 10RM record itself.
 */
export function RecordLines({ records, className = 'muted small' }: { records: PersonalRecords; className?: string }) {
  const prefs = usePrefs()
  const { t } = prefs
  const lift = (l: Lift) => `${prefs.weight(l.weightKg)} × ${l.reps}`
  const { bestSet, bestE1rm, heaviest } = records
  // an exercise without a load: its record is the most reps
  const bodyweight = !bestE1rm && headlineRecord(records)
  if (bodyweight) return <p className={className}>{t('workout.record', { set: lift(bodyweight) })}</p>
  const showBest = bestSet && !(bestE1rm && sameLift(bestSet.set, bestE1rm.set))
  if (!showBest && !bestE1rm) return null
  return (
    <p className={className}>
      {bestE1rm ? (
        <>
          {t('workout.record', { set: lift(bestE1rm.set) })}
          {heaviest && heaviest.weightKg > bestE1rm.set.weightKg && <> · {t('workout.heaviest', { set: lift(heaviest) })}</>}
          {showBest && <> · {t('workout.bestSetShort', { set: lift(bestSet.set) })}</>}
        </>
      ) : (
        showBest && t('workout.bestSet', { set: lift(bestSet.set) })
      )}
    </p>
  )
}

/** "More than this", before a value in a record hint: an up arrow in the theme colour. */
export function UpArrow() {
  const { t } = usePrefs()
  return (
    <>
      <svg className="hint-up" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 20V5M5.5 11.5 12 5l6.5 6.5" />
      </svg>
      <span className="visually-hidden">{t('workout.above')} </span>
    </>
  )
}
