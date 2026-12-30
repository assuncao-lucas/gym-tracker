import { useRef, useState } from 'react'
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../domain/types'
import { findExerciseNamed, findSimilarExercises } from '../i18n/translate'
import { usePrefs } from '../prefsContext'

export interface ExerciseFormAction {
  label: string
  primary?: boolean
  onSubmit(values: { name: string; muscleGroup: MuscleGroup }): void | Promise<void>
  /** When creating: an existing exercise with a similar name is offered first, used through this. */
  onUseExisting?(exercise: Exercise): void | Promise<void>
}

/**
 * Name + muscle group, with a duplicate-name check. Used to create and to edit exercises. An action
 * with `onUseExisting` first offers the existing exercises with a similar name ("Did you mean…?").
 */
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
  const prefs = usePrefs()
  const { t } = prefs
  const [name, setName] = useState(initialName)
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>(initialMuscleGroup)
  const [error, setError] = useState<string>()
  const [similar, setSimilar] = useState<{ action: ExerciseFormAction; matches: Exercise[] }>()

  // a second tap while the first is being saved does nothing (it made the exercise twice)
  const busy = useRef(false)
  const submit = async (action: ExerciseFormAction, anyway = false) => {
    if (busy.current) return
    const trimmed = name.trim()
    if (!trimmed) return setError(t('exerciseForm.nameRequired'))
    if (findExerciseNamed(allExercises, trimmed, editingId)) return setError(t('exerciseForm.duplicate'))
    if (!anyway && action.onUseExisting) {
      const matches = findSimilarExercises(
        allExercises.filter((e) => !e.archived),
        [trimmed],
        new Set(editingId ? [editingId] : []),
        8,
      )
      if (matches.length) return setSimilar({ action, matches })
    }
    busy.current = true
    try {
      await action.onSubmit({ name: trimmed, muscleGroup })
    } finally {
      busy.current = false
    }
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
            setSimilar(undefined)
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
      {similar ? (
        <div className="similar-box" role="alert">
          <p>{similar.matches.length > 1 ? t('exerciseForm.similarTitleMany') : t('exerciseForm.similarTitle')}</p>
          <ul className="list">
            {similar.matches.map((e) => (
              <li key={e.id}>
                <button type="button" className="list-row" onClick={() => void similar.action.onUseExisting?.(e)}>
                  <span>
                    {prefs.exName(e)}
                    <span className="muted small similar-group">{t(`muscle.${e.muscleGroup}`)}</span>
                  </span>
                  <span className="similar-use">{t('exerciseForm.use')}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="button" onClick={() => void submit(similar.action, true)}>
            {t('exerciseForm.createAnyway', { name: name.trim() })}
          </button>
        </div>
      ) : (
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
      )}
    </form>
  )
}
