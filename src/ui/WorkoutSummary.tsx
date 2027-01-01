import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { playCelebration, playSnack } from '../bell'
import { repo } from '../data/instance'
import { summarizeSets, toDisplayWeight } from '../domain/calc'
import type { Change, ExerciseOutcome } from '../domain/summary'
import type { SetEntry } from '../domain/types'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { Burst } from './Burst'
import { Cat } from './Cat'
import { DumbbellIcon, PencilIcon, TrashIcon } from './icons'
import { SNACK } from './snack'
import { Sheet } from './common'
import { NotesSheet } from './HeroNotes'
import { PlanUpdate } from './PlanUpdate'
import { SaveWorkoutAsRoutine } from './SaveWorkoutAsRoutine'

type Lift = Pick<SetEntry, 'weightKg' | 'reps'>

/** When the record's treat falls to the cat, after the summary appears: once the log sheet is written. */
const SNACK_AT = 2.8

const CONFETTI = ['#f5b301', '#e8590c', '#ff6b9a', '#4c8dff', '#3cc38a', '#ffd43b']

const CHANGE_ICON: Record<Change, string> = { record: '★', up: '↑', same: '=', down: '↓', first: '•' }

/**
 * What a finished workout achieved: totals, muscle groups, and each exercise's sets and how it did
 * against last time (also opened from History, as the workout's details). Right after finishing (`celebrate`), the cat lifts, with two extra plates when there
 * is any record, and the records written on the log sheet beside it.
 */
/**
 * `onEdit`, `onDelete`: from History, the workout's own actions at the foot (as a routine's details
 * have theirs), so its card is one tap target.
 */
