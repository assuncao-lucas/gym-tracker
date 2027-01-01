import type { Exercise, Routine } from '../domain/types'
import { linksFromGroups, supersetPlaces } from '../domain/superset'
import { WEEK_FROM_SUNDAY, weekdayName } from '../domain/weekdays'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { CopyIcon, PencilIcon, TrashIcon } from './icons'
import { prescriptionSummary } from './prescriptionSummary'

/**
 * A routine's exercises: one per line with its prescription when it has one, otherwise in a single
 * line, a superset's exercises joined by "+".
 */
export function RoutinePlan({ routine, exerciseById }: { routine: Routine; exerciseById: ReadonlyMap<string, Exercise> }) {
  const prefs = usePrefs()
  const { t } = prefs
  const list = routine.exerciseIds.map((id) => exerciseById.get(id)).filter((e): e is Exercise => !!e)
  const links = linksFromGroups(
    list.map((e) => e.id),
    routine.supersets,
  )
  if (!routine.targets)
    return <p className="muted small">{list.map((e, i) => (i === 0 ? '' : links[i - 1] ? ' + ' : ' · ') + prefs.exName(e)).join('')}</p>
  const places = supersetPlaces(links)
  return (
    <ul className="routine-plan muted small">
      {list.map((e, i) => {
        const target = routine.targets![e.id]
        const summary = target && prescriptionSummary(t, target, prefs)
        return (
          <li key={e.id} className={places[i] ? 'in-superset' : undefined}>
            {prefs.exName(e)}
            {summary && <span className="routine-plan-target"> · {summary}</span>}
          </li>
        )
      })}
    </ul>
  )
}

/** A routine opened from a list: what it holds, its days in the week plan, and Start, Edit, Delete. */
export function RoutineDetails({
  routine,
  exerciseById,
  onStart,
  onEdit,
  onClone,
  onDelete,
  onClose,
}: {
  routine: Routine
  exerciseById: ReadonlyMap<string, Exercise>
  /** Left out while a workout is running (a start would load into it). */
  onStart?: () => void
  onEdit(): void
  /** A new routine from this one, in the editor, saved only if saved there. */
  onClone(): void
  onDelete(): void
  onClose(): void
}) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const count = routine.exerciseIds.filter((id) => exerciseById.has(id)).length
  const days = WEEK_FROM_SUNDAY.filter((d) => routine.weekdays?.includes(d)).map((d) => weekdayName(lang, d, 'short'))
  return (
    <Sheet title={routine.name} onClose={onClose}>
      <div className="routine-details">
        <p className="muted small">
          {t(count === 1 ? 'startChooser.oneExercise' : 'startChooser.exercises', { count })}
          {days.length > 0 && ` · ${t('routines.plannedOn', { days: days.join(', ') })}`}
        </p>
        <RoutinePlan routine={routine} exerciseById={exerciseById} />
        {onStart && (
          <button className="button primary large" onClick={onStart}>
            {t('workout.start')}
          </button>
        )}
        <div className="button-row">
          <button className="button" onClick={onEdit}>
            <PencilIcon /> {t('routines.edit')}
          </button>
          <button className="button" onClick={onClone}>
            <CopyIcon /> {t('routines.clone')}
          </button>
        </div>
        <button className="button danger-text routine-delete" onClick={onDelete}>
          <TrashIcon /> {t('routines.delete')}
        </button>
      </div>
    </Sheet>
  )
}
