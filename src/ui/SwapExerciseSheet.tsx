import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import type { Exercise, MuscleGroup } from '../domain/types'
import { exerciseName, findExerciseNamed, findSimilarExercises, LANGUAGES } from '../i18n/translate'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { ExerciseForm } from './ExerciseForm'
import { groupByMuscle, matchesSearch, nameFromSearch } from './exerciseList'
import { RoutineChips } from './RoutineChips'

/**
 * Picks the exercise to do instead of `exercise` in the workout (the machine is taken), or in a
 * routine being edited: similar names first, then the same muscle group, then the rest; or a new
 * exercise. Exercises already in the workout (or routine) are shaded and tagged, and can still be
 * picked in a workout.
 */
export function SwapExerciseSheet({
  exercise,
  inWorkout,
  doneNote,
  inRoutine,
  onPick,
  onClose,
}: {
  exercise: Exercise
  inWorkout: ReadonlySet<string>
  /** Some or all of its sets are done: what happens to them. */
  doneNote?: string
  /** Swapping in a routine being edited, not in a workout. */
  inRoutine?: boolean
  /** `created`: just made with "Create and swap", so already confirmed. */
  onPick(exerciseId: string, created?: boolean): void | Promise<void>
  onClose(): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  // the muscle group shown, as in the exercise catalogue: its own to start with (all of them when it
  // has no exercise left to show, e.g. while searching)
  const [group, setGroup] = useState<MuscleGroup | undefined>(exercise.muscleGroup)
  const name = prefs.exName(exercise)

  if (creating) {
    return (
      <Sheet title={t('exerciseForm.newTitle')} onClose={() => setCreating(false)}>
        <ExerciseForm
          initialName={nameFromSearch(query)}
          allExercises={exercises}
          actions={[
            {
              label: t('swap.createAndSwap'),
              primary: true,
              onSubmit: async (values) => {
                const created = await repo.createExercise(values)
                await onPick(created.id, true)
              },
              onUseExisting: async (existing) => {
                if (existing.id === exercise.id) setCreating(false)
                else await onPick(existing.id)
              },
            },
            { label: t('common.cancel'), onSubmit: () => setCreating(false) },
          ]}
        />
      </Sheet>
    )
  }

  const candidates = exercises.filter((e) => !e.archived && e.id !== exercise.id)
  const searching = query.trim() !== ''
  // shown while searching too: above the search, it must not vanish (and move the field) on typing
  const similar = findSimilarExercises(candidates, LANGUAGES.map((lang) => exerciseName(lang, exercise)), new Set(), 5)
  const inSimilar = new Set(similar.map((e) => e.id))
  const groups = groupByMuscle(
    prefs,
    candidates.filter((e) => !inSimilar.has(e.id) && matchesSearch(prefs, e, query)),
  )
  const shownGroup = groups.some(([g]) => g === group) ? group : undefined
  const exactMatch = searching && findExerciseNamed(exercises, query)
  const row = (e: Exercise) => {
    const added = inWorkout.has(e.id)
    return (
      <li key={e.id}>
        <button className={added ? 'list-row in-workout' : 'list-row'} onClick={() => void onPick(e.id)}>
          <span>{prefs.exName(e)}</span>
          {added && <span className="tag">{t(inRoutine ? 'picker.inRoutine' : 'picker.inWorkout')}</span>}
        </button>
      </li>
    )
  }

  return (
    <Sheet title={t('swap.title')} onClose={onClose}>
      <p className="muted">{t(inRoutine ? 'swap.pickRoutine' : 'swap.pick', { name })}</p>
      {doneNote && <p className="muted small">{doneNote}</p>}
      {/* the likeliest first, before the search */}
      {similar.length > 0 && (
        <section>
          <h3 className="group-title">{t('swap.similar')}</h3>
          <ul className="list">{similar.map(row)}</ul>
        </section>
      )}
      <input
        className="search"
        type="search"
        placeholder={t('common.search')}
        enterKeyHint="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Search hides the keyboard, so the results can be read
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {searching && groups.length === 0 && <p className="muted">{t('picker.noResults')}</p>}
      <RoutineChips groups={groups.map(([g]) => g)} shown={shownGroup} onChange={setGroup} label={t('exercises.filter')} all={t('exercises.all')} />
      {groups.filter(([g]) => !shownGroup || g === shownGroup).map(([group, list]) => (
        <section key={group}>
          <h3 className="group-title">{t(`muscle.${group}`)}</h3>
          <ul className="list">{list.map(row)}</ul>
        </section>
      ))}
      {/* last: none of the list fits (named after the search, when there is one) */}
      <button className="button primary create-row swap-create" onClick={() => setCreating(true)}>
        + {searching && !exactMatch ? t('picker.createNamed', { name: query.trim() }) : t('picker.create')}
      </button>
    </Sheet>
  )
}
