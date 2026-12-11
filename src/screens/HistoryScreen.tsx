import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { repo } from '../data/instance'
import { summarizeSets, volumeKg } from '../domain/calc'
import { recordWorkoutIds, summarizeSessions, type Session } from '../domain/progress'
import type { SetEntry, Workout } from '../domain/types'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { WorkoutSummary } from '../ui/WorkoutSummary'
import { EditWorkoutSheet } from '../ui/EditWorkoutSheet'
import { PencilIcon, TrashIcon } from '../ui/icons'

/** For each exercise, the workouts in which it set a personal record. */
function recordsByExercise(workouts: readonly Workout[], sets: readonly SetEntry[]): Map<string, Set<string>> {
  const startedAt = new Map(workouts.map((w) => [w.id, w.startedAt]))
  const sessions = new Map<string, Map<string, Session>>() // exerciseId → workoutId → session
  for (const s of sets) {
    const date = startedAt.get(s.workoutId)
    if (date === undefined) continue
    const byWorkout = sessions.get(s.exerciseId) ?? new Map<string, Session>()
    sessions.set(s.exerciseId, byWorkout)
    const session = byWorkout.get(s.workoutId) ?? { workoutId: s.workoutId, date, sets: [] }
    byWorkout.set(s.workoutId, session)
    session.sets.push(s)
  }
  return new Map(
    [...sessions].map(([exerciseId, byWorkout]) => [exerciseId, recordWorkoutIds(summarizeSessions([...byWorkout.values()]))]),
  )
}

export function HistoryScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const { openExercise } = useNav()
  const data = useLiveQuery(async () => {
    const workouts = await repo.finishedWorkouts()
    const contents = await repo.workoutContents(workouts.map((w) => w.id))
    const exercises = await repo.listExercises()
    return { workouts, ...contents, exerciseById: new Map(exercises.map((e) => [e.id, e])) }
  }, [])
  const [summaryOf, setSummaryOf] = useState<string>()
  const [editingId, setEditingId] = useState<string>()
  const records = useMemo(
    () => (data ? recordsByExercise(data.workouts, data.sets) : new Map<string, Set<string>>()),
    [data],
  )

  if (!data) return null
  if (data.workouts.length === 0) return <p className="muted center">{t('history.empty')}</p>

  return (
    <div>
      {summaryOf && <WorkoutSummary workoutId={summaryOf} onClose={() => setSummaryOf(undefined)} />}
      {editingId && <EditWorkoutSheet workoutId={editingId} onClose={() => setEditingId(undefined)} />}
      {data.workouts.map((w) => {
        const sets = data.sets.filter((s) => s.workoutId === w.id && s.reps > 0)
        const minutes = Math.max(1, Math.round(((w.finishedAt ?? w.startedAt) - w.startedAt) / 60000))
        return (
          <section key={w.id} className="card">
            <div className="card-header">
              <h2>{prefs.date(w.startedAt)}</h2>
              <button className="button small" onClick={() => setSummaryOf(w.id)}>
                {t('history.summary')}
              </button>
            </div>
            <p className="muted small">
              {prefs.time(w.startedAt)} · {t('history.duration', { minutes })} · {t('history.sets', { count: sets.length })}{' '}
              · {t('history.volume', { volume: prefs.weight(volumeKg(sets), 0) })}
            </p>
            <ul className="history-exercises">
              {data.workoutExercises
                .filter((we) => we.workoutId === w.id)
                .map((we) => {
                  const exercise = data.exerciseById.get(we.exerciseId)
                  const mine = sets.filter((s) => s.workoutExerciseId === we.id)
                  if (!exercise || mine.length === 0) return null
                  return (
                    <li key={we.id}>
                      <div className="history-exercise-name">
                        <button className="link-button" onClick={() => openExercise(exercise.id)}>
                          {prefs.exName(exercise)}
                        </button>
                        {records.get(exercise.id)?.has(w.id) && (
                          <span className="tag pr" title={t('pr.session')}>
                            {t('pr.badge')}
                          </span>
                        )}
                      </div>
                      <span>{summarizeSets(mine, (kg) => prefs.weight(kg))}</span>
                    </li>
                  )
                })}
            </ul>
            <div className="routine-card-footer">
              <button className="icon-button" onClick={() => setEditingId(w.id)} aria-label={t('history.edit')}>
                <PencilIcon />
              </button>
              <button
                className="icon-button danger-text"
                onClick={() => confirm(t('history.confirmDelete')) && void repo.deleteWorkout(w.id)}
                aria-label={t('history.delete')}
              >
                <TrashIcon />
              </button>
            </div>
          </section>
        )
      })}
    </div>
  )
}
