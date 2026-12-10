import { useLiveQuery } from 'dexie-react-hooks'
import { repo } from '../data/instance'

/** The ids of the exercises in the workout in progress (empty when there is none). */
export function useExercisesInWorkout(): Set<string> {
  return useLiveQuery(
    async () => {
      const w = await repo.activeWorkout()
      return new Set(w ? (await repo.workoutExercises(w.id)).map((we) => we.exerciseId) : [])
    },
    [],
    new Set<string>(),
  )
}
