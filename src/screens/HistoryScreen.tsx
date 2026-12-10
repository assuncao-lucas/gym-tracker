import { useLiveQuery } from 'dexie-react-hooks'
import { repo } from '../data/instance'
import { summarizeSets, volumeKg } from '../domain/calc'
import { usePrefs } from '../prefsContext'

export function HistoryScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const data = useLiveQuery(async () => {
    const workouts = await repo.finishedWorkouts()
    const contents = await repo.workoutContents(workouts.map((w) => w.id))
    const exercises = await repo.listExercises()
    return { workouts, ...contents, exerciseById: new Map(exercises.map((e) => [e.id, e])) }
  }, [])

  if (!data) return null
  if (data.workouts.length === 0) return <p className="muted center">{t('history.empty')}</p>

  return (
    <div>
      {data.workouts.map((w) => {
        const sets = data.sets.filter((s) => s.workoutId === w.id)
        const minutes = Math.max(1, Math.round(((w.finishedAt ?? w.startedAt) - w.startedAt) / 60000))
        return (
          <section key={w.id} className="card">
            <div className="card-header">
              <h2>{prefs.date(w.startedAt)}</h2>
              <button
                className="button small danger-text"
                onClick={() => confirm(t('history.confirmDelete')) && void repo.deleteWorkout(w.id)}
              >
                {t('common.delete')}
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
                      <strong>{prefs.exName(exercise)}</strong>
                      <span>{summarizeSets(mine, (kg) => prefs.weight(kg))}</span>
                    </li>
                  )
                })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
