import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { dayKey, monthOf, type Month } from '../domain/calendar'
import { repo } from '../data/instance'
import { summarizeSets, volumeKg } from '../domain/calc'
import { recordWorkoutIds, summarizeSessions, type Session } from '../domain/progress'
import type { Exercise, SetEntry, Workout, WorkoutExercise } from '../domain/types'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { WorkoutSummary } from '../ui/WorkoutSummary'
import { EditWorkoutSheet } from '../ui/EditWorkoutSheet'
import { DumbbellIcon, PencilIcon, TrashIcon } from '../ui/icons'
import { Sheet } from '../ui/common'
import { MonthCalendar, type TrainedDay } from '../ui/MonthCalendar'
import { askConfirm } from '../dialog'
import { SaveWorkoutAsRoutine } from '../ui/SaveWorkoutAsRoutine'

/** For each exercise, the workouts in which it set a personal record. */
function recordsByExercise(workouts: readonly Workout[], sets: readonly SetEntry[]): Map<string, Set<string>> {
  const startedAt = new Map(workouts.map((w) => [w.id, w.startedAt]))
  const sessions = new Map<string, Map<string, Session>>() // exerciseId → workoutId → session
  for (const s of sets) {
    const date = startedAt.get(s.workoutId)
    if (date === undefined) continue
    const byWorkout = sessions.get(s.exerciseId) ?? new Map<string, Session>()
    sessions.set(s.exerciseId, byWorkout)
    const session = byWorkout.get(s.workoutId) ?? { workoutId: s.workoutId, date, sets: [] }
    byWorkout.set(s.workoutId, session)
    session.sets.push(s)
  }
  return new Map(
    [...sessions].map(([exerciseId, byWorkout]) => [exerciseId, recordWorkoutIds(summarizeSessions([...byWorkout.values()]))]),
  )
}

type HistoryData = {
  workouts: Workout[]
  sets: SetEntry[]
  workoutExercises: WorkoutExercise[]
  exerciseById: Map<string, Exercise>
}

export function HistoryScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const data = useLiveQuery(async () => {
    const workouts = await repo.finishedWorkouts()
    const contents = await repo.workoutContents(workouts.map((w) => w.id))
    const exercises = await repo.listExercises()
    return { workouts, ...contents, exerciseById: new Map(exercises.map((e) => [e.id, e])) }
  }, [])
  const [summaryOf, setSummaryOf] = useState<string>()
  const [editingId, setEditingId] = useState<string>()
  const [month, setMonth] = useState<Month>()
  const [day, setDay] = useState<number>()
  const [today] = useState(Date.now)
  const records = useMemo(
    () => (data ? recordsByExercise(data.workouts, data.sets) : new Map<string, Set<string>>()),
    [data],
  )
  const days = useMemo(() => {
    const byDay = new Map<string, TrainedDay>()
    const withRecord = new Set([...records.values()].flatMap((ids) => [...ids]))
    for (const w of data?.workouts ?? []) {
      const key = dayKey(w.startedAt)
      const d = byDay.get(key) ?? { workouts: 0, record: false, records: [] }
      const record = withRecord.has(w.id)
      // newest first, so each earlier workout goes in front
      byDay.set(key, { workouts: d.workouts + 1, record: d.record || record, records: [record, ...d.records] })
    }
    return byDay
  }, [data, records])

  if (!data) return null
  if (data.workouts.length === 0) return <p className="muted center">{t('history.empty')}</p>

  // finishedWorkouts() lists the newest first.
  const latest = data.workouts[0]
  const shown = month ?? monthOf(latest.startedAt)
  const latestDay = data.workouts.filter((w) => dayKey(w.startedAt) === dayKey(latest.startedAt))
  const dayWorkouts = day === undefined ? [] : data.workouts.filter((w) => dayKey(w.startedAt) === dayKey(day))
  const card = (w: Workout) => (
    <HistoryCard
      key={w.id}
      workout={w}
      data={data}
      records={records}
      onSummary={() => setSummaryOf(w.id)}
      onEdit={() => setEditingId(w.id)}
    />
  )

  return (
    <div>
      {summaryOf && <WorkoutSummary workoutId={summaryOf} onClose={() => setSummaryOf(undefined)} />}
      {editingId && <EditWorkoutSheet workoutId={editingId} onClose={() => setEditingId(undefined)} />}
      {day !== undefined && dayWorkouts.length > 0 && !summaryOf && !editingId && (
        <Sheet title={prefs.date(day)} onClose={() => setDay(undefined)}>
          <ChartHint />
          {dayWorkouts.map(card)}
        </Sheet>
      )}
      <MonthCalendar
        month={shown}
        first={monthOf(data.workouts[data.workouts.length - 1].startedAt)}
        last={monthOf(today)}
        today={today}
        days={days}
        onMonth={setMonth}
        onPick={setDay}
      />
      <h2 className="section-title">{t(latestDay.length > 1 ? 'history.latestDay' : 'history.latest')}</h2>
      <ChartHint />
      {latestDay.map(card)}
    </div>
  )
}

