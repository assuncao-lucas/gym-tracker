import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { dayKey, monthOf, type Month } from '../domain/calendar'
import { repo } from '../data/instance'
import { volumeKg } from '../domain/calc'
import type { SetEntry, Workout, WorkoutExercise } from '../domain/types'
import { usePrefs } from '../prefsContext'
import { WorkoutSummary } from '../ui/WorkoutSummary'
import { EditWorkoutSheet } from '../ui/EditWorkoutSheet'
import { usePastWorkout } from '../ui/pastWorkoutSheets'
import { dayText } from '../domain/pastWorkout'
import { TrashIcon } from '../ui/icons'
import { MonthCalendar, type TrainedDay } from '../ui/MonthCalendar'
import { askConfirm } from '../dialog'
import { createPortal } from 'react-dom'
import { useHeaderSlot } from '../ui/headerSlot'
import { TrashSheet } from '../ui/TrashSheet'
import { trashSince } from '../ui/trash'
import { RideCard, RideSummary } from '../ui/RideSummary'
import { useFinishedRides } from '../ui/rides'
import { useToday } from '../ui/today'
import { useWorkoutName } from '../ui/routineNames'
import { Cat } from '../ui/Cat'
import { useNav } from '../nav'

const NO_RECORDS = new Map<string, Set<string>>()

type Contents = { workoutExercises: WorkoutExercise[]; sets: SetEntry[] }

/** The day picked and the month shown, with the latest workout at the time. */
interface View {
  day?: number
  month?: Month
  latestId: string
}

/** Where the calendar was left, for coming back from another tab or screen (until the app closes). */
let lastView: View | undefined

/**
 * These workouts with their sets, live. Read together, so while another day's are
 * loading, the day on screen stays whole (the last result is kept until the next one comes).
 */
function useWorkoutsWithContents(workouts: readonly Workout[]): { workouts: readonly Workout[]; contents: Contents } | undefined {
  // a workout edited (its time) reads again, as one added or removed
  const key = workouts.map((w) => `${w.id}:${w.updatedAt}`).join(',')
  return useLiveQuery(async () => ({ workouts, contents: await repo.workoutContents(workouts.map((w) => w.id)) }), [key])
}

/** The workouts (or rides) started on the same day as `at` (none without it). */
function sameDay<T extends { startedAt: number }>(workouts: readonly T[], at: number | undefined): T[] {
  return at === undefined ? [] : workouts.filter((w) => dayKey(w.startedAt) === dayKey(at))
}

