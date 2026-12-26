import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { repo } from '../data/instance'
import { usePrefs } from '../prefsContext'

/**
 * A workout's name: the routines it was done from ("Treino A + Treino B"), deleted ones too (a
 * deleted routine is only marked so: its workouts keep its name), or "Free workout". A renamed
 * routine renames its past workouts, as the name is read, not kept with them. Empty for the moment
 * the names are being read, rather than a wrong "Free workout".
 */
export function useWorkoutName(): (routineIds: readonly string[]) => string {
  const { t } = usePrefs()
  const names = useLiveQuery(() => repo.routineNames(), [])
  return useCallback(
    (ids: readonly string[]) => {
      if (!names) return ''
      return [...new Set(ids.flatMap((id) => names.get(id) ?? []))].join(' + ') || t('firstSteps.free')
    },
    [names, t],
  )
}