/** The legend for the dumbbell buttons beside each exercise. */
function ChartHint() {
  const { t } = usePrefs()
  return (
    <p className="muted small chart-hint history-hint">
      <DumbbellIcon />
      {t('summary.chartHint')}
    </p>
  )
}

function HistoryCard({
  workout: w,
  data,
  records,
  onSummary,
  onEdit,
}: {
  workout: Workout
  data: HistoryData
  records: ReadonlyMap<string, Set<string>>
  onSummary(): void
  onEdit(): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const { openExercise } = useNav()
  const sets = data.sets.filter((s) => s.workoutId === w.id && s.reps > 0)
  const minutes = Math.max(1, Math.round(((w.finishedAt ?? w.startedAt) - w.startedAt) / 60000))
  return (
    <section className="card">
      <div className="card-header">
        <h2>{prefs.date(w.startedAt)}</h2>
        <button className="button small" onClick={onSummary}>
          {t('history.summary')}
        </button>
      </div>
      <p className="muted small">
        {prefs.time(w.startedAt)} · {t('history.duration', { minutes })} · {t('history.sets', { count: sets.length })}{' '}
        · {t('history.volume', { volume: prefs.weight(volumeKg(sets), 0) })}
      </p>
      <ul className="history-exercises">
        {data.workoutExercises
          .filter((we) => we.workoutId === w.id)
          .map((we) => {
            const exercise = data.exerciseById.get(we.exerciseId)
            const mine = sets.filter((s) => s.workoutExerciseId === we.id)
            if (!exercise || mine.length === 0) return null
            return (
              <li key={we.id}>
                <div className="history-exercise-text">
                  <div className="history-exercise-name">
                    <button className="link-button" onClick={() => openExercise(exercise.id)}>
                      {prefs.exName(exercise)}
                    </button>
                    {records.get(exercise.id)?.has(w.id) && (
                      <span className="tag pr" title={t('pr.session')}>
                        {t('pr.badge')}
                      </span>
                    )}
                  </div>
                  <span>{summarizeSets(mine, (kg) => prefs.weight(kg))}</span>
                </div>
                <button
                  className="icon-button chart-button"
                  onClick={() => openExercise(exercise.id)}
                  aria-label={t('summary.openChart', { name: prefs.exName(exercise) })}
                >
                  <DumbbellIcon />
                </button>
              </li>
            )
          })}
      </ul>
      <div className="routine-card-footer history-footer">
        <span className="history-save-routine">
          <SaveWorkoutAsRoutine workoutId={w.id} />
        </span>
        <button className="icon-button" onClick={onEdit} aria-label={t('history.edit')}>
          <PencilIcon />
        </button>
        <button
          className="icon-button danger-text"
          onClick={async () => (await askConfirm(t('history.confirmDelete'), { confirmLabel: t('common.delete') })) && void repo.deleteWorkout(w.id)}
          aria-label={t('history.delete')}
        >
          <TrashIcon />
        </button>
      </div>
    </section>
  )
}
