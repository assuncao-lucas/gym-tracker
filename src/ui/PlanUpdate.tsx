import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import type { PlanChange } from '../domain/planUpdate'
import { usePrefs } from '../prefsContext'

/** One exercise of one routine: its load and reps changes are ticked together. */
const key = (c: PlanChange) => `${c.routineId}/${c.exerciseId}`

/**
 * After a workout from a routine with planned loads or reps: what was done beyond the plan, each
 * change ticked, and whether to write them into the routine (next time starts from them) or keep it.
 */
export function PlanUpdate({ workoutId }: { workoutId: string }) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const data = useLiveQuery(async () => {
    const changes = await repo.planChanges(workoutId)
    if (changes.length === 0) return { changes, routines: new Map<string, string>(), names: new Map<string, string>() }
    const [routines, exercises] = await Promise.all([repo.listRoutines(), repo.listExercises()])
    return {
      changes,
      routines: new Map(routines.map((r) => [r.id, r.name])),
      names: new Map(exercises.map((e) => [e.id, prefs.exName(e)])),
    }
  }, [workoutId])
  // the changes left out (all ticked to start with)
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set())
  const [answer, setAnswer] = useState<'updated' | 'kept'>()
  // the changes as first found: once applied, the routine no longer differs from the workout
  const [shown, setShown] = useState<PlanChange[]>()
  const changes = shown ?? data?.changes ?? []
  if (!data || changes.length === 0) return null

  if (answer)
    return (
      <p className="card plan-update-done" role="status">
        {answer === 'updated' ? t('planUpdate.updated') : t('planUpdate.kept')}
      </p>
    )

  const routineIds = new Set(changes.map((c) => c.routineId))
  const values = (c: PlanChange, plan: number[]) =>
    c.field === 'weightsPlan'
      ? `${plan.map((kg) => (kg > 0 ? prefs.weightValue(kg) : '–')).join('-')} ${unit}`
      : `${plan.map((n) => (n > 0 ? String(n) : '–')).join('-')} ${t('planUpdate.reps')}`
  const chosen = changes.filter((c) => !skipped.has(key(c)))
  const items = [...new Set(changes.map(key))].map((k) => changes.filter((c) => key(c) === k))

  return (
    <section className="card plan-update">
      <h3>{routineIds.size === 1 ? t('planUpdate.title', { name: data.routines.get([...routineIds][0]) ?? '' }) : t('planUpdate.titleMany')}</h3>
      <p className="muted small">{t('planUpdate.hint')}</p>
      <ul>
        {items.map(([c, ...more]) => (
          <li key={key(c)}>
            <label>
              <input
                type="checkbox"
                checked={!skipped.has(key(c))}
                onChange={(e) =>
                  setSkipped((before) => {
                    const next = new Set(before)
                    if (e.target.checked) next.delete(key(c))
                    else next.add(key(c))
                    return next
                  })
                }
              />
              <span>
                <strong>{data.names.get(c.exerciseId)}</strong>
                {routineIds.size > 1 && <span className="muted small"> · {data.routines.get(c.routineId)}</span>}
                {[c, ...more].map((change) => (
                  <span key={change.field} className="plan-update-values">
                    {values(change, change.before)} → <strong>{values(change, change.after)}</strong>
                  </span>
                ))}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="button-row">
        <button
          className="button"
          onClick={() => {
            setShown(changes)
            setAnswer('kept')
          }}
        >
          {t('planUpdate.keep')}
        </button>
        <button
          className="button primary"
          disabled={chosen.length === 0}
          onClick={() => {
            setShown(changes)
            setAnswer('updated')
            void repo.applyPlanChanges(chosen)
          }}
        >
          {t('planUpdate.update')}
        </button>
      </div>
    </section>
  )
}
