import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { repo } from '../data/instance'
import { workoutsNeedingBackup } from '../domain/backup'
import { fromDisplayWeight, summarizeSets, toDisplayWeight, WEIGHT_STEP } from '../domain/calc'
import { markPersonalRecords, personalRecords, recordTargets, summarizeSessions, type PrKind } from '../domain/progress'
import { isDone, type Exercise, type Routine, type SetEntry, type Workout, type WorkoutExercise } from '../domain/types'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { useRestTimer } from '../restTimerContext'
import { NumberField, Sheet } from '../ui/common'
import { ExercisePicker } from '../ui/ExercisePicker'
import { DumbbellIcon, PencilIcon, TrashIcon } from '../ui/icons'
import { Cat } from '../ui/Cat'
import { HeroNotes } from '../ui/HeroNotes'
import { correctedText, parseCorrection } from '../ui/correction'
import { useSync } from '../syncContext'
import { DeleteRoutineSheet, RoutineEditor } from '../ui/RoutineEditor'
import { RoutineImport } from '../ui/RoutineImport'
import { Prescription } from '../ui/Prescription'
import { prescriptionSummary } from '../ui/prescriptionSummary'

export function WorkoutScreen() {
  // undefined while loading, null when there is no workout in progress
  const workout = useLiveQuery(async () => (await repo.activeWorkout()) ?? null, [])
  if (workout === undefined) return null
  return workout === null ? <StartScreen /> : <ActiveWorkout workout={workout} />
}

/**
 * The start screen's line, signed with a handwritten ":)". When the language has a handwritten
 * correction ("Bora [treinar|subir carga] hoje?"), the old word is struck through and the new one
 * written over it first.
 */
function HeroLine({ text }: { text: string }) {
  const c = parseCorrection(text)
  const smile = (
    <span className="hand-smile" aria-hidden="true">
      :)
    </span>
  )
  if (!c)
    return (
      <p className="hero-line">
        {text}
        {smile}
      </p>
    )
  return (
    <p className="hero-line" aria-label={correctedText(text)}>
      <span aria-hidden="true">
        {c.before}
        <span className="pun">
          <span className="pun-old">{c.old}</span>
          <span className="pun-fix">{c.fix}</span>
        </span>
        {c.after}
      </span>
      {smile}
    </p>
  )
}

/** Whether the start screen's handwriting has played since the app was opened. */
let introPlayed = false

/**
 * Whether the start screen's handwriting plays (the correction, the log sheet): the first time the
 * screen shows after the app is opened; coming back to it later shows it already written. The cat
 * keeps lifting either way.
 */
function useIntro(): boolean {
  const [play] = useState(() => !introPlayed)
  useEffect(() => {
    introPlayed = true
    localStorage.removeItem('gym-tracker.introDay') // the once-a-day flag of v0.11.0
  }, [])
  return play
}