export function WorkoutSummary({
  workoutId,
  celebrate,
  planUpdate = celebrate,
  onClose,
  onEdit,
  onDelete,
}: {
  workoutId: string
  celebrate?: boolean
  /** Offer to update the routines' plans from it (default: when just finished, `celebrate`). */
  planUpdate?: boolean
  onClose(): void
  onEdit?(): void
  onDelete?(): void
}) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const { openExercise } = useNav()
  const data = useLiveQuery(async () => {
    const [summary, exercises, draft] = await Promise.all([repo.workoutSummary(workoutId), repo.listExercises(), repo.routineDraftFromWorkout(workoutId)])
    // any past workout can be kept as a routine; just finished, only one built on the spot (not a saved routine's)
    return { summary, names: new Map(exercises.map((e) => [e.id, prefs.exName(e)])), offerRoutine: (!celebrate || !draft.fromRoutines) && draft.exerciseIds.length > 0 }
  }, [workoutId, celebrate])
  const recordCount = data?.summary?.exercises.filter((e) => e.change === 'record').length ?? 0
  const art = useRef<HTMLDivElement>(null)
  const [bursts, setBursts] = useState<{ at: number; x: number; y: number; count?: number }[]>()
  // A record explodes: once the sheet is up, a boom and confetti out of the cat, then a smaller
  // burst at each record as the log sheet writes it.
  useEffect(() => {
    if (!celebrate || recordCount === 0) return
    const timer = setTimeout(() => {
      const box = art.current?.getBoundingClientRect()
      const notes = art.current?.querySelector('.hero-notes')?.getBoundingClientRect()
      if (!box) return
      const cat = { x: box.left + Math.min(box.width / 2, 75), y: box.top + box.height / 2 }
      setBursts([
        { at: 0, ...cat, count: 90 },
        ...Array.from({ length: recordCount }, (_, r) => ({
          at: 0.9 + r * 0.45,
          x: notes ? notes.right - 30 : cat.x,
          y: notes ? notes.top + 40 + r * 52 : cat.y,
          count: 35,
        })),
      ])
      playCelebration()
    }, 350)
    // the treat's crunches as it is eaten, and the gulp
    const snack = setTimeout(() => playSnack(SNACK.gulp - SNACK.eaten), (SNACK_AT + SNACK.eaten) * 1000)
    return () => {
      clearTimeout(timer)
      clearTimeout(snack)
    }
  }, [celebrate, recordCount])

  if (!data) return null
  const { summary, names, offerRoutine } = data
  if (!summary) return null

  const load = (kg: number) => prefs.num(toDisplayWeight(kg, unit))
  const lift = (l: Lift) => `${load(l.weightKg)}×${l.reps}`
  /** The sets for a record: the one it beat, and the new one. */
  const recordLoads = (e: ExerciseOutcome) => {
    const sets = e.e1rmRecord ?? e.repsRecord
    return sets ? [lift(sets.before), lift(sets.now)] : [load(e.topWeightKg)]
  }
  const change = (e: ExerciseOutcome) => {
    const sets = e.e1rmRecord ?? e.repsRecord
    if (sets) {
      const { before, now } = sets
      return before.weightKg === now.weightKg
        ? `${load(now.weightKg)}\u00a0${unit} · ${t('summary.moreReps', { from: before.reps, to: now.reps }).replaceAll(' ', '\u00a0')}`
        : `${lift(before)} → ${lift(now)}\u00a0${unit}`
    }
    // compared by the estimated 10RM: the best set each time (fewer kilos may be more reps)
    if (e.bestSets) {
      const { before, now } = e.bestSets
      return e.change === 'same' || (before.weightKg === now.weightKg && before.reps === now.reps)
        ? `${lift(now)}\u00a0${unit}`
        : `${lift(before)} → ${lift(now)}\u00a0${unit}`
    }
    if (e.change === 'first' || e.change === 'same' || e.lastTopWeightKg === undefined) return `${load(e.topWeightKg)}\u00a0${unit}`
    return `${load(e.lastTopWeightKg)} → ${load(e.topWeightKg)}\u00a0${unit}`
  }
  const records = summary.exercises.filter((e) => e.change === 'record')
  const title = celebrate ? t('summary.title') : `${prefs.date(summary.startedAt)} · ${prefs.time(summary.startedAt)}`

  return (
    <Sheet title={title} onClose={onClose}>
      {bursts && <Burst bursts={bursts} colors={CONFETTI} />}
      <div className="summary">
        {celebrate && (
          <div ref={art} className={recordCount > 0 ? 'hero-art summary-art exploding' : 'hero-art summary-art'}>
            <Cat cat={prefs.cat} pose="lift" className="hero-cat" plates={records.length > 0 ? 2 : 0} snackAt={records.length > 0 ? SNACK_AT : undefined} />
            {records.length > 0 && (
              <NotesSheet
                title={t('summary.recordNote')}
                unit={unit}
                start={0.9}
                rows={records.map((r) => ({
                  key: r.exerciseId,
                  label: names.get(r.exerciseId) ?? '',
                  loads: recordLoads(r),
                }))}
              />
            )}
          </div>
        )}
        {celebrate && (
          <p className="summary-cheer">{records.length > 0 ? t('summary.cheerRecords') : t('summary.cheer')}</p>
        )}
        {planUpdate && <PlanUpdate workoutId={workoutId} />}

        <dl className="summary-stats">
          <div>
            <dt>{t('summary.duration')}</dt>
            <dd>{t('history.duration', { minutes: summary.minutes })}</dd>
          </div>
          <div>
            <dt>{t('summary.exercises')}</dt>
            <dd>{summary.exercises.length}</dd>
          </div>
          <div>
            <dt>{t('summary.sets')}</dt>
            <dd>{summary.sets}</dd>
          </div>
          <div>
            <dt>{t('summary.volume')}</dt>
            {/* the unit, smaller, may go under the number when the tile is narrow, but never splits */}
            <dd>
              {prefs.weightValue(summary.volumeKg)} <span className="summary-unit">{unit}</span>
            </dd>
          </div>
        </dl>

        {summary.muscleGroups.length > 0 && (
          <>
            <h3 className="summary-heading">{t('summary.muscles')}</h3>
            <ul className="summary-muscles">
              {summary.muscleGroups.map((m) => (
                <li key={m.group}>
                  {t(`muscle.${m.group}`)} <span className="summary-count">{m.sets}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <h3 className="summary-heading">{t('summary.exercisesHeading')}</h3>
        <p className="muted small chart-hint summary-chart-hint">
          <DumbbellIcon />
          {t('summary.chartHint')}
        </p>
        <ul className="summary-exercises">
          {summary.exercises.map((e) => (
            <li key={e.exerciseId} className={`change-${e.change}`}>
              <span className="summary-icon" aria-hidden="true">
                {CHANGE_ICON[e.change]}
              </span>
              <span className="summary-name">
                <button
                  className="link-button"
                  onClick={() => {
                    onClose()
                    openExercise(e.exerciseId)
                  }}
                >
                  {names.get(e.exerciseId)}
                </button>
              </span>
              <span className="summary-load">
                {change(e)}
                <span className="summary-change">{t(e.repsRecord ? 'summary.change.repsRecord' : e.e1rmRecord ? 'summary.change.e1rmRecord' : `summary.change.${e.change}`)}</span>
              </span>
              <button
                className="icon-button chart-button summary-chart"
                onClick={() => {
                  onClose()
                  openExercise(e.exerciseId)
                }}
                aria-label={t('summary.openChart', { name: names.get(e.exerciseId) ?? '' })}
              >
                <DumbbellIcon />
              </button>
              <span className="summary-sets">{summarizeSets(e.lifts, (kg) => prefs.weight(kg))}</span>
            </li>
          ))}
        </ul>
        {/* compared by the 10RM, or a 10RM record: what that number is (the exercise page explains more) */}
        {summary.exercises.some((e) => e.bestSets) ? (
          <p className="muted small">{t('summary.compareNote')}</p>
        ) : (
          summary.exercises.some((e) => e.e1rmRecord) && <p className="muted small">{t('summary.tenRmNote')}</p>
        )}

        {offerRoutine && (
          <div className="summary-save-routine">
            <SaveWorkoutAsRoutine workoutId={workoutId} />
          </div>
        )}

        {onEdit && onDelete && (
          <div className="button-row">
            <button className="button" onClick={onEdit}>
              <PencilIcon /> {t('history.edit')}
            </button>
            <button className="button danger-text" onClick={onDelete}>
              <TrashIcon /> {t('history.delete')}
            </button>
          </div>
        )}

      </div>
    </Sheet>
  )
}