export function HistoryScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  // the workouts and the records (the calendar's stars) only: the sets are read just for the workouts on screen, and
  // the records come from each exercise's kept digest (data/statsCache.ts), not from every set
  const data = useLiveQuery(async () => {
    const [workouts, records] = await Promise.all([repo.finishedWorkouts(), repo.recordWorkouts()])
    return { workouts, records }
  }, [])
  const rides = useFinishedRides()
  const [rideOpen, setRideOpen] = useState<string>()
  const [summaryOf, setSummaryOf] = useState<string>()
  const past = usePastWorkout()
  // the day picked on the calendar; its workouts show below it, in place of the latest day's
  const [editingId, setEditingId] = useState<string>()
  const [savedView, setSavedView] = useState(() => lastView)
  const today = useToday()
  const [trashOpen, setTrashOpen] = useState(false)
  const headerSlot = useHeaderSlot()
  const nav = useNav()
  // the trash's button shows while it holds something
  const inTrash = useLiveQuery(async () => {
    const [workouts, deletedRides] = await Promise.all([repo.deletedWorkouts(trashSince(today)), repo.deletedRides(trashSince(today))])
    return workouts.length + deletedRides.length
  }, [today], 0)
  const records = data?.records ?? NO_RECORDS
  // finishedWorkouts() lists the newest first. The day shown: the one picked while it still has
  // workouts (they may be deleted), else the latest.
  const all = data?.workouts ?? []
  // the latest of them, a workout or a bike ride
  const newest = [all[0], rides?.[0]].filter((x) => x !== undefined).sort((a, b) => b.startedAt - a.startedAt)[0]
  // a workout finished since then is what one comes to see: back to the latest day
  const view = savedView?.latestId === newest?.id ? savedView : undefined
  const day = view?.day
  const changeView = (change: Pick<View, 'day' | 'month'>) => {
    lastView = { ...view, ...change, latestId: newest.id }
    setSavedView(lastView)
  }
  const selected = sameDay(all, day).length + sameDay(rides ?? [], day).length > 0 ? day : newest?.startedAt
  const shownDay = useWorkoutsWithContents(sameDay(all, selected))
  const shownRides = sameDay(rides ?? [], selected)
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
    for (const r of rides ?? []) {
      const key = dayKey(r.startedAt)
      const d = byDay.get(key) ?? { workouts: 0, record: false, records: [] }
      byDay.set(key, { ...d, rides: (d.rides ?? 0) + 1 })
    }
    return byDay
  }, [data, records, rides])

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
  if (!data || !rides) return null
  if (!newest)
    return (
      <>
        {trash}
        {past.sheets}
        <div className="history-empty">
          <Cat cat={prefs.cat} pose="sleep" className="history-empty-cat" />
          <p className="muted">{t('history.empty')}</p>
          <button className="button primary" onClick={() => nav.openTab('workout')}>
            {t('history.goTrain')}
          </button>
          <button className="button" onClick={() => past.open()}>
            🕘 {t('past.open')}
          </button>
        </div>
      </>
    )

  const shown = view?.month ?? monthOf(newest.startedAt)
  const oldest = Math.min(...[all.at(-1), rides.at(-1)].map((x) => x?.startedAt ?? Infinity))
  const card = (contents: Contents) => (w: Workout) => (
    <HistoryCard
      key={w.id}
      workout={w}
      contents={contents}
      onSummary={() => setSummaryOf(w.id)}
    />
  )
  // the workouts on screen (the previous day's, for a moment, while a picked day's load)
  const listed = shownDay?.workouts ?? []
  const count = listed.length + shownRides.length
  const isLatest = selected !== undefined && dayKey(selected) === dayKey(newest.startedAt)
  const latestTitle = count > 1 ? 'history.latestDay' : shownRides.length > 0 ? 'ride.latest' : 'history.latest'

  return (
    <div>
      {trash}
      {past.sheets}
      {summaryOf && (
        <WorkoutSummary
          workoutId={summaryOf}
          onClose={() => setSummaryOf(undefined)}
          onEdit={() => {
            setSummaryOf(undefined)
            setEditingId(summaryOf)
          }}
          onDelete={async () => {
            if (!(await askConfirm(t('history.confirmDelete'), { confirmLabel: t('common.delete') }))) return
            setSummaryOf(undefined)
            void repo.deleteWorkout(summaryOf)
          }}
        />
      )}
      {editingId && <EditWorkoutSheet workoutId={editingId} onClose={() => setEditingId(undefined)} />}
      {rideOpen && <RideSummary rideId={rideOpen} onClose={() => setRideOpen(undefined)} />}
      <MonthCalendar
        month={shown}
        first={monthOf(oldest)}
        last={monthOf(today)}
        today={today}
        selected={selected}
        days={days}
        onMonth={(month) => changeView({ month })}
        onPick={(day) => changeView({ day })}
      />
      <div className="section-title history-day-title">
        {/* above the date, on its own line: the date and the button both run long. Kept, hidden, on
            the latest day too, so the list below does not move between days. */}
        {count > 0 && (
          <button
            className={isLatest ? 'link-button placeholder' : 'link-button'}
            aria-hidden={isLatest || undefined}
            tabIndex={isLatest ? -1 : undefined}
            disabled={isLatest}
            onClick={() => changeView({ day: undefined, month: undefined })}
          >
            {t('history.backToLatest')}
          </button>
        )}
        <h2>{isLatest ? t(latestTitle) : selected !== undefined && prefs.date(selected)}</h2>
        {/* the cards name the workout, not the day: the latest one's date is said here */}
        {isLatest && selected !== undefined && <p className="muted small history-day-date">{prefs.date(selected)}</p>}
      </div>
      {shownDay && listed.map(card(shownDay.contents))}
      {shownRides.map((r) => (
        <RideCard key={r.id} ride={r} onOpen={() => setRideOpen(r.id)} />
      ))}
      {/* on the day picked on the calendar (today's date otherwise) */}
      <button className="button past-workout-button" onClick={() => past.open(selected !== undefined ? dayText(selected) : undefined)}>
        🕘 {t('past.open')}
      </button>
    </div>
  )
}

/**
 * A workout in short, under its routine's name; a tap anywhere opens its details (exercises, sets,
 * records), where it can also be edited or deleted (as a routine card opens its details).
 */
function HistoryCard({ workout: w, contents, onSummary }: { workout: Workout; contents: Contents; onSummary(): void }) {
  const prefs = usePrefs()
  const { t } = prefs
  const workoutName = useWorkoutName()
  const routineIds = contents.workoutExercises.filter((we) => we.workoutId === w.id).flatMap((we) => we.routineId ?? [])
  const sets = contents.sets.filter((s) => s.workoutId === w.id && s.reps > 0)
  const exercises = new Set(sets.map((s) => s.exerciseId)).size
  const minutes = Math.max(1, Math.round(((w.finishedAt ?? w.startedAt) - w.startedAt) / 60000))
  return (
    <section className="card history-card">
      <button className="history-open" onClick={onSummary}>
        <span className="history-name">
          🏋️ {workoutName(routineIds)}{' '}
          <span className="history-chevron" aria-hidden="true">
            ›
          </span>
        </span>
        <span className="muted small">
          {prefs.time(w.startedAt)} · <span className="nowrap">{t('history.duration', { minutes })}</span> ·{' '}
          <span className="nowrap">{t('history.exercises', { count: exercises })}</span> ·{' '}
          <span className="nowrap">{t('history.sets', { count: sets.length })}</span> ·{' '}
          <span className="nowrap">{t('history.volume', { volume: prefs.weight(volumeKg(sets)) })}</span>
        </span>
      </button>
    </section>
  )
}
