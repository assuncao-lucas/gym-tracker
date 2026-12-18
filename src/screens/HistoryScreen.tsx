import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { dayKey, monthOf, type Month } from '../domain/calendar'
import { repo } from '../data/instance'
import { summarizeSets, volumeKg } from '../domain/calc'
import type { Exercise, SetEntry, Workout, WorkoutExercise } from '../domain/types'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { WorkoutSummary } from '../ui/WorkoutSummary'
import { EditWorkoutSheet } from '../ui/EditWorkoutSheet'
import { DumbbellIcon, PencilIcon, TrashIcon } from '../ui/icons'
import { MonthCalendar, type TrainedDay } from '../ui/MonthCalendar'
import { askConfirm } from '../dialog'
import { SaveWorkoutAsRoutine } from '../ui/SaveWorkoutAsRoutine'
import { createPortal } from 'react-dom'
import { useHeaderSlot } from '../ui/headerSlot'
import { TrashSheet } from '../ui/TrashSheet'
import { trashSince } from '../ui/trash'

const NO_RECORDS = new Map<string, Set<string>>()

type Contents = { workoutExercises: WorkoutExercise[]; sets: SetEntry[] }

/**
 * These workouts with their exercises and sets, live. Read together, so while another day's are
 * loading, the day on screen stays whole (the last result is kept until the next one comes).
 */
function useWorkoutsWithContents(workouts: readonly Workout[]): { workouts: readonly Workout[]; contents: Contents } | undefined {
  // a workout edited (its time) reads again, as one added or removed
  const key = workouts.map((w) => `${w.id}:${w.updatedAt}`).join(',')
  return useLiveQuery(async () => ({ workouts, contents: await repo.workoutContents(workouts.map((w) => w.id)) }), [key])
}

/** The workouts started on the same day as `at` (none without it). */
function sameDay(workouts: readonly Workout[], at: number | undefined): Workout[] {
  return at === undefined ? [] : workouts.filter((w) => dayKey(w.startedAt) === dayKey(at))
}

type HistoryData = {
  sets: SetEntry[]
  workoutExercises: WorkoutExercise[]
  exerciseById: Map<string, Exercise>
}

export function HistoryScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  // the workouts and the record tags only: the sets are read just for the workouts on screen, and
  // the records come from each exercise's kept digest (data/statsCache.ts), not from every set
  const data = useLiveQuery(async () => {
    const [workouts, exercises, records] = await Promise.all([repo.finishedWorkouts(), repo.listExercises(), repo.recordWorkouts()])
    return { workouts, records, exerciseById: new Map(exercises.map((e) => [e.id, e])) }
  }, [])
  const [summaryOf, setSummaryOf] = useState<string>()
  // the day picked on the calendar; its workouts show below it, in place of the latest day's
  const [editingId, setEditingId] = useState<string>()
  const [month, setMonth] = useState<Month>()
  const [day, setDay] = useState<number>()
  const [today] = useState(Date.now)
  const [trashOpen, setTrashOpen] = useState(false)
  const headerSlot = useHeaderSlot()
  // the trash's button shows while it holds something
  const inTrash = useLiveQuery(async () => (await repo.deletedWorkouts(trashSince(today))).length, [today], 0)
  const records = data?.records ?? NO_RECORDS
  // finishedWorkouts() lists the newest first. The day shown: the one picked while it still has
  // workouts (they may be deleted), else the latest.
  const all = data?.workouts ?? []
  const picked = sameDay(all, day)
  const selected = picked.length > 0 ? day : all[0]?.startedAt
  const shownDay = useWorkoutsWithContents(picked.length > 0 ? picked : sameDay(all, all[0]?.startedAt))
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

  const trash = (
    <>
      {headerSlot &&
        inTrash > 0 &&
        createPortal(
          <button className="help-button trash-button" onClick={() => setTrashOpen(true)}>
            <TrashIcon />
            {t('trash.button', { count: inTrash })}
          </button>,
          headerSlot,
        )}
      {trashOpen && <TrashSheet since={trashSince(today)} onClose={() => setTrashOpen(false)} />}
    </>
  )
  if (!data) return null
  if (data.workouts.length === 0)
    return (
      <>
        {trash}
        <p className="muted center">{t('history.empty')}</p>
      </>
    )

  const latest = data.workouts[0]
  const shown = month ?? monthOf(latest.startedAt)
  const card = (contents: Contents) => (w: Workout) => (
    <HistoryCard
      key={w.id}
      workout={w}
      data={{ ...contents, exerciseById: data.exerciseById }}
      records={records}
      onSummary={() => setSummaryOf(w.id)}
      onEdit={() => setEditingId(w.id)}
    />
  )
  // the workouts on screen (the previous day's, for a moment, while a picked day's load)
  const listed = shownDay?.workouts ?? []
  const isLatest = listed.length > 0 && dayKey(listed[0].startedAt) === dayKey(latest.startedAt)

  return (
    <div>
      {trash}
      {summaryOf && <WorkoutSummary workoutId={summaryOf} onClose={() => setSummaryOf(undefined)} />}
      {editingId && <EditWorkoutSheet workoutId={editingId} onClose={() => setEditingId(undefined)} />}
      <MonthCalendar
        month={shown}
        first={monthOf(data.workouts[data.workouts.length - 1].startedAt)}
        last={monthOf(today)}
        today={today}
        selected={selected}
        days={days}
        onMonth={setMonth}
        onPick={setDay}
      />
      <div className="section-title history-day-title">
        {/* above the date, on its own line: the date and the button both run long. Kept, hidden, on
            the latest day too, so the list below does not move between days. */}
        {listed.length > 0 && (
          <button
            className={isLatest ? 'link-button placeholder' : 'link-button'}
            aria-hidden={isLatest || undefined}
            tabIndex={isLatest ? -1 : undefined}
            disabled={isLatest}
            onClick={() => {
              setDay(undefined)
              setMonth(undefined)
            }}
          >
            {t('history.backToLatest')}
          </button>
        )}
        <h2>{isLatest ? t(listed.length > 1 ? 'history.latestDay' : 'history.latest') : listed.length > 0 && prefs.date(listed[0].startedAt)}</h2>
      </div>
      <ChartHint />
      {shownDay && listed.map(card(shownDay.contents))}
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
        · {t('history.volume', { volume: prefs.weight(volumeKg(sets)) })}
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
