import { useState } from 'react'
import { repo } from '../data/instance'
import type { Exercise } from '../domain/types'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { ExerciseForm } from './ExerciseForm'
import { MergeExerciseSheet } from './MergeExerciseSheet'

/** Rename an exercise, change its muscle group, merge it with a duplicate, archive or restore it. */
export function ExerciseEditSheet({
  exercise,
  allExercises,
  onClose,
  onMerged,
}: {
  exercise: Exercise
  allExercises: readonly Exercise[]
  onClose(): void
  /** After merging with another exercise, with the one that stayed. */
  onMerged(keptId: string): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const [merging, setMerging] = useState(false)
  if (merging) return <MergeExerciseSheet exercise={exercise} allExercises={allExercises} onClose={onClose} onMerged={onMerged} />
  return (
    <Sheet title={t('exerciseForm.editTitle')} onClose={onClose}>
      <ExerciseForm
        initialName={prefs.exName(exercise)}
        initialMuscleGroup={exercise.muscleGroup}
        allExercises={allExercises}
        editingId={exercise.id}
        actions={[
          {
            label: t('common.save'),
            primary: true,
            onSubmit: async ({ name, muscleGroup }) => {
              // Keep a built-in exercise translatable unless it was actually renamed.
              const renamed = name !== prefs.exName({ builtinKey: exercise.builtinKey })
              await repo.updateExercise(exercise.id, {
                name: exercise.builtinKey && !renamed ? undefined : name,
                muscleGroup,
              })
              onClose()
            },
          },
        ]}
      />
      <div className="button-column">
        {exercise.builtinKey && exercise.name && (
          <button
            className="button"
            onClick={async () => {
              await repo.updateExercise(exercise.id, { name: undefined })
              onClose()
            }}
          >
            {t('exercises.useStandardName')}
          </button>
        )}
        <button className="button" onClick={() => setMerging(true)}>
          {t('exercises.merge')}
        </button>
        <button
          className="button danger-text"
          onClick={async () => {
            await repo.updateExercise(exercise.id, { archived: !exercise.archived })
            onClose()
          }}
        >
          {exercise.archived ? t('exercises.unarchive') : t('exercises.archive')}
        </button>
      </div>
    </Sheet>
  )
}
