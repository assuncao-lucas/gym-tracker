import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { repo } from '../data/instance'
import { fromDisplayWeight, summarizeSets, toDisplayWeight } from '../domain/calc'
import { markPersonalRecords, personalRecords, summarizeSessions, type PrKind } from '../domain/progress'
import type { Exercise, SetEntry, Workout, WorkoutExercise } from '../domain/types'
import { useNav } from '../nav'
import { workoutsNeedingBackup } from '../domain/backup'
import { usePrefs } from '../prefsContext'
import { NumberField } from '../ui/common'
import { ExercisePicker } from '../ui/ExercisePicker'

export function WorkoutScreen() {
  const { t } = usePrefs()
  // undefined while loading, null when there is no workout in progress
  const workout = useLiveQuery(async () => (await repo.activeWorkout()) ?? null, [])

  if (workout === undefined) return null
  if (workout === null) {
    return (
      <div className="empty-state">
        <BackupReminder />
        <p className="muted">{t('workout.noActive')}</p>
        <button className="button primary large" onClick={() => void repo.startWorkout()}>
          {t('workout.start')}
        </button>
      </div>
    )
  }
  return <ActiveWorkout workout={workout} />
}

/** A nudge to save a backup when finished workouts exist only on this phone. */
function BackupReminder() {
  const { t, lastBackupAt } = usePrefs()
  const { openTab } = useNav()
  const count = useLiveQuery(async () => {
    const finished = (await repo.finishedWorkouts()).map((w) => w.finishedAt!)
    return workoutsNeedingBackup(finished, lastBackupAt, Date.now())
  }, [lastBackupAt])
  if (!count) return null
  return (
    <div className="notice" role="status">
      <p>{t('backup.reminder', { count })}</p>
      <button className="button small" onClick={() => openTab('settings')}>
        {t('backup.reminderAction')}
      </button>
    </div>
  )
}

function ActiveWorkout({ workout }: { workout: Workout }) {
  const { t, time } = usePrefs()
  const [picking, setPicking] = useState(false)
  const workoutExercises = useLiveQuery(() => repo.workoutExercises(workout.id), [workout.id], [])
  const sets = useLiveQuery(() => repo.workoutSets(workout.id), [workout.id], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))

  const finish = async () => {
    if (!sets.some((s) => s.reps > 0) && !confirm(t('workout.confirmFinishEmpty'))) return
    await repo.finishWorkout(workout.id)
  }
  const discard = async () => {
    if (confirm(t('workout.confirmDiscard'))) await repo.deleteWorkout(workout.id)
  }

  return (
    <div className="workout">
      <div className="workout-header">
        <span className="muted">{t('workout.startedAt', { time: time(workout.startedAt) })}</span>
        <button className="button primary" onClick={() => void finish()}>
          {t('workout.finish')}
        </button>
      </div>

      {workoutExercises.length === 0 && <p className="muted center">{t('workout.empty')}</p>}

      {workoutExercises.map((we) => {
        const exercise = exerciseById.get(we.exerciseId)
        return exercise ? (
          <ExerciseCard
            key={we.id}
            workoutExercise={we}
            exercise={exercise}
            sets={sets.filter((s) => s.workoutExerciseId === we.id)}
          />
        ) : null
      })}

      <button className="button large" onClick={() => setPicking(true)}>
        + {t('workout.addExercise')}
      </button>
      <button className="button danger-text" onClick={() => void discard()}>
        {t('workout.discard')}
      </button>

      {picking && (
        <ExercisePicker
          inWorkout={new Set(workoutExercises.map((we) => we.exerciseId))}
          onClose={() => setPicking(false)}
          onPick={async (exerciseId) => {
            const we = await repo.addExerciseToWorkout(workout.id, exerciseId)
            setPicking(false)
            // Start the new exercise with one set ready to fill in.
            if (!sets.some((s) => s.workoutExerciseId === we.id)) await repo.addSet(we.id)
          }}
        />
      )}
    </div>
  )
}

function ExerciseCard({
  workoutExercise,
  exercise,
  sets,
}: {
  workoutExercise: WorkoutExercise
  exercise: Exercise
  sets: SetEntry[]
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const previous = useLiveQuery(
    () => repo.previousSets(exercise.id, workoutExercise.workoutId),
    [exercise.id, workoutExercise.workoutId],
  )
  // Records from finished workouts; the sets of this workout that beat them get a PR badge.
  const sessions = useLiveQuery(() => repo.exerciseSessions(exercise.id), [exercise.id])
  const prMarks = useMemo(
    () => markPersonalRecords(sets, personalRecords(summarizeSessions(sessions ?? []))),
    [sets, sessions],
  )
  const { openExercise } = useNav()
  const name = prefs.exName(exercise)

  const remove = async () => {
    if (sets.length === 0 || confirm(t('workout.confirmRemoveExercise', { name }))) {
      await repo.removeWorkoutExercise(workoutExercise.id)
    }
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>
          <button className="link-button" onClick={() => openExercise(exercise.id)}>
            {name}
          </button>
        </h2>
        <button className="button small danger-text" onClick={() => void remove()}>
          {t('workout.removeExercise')}
        </button>
      </div>
      {previous && (
        <p className="muted small">
          {previous.length
            ? t('workout.lastTime', { sets: summarizeSets(previous, (kg) => prefs.weight(kg)) })
            : t('workout.firstTime')}
        </p>
      )}
      {sets.length > 0 && (
        <table className="sets">
          <thead>
            <tr>
              <th>{t('workout.set')}</th>
              <th>{prefs.unit}</th>
              <th>{t('workout.reps')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sets.map((s, i) => (
              <SetRow key={s.id} set={s} index={i + 1} pr={prMarks[i]} />
            ))}
          </tbody>
        </table>
      )}
      <button className="button" onClick={() => void repo.addSet(workoutExercise.id)}>
        + {t('workout.addSet')}
      </button>
    </section>
  )
}

function SetRow({ set, index, pr }: { set: SetEntry; index: number; pr: PrKind[] }) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  return (
    <tr>
      <td className="set-index">
        {index}
        {pr.length > 0 && (
          <span className="tag pr" title={pr.map((k) => t(k === 'weight' ? 'pr.weight' : 'pr.e1rm')).join(' · ')}>
            {t('pr.badge')}
          </span>
        )}
      </td>
      <td>
        <NumberField
          ariaLabel={`${t('workout.set')} ${index}: ${unit}`}
          value={toDisplayWeight(set.weightKg, unit)}
          format={(v) => prefs.num(v)}
          onCommit={(v) => void repo.updateSet(set.id, { weightKg: fromDisplayWeight(v, unit) })}
        />
      </td>
      <td>
        <NumberField
          integer
          ariaLabel={`${t('workout.set')} ${index}: ${t('workout.reps')}`}
          value={set.reps}
          format={(v) => String(v)}
          onCommit={(v) => void repo.updateSet(set.id, { reps: v })}
        />
      </td>
      <td>
        <button className="icon-button" aria-label={t('workout.deleteSet')} onClick={() => void repo.deleteSet(set.id)}>
          ✕
        </button>
      </td>
    </tr>
  )
}
