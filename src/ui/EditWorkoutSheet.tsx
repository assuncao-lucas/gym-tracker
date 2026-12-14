import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import { fromDisplayWeight, toDisplayWeight } from '../domain/calc'
import { usePrefs } from '../prefsContext'
import { NumberField, Sheet } from './common'
import { askConfirm } from '../dialog'

/** A set row as edited: an existing set (by id) or one added in this sheet (by key). */
interface Row {
  id?: string
  key: string
  workoutExerciseId: string
  weightKg: number
  reps: number
  drop?: boolean
}

let addedCount = 0

/**
 * Corrects a finished workout from the history: each exercise's sets, their weight and reps, and
 * sets deleted or added. Nothing changes until Save; Cancel (or closing) drops the changes.
 */
export function EditWorkoutSheet({ workoutId, onClose }: { workoutId: string; onClose(): void }) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const data = useLiveQuery(async () => {
    const [workoutExercises, sets, exercises] = await Promise.all([
      repo.workoutExercises(workoutId),
      repo.workoutSets(workoutId),
      repo.listExercises(),
    ])
    return { workoutExercises, sets, exerciseById: new Map(exercises.map((e) => [e.id, e])) }
  }, [workoutId])
  // the draft: changes to existing sets, sets deleted, sets added
  const [changed, setChanged] = useState<Record<string, { weightKg?: number; reps?: number }>>({})
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const [added, setAdded] = useState<Row[]>([])
  const dirty = Object.keys(changed).length > 0 || removed.size > 0 || added.length > 0

  if (!data) return null

  const rowsOf = (workoutExerciseId: string): Row[] => [
    ...data.sets
      .filter((s) => s.workoutExerciseId === workoutExerciseId && !removed.has(s.id))
      .map((s) => ({ id: s.id, key: s.id, workoutExerciseId, weightKg: s.weightKg, reps: s.reps, drop: s.drop, ...changed[s.id] })),
    ...added.filter((a) => a.workoutExerciseId === workoutExerciseId),
  ]
  const edit = (row: Row, patch: { weightKg?: number; reps?: number }) => {
    if (row.id) setChanged((c) => ({ ...c, [row.id!]: { ...c[row.id!], ...patch } }))
    else setAdded((a) => a.map((x) => (x.key === row.key ? { ...x, ...patch } : x)))
  }
  const remove = (row: Row) => {
    if (row.id) setRemoved((r) => new Set(r).add(row.id!))
    else setAdded((a) => a.filter((x) => x.key !== row.key))
  }

  const close = async () => {
    if (!dirty || (await askConfirm(t('history.discardEdits'), { confirmLabel: t('common.discard') }))) onClose()
  }
  const save = async () => {
    const byId = new Map(data.sets.map((s) => [s.id, s]))
    await repo.correctSets({
      update: Object.entries(changed)
        .filter(([id]) => !removed.has(id) && byId.has(id))
        .map(([id, patch]) => ({ id, weightKg: byId.get(id)!.weightKg, reps: byId.get(id)!.reps, ...patch })),
      remove: [...removed],
      add: added.map(({ workoutExerciseId, weightKg, reps }) => ({ workoutExerciseId, weightKg, reps })),
    })
    onClose()
  }

  return (
    <Sheet title={t('history.edit')} onClose={close}>
      <div className="edit-workout">
        {data.workoutExercises.map((we) => {
          const exercise = data.exerciseById.get(we.exerciseId)
          if (!exercise) return null
          const rows = rowsOf(we.id)
          let setNumber = 0
          return (
            <section key={we.id} className="card">
              <h3>{prefs.exName(exercise)}</h3>
              <table className="sets">
                <thead>
                  <tr>
                    <th>{t('workout.set')}</th>
                    <th>{unit}</th>
                    <th>{t('workout.reps')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const n = row.drop ? setNumber : ++setNumber
                    const label = `${t('workout.set')} ${n}${row.drop ? ` · ${t('workout.drop')}` : ''}`
                    return (
                    <tr key={row.key} className={row.drop ? 'set-drop' : undefined}>
                      <td className="set-index">
                        {row.drop ? (
                          <span className="drop-mark" title={t('workout.drop')}>
                            ↘<span className="drop-label">{t('workout.drop')}</span>
                          </span>
                        ) : (
                          n
                        )}
                      </td>
                      <td>
                        <NumberField
                          ariaLabel={`${label}: ${unit}`}
                          value={toDisplayWeight(row.weightKg, unit)}
                          format={(v) => prefs.num(v)}
                          onCommit={(v) => edit(row, { weightKg: fromDisplayWeight(v, unit) })}
                          live
                        />
                      </td>
                      <td>
                        <NumberField
                          integer
                          ariaLabel={`${label}: ${t('workout.reps')}`}
                          value={row.reps}
                          format={(v) => String(v)}
                          onCommit={(v) => edit(row, { reps: v })}
                          live
                        />
                      </td>
                      <td>
                        <button className="icon-button small-icon" aria-label={t('workout.deleteSet')} onClick={() => remove(row)}>
                          ✕
                        </button>
                      </td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
              <button
                className="button"
                onClick={() => {
                  // a new set starts as a copy of the last one
                  const last = rows[rows.length - 1]
                  setAdded((a) => [
                    ...a,
                    { key: `new${++addedCount}`, workoutExerciseId: we.id, weightKg: last?.weightKg ?? 0, reps: last?.reps ?? 0 },
                  ])
                }}
              >
                + {t('workout.addSet')}
              </button>
            </section>
          )
        })}
        <div className="edit-workout-actions">
          <button className="button" onClick={close}>
            {t('common.cancel')}
          </button>
          <button className="button primary" disabled={!dirty} onClick={() => void save()}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </Sheet>
  )
}