/** No workout running: start an empty one, or one from a routine. */
function StartScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  // null: closed; 'new': creating; a routine: editing it
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)
  const [importing, setImporting] = useState<File | null>(null)
  const [deleting, setDeleting] = useState<Routine | null>(null)
  const pdfInput = useRef<HTMLInputElement>(null)
  const intro = useIntro()

  return (
    <div className="start-screen">
      <BackupReminder />
      <div className={intro ? 'hero' : 'hero no-intro'}>
        <div className="hero-art">
          <Cat cat={prefs.cat} pose="lift" className="hero-cat" />
          <HeroNotes />
        </div>
        <HeroLine text={t('workout.heroLine')} />
      </div>
      <button className="button primary large" onClick={() => void repo.startWorkout()}>
        {t('workout.start')}
      </button>

      <section>
        <div className="section-header">
          <h3 className="group-title">{t('routines.title')}</h3>
          <div className="header-actions">
            <button className="button small" onClick={() => pdfInput.current?.click()}>
              {t('routines.importPdf')}
            </button>
            <button className="button small" onClick={() => setEditing('new')}>
              + {t('routines.new')}
            </button>
          </div>
          <input
            ref={pdfInput}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = '' // so the same file can be picked again
              if (file) setImporting(file)
            }}
          />
        </div>
        {routines.length === 0 && <p className="muted small">{t('routines.empty')}</p>}
        <ul className="routine-list">
          {routines.map((r) => (
            <li key={r.id} className="card routine-card">
              <div className="card-header">
                <h2>
                  <button className="link-button" onClick={() => setEditing(r)}>
                    {r.name}
                  </button>
                </h2>
                <button className="button primary small" onClick={() => void repo.startRoutine(r.id)}>
                  {t('routines.start')}
                </button>
              </div>
              {r.targets ? (
                <ul className="routine-plan muted small">
                  {r.exerciseIds
                    .map((id) => exerciseById.get(id))
                    .filter((e): e is Exercise => !!e)
                    .map((e) => {
                      const target = r.targets![e.id]
                      const summary = target && prescriptionSummary(t, target)
                      return (
                        <li key={e.id}>
                          {prefs.exName(e)}
                          {summary && <span className="routine-plan-target"> · {summary}</span>}
                        </li>
                      )
                    })}
                </ul>
              ) : (
                <p className="muted small">
                  {r.exerciseIds
                    .map((id) => exerciseById.get(id))
                    .filter((e): e is Exercise => !!e)
                    .map((e) => prefs.exName(e))
                    .join(' · ')}
                </p>
              )}
              <div className="routine-card-footer">
                <button className="icon-button" onClick={() => setEditing(r)} aria-label={t('routines.edit')}>
                  <PencilIcon />
                </button>
                <button className="icon-button danger-text" onClick={() => setDeleting(r)} aria-label={t('routines.delete')}>
                  <TrashIcon />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {editing && (
        <RoutineEditor routine={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
      {deleting && <DeleteRoutineSheet routine={deleting} onClose={() => setDeleting(null)} onDeleted={() => setDeleting(null)} />}
      {importing && <RoutineImport file={importing} onClose={() => setImporting(null)} />}
    </div>
  )
}

/** A nudge to save a backup when finished workouts exist only on this phone. */
function BackupReminder() {
  const { t, lastBackupAt } = usePrefs()
  const { openTab } = useNav()
  // A workout already synced to the account is as safe as one in a backup file.
  const { lastSyncAt } = useSync().status
  const safeUntil = Math.max(lastBackupAt ?? 0, lastSyncAt ?? 0) || undefined
  const count = useLiveQuery(async () => {
    const finished = (await repo.finishedWorkouts()).map((w) => w.finishedAt!)
    return workoutsNeedingBackup(finished, safeUntil, Date.now())
  }, [safeUntil])
  if (!count) return null
  return (
    <div className="notice" role="status">
      <p>{t('backup.reminder', { count })}</p>
      <button className="button small" onClick={() => openTab('settings')}>
        {t('backup.reminderAction')}
      </button>
    </div>
  )
}

function ActiveWorkout({ workout }: { workout: Workout }) {
  const { t, time } = usePrefs()
  const timer = useRestTimer()
  const [picking, setPicking] = useState(false)
  const [savingRoutine, setSavingRoutine] = useState(false)
  const workoutExercises = useLiveQuery(() => repo.workoutExercises(workout.id), [workout.id], [])
  const sets = useLiveQuery(() => repo.workoutSets(workout.id), [workout.id], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))

  const finish = async () => {
    const done = sets.filter(isDone).length
    const planned = sets.filter((s) => s.pending && s.reps > 0).length
    if (done === 0) {
      if (!confirm(t('workout.confirmFinishEmpty'))) return
    } else if (planned > 0 && !confirm(t('workout.confirmFinishPending', { count: planned }))) {
      return
    }
    await repo.finishWorkout(workout.id)
    timer.stop()
  }
  const discard = async () => {
    if (confirm(t('workout.confirmDiscard'))) {
      await repo.deleteWorkout(workout.id)
      timer.stop()
    }
  }

  return (
    <div className="workout">
      <div className="workout-header">
        <span className="muted">{t('workout.startedAt', { time: time(workout.startedAt) })}</span>
        <div className="header-actions">
          <button className="button small" onClick={() => timer.start()} aria-label={t('rest.startManual')}>
            ⏱ {t('rest.label')}
          </button>
          <button className="button primary" onClick={() => void finish()}>
            {t('workout.finish')}
          </button>
        </div>
      </div>

      {workoutExercises.length === 0 && <p className="muted center">{t('workout.empty')}</p>}
      {workoutExercises.length === 0 && routines.length > 0 && (
        <label className="load-routine">
          {t('workout.loadRoutine')}
          <select value="" onChange={(e) => e.target.value && void repo.loadRoutine(workout.id, e.target.value)}>
            <option value="" disabled>
              {t('workout.chooseRoutine')}
            </option>
            {routines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {workoutExercises.map((we) => {
        const exercise = exerciseById.get(we.exerciseId)
        return exercise ? (
          <ExerciseCard
            key={we.id}
            workoutExercise={we}
            exercise={exercise}
            sets={sets.filter((s) => s.workoutExerciseId === we.id)}
          />
        ) : null
      })}

      <button className="button large" onClick={() => setPicking(true)}>
        + {t('workout.addExercise')}
      </button>
      {workoutExercises.length > 0 && (
        <button className="button" onClick={() => setSavingRoutine(true)}>
          {t('routines.saveFromWorkout')}
        </button>
      )}
      {workoutExercises.length > 0 && (
        <button className="button primary large" onClick={() => void finish()}>
          {t('workout.finish')}
        </button>
      )}
      <button className="button danger-text" onClick={() => void discard()}>
        {t('workout.discard')}
      </button>

      {picking && (
        <ExercisePicker
          inWorkout={new Set(workoutExercises.map((we) => we.exerciseId))}
          onClose={() => setPicking(false)}
          onPick={async (exerciseId) => {
            const we = await repo.addExerciseToWorkout(workout.id, exerciseId)
            setPicking(false)
            // Start the new exercise with one set ready to fill in.
            if (!sets.some((s) => s.workoutExerciseId === we.id)) await repo.addSet(we.id)
          }}
        />
      )}
      {savingRoutine && (
        <SaveRoutineSheet exerciseIds={workoutExercises.map((we) => we.exerciseId)} onClose={() => setSavingRoutine(false)} />
      )}
    </div>
  )
}

function SaveRoutineSheet({ exerciseIds, onClose }: { exerciseIds: string[]; onClose(): void }) {
  const { t } = usePrefs()
  const [name, setName] = useState('')
  return (
    <Sheet title={t('routines.saveFromWorkout')} onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!name.trim()) return
          await repo.saveRoutine({ name, exerciseIds })
          onClose()
        }}
      >
        <label>
          {t('routines.name')}
          <input
            type="text"
            value={name}
            autoFocus
            placeholder={t('routines.namePlaceholder')}
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button className="button primary" type="submit" disabled={!name.trim()}>
          {t('common.save')}
        </button>
      </form>
    </Sheet>
  )
}

function ExerciseCard({
  workoutExercise,
  exercise,
  sets,
}: {
  workoutExercise: WorkoutExercise
  exercise: Exercise
  sets: SetEntry[]
}) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const previous = useLiveQuery(
    () => repo.previousSets(exercise.id, workoutExercise.workoutId),
    [exercise.id, workoutExercise.workoutId],
  )
  // Records from finished workouts; the done sets of this workout that beat them get a PR badge.
  const sessions = useLiveQuery(() => repo.exerciseSessions(exercise.id), [exercise.id])
  const records = useMemo(() => personalRecords(summarizeSessions(sessions ?? [])), [sessions])
  const prMarks = useMemo(
    () => markPersonalRecords(sets.map((s) => (isDone(s) ? s : { ...s, reps: 0 })), records),
    [sets, records],
  )
  const { openExercise } = useNav()
  const name = prefs.exName(exercise)

  // What would beat the best estimated 1RM: at last time's top weight, and one plate step up.
  const hint = useMemo(() => {
    if (!records.bestE1rm || !previous?.length) return []
    const top = Math.max(...previous.map((s) => s.weightKg))
    return recordTargets(records.bestE1rm.valueKg, [top, top + fromDisplayWeight(WEIGHT_STEP[unit], unit)], 12)
  }, [records, previous, unit])

  const remove = async () => {
    if (sets.length === 0 || confirm(t('workout.confirmRemoveExercise', { name }))) {
      await repo.removeWorkoutExercise(workoutExercise.id)
    }
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>
          <button className="link-button" onClick={() => openExercise(exercise.id)}>
            {name}
          </button>
        </h2>
        <button className="button small danger-text" onClick={() => void remove()}>
          {t('workout.removeExercise')}
        </button>
      </div>
      {workoutExercise.target && <Prescription t={t} target={workoutExercise.target} />}
      {previous && (
        <p className="muted small">
          {previous.length
            ? t('workout.lastTime', { sets: summarizeSets(previous, (kg) => prefs.weight(kg)) })
            : t('workout.firstTime')}
        </p>
      )}
      {hint.length > 0 && (
        <p className="hint small">
          <DumbbellIcon />
          {t('workout.recordHint', {
            targets: hint.map((h) => `${prefs.weight(h.weightKg)} × ${h.reps}`).join(` ${t('common.or')} `),
          })}
        </p>
      )}
      {sets.length > 0 && (
        <table className="sets">
          <thead>
            <tr>
              <th>{t('workout.set')}</th>
              <th>{prefs.unit}</th>
              <th>{t('workout.reps')}</th>
              <th>
                <span className="visually-hidden">{t('workout.done')}</span>
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sets.map((s, i) => (
              <SetRow key={s.id} set={s} index={i + 1} pr={prMarks[i]} restSeconds={workoutExercise.target?.restSeconds} />
            ))}
          </tbody>
        </table>
      )}
      <button className="button" onClick={() => void repo.addSet(workoutExercise.id)}>
        + {t('workout.addSet')}
      </button>
    </section>
  )
}

function SetRow({ set, index, pr, restSeconds }: { set: SetEntry; index: number; pr: PrKind[]; restSeconds?: number }) {
  const prefs = usePrefs()
  const { t, unit, restAuto } = prefs
  const timer = useRestTimer()
  const done = !set.pending

  const toggle = () => {
    // Ticking off a set with no reps makes no sense; leave it planned.
    if (!done && set.reps <= 0) return
    void repo.setDone(set.id, !done)
    if (!done && restAuto) timer.start(restSeconds) // the routine's rest, else the default
  }

  return (
    <tr className={done ? 'set-done' : undefined}>
      <td className="set-index">
        {index}
        {pr.length > 0 && (
          <span className="tag pr" title={pr.map((k) => t(k === 'weight' ? 'pr.weight' : 'pr.e1rm')).join(' · ')}>
            {t('pr.badge')}
          </span>
        )}
      </td>
      <td>
        <NumberField
          ariaLabel={`${t('workout.set')} ${index}: ${unit}`}
          value={toDisplayWeight(set.weightKg, unit)}
          format={(v) => prefs.num(v)}
          onCommit={(v) => void repo.updateSet(set.id, { weightKg: fromDisplayWeight(v, unit) })}
          live
        />
      </td>
      <td>
        <NumberField
          integer
          ariaLabel={`${t('workout.set')} ${index}: ${t('workout.reps')}`}
          value={set.reps}
          format={(v) => String(v)}
          onCommit={(v) => void repo.updateSet(set.id, { reps: v })}
          live
        />
      </td>
      <td>
        <button
          className={done ? 'check-button checked' : 'check-button'}
          aria-pressed={done}
          aria-label={`${t('workout.set')} ${index}: ${t('workout.done')}`}
          disabled={!done && set.reps <= 0}
          onClick={toggle}
        >
          ✓
        </button>
      </td>
      <td>
        <button className="icon-button small-icon" aria-label={t('workout.deleteSet')} onClick={() => void repo.deleteSet(set.id)}>
          ✕
        </button>
      </td>
    </tr>
  )
}
