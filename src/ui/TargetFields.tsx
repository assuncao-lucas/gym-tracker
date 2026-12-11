import { restLabel } from '../domain/routineImport'
import type { ExerciseTarget } from '../domain/types'
import { usePrefs } from '../prefsContext'

const REST_STEP = 15
const MAX_SETS = 50
const MAX_REST = 3600

/** Edits one exercise's prescription: sets, reps or method, rest and notes. */
export function TargetFields({ label, target, onChange }: { label: string; target: ExerciseTarget; onChange(t: ExerciseTarget): void }) {
  const { t, restSeconds: defaultRest } = usePrefs()
  const sets = target.sets ?? 0
  const rest = target.restSeconds
  const setRest = (seconds: number) => onChange({ ...target, restSeconds: Math.min(MAX_REST, Math.max(0, seconds)) })

  return (
    <div className="target-fields">
      <div className="target-field">
        <span>{t('target.setsLabel')}</span>
        <div className="stepper">
          <button type="button" className="button small" disabled={sets === 0} aria-label={`${label}: ${t('target.setsLabel')} −1`}
            onClick={() => onChange({ ...target, sets: sets > 1 ? sets - 1 : undefined })}>
            −
          </button>
          <output className={sets ? undefined : 'muted'}>{sets || '—'}</output>
          <button type="button" className="button small" disabled={sets >= MAX_SETS} aria-label={`${label}: ${t('target.setsLabel')} +1`}
            onClick={() => onChange({ ...target, sets: sets + 1 })}>
            +
          </button>
        </div>
      </div>

      <div className="target-field">
        <span>{t('target.restLabel')}</span>
        <div className="stepper">
          <button type="button" className="button small" disabled={rest === 0} aria-label={`${label}: ${t('target.restLabel')} −${REST_STEP}`}
            onClick={() => setRest((rest ?? defaultRest) - REST_STEP)}>
            −{REST_STEP}
          </button>
          <output className={rest === undefined ? 'muted' : undefined}>{restLabel(rest ?? defaultRest)}</output>
          <button type="button" className="button small" aria-label={`${label}: ${t('target.restLabel')} +${REST_STEP}`}
            onClick={() => setRest((rest ?? defaultRest) + REST_STEP)}>
            +{REST_STEP}
          </button>
        </div>
      </div>
      {rest === undefined ? (
        <p className="muted small">{t('target.restDefault')}</p>
      ) : (
        <button type="button" className="link-button small" onClick={() => onChange({ ...target, restSeconds: undefined })}>
          {t('target.useDefaultRest')}
        </button>
      )}

      <label>
        {t('target.repsLabel')}
        <input
          type="text"
          value={target.reps ?? ''}
          placeholder={t('target.repsPlaceholder')}
          enterKeyHint="done"
          onChange={(e) => onChange({ ...target, reps: e.target.value })}
        />
      </label>
      <label>
        {t('target.notesLabel')}
        <textarea rows={3} value={target.notes ?? ''} placeholder={t('target.notesPlaceholder')}
          onChange={(e) => onChange({ ...target, notes: e.target.value })} />
      </label>
    </div>
  )
}
