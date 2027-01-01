import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useState } from 'react'
import { repo } from '../data/instance'
import { fromDisplayWeight, toDisplayWeight, WEIGHT_STEP } from '../domain/calc'
import { dayText, newPastDraft, pastBlocks, pastDraftProblem, pastLinks, pastStart, withPastLinks, type PastExercise, type PastWorkoutDraft } from '../domain/pastWorkout'
import { planSets, type PlannedSet } from '../domain/planSets'
import { dropWeight } from '../domain/superset'
import { moveBlock } from '../domain/workoutOrder'
import { askConfirm, showAlert } from '../dialog'
import { usePrefs } from '../prefsContext'
import { NumberField, Sheet } from './common'
import { ExercisePicker } from './ExercisePicker'
import { LinkIcon, SwapLabel, TrashLabel } from './icons'
import { useSheetDrag } from './sheetDrag'
import { SwapExerciseSheet } from './SwapExerciseSheet'
import { useToday } from './today'
import { DateInput, TimeInput } from './DateInput'

/** Where the draft waits while it is filled in, so a closed app or sheet loses nothing. */
const DRAFT_KEY = 'gym-tracker.pastWorkout'

function readDraft(): PastWorkoutDraft | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as PastWorkoutDraft | null
    // one with no exercise yet is no work to keep: a new one takes its place (on the day asked for)
    return saved && Array.isArray(saved.exercises) && saved.exercises.length > 0 ? saved : undefined
  } catch {
    return undefined
  }
}

function writeDraft(draft: PastWorkoutDraft | undefined) {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    else localStorage.removeItem(DRAFT_KEY)
  } catch {
    // no storage: the draft lives as long as the sheet
  }
}

let keys = 0
const newKey = () => `past${Date.now()}-${++keys}`

/**
 * A workout logged after the fact, from a routine or free: the day and time it started, how long it
 * took, and each exercise's sets as they were done. No rest and no ticks: every set with reps
 * counts. Exercises move (dragged, with their superset), join in supersets and swap, as in a
 * routine. Its records show only in the summary, once finished. The X closes it and keeps the draft
 * (it is back the next time); Discard drops it.
 */
