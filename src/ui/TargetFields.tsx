import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { repo } from '../data/instance'
import { fromDisplayWeight, toDisplayWeight } from '../domain/calc'
import { personalRecords, summarizeSession, summarizeSessions } from '../domain/progress'
import { planFor, plannedDrops, restLabel } from '../domain/routineImport'
import type { ExerciseTarget } from '../domain/types'
import { usePrefs } from '../prefsContext'
import { NumberField } from './common'

const REST_STEP = 15
const MAX_SETS = 50
const MAX_REST = 3600

/**
 * Edits one exercise's prescription: sets, planned reps and loads (the same on every set or one
 * per set), drop sets, rest, a method in words and notes. Shows the exercise's record for reference.
 */
/** A workout's best set: by the estimated 10RM, else (no set of enough reps) by weight × reps. */
function lastBestSet(session: Parameters<typeof summarizeSession>[0] | undefined) {
  const s = session && summarizeSession(session)
  return s ? (s.bestE1rmSet ?? s.bestSet) : undefined
}

export function TargetFields({
  label,
  exerciseId,
  target,
  onChange,
}: {
  label: string
  /** The exercise, when it exists already, to show its record and last time. */
  exerciseId?: string
  target: ExerciseTarget
  onChange(t: ExerciseTarget): void
}) {
  const prefs = usePrefs()
  const { t, restSeconds: defaultRest, unit } = prefs
  const sets = target.sets ?? 0
  const rest = target.restSeconds
  const drops = plannedDrops(target)
  const setRest = (seconds: number) => onChange({ ...target, restSeconds: Math.min(MAX_REST, Math.max(0, seconds)) })

  return (
    <div className="target-fields">
      {exerciseId && <RecordReference exerciseId={exerciseId} />}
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

      <PlanFields
        label={`${label}: ${t('target.repsPlanLabel')}`}
        title={t('target.repsPlanLabel')}
        sets={sets}
        plan={target.repsPlan}
        integer
        toDisplay={(n) => n}
        fromDisplay={(n) => n}
        format={(n) => String(n)}
        onChange={(repsPlan) => onChange({ ...target, repsPlan })}
      />
      <PlanFields
        label={`${label}: ${t('target.weightsPlanLabel', { unit })}`}
        title={t('target.weightsPlanLabel', { unit })}
        sets={sets}
        plan={target.weightsPlan}
        toDisplay={(kg) => toDisplayWeight(kg, unit)}
        fromDisplay={(v) => fromDisplayWeight(v, unit)}
        format={(v) => prefs.num(v)}
        onChange={(weightsPlan) => onChange({ ...target, weightsPlan })}
      />

      <div className="target-field">
        <span>{t('target.dropsCount')}</span>
        <div className="stepper">
          <button type="button" className="button small" disabled={drops === 0} aria-label={`${label}: ${t('target.dropsLabel')} −1`}
            onClick={() => onChange({ ...target, drops: drops - 1 })}>
            −
          </button>
          <output className={drops ? undefined : 'muted'}>{drops || '—'}</output>
          <button type="button" className="button small" disabled={drops >= 5} aria-label={`${label}: ${t('target.dropsLabel')} +1`}
            onClick={() => onChange({ ...target, drops: drops + 1 })}>
            +
          </button>
        </div>
      </div>

      {drops > 0 && (
        <div className="segmented small" role="group" aria-label={t('target.dropsLabel')}>
          {(['last', 'each'] as const).map((where) => (
            <button
              key={where}
              type="button"
              className={(target.dropsOn ?? 'last') === where ? 'selected' : undefined}
              aria-pressed={(target.dropsOn ?? 'last') === where}
              onClick={() => onChange({ ...target, dropsOn: where === 'each' ? 'each' : undefined })}
            >
              {t(where === 'each' ? 'target.dropsOnEach' : 'target.dropsOnLast')}
            </button>
          ))}
        </div>
      )}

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

/**
 * A planned number (reps or load): one field for every set, or, with two or more sets, one per set.
 * Empty fields mean "as last time".
 */
function PlanFields({
  label,
  title,
  sets,
  plan,
  integer,
  toDisplay,
  fromDisplay,
  format,
  onChange,
}: {
  label: string
  title: string
  sets: number
  plan: number[] | undefined
  integer?: boolean
  toDisplay(stored: number): number
  fromDisplay(shown: number): number
  format(shown: number): string
  onChange(plan: number[] | undefined): void
}) {
  const { t } = usePrefs()
  const perSet = sets > 1 && (plan?.length ?? 0) > 1
  const values = perSet ? Array.from({ length: sets }, (_, i) => planFor(plan, i)) : [planFor(plan, 0)]
  const set = (i: number, shown: number) => {
    const next = [...values]
    next[i] = shown === 0 ? 0 : fromDisplay(shown)
    onChange(next.some((n) => n > 0) ? next : undefined)
  }
  const mode = (each: boolean) => {
    if (each === perSet) return
    const first = values[0]
    onChange(each ? Array.from({ length: sets }, () => first) : first > 0 ? [first] : undefined)
  }
  return (
    <div className="plan-fields">
      <div className="plan-fields-header">
        <span>{title}</span>
        {sets > 1 && (
          <div className="segmented small" role="group" aria-label={title}>
            <button type="button" className={perSet ? undefined : 'selected'} aria-pressed={!perSet} onClick={() => mode(false)}>
              {t('target.planSame')}
            </button>
            <button type="button" className={perSet ? 'selected' : undefined} aria-pressed={perSet} onClick={() => mode(true)}>
              {t('target.planPerSet')}
            </button>
          </div>
        )}
      </div>
      <div className={perSet ? 'plan-grid' : 'plan-grid single'}>
        {values.map((v, i) => (
          <label key={i} className="plan-cell">
            {perSet && <span className="muted small">{i + 1}</span>}
            <NumberField
              integer={integer}
              placeholder="—"
              ariaLabel={perSet ? `${label} ${i + 1}` : label}
              value={v === 0 ? 0 : toDisplay(v)}
              format={format}
              onCommit={(shown) => set(i, shown)}
            />
          </label>
        ))}
      </div>
    </div>
  )
}

/** The exercise's record and last time, to plan against. */
function RecordReference({ exerciseId }: { exerciseId: string }) {
  const prefs = usePrefs()
  const { t } = prefs
  const sessions = useLiveQuery(() => repo.exerciseSessions(exerciseId), [exerciseId])
  const { records, last } = useMemo(() => {
    const all = sessions ?? []
    return { records: personalRecords(summarizeSessions(all)), last: lastBestSet(all.at(-1)) }
  }, [sessions])
  if (!records.bestE1rm) return null
  const lift = (l: { weightKg: number; reps: number }) => `${prefs.weight(l.weightKg)} × ${l.reps}`
  return (
    <p className="muted small record-reference">
      {t('workout.record', { set: lift(records.bestE1rm.set) })}
      {records.heaviest && records.heaviest.weightKg > records.bestE1rm.set.weightKg && <> · {t('workout.heaviest', { set: lift(records.heaviest) })}</>}
      {last && (
        <>
          <br />
          {t('workout.lastBest', { set: lift(last) })}
        </>
      )}
    </p>
  )
}
