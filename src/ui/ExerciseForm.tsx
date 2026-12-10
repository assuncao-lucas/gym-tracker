import { useState } from 'react'
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../domain/types'
import { findExerciseNamed } from '../i18n/translate'
import { usePrefs } from '../prefsContext'

export interface ExerciseFormAction {
  label: string
  primary?: boolean
  onSubmit(values: { name: string; muscleGroup: MuscleGroup }): void | Promise<void>
}

/** Name + muscle group, with a duplicate-name check. Used to create and to edit exercises. */
export function ExerciseForm({
  initialName = '',
  initialMuscleGroup = 'other',
  allExercises,
  editingId,
  actions,
}: {
  initialName?: string
  initialMuscleGroup?: MuscleGroup
  allExercises: readonly Exercise[]
  editingId?: string
  actions: ExerciseFormAction[]
}) {
  const { t } = usePrefs()
  const [name, setName] = useState(initialName)
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>(initialMuscleGroup)
  const [error, setError] = useState<string>()

  const submit = async (action: ExerciseFormAction) => {
    const trimmed = name.trim()
    if (!trimmed) return setError(t('exerciseForm.nameRequired'))
    if (findExerciseNamed(allExercises, trimmed, editingId)) return setError(t('exerciseForm.duplicate'))
    await action.onSubmit({ name: trimmed, muscleGroup })
  }

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(actions.find((a) => a.primary) ?? actions[0])
      }}
    >
      <label>
        {t('exerciseForm.name')}
        <input
          type="text"
          value={name}
          autoFocus
          autoCapitalize="sentences"
          enterKeyHint="done"
          onChange={(e) => {
            setName(e.target.value)
            setError(undefined)
          }}
        />
      </label>
      <label>
        {t('exerciseForm.muscleGroup')}
        <select value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value as MuscleGroup)}>
          {MUSCLE_GROUPS.map((g) => (
            <option key={g} value={g}>
              {t(`muscle.${g}`)}
            </option>
          ))}
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      <div className="button-column">
        {actions.map((a) => (
          <button
            key={a.label}
            type={a.primary ? 'submit' : 'button'}
            className={a.primary ? 'button primary' : 'button'}
            onClick={a.primary ? undefined : () => void submit(a)}
          >
            {a.label}
          </button>
        ))}
      </div>
    </form>
  )
}