export function PastWorkoutSheet({ date, onClose, onSaved }: { date?: string; onClose(): void; onSaved(workoutId: string): void }) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const stepKg = fromDisplayWeight(WEIGHT_STEP[unit], unit)
  const now = useToday()
  const [draft, setDraft] = useState<PastWorkoutDraft>(() => {
    const saved = readDraft()
    if (saved) return saved
    const fresh = newPastDraft(Date.now())
    return date && date !== fresh.date ? { ...fresh, date, time: '18:00' } : fresh
  })
  const [picking, setPicking] = useState(false)
  // the exercise (its key) being swapped for another
  const [swapping, setSwapping] = useState<string>()
  const [busy, setBusy] = useState(false)
  useEffect(() => writeDraft(draft), [draft])
  const data = useLiveQuery(async () => {
    const [routines, exercises] = await Promise.all([repo.listRoutines(), repo.listExercises()])
    return { routines, exerciseById: new Map(exercises.map((e) => [e.id, e])) }
  }, [])

  const patch = (p: Partial<PastWorkoutDraft>) => setDraft((d) => ({ ...d, ...p }))
  const setExercise = (key: string, f: (e: PastExercise) => PastExercise) =>
    setDraft((d) => ({ ...d, exercises: d.exercises.map((e) => (e.key === key ? f(e) : e)) }))
  const setSet = (key: string, i: number, p: Partial<PlannedSet>) =>
    setExercise(key, (e) => ({ ...e, sets: e.sets.map((s, j) => (j === i ? { ...s, ...p } : s)) }))
  // the day it was, for "last time" (now, while the day is not filled in)
  const asOf = () => {
    const start = pastStart(draft)
    return Number.isNaN(start) ? Date.now() : start
  }

  const fromRoutine = async (routineId: string) => {
    const exercises = await repo.pastWorkoutPlan(routineId, asOf(), stepKg)
    setDraft((d) => ({ ...d, exercises: [...d.exercises, ...exercises] }))
  }
  const addExercises = async (ids: string[]) => {
    const at = asOf()
    const added = await Promise.all(
      ids.map(async (exerciseId) => ({ key: newKey(), exerciseId, sets: planSets(undefined, await repo.lastSetsBefore(exerciseId, at), stepKg) })),
    )
    setDraft((d) => ({ ...d, exercises: [...d.exercises, ...added] }))
  }
  const removeExercise = async (e: PastExercise, name: string) => {
    if (e.sets.some((s) => s.reps > 0) && !(await askConfirm(t('past.confirmRemove', { name }), { confirmLabel: t('workout.removeExercise') }))) return
    setDraft((d) => ({ ...d, exercises: d.exercises.filter((x) => x.key !== e.key) }))
  }
  // blocks: an exercise on its own, or a superset's run, moved together
  const blocks = pastBlocks(draft.exercises)
  const { drag, blockRef, startDrag, moveByKey, holdToDrag, shiftOf } = useSheetDrag(blocks.length, (from, to) =>
    setDraft((d) => {
      const order = moveBlock(pastBlocks(d.exercises).map((b) => b.map((e) => ({ id: e.key }))), from, to)
      const byKey = new Map(d.exercises.map((e) => [e.key, e]))
      return { ...d, exercises: order.map((k) => byKey.get(k)!) }
    }),
  )
  // joins exercise `i` with the next one in a superset, or separates them
  const toggleLink = (i: number) =>
    setDraft((d) => {
      const links = pastLinks(d.exercises)
      links[i] = !links[i]
      return { ...d, exercises: withPastLinks(d.exercises, links) }
    })
  // another exercise in its place, with the sets as typed (and its routine's prescription, but not its loads)
  const swap = (key: string, exerciseId: string) => {
    setExercise(key, (e) => {
      if (!e.target) return { ...e, exerciseId }
      const { weightsPlan: _loads, ...target } = e.target
      return { ...e, exerciseId, target }
    })
    setSwapping(undefined)
  }
  const discard = async () => {
    if (draft.exercises.length > 0 && !(await askConfirm(t('past.confirmDiscard'), { confirmLabel: t('common.discard') }))) return
    writeDraft(undefined)
    onClose()
  }
  const finish = async () => {
    const problem = pastDraftProblem(draft, Date.now())
    if (problem) return showAlert(t(`past.${problem}`))
    setBusy(true)
    try {
      const id = await repo.savePastWorkout({ startedAt: pastStart(draft), minutes: draft.minutes, exercises: draft.exercises })
      if (!id) return
      writeDraft(undefined)
      onSaved(id)
    } finally {
      setBusy(false)
    }
  }

  // one exercise: its name (the block's handle on its first), its sets, and its tools; `k`, its block when first in it
  const member = (e: PastExercise, name: string, k: number | undefined) => {
    let setNumber = 0
    const last = e.sets.at(-1)
    return (
      <div className="routine-member past-member">
        <div className="routine-exercise-row">
          {k !== undefined && blocks.length > 1 ? (
            <button
              type="button"
              className="icon-button drag-handle"
              aria-label={t('workout.dragHandle', { name })}
              title={t('workout.dragHandle', { name })}
              onPointerDown={(ev) => startDrag(k, ev)}
              onKeyDown={(ev) => moveByKey(k, ev)}
            >
              <span aria-hidden="true">⠿</span>
            </button>
          ) : (
            blocks.length > 1 && <span className="drag-handle-space" />
          )}
          <h3>{name}</h3>
        </div>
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
            {e.sets.map((s, i) => {
              const n = s.drop ? setNumber : ++setNumber
              const label = `${name}, ${t('workout.set')} ${n}${s.drop ? ` · ${t('workout.drop')}` : ''}`
              return (
                <tr key={i} className={s.drop ? 'set-drop' : undefined}>
                  <td className="set-index">
                    {s.drop ? (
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
                      value={toDisplayWeight(s.weightKg, unit)}
                      format={(v) => prefs.num(v)}
                      onCommit={(v) => setSet(e.key, i, { weightKg: fromDisplayWeight(v, unit) })}
                      live
                    />
                  </td>
                  <td>
                    <NumberField
                      integer
                      ariaLabel={`${label}: ${t('workout.reps')}`}
                      value={s.reps}
                      format={(v) => String(v)}
                      onCommit={(v) => setSet(e.key, i, { reps: v })}
                      live
                    />
                  </td>
                  <td>
                    <button
                      className="icon-button small-icon"
                      aria-label={t('workout.deleteSet')}
                      onClick={() => setExercise(e.key, (x) => ({ ...x, sets: x.sets.filter((_, j) => j !== i) }))}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="button-row past-set-buttons">
          <button
            className="button"
            onClick={() => {
              // a new set starts as a copy of the last one that was not a drop
              const main = e.sets.filter((s) => !s.drop).at(-1)
              setExercise(e.key, (x) => ({ ...x, sets: [...x.sets, { weightKg: main?.weightKg ?? 0, reps: main?.reps ?? 0 }] }))
            }}
          >
            + {t('workout.addSet')}
          </button>
          {last && (
            <button
              className="button"
              onClick={() =>
                setExercise(e.key, (x) => ({ ...x, sets: [...x.sets, { weightKg: dropWeight(last.weightKg, stepKg), reps: last.reps, drop: true }] }))
              }
            >
              ↘ {t('past.addDrop')}
            </button>
          )}
        </div>
        <div className="card-foot">
          <div className="exercise-tools">
            <button type="button" className="link-button exercise-tool" onClick={() => setSwapping(e.key)} aria-label={`${t('swap.button')}: ${name}`}>
              <SwapLabel>{t('swap.button')}</SwapLabel>
            </button>
            <button
              type="button"
              className="link-button exercise-tool danger-text"
              onClick={() => void removeExercise(e, name)}
              aria-label={`${t('workout.removeExercise')}: ${name}`}
            >
              <TrashLabel>{t('workout.removeExercise')}</TrashLabel>
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!data) return null
  const today = dayText(now)
  return (
    <>
      <Sheet title={t('past.title')} onClose={onClose}>
        <div className="past-workout">
          <p className="muted small">{t('past.hint')}</p>
          <div className="past-when">
            <label>
              {t('past.date')}
              <DateInput label={t('past.date')} max={today} value={draft.date} onChange={(date) => patch({ date })} />
            </label>
            <label>
              {t('past.time')}
              <TimeInput aria-label={t('past.time')} value={draft.time} onChange={(e) => patch({ time: e.target.value })} />
            </label>
            <label>
              {t('past.minutes')}
              <NumberField
                integer
                ariaLabel={t('past.minutes')}
                value={draft.minutes}
                format={(v) => String(v)}
                onCommit={(v) => patch({ minutes: Math.max(1, v) })}
                live
              />
            </label>
          </div>
          {draft.exercises.length === 0 && (
            <div className="past-start">
              <p>{t('past.startFrom')}</p>
              {data.routines.map((r) => (
                <button key={r.id} className="button" onClick={() => void fromRoutine(r.id)}>
                  📋 {r.name}
                </button>
              ))}
              <button className="button" onClick={() => setPicking(true)}>
                🏋️ {t('firstSteps.free')}
              </button>
            </div>
          )}
          {blocks.length > 1 && <p className="muted small routine-drag-hint">{t('routines.dragHint')}</p>}
          {/* as in a routine: a card per exercise (one for a superset, with a stripe), joined or split between cards */}
          <div className="routine-blocks">
            {blocks.map((block, k) => {
              const last = block[block.length - 1]
              const lastIndex = draft.exercises.indexOf(last)
              return (
                <div
                  key={block[0].key}
                  ref={blockRef(k)}
                  className={['exercise-block', drag && (drag.from === k ? 'dragging' : 'making-room')].filter(Boolean).join(' ')}
                  style={drag ? { transform: `translateY(${shiftOf(k)}px)` } : undefined}
                  onTouchStart={(e) => holdToDrag(k, e)}
                >
                  <div className={block.length > 1 ? 'block-cards superset-block' : 'block-cards'}>
                    <section className={block.length > 1 ? 'card routine-card past-card superset' : 'card routine-card past-card'}>
                      {block.map((e, m) => {
                        const exercise = data.exerciseById.get(e.exerciseId)
                        if (!exercise) return null
                        const name = prefs.exName(exercise)
                        return (
                          <Fragment key={e.key}>
                            {/* between two exercises: the line where the superset can be separated */}
                            {m > 0 && (
                              <div className="superset-divider">
                                <button type="button" className="superset-link linked" aria-pressed onClick={() => toggleLink(draft.exercises.indexOf(block[m - 1]))}>
                                  {t('superset.unlink')}
                                </button>
                              </div>
                            )}
                            {member(e, name, m === 0 ? k : undefined)}
                          </Fragment>
                        )
                      })}
                    </section>
                  </div>
                  {lastIndex < draft.exercises.length - 1 && (
                    <button type="button" className="superset-link" aria-pressed={false} onClick={() => toggleLink(lastIndex)}>
                      <LinkIcon />
                      {t('superset.link')}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          <button className="link-button danger-text past-discard" onClick={() => void discard()}>
            {t('common.discard')}
          </button>
          <div className="sticky-actions past-actions">
            <button className="button" onClick={() => setPicking(true)}>
              + {t('routines.addExercises')}
            </button>
            <button className="button primary" disabled={busy} onClick={() => void finish()}>
              {t('workout.finish')}
            </button>
          </div>
        </div>
      </Sheet>
      {swapping && data.exerciseById.get(draft.exercises.find((e) => e.key === swapping)?.exerciseId ?? '') && (
        <SwapExerciseSheet
          exercise={data.exerciseById.get(draft.exercises.find((e) => e.key === swapping)!.exerciseId)!}
          inWorkout={new Set(draft.exercises.map((e) => e.exerciseId))}
          onPick={(to) => swap(swapping, to)}
          onClose={() => setSwapping(undefined)}
        />
      )}
      {picking && (
        <ExercisePicker
          inWorkout={new Set(draft.exercises.map((e) => e.exerciseId))}
          onPickMany={async (ids) => {
            setPicking(false)
            await addExercises(ids)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  )
}
